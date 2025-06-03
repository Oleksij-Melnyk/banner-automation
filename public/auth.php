<?php
session_start();

// Проверяем наличие cookie с сессией
if (!isset($_SESSION['admin']) && isset($_COOKIE['admin_session'])) {
    $_SESSION['admin'] = true;
}

function requireAdmin() {
    if (!isset($_SESSION['admin']) || !$_SESSION['admin']) {
        header('Location: login.php');
        exit;
    }
}

function isAdmin() {
    return isset($_SESSION['admin']) && $_SESSION['admin'];
}

// Функция для установки cookie при успешной авторизации
function setAdminSession() {
    $_SESSION['admin'] = true;
    // Устанавливаем cookie на 30 дней
    setcookie('admin_session', '1', time() + (86400 * 30), '/', '', true, true);
}

// Функция для выхода из админки
function clearAdminSession() {
    $_SESSION['admin'] = false;
    setcookie('admin_session', '', time() - 3600, '/', '', true, true);
} 