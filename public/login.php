<?php
require __DIR__ . '/../vendor/autoload.php';
require __DIR__ . '/auth.php';
use Dotenv\Dotenv;

Dotenv::createImmutable(dirname(__DIR__))->load();

$url = parse_url($_ENV['DATABASE_URL']);
if ($url === false || !isset($url['scheme'], $url['host'], $url['path'])) {
    fwrite(STDERR, "Invalid DATABASE_URL\n");
    exit(1);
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
    fwrite(STDERR, "DB Connection failed: " . $e->getMessage() . "\n");
    exit(1);
}

session_start();
$error = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $username = trim($_POST['username']);
    $password = trim($_POST['password']);

    try {
        $stmt = $pdo->prepare('
            SELECT id, username
            FROM admins
            WHERE username = :username
            AND password_hash = crypt(:plainPwd, password_hash)
        ');
        
        $stmt->execute([
            ':username' => $username,
            ':plainPwd' => $password
        ]);
        
        $admin = $stmt->fetch();
        
        if ($admin) {
            setAdminSession();
            $_SESSION['admin_id'] = $admin['id'];
            $_SESSION['admin_username'] = $admin['username'];
            header('Location: admin.php');
            exit;
        } else {
            $error = "Неверное имя пользователя или пароль";
        }
    } catch (PDOException $e) {
        error_log("Login error: " . $e->getMessage());
        $error = "Произошла ошибка при входе. Пожалуйста, попробуйте позже.";
    }
}
?>
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Login</title>
  <link rel="stylesheet" href="styles.css">
  <style>
    .login-container {
      max-width: 400px;
      margin: 50px auto;
      background: #fff;
      padding: 20px;
      border: 1px solid #ddd;
      color: #333;
    }
    .login-container h1 {
      text-align: center;
    }
    .login-container form div {
      margin-bottom: 15px;
    }
    .login-container label {
      display: block;
      margin-bottom: 5px;
    }
    .login-container input {
      width: 100%;
      padding: 8px;
      box-sizing: border-box;
    }
    .login-container button {
      width: 100%;
      padding: 10px;
      background: #4F5900;
      color: #fff;
      border: none;
      cursor: pointer;
      font-size: 16px;
    }
    .error {
      color: red;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="login-container">
    <h1>Login</h1>
    <?php if ($error): ?>
      <p class="error"><?php echo htmlspecialchars($error); ?></p>
    <?php endif; ?>
    <form method="post" action="">
      <div>
        <label for="username">Имя пользователя:</label>
        <input type="text" name="username" id="username" required>
      </div>
      <div>
        <label for="password">Пароль:</label>
        <input type="password" name="password" id="password" required>
      </div>
      <button type="submit">Login</button>
    </form>
  </div>
</body>
</html>
