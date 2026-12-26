#!/bin/bash
# Renders finales en Google Colab (CLI `colab`, ya autenticada). La sesión gasta unidades aunque esté parada: cerrar siempre.
#   nube.sh abrir [L4|T4]          abre la sesión, instala Blender, sube los guiones y baja allí los recursos CC0
#   nube.sh subir                  vuelve a subir los guiones
#   nube.sh lanzar <argumentos de render.py>   añade un render a la cola
#   nube.sh estado                 capas hechas, tiempos y errores
#   nube.sh bajar                  trae los EXR nuevos
#   nube.sh cerrar
set -euo pipefail
cd "$(dirname "$0")"
COLAB=${COLAB:-$HOME/.local/bin/colab}; S=${SESION:-edificios}
EXR=${EXR:-$HOME/Proyectos/electsun-home-material/3d/edificios/exr}
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
remoto() { python3 -c 'import sys; print("import subprocess\nr=subprocess.run(%r,shell=True,capture_output=True,text=True)\nprint((r.stdout+r.stderr)[-6000:])" % sys.argv[1])' "$1" > "$T/o.py"; "$COLAB" exec -s "$S" -f "$T/o.py" --timeout 90; }
fondo() { python3 -c 'import sys; print("import subprocess\n_=subprocess.Popen(%r,shell=True,start_new_session=True)" % sys.argv[1])' "$1" > "$T/f.py"; "$COLAB" exec -s "$S" -f "$T/f.py"; }
case ${1:-} in
  abrir)
    "$COLAB" new -s "$S" --gpu "${2:-L4}"
    "$0" subir
    R=${ESCENAS_RECURSOS:-$HOME/Proyectos/electsun-home-material/3d/edificios/recursos}      # árboles aligerados: no se pueden bajar de Poly Haven
    tar czf "$T/v.tgz" -C "$R" $(cd "$R"; ls vegetacion/{copa,arbolito}.blend vegetacion/tex/{copa,arbolito}_*)
    for i in 1 2 3 4; do "$COLAB" upload -s "$S" "$T/v.tgz" /content/v.tgz >/dev/null 2>&1 && break; sleep $((i*2)); done
    remoto 'mkdir -p /content/recursos && cd /content/recursos && tar xzf ../v.tgz && ls vegetacion vegetacion/tex | tr "\n" " "'
    V=5.2.6; U=https://download.blender.org/release/Blender5.2
    fondo "cd /content && (curl -sfLO $U/blender-$V-linux-x64.tar.xz && curl -sf $U/blender-$V.sha256 | grep linux-x64.tar.xz | sha256sum -c - && tar -xJf blender-$V-linux-x64.tar.xz && mv blender-$V-linux-x64 blender && apt-get install -yqq libxkbcommon0 libsm6 libxi6 libxxf86vm1 libxfixes3 libegl1 >/dev/null 2>&1; blender/blender --version | head -1; ESCENAS_RECURSOS=/content/recursos python3 fuente/recursos.py && echo INSTALADO) > instalar.log 2>&1; bash /content/fuente/cola.sh";;
  subir)
    tar czf "$T/f.tgz" --exclude __pycache__ -C .. fuente
    for i in 1 2 3 4; do "$COLAB" upload -s "$S" "$T/f.tgz" /content/f.tgz >/dev/null 2>&1 && break; sleep $((i*2)); done
    remoto 'cd /content && tar xzf f.tgz && ls fuente | tr "\n" " "';;
  lanzar) shift; remoto "echo '$*' | sed '/^\$/d' >> /content/cola; cat -n /content/cola"; fondo "bash /content/fuente/cola.sh";;
  estado) remoto 'tail -2 /content/instalar.log; echo "ahora: $(cat /content/ahora 2>/dev/null)"; echo "en cola: $(wc -l < /content/cola)"; nvidia-smi --query-gpu=name,utilization.gpu,memory.used --format=csv,noheader; grep -E "CONSTRUIDA|FIN|Error|Traceback" /content/render.log | grep -v CUEW | tail -40; grep -c CAPA /content/render.log; grep CAPA /content/render.log | tail -3';;
  bajar)
    mkdir -p "$EXR"; (cd "$EXR"; find . -name '*.exr' -o -name '*.json' | sort) > "$T/tengo"; echo ninguno >> "$T/tengo"
    "$COLAB" upload -s "$S" "$T/tengo" /content/tengo.txt >/dev/null
    remoto "cd /content/exr && find . \( -name '*.exr' -o -name '*.json' \) ! -name '*.tmp.exr' | grep -vxFf /content/tengo.txt > /content/lista.txt; tar cf /content/exr.tar -T /content/lista.txt; rm -f /content/parte.*; split -b 40m -d -a 3 /content/exr.tar /content/parte.; ls /content/parte.* 2>/dev/null" | grep -o 'parte\.[0-9]*' > "$T/partes" || true
    for p in $(cat "$T/partes"); do for i in 1 2 3 4; do "$COLAB" download -s "$S" "/content/$p" "$T/$p" >/dev/null 2>&1 && break; sleep $((i*2)); done; done
    cat "$T"/parte.* 2>/dev/null | tar xf - -C "$EXR" && find "$EXR" -name '*.exr' | wc -l;;
  cerrar) "$COLAB" stop -s "$S"; "$COLAB" sessions; "$COLAB" usage;;
  *) sed -n 2,8p "$0";;
esac
