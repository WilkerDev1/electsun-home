#!/bin/bash
# Espera a que Colab vacíe la cola, baja lo hecho cada ~8 min y, al terminar, cierra la sesión. Tope: 2,5 h, y entonces también cierra.
cd "$(dirname "$0")"; COLAB=${COLAB:-$HOME/.local/bin/colab}; S=${SESION:-edificios}; T=$(mktemp); fallos=0
echo 'import os;print("COLA",len(open("/content/cola").read().split("\n"))-1,"AHORA",os.path.exists("/content/ahora"),"ERR",open("/content/render.log").read().count("Traceback"))' > "$T"
for i in $(seq 1 300); do
  sleep 30
  r=$("$COLAB" exec -s "$S" -f "$T" --timeout 60 2>&1 | grep COLA) || { fallos=$((fallos+1)); [ $fallos -gt 8 ] && break; continue; }
  fallos=0
  [ "$r" = "$u" ] || { echo "$(date +%H:%M) $r"; u=$r; }
  [ "$r" = "${r/COLA 0 AHORA False/}" ] || break
  [ $((i % 16)) = 0 ] && ./nube.sh bajar
done
for k in 1 2 3; do ./nube.sh bajar && break; done
echo CERRANDO; ./nube.sh cerrar
