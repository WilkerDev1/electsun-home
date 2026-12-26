#!/bin/bash
# Atiende la cola de renders en Colab, de uno en uno. La arranca nube.sh.
exec 8>/content/cola.turno; flock -n 8 || exit 0
until grep -q INSTALADO /content/instalar.log 2>/dev/null; do sleep 2; done
while [ -s /content/cola ]; do
  l=$(head -1 /content/cola); sed -i 1d /content/cola; echo "$l" > /content/ahora
  ESCENAS_RECURSOS=/content/recursos /content/blender/blender -b -noaudio -P /content/fuente/render.py -- $l --salida /content/exr >> /content/render.log 2>&1 8>&-
done
rm -f /content/ahora
