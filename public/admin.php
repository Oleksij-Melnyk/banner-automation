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
    error_log("Invalid DATABASE_URL");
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
    error_log("DB Connection failed: " . $e->getMessage());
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
        
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM template_images WHERE image_url LIKE ?");
        $stmt->execute(['%' . $filename]);
        $exists = (int)$stmt->fetchColumn();
    } while ($exists > 0);
    
    return $filename;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['action'])) {
    if ($_GET['action'] === 'get_countries') {
        $search = $_GET['search'] ?? '';
        error_log("Searching for countries with prefix: " . $search);
        
        $stmt = $pdo->prepare("
            SELECT country as country_code, currency 
            FROM country_currencies 
            WHERE LOWER(country) LIKE LOWER(:search) || '%'
            ORDER BY country
            LIMIT 10
        ");
        $stmt->execute([':search' => $search]);
        $countries = $stmt->fetchAll();
        
        error_log("Found countries: " . json_encode($countries));
        
        header('Content-Type: application/json');
        echo json_encode($countries);
        exit;
    } elseif ($_GET['action'] === 'get_currencies') {
        $search = $_GET['search'] ?? '';
        error_log("Searching for currencies with prefix: " . $search);
        
        $stmt = $pdo->prepare("
            SELECT DISTINCT currency 
            FROM country_currencies 
            WHERE LOWER(currency) LIKE LOWER(:search) || '%'
            ORDER BY currency
            LIMIT 20
        ");
        $stmt->execute([':search' => $search]);
        $currencies = $stmt->fetchAll();
        
        error_log("Found currencies: " . json_encode($currencies));
        
        header('Content-Type: application/json');
        echo json_encode($currencies);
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

                // Get all image URLs before deletion
                $stmt = $pdo->prepare("SELECT image_url FROM template_images WHERE template_id = ?");
                $stmt->execute([$template_id]);
                $images = $stmt->fetchAll();

                // Delete from template_images first (cascade will handle templates)
                $pdo->prepare("DELETE FROM template_images WHERE template_id = ?")->execute([$template_id]);
                $pdo->prepare("DELETE FROM templates WHERE id = ?")->execute([$template_id]);

                // Delete images from S3
                foreach ($images as $image) {
                    if ($image['image_url'] && $image['image_url'] !== 'tmp') {
                        try {
                            $filename = basename(parse_url($image['image_url'], PHP_URL_PATH));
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
            } elseif ($_POST['action'] === 'delete_template_image') {
                $geo = $_POST['geo'] ?? '';
                $currency = $_POST['currency'] ?? '';
                
                if (!empty($geo) && !empty($currency)) {
                    try {
                        $stmt = $pdo->prepare("DELETE FROM template_images WHERE geo = :geo AND currency = :currency");
                        $stmt->execute([
                            ':geo' => $geo,
                            ':currency' => $currency
                        ]);
                        
                        if ($stmt->rowCount() > 0) {
                            echo json_encode(['success' => true]);
                        } else {
                            echo json_encode(['success' => false, 'error' => 'No record found to delete']);
                        }
                    } catch (PDOException $e) {
                        echo json_encode(['success' => false, 'error' => $e->getMessage()]);
                    }
                } else {
                    echo json_encode(['success' => false, 'error' => 'Missing required parameters']);
                }
                exit;
            }
        }

        $pdo->beginTransaction();

        $template_name = trim($_POST['template_name'] ?? '');
        $direction = trim($_POST['direction'] ?? '');
        $text_size = isset($_POST['text_size']) ? (int)$_POST['text_size'] : 45;
        $skew_angle = isset($_POST['skew_angle']) ? (float)$_POST['skew_angle'] : 0;
        $text_alignment = trim($_POST['text_alignment'] ?? 'center');
        $text_color = trim($_POST['text_color'] ?? '#000000');
        $position_x = isset($_POST['position_x']) ? (int)$_POST['position_x'] : 0;
        $position_y = isset($_POST['position_y']) ? (int)$_POST['position_y'] : 0;
        $geo = trim($_POST['geo'] ?? '');
        $currency = trim($_POST['currency'] ?? '');

        if (empty($template_name)) {
            throw new Exception('Template name is required');
        }

        if (empty($geo)) {
            throw new Exception('Geo is required');
        }

        if (empty($currency)) {
            throw new Exception('Currency is required');
        }

        // Check if country already exists in country_currencies, if not - add it
        $stmt = $pdo->prepare("SELECT 1 FROM country_currencies WHERE country = ?");
        $stmt->execute([$geo]);
        if (!$stmt->fetch()) {
            // Country doesn't exist, add new geo-currency pair
            $stmt = $pdo->prepare("INSERT INTO country_currencies (country, currency) VALUES (?, ?)");
            $stmt->execute([$geo, $currency]);
            
            // Also add to geos table if not exists
            $stmt = $pdo->prepare("SELECT id FROM geos WHERE name = ?");
            $stmt->execute([$geo]);
            if (!$stmt->fetch()) {
                $stmt = $pdo->prepare("INSERT INTO geos (name) VALUES (?)");
                $stmt->execute([$geo]);
            }
        }

        $isUpdate = isset($_POST['template_id']) && $_POST['template_id'] > 0;
        $template_id = $isUpdate ? (int)$_POST['template_id'] : null;

        if ($isUpdate) {
            $stmt = $pdo->prepare(<<<'SQL'
                UPDATE templates 
                SET template_name = :template_name,
                    direction = :direction
                WHERE id = :id
            SQL);
            $stmt->execute([
                ':template_name' => $template_name,
                ':direction' => $direction,
                ':id' => $template_id
            ]);
        } else {
            $stmt = $pdo->prepare(<<<'SQL'
                INSERT INTO templates (template_name, direction)
                VALUES (:template_name, :direction)
                RETURNING id
            SQL);
            $stmt->execute([
                ':template_name' => $template_name,
                ':direction' => $direction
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
        }

        // Check if image already exists for this geo/currency combination
        $stmt = $pdo->prepare("SELECT id, image_url FROM template_images WHERE template_id = ? AND geo = ? AND currency = ?");
        $stmt->execute([$template_id, $geo, $currency]);
        $existingImage = $stmt->fetch();

        if ($existingImage) {
            // Update existing image
            $updateFields = [
                'text_size = :text_size',
                'skew_angle = :skew_angle',
                'text_alignment = :text_alignment',
                'text_color = :text_color',
                'position_x = :position_x',
                'position_y = :position_y'
            ];

            $params = [
                ':text_size' => $text_size,
                ':skew_angle' => $skew_angle,
                ':text_alignment' => $text_alignment,
                ':text_color' => $text_color,
                ':position_x' => $position_x,
                ':position_y' => $position_y,
                ':id' => $existingImage['id']
            ];

            // Only update image_url if a new image was uploaded
            if (isset($imageUrl)) {
                $updateFields[] = 'image_url = :image_url';
                $params[':image_url'] = $imageUrl;

                // Delete old image from S3
                if ($existingImage['image_url'] && $existingImage['image_url'] !== 'tmp') {
                    try {
                        $oldFilename = basename(parse_url($existingImage['image_url'], PHP_URL_PATH));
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

            $sql = "UPDATE template_images SET " . implode(', ', $updateFields) . " WHERE id = :id";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
        } else {
            // Insert new image
            $stmt = $pdo->prepare(<<<'SQL'
                INSERT INTO template_images 
                (template_id, geo, currency, image_url, text_size, skew_angle, 
                 text_alignment, text_color, position_x, position_y)
                VALUES 
                (:template_id, :geo, :currency, :image_url, :text_size, :skew_angle,
                 :text_alignment, :text_color, :position_x, :position_y)
            SQL);
            $stmt->execute([
                ':template_id' => $template_id,
                ':geo' => $geo,
                ':currency' => $currency,
                ':image_url' => $imageUrl ?? 'tmp',
                ':text_size' => $text_size,
                ':skew_angle' => $skew_angle,
                ':text_alignment' => $text_alignment,
                ':text_color' => $text_color,
                ':position_x' => $position_x,
                ':position_y' => $position_y
            ]);
        }

        $pdo->commit();
        header('Content-Type: application/json; charset=UTF-8');
        echo json_encode(['success' => true, 'id' => $template_id], JSON_UNESCAPED_UNICODE);
        exit;

    } catch (Exception $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log("Error in admin.php: " . $e->getMessage());
        error_log("Stack trace: " . $e->getTraceAsString());
        header('Content-Type: application/json; charset=UTF-8', true, 500);
        echo json_encode(['success' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

$templates = $pdo->query(<<<'SQL'
    SELECT t.id, t.template_name, t.direction, t.client_access, t.created_at,
           array_remove(array_agg(DISTINCT ti.geo), NULL) AS geo_list,
           array_remove(array_agg(DISTINCT ti.currency), NULL) AS currency_list,
           array_agg(
               json_build_object(
                   'id', ti.id,
                   'geo', ti.geo,
                   'currency', ti.currency,
                   'image_url', ti.image_url,
                   'text_size', ti.text_size,
                   'skew_angle', ti.skew_angle,
                   'text_alignment', ti.text_alignment,
                   'text_color', ti.text_color,
                   'position_x', ti.position_x,
                   'position_y', ti.position_y
               )
           ) FILTER (WHERE ti.id IS NOT NULL) AS images
    FROM templates t
    LEFT JOIN template_images ti ON t.id = ti.template_id
    GROUP BY t.id
    ORDER BY t.created_at DESC
SQL)->fetchAll();

foreach ($templates as &$template) {
    if (is_string($template['geo_list'])) {
        $template['geo_list'] = array_filter(str_getcsv(trim($template['geo_list'], '{}')));
    }
    if (is_string($template['currency_list'])) {
        $template['currency_list'] = array_filter(str_getcsv(trim($template['currency_list'], '{}')));
    }
}
unset($template);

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
        <div class="form-row-2">
          <div class="form-group">
            <div class="dropdown-with-button">
              <div class="custom-select">
                <div class="select-selected" id="geoSelectDisplay">Выберите гео</div>
                <div class="select-items select-hide" id="geoSelectOptions">
                  <?php foreach ($templates as $template): ?>
                    <?php foreach ($template['geo_list'] as $geo): ?>
                      <div class="select-item" data-value="<?php echo htmlspecialchars($geo); ?>">
                        <span><?php echo htmlspecialchars($geo); ?></span>
                        <button type="button" class="clear-geo-btn">
                          <img src="assets/images/clear.svg" alt="clear">
                        </button>
                      </div>
                    <?php endforeach; ?>
                  <?php endforeach; ?>
                </div>
                <input type="hidden" id="geoSelect" name="geo" required>
              </div>
              <div class="input-with-button">
                <input type="text" id="geoInput" style="display:none;" autocomplete="off" placeholder="Введите код страны (например, US, RU, DE)...">
                <button type="button" class="done-button" id="geoDoneBtn" style="display:none;">
                  <img src="assets/images/done.svg" alt="done">
                </button>
              </div>
              <button type="button" class="add-button" id="addGeoBtn"></button>
            </div>
            <div id="geoSuggestions" class="autocomplete-suggestions" style="display:none;"></div>
          </div>

          <div class="form-group">
            <div class="dropdown-with-button">
              <select id="currencySelect" name="currency" required>
                <option value="">Выберите валюту</option>
                <?php foreach ($templates as $template): ?>
                  <?php foreach ($template['currency_list'] as $currency): ?>
                    <option value="<?php echo htmlspecialchars($currency); ?>"><?php echo htmlspecialchars($currency); ?></option>
                  <?php endforeach; ?>
                <?php endforeach; ?>
              </select>
              <input type="text" id="currencyInput" style="display:none; width: 100%;" autocomplete="off" placeholder="Введите валюту...">
              <button type="button" class="add-button" id="addCurrencyBtn"></button>
            </div>
            <div id="currencySuggestions" class="autocomplete-suggestions" style="display:none;"></div>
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
            <input type="text" id="textInput" placeholder="Введите код" value="PROMOCODE">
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
        <div class="navigation-buttons">
          <button type="button" class="nav-button left-button" style="background: url('assets/images/Left_arrow.svg') center/contain no-repeat;"></button>
          <div class="image-nav-buttons"></div>
          <button type="button" class="nav-button right-button" style="background: url('assets/images/Right_arrow.svg') center/contain no-repeat;"></button>
        </div>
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

    document.getElementById('geoSelectOptions').addEventListener('click', function(e) {
      if (e.target.closest('.clear-geo-btn')) {
        e.preventDefault();
        e.stopPropagation();

        const geoItem = e.target.closest('.select-item');
        const geo = geoItem.dataset.value;
        const currencySelect = document.getElementById('currencySelect');
        const currency = currencySelect ? currencySelect.value : '';

        if (!geo || !currency) {
          console.error('Geo or currency not found', {geo, currency});
          return;
        }

        const formData = new FormData();
        formData.append('action', 'delete_template_image');
        formData.append('geo', geo);
        formData.append('currency', currency);

        fetch('admin.php', {
          method: 'POST',
          body: formData
        })
        .then(response => response.json())
        .then(data => {
          if (data.success) {
            geoItem.remove();
            console.log('Image deleted successfully');
          } else {
            console.error('Error deleting image:', data.error);
            alert('Ошибка удаления: ' + data.error);
          }
        })
        .catch(error => {
          console.error('Error:', error);
          alert('Ошибка запроса: ' + error);
        });
      }
    });
  </script>
  <script src="assets/js/script_admin.js"></script>
</body>
</html>
