#!/bin/bash
# Pone en la cola de Colab todos los renders finales. finales.sh [escena...]
cd "$(dirname "$0")"
F="--muestras 512 --umbral .007"; D="--muestras 384 --umbral .010 --escala 250"
J=""
for e in "${@:-villa edificio comercio fabrica finca casa}"; do for q in $e; do
  if [ $q = casa ]; then      # la base aprobada no se repite: solo el costado derecho
    J+="casa $F --recorte .736,.3904,1,.864 --carpeta costado --datos"$'\n'
  else
    J+="$q $F --datos --suma suma_tarde=sol5+cielo+interior+exterior --suma suma_noche=noche+interior+exterior"$'\n'
    for v in inyeccion aislado; do J+="$q $F --variante $v --recorte auto"$'\n'; done
  fi
  J+="$q $D --recorte equipos --carpeta detalle-hibrido"$'\n'
  for v in inyeccion aislado; do J+="$q $D --variante $v --recorte auto --carpeta detalle-$v"$'\n'; done
done; done
./nube.sh lanzar "$J"
