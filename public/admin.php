<?php
declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/auth.php';
use Dotenv\Dotenv;
use Aws\S3\S3Client;

requireAdmin();

Dotenv::createImmutable(dirname(__DIR__))->load();

$url = parse_url($_ENV['DATABASE_URL']);
if ($url === false || !isset($url['scheme'], $url['host'], $url['path'])) {
    fwrite(STDERR, "Invalid DATABASE_URL\n");
    exit(1);
}
$host = $url['host'];
$port = $url['port'] ?? 5432;
$db   = ltrim($url['path'], '/');
$user = $url['user'] ?? '';
$pass = $url['pass'] ?? '';
$dsn = "pgsql:host={$host};port={$port};dbname={$db}";
try {
    $pdo = new PDO($dsn, $user, $pass, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    fwrite(STDERR, "DB Connection failed: " . $e->getMessage() . "\n");
    exit(1);
}

$s3 = new S3Client([
    'version'     => 'latest',
    'region'      => $_ENV['AWS_REGION'],
    'credentials' => [
        'key'    => $_ENV['AWS_ACCESS_KEY_ID'],
        'secret' => $_ENV['AWS_SECRET_ACCESS_KEY'],
    ],
]);

function generateRandomFilename(PDO $pdo, int $length = 20): string {
    do {
        $chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        $max   = strlen($chars) - 1;
        $str   = '';
        for ($i = 0; $i < $length; $i++) {
            $str .= $chars[random_int(0, $max)];
        }
        $filename = $str . '.png';
        
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM templates WHERE image_url LIKE ?");
        $stmt->execute(['%' . $filename]);
        $exists = (int)$stmt->fetchColumn();
    } while ($exists > 0);
    
    return $filename;
}

$error = '';
$success = '';

if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['action'])) {
    if ($_GET['action'] === 'get_countries') {
        $search = $_GET['search'] ?? '';
        $stmt = $pdo->prepare("
            SELECT country, currency 
            FROM country_currencies 
            WHERE LOWER(country) LIKE LOWER(:search) || '%'
            ORDER BY country
            LIMIT 10
        ");
        $stmt->execute([':search' => $search]);
        $countries = $stmt->fetchAll();
        
        header('Content-Type: application/json');
        echo json_encode($countries);
        exit;
    } elseif ($_GET['action'] === 'get_image') {
        $url = $_GET['url'] ?? '';
        if (empty($url)) {
            header('HTTP/1.1 400 Bad Request');
            exit;
        }

        $decodedUrl = urldecode($url);
        $filename = basename(parse_url($decodedUrl, PHP_URL_PATH));
        error_log("Attempting to load image: " . $filename);

        try {
            $result = $s3->getObject([
                'Bucket' => $_ENV['S3_BUCKET'],
                'Key'    => $filename
            ]);

            error_log("Successfully retrieved image from S3");

            header('Content-Type: ' . $result['ContentType']);
            header('Cache-Control: max-age=86400, public');
            header('Access-Control-Allow-Origin: *');
            
            echo $result['Body'];
            exit;
        } catch (Exception $e) {
            error_log("Error loading image from S3: " . $e->getMessage());
            error_log("Failed filename: " . $filename);
            header('HTTP/1.1 404 Not Found');
            exit;
        }
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try {
        if (isset($_POST['action'])) {
            if ($_POST['action'] === 'delete_template') {
                $template_id = isset($_POST['template_id']) ? (int)$_POST['template_id'] : 0;
                if ($template_id <= 0) {
                    throw new Exception('Invalid template ID');
                }

                $pdo->beginTransaction();

                $stmt = $pdo->prepare("SELECT image_url FROM templates WHERE id = ?");
                $stmt->execute([$template_id]);
                $template = $stmt->fetch();

                $pdo->prepare("DELETE FROM template_geos WHERE template_id = ?")->execute([$template_id]);
                $pdo->prepare("DELETE FROM template_currencies WHERE template_id = ?")->execute([$template_id]);
                
                $pdo->prepare("DELETE FROM templates WHERE id = ?")->execute([$template_id]);

                if ($template && $template['image_url'] && $template['image_url'] !== 'tmp') {
                    try {
                        $filename = basename(parse_url($template['image_url'], PHP_URL_PATH));
                        if ($filename) {
                            $s3->deleteObject([
                                'Bucket' => $_ENV['S3_BUCKET'],
                                'Key'    => $filename
                            ]);
                        }
                    } catch (Exception $e) {
                        error_log("Error deleting image from S3: " . $e->getMessage());
                    }
                }

                $pdo->commit();
                header('Content-Type: application/json; charset=UTF-8');
                echo json_encode(['success' => true], JSON_UNESCAPED_UNICODE);
                exit;
            } elseif ($_POST['action'] === 'enable_client_access' || $_POST['action'] === 'disable_client_access') {
                $template_id = isset($_POST['template_id']) ? (int)$_POST['template_id'] : 0;
                if ($template_id <= 0) {
                    throw new Exception('Invalid template ID');
                }

                $new_status = $_POST['action'] === 'enable_client_access' ? 'true' : 'false';
                
                $stmt = $pdo->prepare("UPDATE templates SET client_access = ? WHERE id = ?");
                $stmt->execute([$new_status, $template_id]);

                if ($stmt->rowCount() === 0) {
                    throw new Exception('Template not found');
                }

                header('Content-Type: application/json; charset=UTF-8');
                echo json_encode(['success' => true], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }

        $pdo->beginTransaction();

        $template_id = isset($_POST['template_id']) ? (int)$_POST['template_id'] : null;
        $isUpdate = $template_id > 0;

        $template_name  = trim($_POST['template_name']  ?? '');
        $direction      = trim($_POST['direction']      ?? '');
        $text_size      = intval($_POST['text_size']     ?? 0);
        $skew_angle     = floatval($_POST['skew_angle']  ?? 0);
        $text_alignment = trim($_POST['text_alignment'] ?? '');
        $text_color     = '#'.ltrim(trim($_POST['text_color'] ?? ''), '#');
        $position_x     = intval($_POST['position_x']    ?? 0);
        $position_y     = intval($_POST['position_y']    ?? 0);

        if ($template_name === '') {
            throw new Exception('Название шаблона (template_name) не может быть пустым.');
        }
        if (!in_array($direction, ['sport','casino','universal'], true)) {
            throw new Exception('Неверно указано направление.');
        }
        if (!preg_match('/^#[0-9A-Fa-f]{6}$/', $text_color)) {
            throw new Exception('Цвет текста (text_color) указан неверно. Ожидается RRGGBB.');
        }

        if ($isUpdate) {
            $sql = "UPDATE templates SET 
                    template_name = :template_name,
                    direction = :direction,
                    text_size = :text_size,
                    skew_angle = :skew_angle,
                    text_alignment = :text_alignment,
                    text_color = :text_color,
                    position_x = :position_x,
                    position_y = :position_y
                    WHERE id = :template_id";
            
            $params = [
                ':template_id'    => $template_id,
                ':template_name'  => $template_name,
                ':direction'      => $direction,
                ':text_size'      => $text_size,
                ':skew_angle'     => $skew_angle,
                ':text_alignment' => $text_alignment,
                ':text_color'     => $text_color,
                ':position_x'     => $position_x,
                ':position_y'     => $position_y
            ];
            
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
        } else {
            $stmt = $pdo->prepare(<<<'SQL'
                INSERT INTO templates
                  (template_name, direction, text_size, skew_angle, 
                   text_alignment, text_color, position_x, position_y, image_url)
                VALUES
                  (:template_name, :direction, :text_size, :skew_angle,
                   :text_alignment, :text_color, :position_x, :position_y, 'tmp')
                RETURNING id
            SQL);
            $stmt->execute([
                ':template_name'  => $template_name,
                ':direction'      => $direction,
                ':text_size'      => $text_size,
                ':skew_angle'     => $skew_angle,
                ':text_alignment' => $text_alignment,
                ':text_color'     => $text_color,
                ':position_x'     => $position_x,
                ':position_y'     => $position_y
            ]);
            $template_id = (int)$stmt->fetchColumn();
        }

        if (!empty($_FILES['custom_image']['tmp_name']) && $_FILES['custom_image']['error'] === UPLOAD_ERR_OK) {
            $originalName = $_FILES['custom_image']['name'];
            $contentType = $_FILES['custom_image']['type'];
            $extension = pathinfo($originalName, PATHINFO_EXTENSION);
            if (empty($extension)) {
                $mimeToExt = [
                    'image/jpeg' => 'jpg',
                    'image/png' => 'png',
                    'image/gif' => 'gif',
                    'image/webp' => 'webp'
                ];
                $extension = $mimeToExt[$contentType] ?? 'jpg';
            }

            $filename = generateRandomFilename($pdo);
            $bin = file_get_contents($_FILES['custom_image']['tmp_name']);
            $result = $s3->putObject([
                'Bucket'       => $_ENV['S3_BUCKET'],
                'Key'          => $filename,
                'Body'         => $bin,
                'CacheControl' => 'max-age=86400, public',
                'ContentType'  => $contentType,
            ]);
            $imageUrl = $result['ObjectURL'];

            if ($isUpdate) {
                $stmt = $pdo->prepare("SELECT image_url FROM templates WHERE id = ?");
                $stmt->execute([$template_id]);
                $oldImage = $stmt->fetch();
                
                if ($oldImage && $oldImage['image_url'] && $oldImage['image_url'] !== 'tmp') {
                    try {
                        $oldFilename = basename(parse_url($oldImage['image_url'], PHP_URL_PATH));
                        if ($oldFilename) {
                            $s3->deleteObject([
                                'Bucket' => $_ENV['S3_BUCKET'],
                                'Key'    => $oldFilename
                            ]);
                        }
                    } catch (Exception $e) {
                        error_log("Error deleting old image from S3: " . $e->getMessage());
                    }
                }
            }

            $stmt = $pdo->prepare("UPDATE templates SET image_url = ? WHERE id = ?");
            $stmt->execute([$imageUrl, $template_id]);
        } elseif ($isUpdate && isset($_POST['current_image_url']) && $_POST['current_image_url'] !== 'tmp') {
            $imageUrl = $_POST['current_image_url'];
            $stmt = $pdo->prepare("UPDATE templates SET image_url = ? WHERE id = ?");
            $stmt->execute([$imageUrl, $template_id]);
        } elseif (!$isUpdate) {
            throw new Exception('Пожалуйста, загрузите изображение (custom_image).');
        }

        $geoListJson      = $_POST['geo_list']      ?? '[]';
        $currencyListJson = $_POST['currency_list'] ?? '[]';
        $geoList          = json_decode($geoListJson, true);
        $currencyList     = json_decode($currencyListJson, true);

        if (!is_array($geoList) || !is_array($currencyList)) {
            throw new Exception('Неверный формат geo_list или currency_list (ожидаются JSON-массивы).');
        }

        if (count($geoList) > 0) {
            if ($isUpdate) {
                $pdo->prepare("DELETE FROM template_geos WHERE template_id = ?")->execute([$template_id]);
            }

            $insGeoStmt = $pdo->prepare('INSERT INTO geos (name) VALUES (?) ON CONFLICT (name) DO NOTHING');
            foreach ($geoList as $country) {
                $clean = trim($country);
                if ($clean === '') continue;
                $insGeoStmt->execute([$clean]);
            }
            $linkGeoStmt = $pdo->prepare("
                INSERT INTO template_geos (template_id, geo_id)
                SELECT ?, g.id FROM geos g WHERE g.name = ?
            ");
            foreach ($geoList as $country) {
                $clean = trim($country);
                if ($clean === '') continue;
                $linkGeoStmt->execute([$template_id, $clean]);
            }
        }

        if (count($currencyList) > 0) {
            if ($isUpdate) {
                $pdo->prepare("DELETE FROM template_currencies WHERE template_id = ?")->execute([$template_id]);
            }

            $insCurrStmt = $pdo->prepare('INSERT INTO currencies (code) VALUES (?) ON CONFLICT (code) DO NOTHING');
            foreach ($currencyList as $code) {
                $clean = strtoupper(trim($code));
                if (!preg_match('/^[A-Z]{3}$/', $clean)) continue;
                $insCurrStmt->execute([$clean]);
            }
            $linkCurrStmt = $pdo->prepare("
                INSERT INTO template_currencies (template_id, currency_id)
                SELECT ?, c.id FROM currencies c WHERE c.code = ?
            ");
            foreach ($currencyList as $code) {
                $clean = strtoupper(trim($code));
                if (!preg_match('/^[A-Z]{3}$/', $clean)) continue;
                $linkCurrStmt->execute([$template_id, $clean]);
            }
        }

        $pdo->commit();
        $success = $isUpdate ? "Шаблон #{$template_id} успешно обновлен!" : "Шаблон #{$template_id} успешно создан!";
        header('Content-Type: application/json; charset=UTF-8');
        echo json_encode(['success' => true, 'id' => $template_id], JSON_UNESCAPED_UNICODE);
        exit;

    } catch (Exception $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        $error = $e->getMessage();
        header('Content-Type: application/json; charset=UTF-8', true, 400);
        echo json_encode(['success' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

$templates = $pdo->query(<<<'SQL'
    SELECT t.id, t.image_url, t.template_name, t.direction,
           t.text_size, t.skew_angle, t.text_alignment, t.text_color,
           t.position_x, t.position_y, t.client_access, t.created_at,
           array_agg(DISTINCT g.name)         AS geo_list,
           array_agg(DISTINCT c.code)         AS currency_list
    FROM templates t
    LEFT JOIN template_geos tg ON t.id = tg.template_id
    LEFT JOIN geos g ON g.id = tg.geo_id
    LEFT JOIN template_currencies tc ON t.id = tc.template_id
    LEFT JOIN currencies c ON c.id = tc.currency_id
    GROUP BY t.id
    ORDER BY t.created_at DESC
SQL)->fetchAll();

$currentConfig = [
  'image_url'      => '',
  'template_name'  => '',
  'direction'      => '',
  'text_size'      => 45,
  'skew_angle'     => 0,
  'text_alignment' => 'center',
  'text_color'     => '#FFFFFF',
  'position_x'     => 0,
  'position_y'     => 0,
  'geo_list'       => [],
  'currency_list'  => [],
];
?><!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Админ-панель</title>
  <link rel="stylesheet" href="assets/css/admin.css">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;900&display=swap" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/fabric@5.2.4/dist/fabric.min.js"></script>
  <script>
  </script>
</head>
<body>
  <div class="container">
    <div class="template-list">
      <h2><img src="assets/images/ellipse.svg" alt="ellipse" style="width: 36px; height: 36px;"></h2>
      <div id="templateList" class="template-list-store">
        <?php foreach ($templates as $tpl): ?>
          <div class="template-item <?php echo $tpl['client_access'] ? 'client-access' : ''; ?>"
              data-id="<?php echo (int)$tpl['id']; ?>"
              data-name="<?php echo htmlspecialchars($tpl['template_name'], ENT_QUOTES); ?>">
            <span><?php echo htmlspecialchars($tpl['template_name'], ENT_QUOTES); ?></span>
            <button class="delete-template-btn"
                    data-id="<?php echo (int)$tpl['id']; ?>"
                    type="button">
              <img src="assets/images/bin.svg" alt="delete" style="width: 24px; height: 24px;">
            </button>
          </div>
        <?php endforeach; ?>
      </div>
      <hr class="form-separator template-list-separator">
      <button class="add-template-btn" id="addTemplateBtn">ШАБЛОН<img src="assets/images/Plus.svg" alt="+" style="margin-left: 8px; vertical-align: middle;"></button>
    </div>
          
    <div class="settings-panel">
      <label for="templateName" class="admin-panel-title">Admin Panel</label>
      <form id="configForm" method="post" enctype="multipart/form-data">
        <input type="hidden" name="template_id" id="template_id" value="">
        <input type="hidden" name="geo_list" id="geo_list" value="[]">
        <input type="hidden" name="currency_list" id="currency_list" value="[]">
        <div class="form-group">
          <div class="dropdown-with-button template-name-container">
            <div class="template-name-wrapper">
              <input type="text" id="templateName" name="template_name" placeholder="Введите название шаблона" value="<?php echo htmlspecialchars($currentConfig['template_name'] ?? ''); ?>" style="display:none;">
              <div id="templateNameDisplay" class="template-name-display"><?php echo htmlspecialchars($currentConfig['template_name'] ?? 'Введите название шаблона'); ?></div>
            </div>
            <button type="button" class="add-button" id="addTemplateNameBtn"></button>
          </div>
        </div>

        <div class="section-title"><span id="selectedGeoCurrency">Гео / Валюта</span></div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="geoSelect">Добавить гео</label>
            <div class="dropdown-with-button">
              <select name="geo" id="geoSelect">
              </select>
              <input type="text" id="geoInput" style="display:none; width: 100%;" autocomplete="off" placeholder="Введите страну...">
              <div id="geoSuggestions" class="autocomplete-suggestions" style="display:none;"></div>
              <button type="button" class="add-button" id="addGeoBtn"></button>
            </div>
          </div>
          <div class="form-group">
            <label for="currencySelect">Добавить валюту</label>
            <div class="dropdown-with-button">
              <select name="currency" id="currencySelect">
              </select>
              <input type="text" id="currencyInput" style="display:none; width: 100%;" autocomplete="off" placeholder="Введите валюту...">
              <div id="currencySuggestions" class="autocomplete-suggestions" style="display:none;"></div>
              <button type="button" class="add-button" id="addCurrencyBtn"></button>
            </div>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="directionSelect">Направление</label>
            <select name="direction" id="directionSelect">
              <option value="sport">Спорт</option>
              <option value="casino">Казино</option>
              <option value="universal">Универсальный</option>
            </select>
          </div>
          <div class="form-group">
            <label for="textInput">Промокод</label>
            <input type="text" id="textInput" placeholder="Введите код">
          </div>
        </div>

        <hr class="form-separator">

        <div class="section-title">Расположение промокода</div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="text_size">Размер текста</label>
            <input type="number" name="text_size" id="text_size" value="<?php echo $currentConfig['text_size']; ?>" min="10" max="200">
          </div>
          <div class="form-group">
            <label for="skew_angle">Наклон текста</label>
            <input type="number" name="skew_angle" id="skew_angle"
            value="<?php echo $currentConfig['skew_angle']; ?>"
            step="0.01" min="-90" max="90">
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="text_alignment">Выравнивание</label>
            <select name="text_alignment" id="text_alignment">
              <option value="left"   <?php if($currentConfig['text_alignment']=='left') echo 'selected';?>>Слева</option>
              <option value="center" <?php if($currentConfig['text_alignment']=='center') echo 'selected';?>>По центру</option>
              <option value="right"  <?php if($currentConfig['text_alignment']=='right') echo 'selected';?>>Справа</option>
            </select>
          </div>
          <div class="form-group">
            <label for="text_color">Цвет текста</label>
            <div class="form-row" style="display:flex; align-items:center; gap:10px;">
              <input
                type="text"
                name="text_color"
                id="text_color"
                placeholder="RRGGBB"
                value="<?php echo ltrim($currentConfig['text_color'], '#'); ?>"
                maxlength="6"
                pattern="[0-9A-Fa-f]{6}"
              >
              <div
                id="colorPreview"
                style="background-color: <?php echo htmlspecialchars($currentConfig['text_color']); ?>;"
              ></div>
            </div>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="position_x">X области</label>
            <input type="number" name="position_x" id="position_x" value="<?php echo $currentConfig['position_x']; ?>">
          </div>
          <div class="form-group">
            <label for="position_y">Y области</label>
            <input type="number" name="position_y" id="position_y" value="<?php echo $currentConfig['position_y']; ?>">
          </div>
        </div>
      </form>
    </div>

    <div class="preview-panel">
      <a href="logout.php" class="logout-btn">ВЫХОД<img src="assets/images/logout.svg" alt="logout" style="margin-left: 8px; vertical-align: middle;"></a>
      <div class="canvas-and-controls">
        <canvas id="canvas" width="400" height="400"></canvas>
        <div class="form-group">
          <div class="file-input-wrapper">
            <div class="file-input-button">ЗАГРУЗИТЬ КАРТИНКУ</div>
            <input type="file" name="custom_image" id="custom_image" accept="image/*" form="configForm">
          </div>
        </div>
        <div class="preview-buttons">
          <button type="submit" form="configForm">СОХРАНИТЬ ШАБЛОН</button>
          <button type="button" id="uploadToClientBtn" class="upload-to-client-btn">ЗАЛИТЬ НА КЛИЕНТ</button>
        </div>
      </div>
    </div>
  </div>

  <div id="deleteModal" class="modal-overlay" style="display:none;">
    <div class="modal-content">
      <p>Вы уверены, что хотите удалить шаблон?</p>
      <div class="modal-actions">
        <button id="confirmDeleteBtn" class="modal-confirm">Да</button>
        <button id="cancelDeleteBtn" class="modal-cancel">Нет</button>
      </div>
    </div>
  </div>

  <script>
    window.templates = <?= json_encode($templates, JSON_UNESCAPED_SLASHES) ?>;
    window.adminConfig = <?php echo json_encode($currentConfig, JSON_UNESCAPED_SLASHES); ?>;
  </script>
  <script src="assets/js/script_admin.js"></script>
</body>
</html>
