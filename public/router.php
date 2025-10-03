<?php
// Router для поддержки Range запросов (перемотка видео)

$requestUri = $_SERVER['REQUEST_URI'];
$requestMethod = $_SERVER['REQUEST_METHOD'];

// Убираем query string из URI
$path = parse_url($requestUri, PHP_URL_PATH);

// Если это запрос к видео файлу
if (preg_match('/\.(mp4|avi|mov|wmv|flv|webm)$/i', $path)) {
    $filePath = __DIR__ . $path;
    
    if (file_exists($filePath)) {
        // Поддержка Range запросов для видео
        $fileSize = filesize($filePath);
        $file = fopen($filePath, 'rb');
        
        // Получаем Range заголовок
        $range = $_SERVER['HTTP_RANGE'] ?? '';
        
        if ($range) {
            // Парсим Range заголовок
            $ranges = explode('=', $range);
            $offsets = explode('-', $ranges[1]);
            $offset = intval($offsets[0]);
            $length = intval($offsets[1]) ?: $fileSize - 1;
            
            // Устанавливаем правильные заголовки
            header('HTTP/1.1 206 Partial Content');
            header('Content-Type: video/mp4');
            header('Accept-Ranges: bytes');
            header('Content-Length: ' . ($length - $offset + 1));
            header('Content-Range: bytes ' . $offset . '-' . $length . '/' . $fileSize);
            header('Cache-Control: public, max-age=3600');
            
            // Переходим к нужной позиции в файле
            fseek($file, $offset);
            
            // Читаем и отправляем данные
            $remaining = $length - $offset + 1;
            while ($remaining > 0 && !feof($file)) {
                $read = min(8192, $remaining);
                echo fread($file, $read);
                $remaining -= $read;
                flush();
            }
        } else {
            // Обычный запрос без Range
            header('Content-Type: video/mp4');
            header('Content-Length: ' . $fileSize);
            header('Accept-Ranges: bytes');
            header('Cache-Control: public, max-age=3600');
            
            fpassthru($file);
        }
        
        fclose($file);
        exit;
    }
}

// Для всех остальных файлов - обычная обработка
if (file_exists(__DIR__ . $path)) {
    return false; // Пусть PHP сервер обработает сам
}

// Если файл не найден - 404
http_response_code(404);
echo 'File not found';
?>
