<?php
// public/download_log.php

require __DIR__ . '/auth.php'; // Защита: только для авторизованных админов
requireAdmin();

$logFile = '/var/www/log.txt';
if (!file_exists($logFile)) {
    http_response_code(404);
    echo "Log file not found";
    exit;
}

header('Content-Description: File Transfer');
header('Content-Type: text/plain');
header('Content-Disposition: attachment; filename="log.txt"');
header('Content-Length: ' . filesize($logFile));
readfile($logFile);
exit;
