<?php
declare(strict_types=1);

/**
 * Скрипт для очистки скачанных видео
 * Удаляет из queue.json задачи, которые были скачаны
 * И удаляет соответствующие файлы из папки outputs
 * 
 * Использование:
 *   php cleanup.php                    - удалить все скачанные задачи
 *   php cleanup.php --age=3600          - удалить задачи скачанные более 1 часа назад
 *   php cleanup.php --dry-run          - показать что будет удалено без удаления
 */

$queueFile = __DIR__ . '/queue.json';
$outputsDir = __DIR__ . '/outputs';

// Парсим аргументы командной строки
$options = [
    'dry-run' => false,
    'age' => 0, // 0 = удалить все скачанные, > 0 = удалить старше N секунд
];

$args = array_slice($argv, 1);
foreach ($args as $arg) {
    if ($arg === '--dry-run') {
        $options['dry-run'] = true;
    } elseif (preg_match('/^--age=(\d+)$/', $arg, $matches)) {
        $options['age'] = (int)$matches[1];
    }
}

if (!file_exists($queueFile)) {
    echo "Queue file not found: $queueFile\n";
    exit(1);
}

if (!is_dir($outputsDir)) {
    echo "Outputs directory not found: $outputsDir\n";
    exit(1);
}

// Загружаем очередь
$queue = json_decode(file_get_contents($queueFile), true) ?: [];

$deletedTasks = 0;
$deletedFiles = 0;
$keptTasks = [];
$currentTime = time();

foreach ($queue as $task) {
    $shouldDelete = false;
    
    // Проверяем, должна ли задача быть удалена
    if (isset($task['downloaded']) && $task['downloaded'] === true) {
        if ($options['age'] === 0) {
            // Удаляем все скачанные
            $shouldDelete = true;
        } elseif (isset($task['downloaded_at'])) {
            // Удаляем только если скачано более N секунд назад
            $age = $currentTime - $task['downloaded_at'];
            if ($age >= $options['age']) {
                $shouldDelete = true;
            }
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
            
            if ($realOutputsDir === false || $realOutputFile === false) {
                echo "WARNING: Skipping file with invalid path: $outputFile\n";
                continue;
            }
            
            // Проверяем что файл находится ВНУТРИ outputs директории
            if (strpos($realOutputFile, $realOutputsDir) !== 0) {
                echo "WARNING: Skipping file outside outputs directory: $outputFile\n";
                continue;
            }
            
            // Дополнительная проверка: путь не должен содержать '..' или uploads
            if (strpos($outputFile, '..') !== false || stripos($outputFile, 'uploads') !== false) {
                echo "WARNING: Skipping suspicious file path: $outputFile\n";
                continue;
            }
            
            if ($options['dry-run']) {
                echo "[DRY RUN] Would delete file: $outputFile\n";
            } else {
                if (@unlink($outputFile)) {
                    echo "Deleted file: $outputFile\n";
                    $deletedFiles++;
                } else {
                    echo "Failed to delete file: $outputFile\n";
                }
            }
        }
        
        if (!$options['dry-run']) {
            $deletedTasks++;
        } else {
            echo "[DRY RUN] Would delete task: {$task['id']} (status: " . ($task['status'] ?? 'unknown') . ")\n";
            $deletedTasks++;
        }
    } else {
        // Оставляем задачу в очереди
        $keptTasks[] = $task;
    }
}

// Сохраняем обновленную очередь
if (!$options['dry-run'] && $deletedTasks > 0) {
    $fp = fopen($queueFile, 'c+');
    if (flock($fp, LOCK_EX)) {
        file_put_contents($queueFile, json_encode($keptTasks, JSON_PRETTY_PRINT));
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    
    echo "\nCleanup completed:\n";
    echo "  Tasks removed: $deletedTasks\n";
    echo "  Files removed: $deletedFiles\n";
    echo "  Tasks remaining: " . count($keptTasks) . "\n";
} elseif ($options['dry-run']) {
    echo "\n[DRY RUN] Summary:\n";
    echo "  Tasks that would be removed: $deletedTasks\n";
    echo "  Files that would be removed: $deletedFiles\n";
    echo "  Tasks that would remain: " . count($keptTasks) . "\n";
    echo "\nRun without --dry-run to actually delete.\n";
} else {
    echo "No tasks to clean up.\n";
}

// Также очищаем старые файлы в outputs, которых нет в очереди (orphaned files)
$orphanedFiles = [];
$queueFileIds = [];
foreach ($queue as $task) {
    if (isset($task['output_file']) && is_file($task['output_file'])) {
        $queueFileIds[] = basename($task['output_file']);
    }
}

if (is_dir($outputsDir)) {
    $files = scandir($outputsDir);
    foreach ($files as $file) {
        if ($file === '.' || $file === '..') {
            continue;
        }
        
        $filePath = $outputsDir . '/' . $file;
        
        // БЕЗОПАСНОСТЬ: Дополнительная проверка пути
        $realFile = realpath($filePath);
        if ($realFile === false) {
            continue; // Пропускаем несуществующие файлы
        }
        
        // Убеждаемся что файл находится ВНУТРИ outputs директории
        $realOutputsDir = realpath($outputsDir);
        if ($realOutputsDir === false || strpos($realFile, $realOutputsDir) !== 0) {
            continue; // Пропускаем файлы вне outputs
        }
        
        if (is_file($filePath) && !in_array($file, $queueFileIds, true)) {
            // Файл не связан ни с одной задачей в очереди
            $fileAge = $currentTime - filemtime($filePath);
            // Удаляем файлы старше 1 часа
            if ($fileAge >= 3600) {
                $orphanedFiles[] = $filePath;
            }
        }
    }
}

if (count($orphanedFiles) > 0) {
    echo "\nFound " . count($orphanedFiles) . " orphaned file(s) in outputs directory:\n";
    foreach ($orphanedFiles as $orphanedFile) {
        if ($options['dry-run']) {
            echo "[DRY RUN] Would delete orphaned file: $orphanedFile\n";
        } else {
            if (@unlink($orphanedFile)) {
                echo "Deleted orphaned file: $orphanedFile\n";
                $deletedFiles++;
            } else {
                echo "Failed to delete orphaned file: $orphanedFile\n";
            }
        }
    }
}

