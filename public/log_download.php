<?php
// log_download.php — серверный обработчик логирования скачивания баннеров
header('Content-Type: application/json');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['error' => 'Method Not Allowed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$localization = $input['localization'] ?? 'unknown';
$bannerCount = isset($input['bannerCount']) && is_numeric($input['bannerCount']) ? (int)$input['bannerCount'] : 1;
$promo = $input['promo'] ?? 'unknown';
function getUserIP() {
    if (!empty($_SERVER['HTTP_CLIENT_IP'])) {
        return $_SERVER['HTTP_CLIENT_IP'];
    } elseif (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
        return trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
    } else {
        return $_SERVER['REMOTE_ADDR'];
    }
}

// Определяем путь к файлу лога в зависимости от окружения
$logFile = dirname(__DIR__) . '/log.txt';
$id = 1;
if (file_exists($logFile)) {
    $id = count(file($logFile, FILE_SKIP_EMPTY_LINES)) + 1;
}
$date = date('Y-m-d H:i:s');
$ip = getUserIP();
$logLine = "$id | $date | $ip | $localization | $bannerCount | $promo\n";
file_put_contents($logFile, $logLine, FILE_APPEND | LOCK_EX);

echo json_encode(['success' => true]); 