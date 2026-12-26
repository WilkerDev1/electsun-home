#!/bin/sh
# Arranca o para el servidor del prototipo en segundo plano, con tope de memoria.
cd "$(dirname "$0")/.." || exit 1
systemctl --user stop electsun-proto 2>/dev/null; systemctl --user reset-failed electsun-proto 2>/dev/null
[ "$1" = parar ] && exit 0
exec systemd-run --user --unit=electsun-proto -q -p MemoryMax=700M --working-directory="$PWD" "$(command -v node)" node_modules/vite/bin/vite.js --host 127.0.0.1 --port 8140
