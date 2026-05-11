<?php
declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/auth.php';
use Dotenv\Dotenv;
// Удаляем инициализацию S3
// use Aws\S3\S3Client;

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

// Ensure tg_app_access column exists (added for Telegram miniapp)
try {
    $pdo->exec("ALTER TABLE templates ADD COLUMN IF NOT EXISTS tg_app_access BOOLEAN NOT NULL DEFAULT false");
} catch (PDOException $e) { /* already exists */ }

// Удаляем инициализацию S3
// $s3 = new S3Client([
//     'version'     => 'latest',
//     'region'      => $_ENV['AWS_REGION'],
//     'credentials' => [
//         'key'    => $_ENV['AWS_ACCESS_KEY_ID'],
//         'secret' => $_ENV['AWS_SECRET_ACCESS_KEY'],
//     ],
// ]);

function generateRandomFilename(PDO $pdo, int $length = 20): string {
    do {
        $chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
        $max   = strlen($chars) - 1;
        $str   = '';
        for ($i = 0; $i < $length; $i++) {
            $str .= $chars[random_int(0, $max)];
        }
        $filename = $str . '.mp4';
        
        $stmt = $pdo->prepare("SELECT COUNT(*) FROM template_images WHERE image_url LIKE ?");
        $stmt->execute(['%' . $filename]);
        $exists = (int)$stmt->fetchColumn();
    } while ($exists > 0);
    
    return $filename;
}

function extractVideoThumbnail($videoPath, $thumbnailPath, $time = '00:00:01'): bool {
    // Определяем путь к FFmpeg в зависимости от ОС
    if (PHP_OS_FAMILY === 'Windows') {
        $localAppData = getenv('LOCALAPPDATA') ?: 'C:\Users\\' . getenv('USERNAME') . '\AppData\Local';
        $ffmpegPath = $localAppData . '\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-7.1.1-full_build\bin\ffmpeg.exe';
    } else {
        // Linux/Unix - пробуем стандартные пути
        $ffmpegPath = '/usr/bin/ffmpeg';
    }
    
    // Проверяем существование файла
    if (!file_exists($ffmpegPath)) {
        // Пробуем найти в PATH
        $ffmpegPath = 'ffmpeg';
    }
    
    $command = sprintf(
        '"%s" -i "%s" -ss %s -vframes 1 -q:v 2 "%s" 2>&1',
        $ffmpegPath,
        $videoPath,
        $time,
        $thumbnailPath
    );
    
    exec($command, $output, $returnCode);
    
    return $returnCode === 0 && file_exists($thumbnailPath);
}

function processVideoWithFaststart($inputPath, $outputPath): bool {
    // Определяем путь к FFmpeg в зависимости от ОС
    if (PHP_OS_FAMILY === 'Windows') {
        $localAppData = getenv('LOCALAPPDATA') ?: 'C:\Users\\' . getenv('USERNAME') . '\AppData\Local';
        $ffmpegPath = $localAppData . '\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-7.1.1-full_build\bin\ffmpeg.exe';
    } else {
        // Linux/Unix - пробуем стандартные пути
        $ffmpegPath = '/usr/bin/ffmpeg';
    }
    
    // Проверяем существование файла
    if (!file_exists($ffmpegPath)) {
        // Пробуем найти в PATH
        $ffmpegPath = 'ffmpeg';
    }
    
    $command = sprintf(
        '"%s" -y -i "%s" -c copy -movflags +faststart "%s" 2>&1',
        $ffmpegPath,
        $inputPath,
        $outputPath
    );
    
    exec($command, $output, $returnCode);
    
    return $returnCode === 0 && file_exists($outputPath);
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

                // Delete videos and previews from disk
                foreach ($images as $image) {
                    if ($image['image_url'] && $image['image_url'] !== 'tmp') {
                        try {
                            // Удаляем превью
                            $previewFilename = basename(parse_url($image['image_url'], PHP_URL_PATH));
                            if ($previewFilename) {
                                $previewPath = __DIR__ . '/uploads/previews/' . $previewFilename;
                                if (file_exists($previewPath)) {
                                    unlink($previewPath);
                                }
                            }
                            
                            // Удаляем видео (используем то же имя файла но с расширением .mp4)
                            $videoFilename = pathinfo($previewFilename, PATHINFO_FILENAME) . '.mp4';
                            if ($videoFilename) {
                                $videoPath = __DIR__ . '/uploads/videos/' . $videoFilename;
                                if (file_exists($videoPath)) {
                                    unlink($videoPath);
                                }
                            }
                        } catch (Exception $e) {
                            error_log("Error deleting video files: " . $e->getMessage());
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
            } elseif ($_POST['action'] === 'enable_tg_access' || $_POST['action'] === 'disable_tg_access') {
                $template_id = isset($_POST['template_id']) ? (int)$_POST['template_id'] : 0;
                if ($template_id <= 0) {
                    throw new Exception('Invalid template ID');
                }
                $new_status = $_POST['action'] === 'enable_tg_access' ? 'true' : 'false';
                $stmt = $pdo->prepare("UPDATE templates SET tg_app_access = ? WHERE id = ?");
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
                $template_id = $_POST['template_id'] ?? '';
                
                if (!empty($geo) && !empty($currency) && !empty($template_id)) {
                    try {
                        $stmt = $pdo->prepare("DELETE FROM template_images WHERE template_id = :template_id AND geo = :geo AND currency = :currency");
                        $stmt->execute([
                            ':template_id' => $template_id,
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
        $promo_start = isset($_POST['promo_start']) ? (float)$_POST['promo_start'] : 0.0;
        $promo_end = isset($_POST['promo_end']) ? (float)$_POST['promo_end'] : 0.0;
        $video_size = trim($_POST['video_size'] ?? '1x1');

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
                    'video/mp4' => 'mp4',
                    'video/avi' => 'avi',
                    'video/mov' => 'mov',
                    'video/wmv' => 'wmv',
                    'video/flv' => 'flv',
                    'video/webm' => 'webm'
                ];
                $extension = $mimeToExt[$contentType] ?? 'mp4';
            }
            
            // Проверяем, что это видео файл
            $allowedVideoExtensions = ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm'];
            if (!in_array(strtolower($extension), $allowedVideoExtensions)) {
                throw new Exception('Разрешены только видео файлы');
            }
            
            $filename = generateRandomFilename($pdo);
            $videoPath = __DIR__ . '/uploads/videos/' . $filename;
            $thumbnailPath = __DIR__ . '/uploads/previews/' . pathinfo($filename, PATHINFO_FILENAME) . '.jpg';
            
            // Создаем папки если их нет
            if (!is_dir(__DIR__ . '/uploads/videos/')) {
                mkdir(__DIR__ . '/uploads/videos/', 0755, true);
            }
            if (!is_dir(__DIR__ . '/uploads/previews/')) {
                mkdir(__DIR__ . '/uploads/previews/', 0755, true);
            }
            
            if (!move_uploaded_file($_FILES['custom_image']['tmp_name'], $videoPath)) {
                throw new Exception('Ошибка при сохранении видео файла');
            }
            
            // Обрабатываем видео с faststart для возможности перемотки
            $tempVideoPath = $videoPath . '.temp';
            if (!processVideoWithFaststart($videoPath, $tempVideoPath)) {
                error_log('Warning: Failed to process video with faststart, using original');
                // Если не удалось обработать, используем оригинальный файл
            } else {
                // Заменяем оригинальный файл обработанным
                if (file_exists($tempVideoPath)) {
                    unlink($videoPath);
                    rename($tempVideoPath, $videoPath);
                }
            }
            
            // Извлекаем превью из видео
            if (!extractVideoThumbnail($videoPath, $thumbnailPath)) {
                throw new Exception('Ошибка при создании превью видео');
            }
            
            // Формируем URL для доступа через веб (используем превью для отображения)
            $imageUrl = '/uploads/previews/' . pathinfo($filename, PATHINFO_FILENAME) . '.jpg';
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
                'position_y = :position_y',
                'promo_start = :promo_start',
                'promo_end = :promo_end',
                'size = :video_size'
            ];

            $params = [
                ':text_size' => $text_size,
                ':skew_angle' => $skew_angle,
                ':text_alignment' => $text_alignment,
                ':text_color' => $text_color,
                ':position_x' => $position_x,
                ':position_y' => $position_y,
                ':promo_start' => $promo_start,
                ':promo_end' => $promo_end,
                ':video_size' => $video_size,
                ':id' => $existingImage['id']
            ];

                            // Only update image_url if a new video was uploaded
                if (isset($imageUrl)) {
                    $updateFields[] = 'image_url = :image_url';
                    $params[':image_url'] = $imageUrl;

                    // Удаляем старые файлы с диска
                    if ($existingImage['image_url'] && $existingImage['image_url'] !== 'tmp') {
                        $oldPreviewFilename = basename(parse_url($existingImage['image_url'], PHP_URL_PATH));
                        $oldPreviewPath = __DIR__ . '/uploads/previews/' . $oldPreviewFilename;
                        if (file_exists($oldPreviewPath)) {
                            unlink($oldPreviewPath);
                        }
                        
                        $oldVideoFilename = pathinfo($oldPreviewFilename, PATHINFO_FILENAME) . '.mp4';
                        $oldVideoPath = __DIR__ . '/uploads/videos/' . $oldVideoFilename;
                        if (file_exists($oldVideoPath)) {
                            unlink($oldVideoPath);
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
                 text_alignment, text_color, position_x, position_y, promo_start, promo_end, size)
                VALUES 
                (:template_id, :geo, :currency, :image_url, :text_size, :skew_angle,
                 :text_alignment, :text_color, :position_x, :position_y, :promo_start, :promo_end, :video_size)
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
                ':position_y' => $position_y,
                ':promo_start' => $promo_start,
                ':promo_end' => $promo_end,
                ':video_size' => $video_size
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
    SELECT t.id, t.template_name, t.direction, t.client_access, t.tg_app_access, t.created_at,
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
                   'position_y', ti.position_y,
                   'promo_start', ti.promo_start,
                   'promo_end', ti.promo_end,
                   'video_size', ti.size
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
  <style>
    .tg-access-btn { background: none; border: none; cursor: pointer; color: #ccc; padding: 3px; border-radius: 4px; transition: color 0.2s; flex-shrink: 0; display: inline-flex; align-items: center; vertical-align: middle; }
    .tg-access-btn:hover { color: #0F917E; }
    .tg-access-btn.tg-enabled { color: #0F917E; }
    .tg-access-btn:disabled { opacity: 0.5; cursor: wait; }
  </style>
  <script src="https://cdn.jsdelivr.net/npm/fabric@5.2.4/dist/fabric.min.js"></script>
  <script>
  </script>
</head>
<body>
  <div class="container">
    <div class="template-list">
      <h2 style="display: flex; align-items: center; justify-content: space-between;">
        <img src="assets/images/ellipse.svg" alt="ellipse" style="width: 36px; height: 36px;">
        <a href="download_log.php" class="log-download-btn" style="margin-left: 16px; font-weight: bold; text-decoration: none; color: black; border: none; border-radius: 8px; padding: 6px 16px; background: #c9d7e3 ; cursor: pointer;">
          ЛОГ
        </a>
      </h2>
      <div id="templateList" class="template-list-store">
        <?php foreach ($templates as $tpl): ?>
          <?php $isTg = ($tpl['tg_app_access'] === 't' || $tpl['tg_app_access'] === true); ?>
          <div class="template-item <?php echo $tpl['client_access'] ? 'client-access' : ''; ?>"
              data-id="<?php echo (int)$tpl['id']; ?>"
              data-name="<?php echo htmlspecialchars($tpl['template_name'], ENT_QUOTES); ?>">
            <span><?php echo htmlspecialchars($tpl['template_name'], ENT_QUOTES); ?></span>
            <button class="tg-access-btn <?php echo $isTg ? 'tg-enabled' : ''; ?>"
                    data-id="<?php echo (int)$tpl['id']; ?>"
                    data-tg="<?php echo $isTg ? '1' : '0'; ?>"
                    type="button"
                    title="<?php echo $isTg ? 'Убрать из ТГ' : 'Залить в ТГ'; ?>">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12l-6.871 4.326-2.962-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.833.941z"/></svg>
            </button>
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
        <input type="hidden" name="video_size" id="video_size" value="1x1">
        <input type="hidden" name="promo_start" id="promo_start" value="0.0">
        <input type="hidden" name="promo_end" id="promo_end" value="0.0">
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
            <input type="text" id="textInput" placeholder="Введите код" value="PROMO">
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
          <!-- Video Size Toggle Buttons -->
          <div class="video-size-toggle" style="display: flex; gap: 10px; justify-content: flex-start; align-items: center; margin-left: 12px; width: 60%;">
            <button type="button" class="size-toggle-btn active" data-size="1x1" style="padding: 8px 16px; border: 2px solid #0F917E; background: #0F917E; color: white; border-radius: 6px; cursor: pointer; font-weight: bold;">
              1x1
            </button>
            <button type="button" class="size-toggle-btn" data-size="9x16" style="padding: 8px 16px; border: 2px solid #ccc; background: white; color: #666; border-radius: 6px; cursor: pointer; font-weight: bold;">
              9x16
            </button>
            <button type="button" id="deleteCurrentImageBtn" style="padding: 8px 8px; border: none; margin-left: 40px; background: inherit; border-radius: 6px; cursor: pointer; display: none;">
              <img src="assets/images/bin.svg" alt="delete" style="width: 24px; height: 24px;">
            </button>
          </div>
          <div id="canvasContainer" style="position: relative;">
            <video id="previewVideo" playsinline muted style="display: none; width: 0; height: 0;"></video>
          <!-- Video Timeline Controls -->
          <div id="videoTimelineContainer" style="display: none; position: absolute; bottom: 20px; left: 20px; right: 20px; z-index: 3;">
            <div id="videoTimeline" style="position: relative; height: 10px; background: rgba(0,0,0,0.7); border-radius: 20px; cursor: pointer;">
              <!-- Selected time range -->
              <div id="selectedRange" style="position: absolute; top: 0; height: 100%; background: rgba(15, 145, 126, 0.3); border-radius: 20px; z-index: 1;"></div>
              
              <!-- Start marker (0s) -->
              <div id="startMarker" style="position: absolute; top: 50%; left: 0; transform: translate(-50%, -50%); width: 12px; height: 12px; background: #fff; border-radius: 50%; border: 2px solid #0F917E; z-index: 2;">
                <div style="position: absolute; top: -25px; left: 50%; transform: translateX(-50%); color: #fff; font-size: 12px; font-weight: bold; white-space: nowrap;">0s</div>
              </div>
              
              <!-- Start range marker (draggable) -->
              <div id="startRangeMarker" style="position: absolute; top: 50%; left: 0%; transform: translate(-50%, -50%); width: 16px; height: 16px; background: #0F917E; border-radius: 50%; border: 3px solid #fff; cursor: grab; z-index: 3; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">
                <div id="startRangeLabel" style="position: absolute; top: -25px; left: 50%; transform: translateX(-50%); color: #fff; font-size: 12px; font-weight: bold; white-space: nowrap;">0s</div>
              </div>
              
              <!-- End range marker (draggable) -->
              <div id="endRangeMarker" style="position: absolute; top: 50%; left: 100%; transform: translate(-50%, -50%); width: 16px; height: 16px; background: #0F917E; border-radius: 50%; border: 3px solid #fff; cursor: grab; z-index: 3; box-shadow: 0 2px 8px rgba(0,0,0,0.3);">
                <div id="endRangeLabel" style="position: absolute; top: -25px; left: 50%; transform: translateX(-50%); color: #fff; font-size: 12px; font-weight: bold; white-space: nowrap;">0s</div>
              </div>
              
              <!-- End marker -->
              <div id="endMarker" style="position: absolute; top: 50%; right: 0; transform: translate(50%, -50%); width: 12px; height: 12px; background: #fff; border-radius: 50%; border: 2px solid #0F917E; z-index: 2;">
                <div id="durationLabel" style="position: absolute; top: -25px; left: 50%; transform: translateX(-50%); color: #fff; font-size: 12px; font-weight: bold; white-space: nowrap;">0s</div>
              </div>
            </div>
          </div>
          <canvas id="canvas" width="400" height="400"></canvas>
        </div>
        <div class="navigation-buttons">
          <button type="button" class="nav-button left-button" style="background: url('assets/images/Left_arrow.svg') center/contain no-repeat;"></button>
          <div class="image-nav-buttons"></div>
          <button type="button" class="nav-button right-button" style="background: url('assets/images/Right_arrow.svg') center/contain no-repeat;"></button>
        </div>
        <div class="form-group">
          <div class="file-input-wrapper">
            <div class="file-input-button">ЗАГРУЗИТЬ ВИДЕО</div>
            <input type="file" name="custom_image" id="custom_image" accept="video/*" form="configForm">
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

  <div id="deleteImageModal" class="modal-overlay" style="display:none;">
    <div class="modal-content">
      <p>Вы уверены, что хотите удалить видео?</p>
      <div class="modal-actions">
        <button id="confirmImageDeleteBtn" class="modal-confirm">Да</button>
        <button id="cancelImageDeleteBtn" class="modal-cancel">Нет</button>
      </div>
    </div>
  </div>

  <script>
    window.templates = <?= json_encode($templates, JSON_UNESCAPED_SLASHES) ?>;
    window.adminConfig = <?php echo json_encode($currentConfig, JSON_UNESCAPED_SLASHES); ?>;
  </script>
  <script src="dist/js/admin.bundle.js"></script>
  <script>
    document.getElementById('templateList').addEventListener('click', function(e) {
      var btn = e.target.closest('.tg-access-btn');
      if (!btn) return;
      e.stopPropagation();
      var id = btn.dataset.id;
      var isTg = btn.dataset.tg === '1';
      var action = isTg ? 'disable_tg_access' : 'enable_tg_access';
      btn.disabled = true;
      fetch(window.location.pathname, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: 'action=' + action + '&template_id=' + id
      })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.success) {
          var newTg = !isTg;
          btn.dataset.tg = newTg ? '1' : '0';
          btn.classList.toggle('tg-enabled', newTg);
          btn.title = newTg ? 'Убрать из ТГ' : 'Залить в ТГ';
        }
      })
      .catch(function() {})
      .finally(function() { btn.disabled = false; });
    });
  </script>
</body>
</html>
