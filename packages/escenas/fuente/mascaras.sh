#!/bin/bash
# Rehace en esta máquina solo las máscaras de opacidad (la luz no cambia). mascaras.sh <escena...>
cd "$(dirname "$0")"; X=$HOME/Proyectos/electsun-home-material/3d/edificios/exr; V=$X/../mascaras-viejas; mkdir -p "$V"
uno() { [ -f "$X/$1/$2/mascara.exr" ] || return 0; mv "$X/$1/$2/mascara.exr" "$V/$1-$2.exr"
  until ! pgrep -f "blender -b" >/dev/null; do sleep 1; done
  ~/render/opt/blender/blender -b -noaudio -P render.py -- "$1" --capas "" --salida "$X" --carpeta "$2" "${@:3}" 2>&1 | grep -E "Error|Trace|CAPA" | grep -v CUEW | sed "s/^/$1 $2: /"; }
for e in "$@"; do
  uno $e hibrido
  uno $e detalle-hibrido --escala 250 --recorte equipos
  for v in inyeccion aislado; do uno $e $v --variante $v --recorte auto; uno $e detalle-$v --variante $v --escala 250 --recorte auto; done
done
