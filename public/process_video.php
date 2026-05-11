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

    // Координаты в базе данных уже сохранены относительно реального размера видео
    // Никакого масштабирования не нужно - используем координаты как есть
    $centerX = $positionX;
    $centerY = $positionY;
    
    // Применяем масштабирование шрифта в зависимости от длины текста
    $fontSize = max(10, (int)$textSize);
    
    // Если длина текста больше 6 символов, уменьшаем размер на 2 за каждый символ после 6-го
    $textLength = mb_strlen($promoText, 'UTF-8');
    if ($textLength > 6) {
        $fontSize = $fontSize - 2 * ($textLength - 6);
        $fontSize = max(10, $fontSize); // Минимальный размер 10px
    }

    // Отладочная информация
    error_log('[process_video] Using coordinates as-is: video=' . $videoW . 'x' . $videoH . ', center=' . $centerX . ',' . $centerY . ', original_pos=' . $positionX . ',' . $positionY);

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

    $cxStr = number_format($centerX, 2, '.', '');
    $cyStr = number_format($centerY, 2, '.', '');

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

    $logsDir = __DIR__ . '/logs';
    if (!is_dir($logsDir)) {
        @mkdir($logsDir, 0755, true);
    }
    $progressFile = $logsDir . '/ffmpeg_process_' . uniqid('', true) . '.progress';
    @unlink($progressFile);
    $progressEsc = str_replace('\\', '/', $progressFile);

    $skewEps = 0.01;
    $encOpts = '-c:v libx264 -preset veryfast -crf 23 -profile:v high -pix_fmt yuv420p -movflags +faststart -c:a copy';
    $outFileMp4 = tempnam($tmpDir, 'promo_vid_') . '.mp4';

    if (abs($skewAngle) < $skewEps) {
        $halfBoxW = 225;
        if ($textAlignment === 'left') {
            $xExpr = '(' . $cxStr . ') - ' . $halfBoxW;
        } elseif ($textAlignment === 'right') {
            $xExpr = '(' . $cxStr . ') + ' . $halfBoxW . ' - text_w';
        } else {
            $xExpr = '(' . $cxStr . ') - (text_w/2)';
        }
        $yExpr = '(' . $cyStr . ') - (text_h/2)';
        error_log('[process_video] xExpr for alignment ' . $textAlignment . ': ' . $xExpr);
        error_log('[process_video] Text alignment: ' . $textAlignment . ', halfBoxW: ' . $halfBoxW . ' (fixed width like in admin)');

        $vf = "drawtext=textfile='" . $textFileEsc . "':fontsize=" . $fontSize . ":fontcolor=" . $fontColor . $fontNamePart . $fontFilePart . ":x=" . $xExpr . ":y=" . $yExpr . ":reload=0" . $timeCondition . ",format=yuv420p";
        error_log('[process_video] Final vf: ' . $vf);

        $cmd = sprintf(
            '"%s" -y -progress "%s" -nostats -i "%s" -vf "%s" -map 0:v -map 0:a? %s "%s" 2>&1',
            $ffmpegPath,
            $progressEsc,
            $fullVideoPath,
            $vf,
            $encOpts,
            $outFileMp4
        );
    } else {
        $boxW = 450;
        $boxH = 120;
        if ($textAlignment === 'left') {
            $layerXExpr = '0';
        } elseif ($textAlignment === 'right') {
            $layerXExpr = $boxW . ' - text_w';
        } else {
            $layerXExpr = '(' . $boxW . ' - text_w)/2';
        }
        $layerYExpr = '(' . $boxH . ' - text_h)/2';
        error_log('[process_video] layer text x for alignment ' . $textAlignment . ': ' . $layerXExpr);
        error_log('[process_video] Text alignment: ' . $textAlignment . ', halfBoxW: ' . ((int)($boxW / 2)) . ' (fixed width like in admin)');

        $angleDeg = -$skewAngle;
        $angleRad = number_format($angleDeg * M_PI / 180, 8, '.', '');

        $drawtextFilter = "drawtext=textfile='" . $textFileEsc . "':fontsize=" . $fontSize . ":fontcolor=" . $fontColor . $fontNamePart . $fontFilePart . ":x=" . $layerXExpr . ":y=" . $layerYExpr . ":reload=0";

        // Generate transparent text PNG via PHP GD (guaranteed alpha support)
        $textImgFile = tempnam($tmpDir, 'promo_img_') . '.png';
        $textImgEsc = str_replace('\\', '/', $textImgFile);

        if (function_exists('imagecreatetruecolor') && $fontFile && is_file($fontFile)) {
            $gdR = hexdec(substr($hex, 0, 2));
            $gdG = hexdec(substr($hex, 2, 2));
            $gdB = hexdec(substr($hex, 4, 2));
            $gdSize = max(8, (int)round($fontSize * 0.75));

            // Use imagettftext angle directly — avoids imagerotate transparency bug
            $bbox = imagettfbbox($gdSize, -$angleDeg, $fontFile, $promoText);
            $xs = [$bbox[0], $bbox[2], $bbox[4], $bbox[6]];
            $ys = [$bbox[1], $bbox[3], $bbox[5], $bbox[7]];
            $bboxMinX = min($xs); $bboxMaxX = max($xs);
            $bboxMinY = min($ys); $bboxMaxY = max($ys);
            $canvasW = max(1, $bboxMaxX - $bboxMinX + 2);
            $canvasH = max(1, $bboxMaxY - $bboxMinY + 2);

            $canvas = imagecreatetruecolor($canvasW, $canvasH);
            imagealphablending($canvas, false);
            imagesavealpha($canvas, true);
            $transparent = imagecolorallocatealpha($canvas, 0, 0, 0, 127);
            imagefill($canvas, 0, 0, $transparent);
            imagealphablending($canvas, true);

            $fontColorGD = imagecolorallocate($canvas, $gdR, $gdG, $gdB);
            imagettftext($canvas, $gdSize, -$angleDeg, 1 - $bboxMinX, 1 - $bboxMinY, $fontColorGD, $fontFile, $promoText);

            imagesavealpha($canvas, true);
            imagepng($canvas, $textImgFile);
            imagedestroy($canvas);
            error_log('[process_video] generated text PNG via GD+imagettftext angle');
        } else {
            // ImageMagick fallback
            $gravityMap = ['left' => 'West', 'right' => 'East'];
            $gravity = $gravityMap[$textAlignment] ?? 'Center';
            $fillColor = '#' . $hex;
            $fontArg = ($fontFile && is_file($fontFile)) ? '-font ' . escapeshellarg($fontFile) : '';
            $cmdConvert = sprintf(
                'convert -size %dx%d xc:transparent %s -pointsize %d -fill %s -gravity %s -annotate 0 %s -background transparent -rotate %.4f %s 2>&1',
                $boxW, $boxH,
                $fontArg, $fontSize,
                escapeshellarg($fillColor),
                $gravity,
                escapeshellarg($promoText),
                $angleDeg,
                escapeshellarg($textImgFile)
            );
            error_log('[process_video] generating text PNG via ImageMagick: ' . $cmdConvert);
            $convOut = []; $convRet = 0;
            @exec($cmdConvert, $convOut, $convRet);
            if ($convRet !== 0 || !is_file($textImgFile)) {
                error_log('[process_video] ImageMagick failed: ' . implode("\n", $convOut));
                @unlink($textFile);
                throw new Exception('Neither PHP GD nor ImageMagick available. Run: sudo apt-get install php-gd');
            }
            error_log('[process_video] generated text PNG via ImageMagick');
        }

        $overlayX = '(' . $cxStr . ') - overlay_w/2';
        $overlayY = '(' . $cyStr . ') - overlay_h/2';

        $filterComplex = "[0:v][1:v]overlay=x=" . $overlayX . ":y=" . $overlayY . $timeCondition . "[vout]";
        error_log('[process_video] Final filter_complex: ' . $filterComplex);

        $cmd = sprintf(
            '"%s" -y -progress "%s" -nostats -i "%s" -i "%s" -filter_complex "%s" -map "[vout]" -map 0:a? %s "%s" 2>&1',
            $ffmpegPath,
            $progressEsc,
            $fullVideoPath,
            $textImgEsc,
            $filterComplex,
            $encOpts,
            $outFileMp4
        );
    }
    $cmd = str_replace('\"', '"', $cmd);
    error_log('[process_video] ffmpeg: ' . $cmd);
    $output = [];
    $ret = 0;
    @exec($cmd, $output, $ret);

    @unlink($textFile);
    if (isset($textImgFile)) { @unlink($textImgFile); }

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