<?php
require __DIR__ . '/auth.php';
clearAdminSession();
header('Location: index.php');
exit;
?>
