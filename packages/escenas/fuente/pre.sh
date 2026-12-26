#!/bin/bash
# Vista previa rápida en esta máquina: pre.sh <escena> <salida.png> <horas> [escala] [muestras] [capas] [columnas]
D=${TMPDIR:-/tmp}/escenas-pre/$1; rm -rf "$D"
until ! pgrep -f "blender -b" >/dev/null; do sleep 2; done
timeout 600 ~/render/opt/blender/blender -b -noaudio -P "$(dirname "$0")/render.py" -- "$1" --escala ${4:-45} --muestras ${5:-20} --umbral .06 --capas ${6:-todas} --salida "$D" --datos 2>&1 | grep -E "CONSTR|Error|Trace|line |rror:"
python3 "$(dirname "$0")/lamina.py" "$D/$1/hibrido" "$2" "$3" ${7:-3}
