<?php
declare(strict_types=1);

/**
 * Автоматическая очистка - вызывается через cron
 * Удаляет задачи, которые были скачаны более 1 часа назад (3600 секунд)
 * 
 * Настройка cron (каждый час):
 * 0 * * * * cd /path/to/project/public && php cleanup_auto.php
 */

$queueFile = __DIR__ . '/queue.json';
$outputsDir = __DIR__ . '/outputs';
$minAge = 3600; // 1 час в секундах

if (!file_exists($queueFile)) {
    exit(0); // Нет очереди - нечего чистить
}

if (!is_dir($outputsDir)) {
    exit(0); // Нет папки outputs - нечего чистить
}

// Загружаем очередь
$queue = json_decode(file_get_contents($queueFile), true) ?: [];

$deletedTasks = 0;
$deletedFiles = 0;
$keptTasks = [];
$currentTime = time();

foreach ($queue as $task) {
    $shouldDelete = false;
    
    // Удаляем скачанные задачи старше 1 часа
    if (isset($task['downloaded']) && $task['downloaded'] === true && isset($task['downloaded_at'])) {
        $age = $currentTime - $task['downloaded_at'];
        if ($age >= $minAge) {
            $shouldDelete = true;
        }
    }
    
    // Также удаляем failed задачи старше 24 часов
    if (!$shouldDelete && isset($task['status']) && $task['status'] === 'failed') {
        $completedAt = $task['completed_at'] ?? $task['created_at'] ?? 0;
        if ($completedAt > 0 && ($currentTime - $completedAt) >= 86400) { // 24 часа
            $shouldDelete = true;
        }
    }
    
    if ($shouldDelete) {
        // Удаляем файл если он существует
        if (isset($task['output_file']) && is_file($task['output_file'])) {
            $outputFile = $task['output_file'];
            
            // БЕЗОПАСНОСТЬ: Проверяем что файл находится в outputs директории
            $realOutputsDir = realpath($outputsDir);
            $realOutputFile = realpath($outputFile);
            
            if ($realOutputsDir !== false && $realOutputFile !== false) {
                // Проверяем что файл находится ВНУТРИ outputs директории
                if (strpos($realOutputFile, $realOutputsDir) === 0) {
                    // Дополнительная проверка: путь не должен содержать '..' или uploads
                    if (strpos($outputFile, '..') === false && stripos($outputFile, 'uploads') === false) {
                        @unlink($outputFile);
                        $deletedFiles++;
                    }
                }
            }
        }
        $deletedTasks++;
    } else {
        // Оставляем задачу в очереди
        $keptTasks[] = $task;
    }
}

// Сохраняем обновленную очередь
if ($deletedTasks > 0) {
    $fp = fopen($queueFile, 'c+');
    if (flock($fp, LOCK_EX)) {
        file_put_contents($queueFile, json_encode($keptTasks, JSON_PRETTY_PRINT));
        flock($fp, LOCK_UN);
    }
    fclose($fp);
}

// Очищаем orphaned файлы (старше 1 часа)
if (is_dir($outputsDir)) {
    $queueFileIds = [];
    foreach ($queue as $task) {
        if (isset($task['output_file']) && is_file($task['output_file'])) {
            $queueFileIds[] = basename($task['output_file']);
        }
    }
    
    $files = scandir($outputsDir);
    foreach ($files as $file) {
        if ($file === '.' || $file === '..') {
            continue;
        }
        
        $filePath = $outputsDir . '/' . $file;
        
        // БЕЗОПАСНОСТЬ: Проверяем реальный путь
        $realFile = realpath($filePath);
        if ($realFile === false) {
            continue;
        }
        
        $realOutputsDir = realpath($outputsDir);
        if ($realOutputsDir === false || strpos($realFile, $realOutputsDir) !== 0) {
            continue; // Пропускаем файлы вне outputs
        }
        
        if (is_file($filePath) && !in_array($file, $queueFileIds, true)) {
            $fileAge = $currentTime - filemtime($filePath);
            if ($fileAge >= $minAge) {
                @unlink($filePath);
                $deletedFiles++;
            }
        }
    }
}

// Логируем только если что-то было удалено
if ($deletedTasks > 0 || $deletedFiles > 0) {
    error_log(sprintf(
        '[cleanup_auto] Removed %d task(s) and %d file(s)',
        $deletedTasks,
        $deletedFiles
    ));
}

