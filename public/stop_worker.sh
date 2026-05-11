#!/bin/bash
#
# Скрипт для остановки воркера
# Использование: ./stop_worker.sh

cd "$(dirname "$0")"

if [ ! -f "worker.pid" ]; then
    echo "PID файл не найден. Попытка найти процесс по имени..."
    pkill -f "worker.php.*$(pwd)"
    if [ $? -eq 0 ]; then
        echo "Процесс остановлен"
    else
        echo "Процесс не найден"
    fi
    exit 0
fi

PID=$(cat worker.pid)

if ! ps -p "$PID" > /dev/null 2>&1; then
    echo "Процесс с PID $PID не найден"
    rm -f worker.pid
    exit 0
fi

echo "Остановка воркера (PID: $PID)..."
kill "$PID" 2>/dev/null

sleep 2

if ps -p "$PID" > /dev/null 2>&1; then
    echo "Принудительное завершение..."
    kill -9 "$PID" 2>/dev/null
fi

# Останавливаем дочерние процессы (taskset/php)
CHILD_PIDS=$(pgrep -P "$PID")
if [ -n "$CHILD_PIDS" ]; then
    echo "Остановка дочерних процессов: $CHILD_PIDS"
    kill $CHILD_PIDS 2>/dev/null
    sleep 1
    for CHILD in $CHILD_PIDS; do
        if ps -p "$CHILD" > /dev/null 2>&1; then
            kill -9 "$CHILD" 2>/dev/null
        fi
    done
fi

# Резервно убиваем процессы taskset/php, если они остались
pkill -f "taskset -c .* php worker.php" 2>/dev/null
pkill -f "php worker.php.*$(pwd)" 2>/dev/null

rm -f worker.pid
echo "Воркер остановлен"

