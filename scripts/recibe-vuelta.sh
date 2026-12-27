#!/bin/bash
# En el principal: recibe del respaldo lo que se hizo mientras atendía y lo pone. La llama su llave, con la palabra `vuelta` (docs/relevo.md).
#   recibe-vuelta.sh                       contesta «listo» si podría recibirlo ahora
#   recibe-vuelta.sh <sha256> < copia      la recibe entera, para la app, la restaura y arranca la app otra vez
# Lo que había se guarda antes en un archivo «antes-de-restaurar». Falle lo que falle, la app arranca: si la copia no entra, con lo que tenía.
set -euo pipefail
APP=${APP:-/srv/electsun/app} USUARIO=${USUARIO:-electsun} NODO=${NODO:-/usr/local/bin/node} SERVICIO=${SERVICIO:-electsun-api}
SITIO=${SITIO:-/var/tmp/electsun-vuelta}
# La app puede ser un servicio del equipo o del usuario que la corre, como en docs/arranque.md.
esta() { [ "$("$@" show -p LoadState --value "$SERVICIO" 2>/dev/null)" = loaded ]; }
if esta systemctl; then servicio() { systemctl "$1" "$SERVICIO"; }
elif esta systemctl --user -M "$USUARIO@"; then servicio() { systemctl --user -M "$USUARIO@" "$1" "$SERVICIO"; }
else echo "no encuentro el servicio $SERVICIO" >&2; exit 1; fi

if [ "${1:-}" = pon ]; then
  trap 'servicio start; rm -rf "$SITIO"' EXIT
  servicio stop
  cd "$APP"
  runuser -u "$USUARIO" -- "$NODO" --env-file=.env scripts/copia.ts restaurar "$SITIO/copia.tar.gz" --encima --con-sesiones
  exit
fi

systemctl -q is-active electsun-vuelta && { echo 'ya hay otra en marcha' >&2; exit 1; }
[ -f "$APP/scripts/copia.ts" ]
[ $# = 0 ] && { echo listo; exit; }
[[ $1 =~ ^[0-9a-f]{64}$ ]] || { echo 'no' >&2; exit 2; }
rm -rf "$SITIO"; install -d -m 0700 -o "$USUARIO" "$SITIO"
# Entera antes de parar nada: si la conexión se corta a la mitad, aquí no ha pasado nada.
head -c 8G | runuser -u "$USUARIO" -- tee "$SITIO/copia.tar.gz" | sha256sum | grep -q "^$1 " || { rm -rf "$SITIO"; echo 'no llegó entera' >&2; exit 1; }
# Aparte: aunque la conexión se corte ahora, termina y la app arranca.
exec systemd-run --quiet --wait --collect --unit=electsun-vuelta --setenv=APP="$APP" --setenv=USUARIO="$USUARIO" --setenv=NODO="$NODO" --setenv=SERVICIO="$SERVICIO" --setenv=SITIO="$SITIO" "$(readlink -f "$0")" pon
