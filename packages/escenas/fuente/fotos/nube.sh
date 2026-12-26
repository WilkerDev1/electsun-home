#!/bin/bash
# Fotos en Google Colab. La sesión gasta aunque esté parada: `guardia` la cierra sola si pasa demasiado tiempo.
#   nube.sh abrir [T4|L4] | subir | probar <salida.png> <argumentos de foto.py> | lanzar <argumentos> | estado | bajar | cerrar
set -euo pipefail
cd "$(dirname "$0")"
C=${COLAB:-$HOME/.local/bin/colab}; S=${SESION:-equipos}; EXR=${EXR:-$HOME/Proyectos/electsun-home-material/3d/equipos/exr}
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
rem() { python3 -c 'import sys; print("import subprocess\nr=subprocess.run(%r,shell=True,capture_output=True,text=True)\nprint((r.stdout+r.stderr)[-7000:])" % sys.argv[1])' "$1" > "$T/o.py"; "$C" exec -s "$S" -f "$T/o.py" --timeout "${2:-90}"; }
fondo() { python3 -c 'import sys; print("import subprocess\n_=subprocess.Popen(%r,shell=True,start_new_session=True)" % sys.argv[1])' "$1" > "$T/f.py"; "$C" exec -s "$S" -f "$T/f.py"; }
insiste() { for i in 1 2 3 4; do "$@" >/dev/null 2>&1 && return 0; sleep $((i*2)); done; return 1; }
B="/content/blender/blender -b -noaudio -P /content/fuente/fotos/foto.py --"
case ${1:-} in
  abrir)
    "$C" new -s "$S" --gpu "${2:-T4}"; "$0" subir
    V=5.2.6; U=https://download.blender.org/release/Blender5.2
    fondo "cd /content && (curl -sfLO $U/blender-$V-linux-x64.tar.xz && curl -sf $U/blender-$V.sha256 | grep linux-x64.tar.xz | sha256sum -c - && tar -xJf blender-$V-linux-x64.tar.xz && mv blender-$V-linux-x64 blender && apt-get install -yqq libxkbcommon0 libsm6 libxi6 libxxf86vm1 libxfixes3 libegl1 >/dev/null 2>&1; pip install -q OpenEXR >/dev/null 2>&1; blender/blender --version | head -1; echo INSTALADO) > instalar.log 2>&1";;
  subir)
    tar czf "$T/f.tgz" --exclude __pycache__ -C ../.. fuente/kit.py fuente/equipos.py fuente/emblema.json fuente/fotos
    insiste "$C" upload -s "$S" "$T/f.tgz" /content/f.tgz; rem 'cd /content && tar xzf f.tgz && echo subido';;
  probar)      # render rápido y lámina de vuelta; si se corta la espera, `recoger <salida.png>` la trae después
    sal=$2; shift 2; "$0" subir
    fondo "cd /content; until grep -q INSTALADO instalar.log; do sleep 1; done; rm -rf prueba prueba.jpg; ($B $* --salida /content/prueba --rehacer 2>&1; python3 fuente/fotos/mira.py prueba prueba.tmp.jpg 2>&1; mv prueba.tmp.jpg prueba.jpg; echo HECHO) > prueba.log 2>&1"
    "$0" recoger "$sal";;
  recoger)
    rem "for i in \$(seq 80); do grep -q HECHO /content/prueba.log && break; sleep 1; done; grep -E 'CONSTR|Error|Trace|File|line |HECHO' /content/prueba.log | grep -vE 'CUEW|HIPEW|OptiX|Saved'" 100
    insiste "$C" download -s "$S" /content/prueba.jpg "$2";;
  lanzar) shift; rem "echo '$*' | sed '/^\$/d' >> /content/cola; cat -n /content/cola"
    fondo "exec 8>/content/turno; flock -n 8 || exit 0; while [ -s /content/cola ]; do l=\$(head -1 /content/cola); sed -i 1d /content/cola; echo \"\$l\" > /content/ahora; $B \$l --salida /content/exr >> /content/render.log 2>&1 8>&-; done; rm -f /content/ahora";;
  estado) rem 'echo "ahora: $(cat /content/ahora 2>/dev/null) · cola $(wc -l < /content/cola)"; grep -c PASADA /content/render.log; grep -E "Error|Traceback" /content/render.log | grep -v CUEW | tail -5; grep PASADA /content/render.log | tail -2';;
  bajar)
    mkdir -p "$EXR"; (cd "$EXR"; find . -name '*.exr' -size +0 -printf '%P %s\n' | sort) > "$T/tengo"; insiste "$C" upload -s "$S" "$T/tengo" /content/tengo.txt      # compara nombre y tamaño: lo rehecho también baja
    rem "cd /content/exr && find . -name '*.exr' ! -name '*.tmp.exr' -printf '%P %s\\n' | sort | comm -23 - /content/tengo.txt | cut -d' ' -f1 > /content/lista.txt; find . -name '*.json' -printf '%P\\n' >> /content/lista.txt; tar cf /content/exr.tar -T /content/lista.txt; rm -f /content/parte.*; split -b 30m -d -a 3 /content/exr.tar /content/parte.; ls /content/parte.*" | grep -o 'parte\.[0-9]*' > "$T/partes"
    for p in $(cat "$T/partes"); do insiste "$C" download -s "$S" "/content/$p" "$T/$p"; done
    cat "$T"/parte.* | tar xf - -C "$EXR"; find "$EXR" -name '*.exr' | wc -l;;
  cerrar) "$C" stop -s "$S"; "$C" sessions; "$C" usage;;
  guardia) sleep "${2:-7200}"; "$C" sessions | grep -q "$S" && { echo "GUARDIA: cierro por tiempo"; "$0" bajar || true; "$0" cerrar; };;
  *) sed -n 2,4p "$0";;
esac
