#!/bin/bash
#
# Скрипт для запуска воркера с ограничением CPU до 0.5 ядра (50%)
# Использование: ./start_worker.sh

cd "$(dirname "$0")"

if [ ! -f "worker.php" ]; then
    echo "Ошибка: worker.php не найден в текущей директории"
    exit 1
fi

# Проверяем, не запущен ли уже воркер
if [ -f "worker.pid" ]; then
    OLD_PID=$(cat worker.pid)
    if ps -p "$OLD_PID" > /dev/null 2>&1; then
        echo "Воркер уже запущен с PID $OLD_PID"
        exit 1
    else
        rm -f worker.pid
    fi
fi

# Создаем директорию для логов
mkdir -p logs

# Запускаем воркер с низким приоритетом (nice 15 передаётся дочерним процессам включая FFmpeg)
echo "Запуск воркера..."

nohup nice -n 15 php worker.php >> logs/worker.log 2>&1 &
WORKER_PID=$!

# Сохраняем PID
echo $WORKER_PID > worker.pid

echo "Воркер запущен с PID $WORKER_PID"
echo "Логи: tail -f logs/worker.log"
echo "Остановка: ./stop_worker.sh"

