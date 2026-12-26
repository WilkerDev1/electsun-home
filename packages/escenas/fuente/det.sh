#!/bin/bash
# Vista previa del recorte de equipos y de los recorridos: det.sh <escena> <salida.png> [escala] [muestras] [variante] [recorte]
D=${TMPDIR:-/tmp}/escenas-det/$1; rm -rf "$D"
until ! pgrep -f "blender -b" >/dev/null; do sleep 2; done
timeout 600 ~/render/opt/blender/blender -b -noaudio -P "$(dirname "$0")/render.py" -- "$1" --escala ${3:-150} --muestras ${4:-24} --umbral .05 --capas sol1,sol2,cielo,interior,exterior,noche --variante ${5:-hibrido} --recorte ${6:-equipos} --salida "$D" --datos 2>&1 | grep -E "CONSTR|Error|Trace|line |rror:"
python3 "$(dirname "$0")/lamina.py" "$D/$1/${5:-hibrido}" "$2" 9.5,21 2 0 marco
