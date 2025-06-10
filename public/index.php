<?php
require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/auth.php';
use Dotenv\Dotenv;
use Aws\S3\S3Client;

Dotenv::createImmutable(dirname(__DIR__))->load();

$url = parse_url($_ENV['DATABASE_URL']);
if ($url === false || !isset($url['scheme'], $url['host'], $url['path'])) {
    error_log("Invalid DATABASE_URL");
    http_response_code(500);
    exit;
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
    http_response_code(500);
    exit;
}

$s3 = new S3Client([
    'version'     => 'latest',
    'region'      => $_ENV['AWS_REGION'],
    'credentials' => [
        'key'    => $_ENV['AWS_ACCESS_KEY_ID'],
        'secret' => $_ENV['AWS_SECRET_ACCESS_KEY'],
    ],
]);

if ($_SERVER['REQUEST_METHOD'] === 'GET' && isset($_GET['action']) && $_GET['action'] === 'get_image') {
    $url = $_GET['url'] ?? '';
    if (empty($url)) {
        header('HTTP/1.1 400 Bad Request');
        exit;
    }

    $decodedUrl = urldecode($url);
    $filename = basename(parse_url($decodedUrl, PHP_URL_PATH));

    try {
        $result = $s3->getObject([
            'Bucket' => $_ENV['S3_BUCKET'],
            'Key'    => $filename
        ]);

        header('Content-Type: ' . $result['ContentType']);
        header('Cache-Control: max-age=31536000, public');
        header('Access-Control-Allow-Origin: *');
        
        echo $result['Body'];
        exit;
    } catch (Exception $e) {
        header('HTTP/1.1 404 Not Found');
        exit;
    }
}

$templates = $pdo->query(<<<'SQL'
    SELECT t.id, t.image_url, t.template_name, t.direction,
           t.text_size, t.skew_angle, t.text_alignment, t.text_color,
           t.position_x, t.position_y, t.client_access,
           array_agg(DISTINCT g.name)         AS geo_list,
           array_agg(DISTINCT c.code)         AS currency_list
    FROM templates t
    LEFT JOIN template_geos tg ON t.id = tg.template_id
    LEFT JOIN geos g ON g.id = tg.geo_id
    LEFT JOIN template_currencies tc ON t.id = tc.template_id
    LEFT JOIN currencies c ON c.id = tc.currency_id
    WHERE t.client_access = true
    GROUP BY t.id, t.direction
    ORDER BY t.direction, t.created_at DESC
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

$allGeos = [];
$allCurrencies = [];
foreach ($templates as $template) {
    if (is_array($template['geo_list'])) {
        foreach ($template['geo_list'] as $geo) {
            $allGeos[$geo] = true;
        }
    }
    if (is_array($template['currency_list'])) {
        foreach ($template['currency_list'] as $currency) {
            $allCurrencies[$currency] = true;
        }
    }
}
$allGeos = array_keys($allGeos);
$allCurrencies = array_keys($allCurrencies);
sort($allGeos);
sort($allCurrencies);

if (isset($_SERVER['HTTP_X_REQUESTED_WITH']) && strtolower($_SERVER['HTTP_X_REQUESTED_WITH']) === 'xmlhttprequest') {
    header('Content-Type: application/json');
    echo json_encode([
        'templates' => $templates,
        'geos' => $allGeos,
        'currencies' => $allCurrencies
    ]);
    exit;
}
?>
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Создание креатива</title>
  <link rel="stylesheet" href="assets/css/index.css">
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@700;900&display=swap" rel="stylesheet">
</head>
<body>
  <div class="container">
    <div class="client-panel">
      <h1>CLIENT PANEL</h1>
      <div class="controls-panel">
        <div class="selectors">
          <div class="dropdown-block">
            <label for="geoSelect">Выбери гео</label>
            <select id="geoSelect" name="geoSelect">
              <option value="">Выберите гео</option>
            </select>
          </div>
          <div class="dropdown-block">
            <label for="currencySelect">Выбери валюту</label>
            <select id="currencySelect" name="currencySelect">
              <option value="">Выберите валюту</option>
            </select>
          </div>
          <div class="dropdown-block">
            <label for="directionSelect">Выбери направление</label>
            <select id="directionSelect">
              <option value="sport">Спорт</option>
              <option value="casino">Казино</option>
              <option value="universal">Универсальный</option>
            </select>
          </div>
        </div>
        <div class="promo-block">
          <label for="textSizeInput">Размер текста</label>
          <input type="number" id="textSizeInput" value="45" placeholder="45" min="10" max="200">
          
          <label for="textInput">Введи промокод</label>
          <input type="text" id="textInput" placeholder="PROMOCODE">
        </div>
      </div>
    </div>
    <div class="preview-panel-container">
      <div class="login-button-container">
        <button onclick="location.href='login.php'">LOG IN</button>
      </div>
      <div class="preview-panel">
        <div class="display-mode-selector">
          <div class="display-mode-buttons">
            <span>Режим отображения</span>
            <button id="oneImageBtn" class="display-mode-button selected">
              <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="0.5" y="0.5" width="41" height="41" rx="7.5" stroke="#C1C1C1"/>
                <rect class="icon-rect" x="6" y="6" width="30" height="30" rx="5" fill="#C9C9C9"/>
                </svg>

            </button>
            <button id="manyImagesBtn" class="display-mode-button">
              <svg width="42" height="42" viewBox="0 0 42 42" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="0.5" y="0.5" width="41" height="41" rx="7.5" stroke="#C1C1C1"/>
                <rect class="icon-rect" x="8" y="8" width="12" height="12" rx="3" fill="#C2D715"/>
                <rect class="icon-rect" x="22" y="8" width="12" height="12" rx="3" fill="#C2D715"/>
                <rect class="icon-rect" x="8" y="22" width="12" height="12" rx="3" fill="#C2D715"/>
                <rect class="icon-rect" x="22" y="22" width="12" height="12" rx="3" fill="#C2D715"/>
                </svg>

            </button>
          </div>
        </div>
        <div id="canvasContainer" class="preview-item">
          <canvas id="canvas" width="400" height="400"></canvas>
        </div>
        <div id="galleryContainer" class="preview-item" style="display: none;"></div>
        <button id="downloadBtn">СКАЧАТЬ <img src="assets/images/download-arrow-sqaure.svg" alt="Download"></button>
      </div>
    </div>
  </div>
  
  <script>
    window.templates = <?php echo json_encode($templates, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); ?>;
  </script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>
  <script src="assets/js/script.js"></script>
</body>
</html>
