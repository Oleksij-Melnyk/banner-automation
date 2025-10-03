<?php
declare(strict_types=1);

require __DIR__ . '/../vendor/autoload.php';
use Dotenv\Dotenv;

Dotenv::createImmutable(dirname(__DIR__))->load();

function escapeFilterPath(string $path): string {
    $p = str_replace('\\', '/', $path);
    $p = preg_replace('#^([A-Za-z]):/#', '$1\\:/' , $p);
    $p = str_replace("'", "\\'", $p);
    return $p;
}

function ensurePathUnder(string $candidate, string $baseDir): string {
    $realBase = realpath($baseDir) ?: $baseDir;
    $realCand = realpath($candidate);
    if ($realCand === false || strpos($realCand, $realBase) !== 0) {
        throw new Exception('Invalid path');
    }
    return $realCand;
}

function resolveBinary(array $candidates, string $name): string {
    foreach ($candidates as $bin) {
        if ($bin === '') { continue; }
        $testCmd = sprintf('"%s" -version 2>&1', $bin);
        $out = [];
        $code = 0;
        @exec($testCmd, $out, $code);
        if ($code === 0) {
            error_log("[process_video] using $name bin: " . $bin);
            return $bin;
        } else {
            error_log("[process_video] candidate $name failed: $bin, code=$code, out=" . implode("\n", $out));
        }
    }
    return $candidates[0] ?? $name;
}

try {
    @set_time_limit(0);

    $videoPath = $_POST['video_path'] ?? '';
    $promoText = $_POST['promo_text'] ?? '';
    $textSize = (int)($_POST['text_size'] ?? 45);
    $skewAngle = (float)($_POST['skew_angle'] ?? 0);
    $textAlignment = $_POST['text_alignment'] ?? 'center';
    $textColor = $_POST['text_color'] ?? '#000000';
    $positionX = (int)($_POST['position_x'] ?? 0);
    $positionY = (int)($_POST['position_y'] ?? 0);
    $promoStart = (float)($_POST['promo_start'] ?? 0);
    $promoEnd = (float)($_POST['promo_end'] ?? 0);

    if ($videoPath === '' || $promoText === '') {
        throw new Exception('Missing required parameters');
    }

    error_log('[process_video] incoming video_path=' . $videoPath);

    $ext = strtolower(pathinfo(parse_url($videoPath, PHP_URL_PATH) ?? '', PATHINFO_EXTENSION));
    $isImageExt = in_array($ext, ['jpg', 'jpeg', 'png', 'gif', 'webp'], true);
    if ($isImageExt) {
        $baseName = pathinfo(parse_url($videoPath, PHP_URL_PATH) ?? '', PATHINFO_FILENAME);
        if ($baseName) {
            $maybeVideo = '/uploads/videos/' . $baseName . '.mp4';
            error_log('[process_video] mapped image -> video: ' . $maybeVideo);
            $videoPath = $maybeVideo;
        }
    }

    $uploadsDir = __DIR__ . '/uploads/videos';
    $fullVideoPath = __DIR__ . $videoPath;
    $fullVideoPath = ensurePathUnder($fullVideoPath, $uploadsDir);
    error_log('[process_video] resolved full path=' . $fullVideoPath);
    if (!is_file($fullVideoPath)) {
        throw new Exception('Video file not found');
    }

    $videoExt = strtolower(pathinfo($fullVideoPath, PATHINFO_EXTENSION));
    $allowedVideoExtensions = ['mp4', 'avi', 'mov', 'wmv', 'flv', 'webm'];
    if (!in_array($videoExt, $allowedVideoExtensions, true)) {
        throw new Exception('Invalid video file type');
    }

    // Определяем пути к FFmpeg в зависимости от ОС
    if (PHP_OS_FAMILY === 'Windows') {
        $localAppData = getenv('LOCALAPPDATA') ?: 'C:\Users\\' . getenv('USERNAME') . '\AppData\Local';
        $wingetFfmpeg = $localAppData . '\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-7.1.1-full_build\bin\ffmpeg.exe';
        $wingetFfprobe = $localAppData . '\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-7.1.1-full_build\bin\ffprobe.exe';
        
        $ffmpegPath = resolveBinary([
            'ffmpeg',
            is_file($wingetFfmpeg) ? $wingetFfmpeg : '',
            $_ENV['FFMPEG_PATH'] ?? '',
        ], 'ffmpeg');

        $ffprobePath = resolveBinary([
            'ffprobe',
            is_file($wingetFfprobe) ? $wingetFfprobe : '',
            $_ENV['FFPROBE_PATH'] ?? '',
        ], 'ffprobe');
    } else {
        // Linux/Unix - используем стандартные пути
        $ffmpegPath = resolveBinary([
            'ffmpeg',
            '/usr/bin/ffmpeg',
            '/usr/local/bin/ffmpeg',
            $_ENV['FFMPEG_PATH'] ?? '',
        ], 'ffmpeg');

        $ffprobePath = resolveBinary([
            'ffprobe',
            '/usr/bin/ffprobe',
            '/usr/local/bin/ffprobe',
            $_ENV['FFPROBE_PATH'] ?? '',
        ], 'ffprobe');
    }

    // Определяем базовые размеры в зависимости от размера видео
    $baseW = 1000;
    $baseH = 1000;
    
    // Получаем размер видео
    $probeCmd = sprintf('"%s" -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "%s" 2>&1', $ffprobePath, $fullVideoPath);
    $probeCmd = str_replace('\"', '"', $probeCmd);
    error_log('[process_video] ffprobe: ' . $probeCmd);
    $probeOut = [];
    $probeCode = 0;
    @exec($probeCmd, $probeOut, $probeCode);
    if ($probeCode === 0 && !empty($probeOut)) {
        $dims = trim($probeOut[0]);
        if (preg_match('/^(\d+)x(\d+)$/', $dims, $m)) {
            $videoW = (int)$m[1];
            $videoH = (int)$m[2];
        } else {
            error_log('[process_video] ffprobe dims parse failed: ' . $dims);
            $videoW = 1000;
            $videoH = 1000;
        }
    } else {
        error_log('[process_video] ffprobe failed, code=' . $probeCode . ', out=' . implode("\n", $probeOut));
        $videoW = 1000;
        $videoH = 1000;
    }

    // Определяем базовые размеры в зависимости от пропорций видео
    $aspectRatio = $videoW / $videoH;
    if ($aspectRatio > 1.5) {
        // Широкое видео (16:9 или подобное) - используем 1000x1000
        $baseW = 1000;
        $baseH = 1000;
        $scaleX = $videoW / $baseW;
        $scaleY = $videoH / $baseH;
        $scaleF = min($scaleX, $scaleY);
        $centerX = $positionX * $scaleX;
        $centerY = $positionY * $scaleY;
    } elseif ($aspectRatio < 0.7) {
        // Высокое видео (9:16) - используем правильное масштабирование с 1080x1920
        // Координаты в базе хранятся в системе 1080x1920, масштабируем на реальный размер видео
        $scaleX = $videoW / 1080; // масштаб по X с 1080 на реальную ширину видео
        $scaleY = $videoH / 1920; // масштаб по Y с 1920 на реальную высоту видео
        $scaleF = min($scaleX, $scaleY);
        $centerX = $positionX * $scaleX;
        $centerY = $positionY * $scaleY;
    } else {
        // Квадратное видео (1:1) - используем 1000x1000
        $baseW = 1000;
        $baseH = 1000;
        $scaleX = $videoW / $baseW;
        $scaleY = $videoH / $baseH;
        $scaleF = min($scaleX, $scaleY);
        $centerX = $positionX * $scaleX;
        $centerY = $positionY * $scaleY;
    }

    $fontSize = max(10, (int)round($textSize * $scaleF));

    $hex = ltrim((string)$textColor, '#');
    if (!preg_match('/^[0-9A-Fa-f]{6}$/', $hex)) { $hex = '000000'; }
    $fontColor = '0x' . $hex;

    // Try to use Inter 900 italic via fontfile; otherwise fallback to fontconfig family only
    $fontFile = $_ENV['DRAW_FONT_FILE'] ?? '';
    
    // If fontFile is relative path, make it absolute relative to project root
    if ($fontFile && !is_file($fontFile) && !preg_match('/^[A-Za-z]:/', $fontFile) && !preg_match('/^\//', $fontFile)) {
        $fontFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . $fontFile;
    }
    
    if ($fontFile === '' || !is_file($fontFile)) {
        $os = PHP_OS_FAMILY;
        if ($os === 'Windows') {
            $candidates = [
                dirname(__DIR__) . DIRECTORY_SEPARATOR . 'Inter-BlackItalic.ttf',
                'C:\\Windows\\Fonts\\Inter-BlackItalic.ttf',
                'C:\\Windows\\Fonts\\Inter-ExtraBoldItalic.ttf',
                'C:\\Windows\\Fonts\\Inter-Black.ttf',
                'C:\\Windows\\Fonts\\Inter-ExtraBold.ttf',
            ];
        } elseif ($os === 'Darwin') {
            $candidates = [
                '/Library/Fonts/Inter Black Italic.ttf',
                '/Library/Fonts/Inter ExtraBold Italic.ttf',
                '/Library/Fonts/Inter Black.ttf',
                '/Library/Fonts/Inter ExtraBold.ttf',
            ];
        } else {
            $candidates = [
                '/usr/share/fonts/truetype/inter/Inter-BlackItalic.ttf',
                '/usr/share/fonts/truetype/inter/Inter-ExtraBoldItalic.ttf',
                '/usr/share/fonts/truetype/inter/Inter-Black.ttf',
                '/usr/share/fonts/truetype/inter/Inter-ExtraBold.ttf',
            ];
        }
        foreach ($candidates as $cand) {
            if (is_file($cand)) { $fontFile = $cand; break; }
        }
    }

    // Only family name (no weight/slant to avoid unsupported options). Weight 900 will apply if fontfile is Inter Black.
    $fontNamePart = ":font='Inter'";
    $fontFilePart = '';
    if ($fontFile && is_file($fontFile)) {
        $fontFilePart = ":fontfile='" . escapeFilterPath($fontFile) . "'";
        error_log('[process_video] using fontfile=' . $fontFile);
    } else {
        error_log('[process_video] no Inter 900 fontfile found; using font family');
    }

    $tmpDir = sys_get_temp_dir();
    $textFile = tempnam($tmpDir, 'promo_txt_');
    if ($textFile === false) {
        throw new Exception('Failed to create temp text file');
    }
    file_put_contents($textFile, $promoText);
    $textFileEsc = escapeFilterPath($textFile);

    // Рассчитываем ширину области текста в зависимости от базового размера
    $baseBoxWidth = ($baseW === 225) ? 225 : 450; // Для 9x16 используем меньшую ширину
    $halfBoxW = (int)round($baseBoxWidth * $scaleX / 2);
    $cxStr = number_format($centerX, 2, '.', '');
    $cyStr = number_format($centerY, 2, '.', '');

    if ($textAlignment === 'left') {
        $xExpr = '(' . $cxStr . ') - ' . $halfBoxW;
    } elseif ($textAlignment === 'right') {
        $xExpr = '(' . $cxStr . ') + ' . $halfBoxW . ' - text_w';
    } else {
        $xExpr = '(' . $cxStr . ') - (text_w/2)';
    }
    $yExpr = '(' . $cyStr . ') - (text_h/2)';

    // Добавляем условие для временного отображения текста
    $timeCondition = '';
    if ($promoStart > 0 || $promoEnd > 0) {
        // Если установлены временные рамки, добавляем enable условие
        if ($promoStart > 0 && $promoEnd > 0) {
            $timeCondition = ":enable='between(t," . $promoStart . "," . $promoEnd . ")'";
        } elseif ($promoStart > 0) {
            $timeCondition = ":enable='gte(t," . $promoStart . ")'";
        } elseif ($promoEnd > 0) {
            $timeCondition = ":enable='lte(t," . $promoEnd . ")'";
        }
    }
    
    $filter = "drawtext=textfile='" . $textFileEsc . "':fontsize=" . $fontSize . ":fontcolor=" . $fontColor . $fontNamePart . $fontFilePart . ":x=" . $xExpr . ":y=" . $yExpr . ":reload=0" . $timeCondition;

    $cmd = sprintf('"%s" -y -i "%s" -vf "%s,format=yuv420p" -c:a copy -movflags +faststart "%s" 2>&1',
        $ffmpegPath,
        $fullVideoPath,
        $filter,
        $outFileMp4 = tempnam($tmpDir, 'promo_vid_') . '.mp4'
    );
    $cmd = str_replace('\"', '"', $cmd);
    error_log('[process_video] ffmpeg: ' . $cmd);
    $output = [];
    $ret = 0;
    @exec($cmd, $output, $ret);

    @unlink($textFile);

    if ($ret !== 0 || !is_file($outFileMp4)) {
        error_log('[process_video] ffmpeg failed, code=' . $ret . ', out=' . implode("\n", $output));
        if (isset($outFileMp4) && is_file($outFileMp4)) { @unlink($outFileMp4); }
        throw new Exception('FFmpeg processing failed');
    }

    $downloadName = 'processed_video.mp4';
    header('Content-Type: video/mp4');
    header('Content-Disposition: attachment; filename="' . $downloadName . '"');
    header('Content-Length: ' . filesize($outFileMp4));
    header('Cache-Control: no-cache, must-revalidate');
    header('Expires: 0');

    if (function_exists('ob_get_level')) {
        while (ob_get_level() > 0) { ob_end_clean(); }
    }
    readfile($outFileMp4);
    @unlink($outFileMp4);
    exit;

} catch (Exception $e) {
    header('Content-Type: application/json; charset=UTF-8', true, 500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
?> 