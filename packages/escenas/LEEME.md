# Escenas 3D

Cada edificio se entrega en `salida/<id>/` como capas de luz que la aplicación suma según la hora. No se carga ninguna malla.

- `escena.json`: capas y su escala, curva de pesos por momento del día, variantes, anclajes y recorridos de energía.
- `<capa>.webp`: `lineal = (pixel/255)² × escala`, premultiplicado por `alfa.webp`. Siete soles, tres cielos, interior y exterior.
- `<variante>-<capa>.webp`: recorte que se pega sobre la base en `recorte` = [x, y, ancho, alto] píxeles. La base es el híbrido.
- `profundidad.webp`: 1 cerca, 0 lejos, para una paralaje de no más del 1 % del ancho.
- `respaldo-dia.webp`, `respaldo-noche.webp`: compuestas con fondo transparente, para el selector y sin WebGL.

Para encuadrar, `escena.json` trae cuatro medidas en fracción de la imagen, con el origen arriba a la izquierda:

- `caja` = [x0, y0, x1, y1] del edificio, sin jardín ni palmas. El ancho en pantalla se calcula con ella.
- `alero`: altura de lo más alto del techo. El sol y la luna no bajan de ahí. `techo` es la silueta entera, por si hace falta por tramos.
- `equipos` = [x0, y0, x1, y1] de la pared de equipos: adonde acercar la vista al tocar una cifra.

`detalle` es esa zona a 2,5 veces la resolución, con las mismas capas y escalas. **Se carga aparte**, solo al acercar. `recorte` es su sitio
en píxeles de la base; las variantes se pegan sobre él en su propio `recorte`, en píxeles del detalle. Funde el borde (5 %) con la base.

El momento del día `d` va de 0 (salida del sol) a 1 (puesta). Así vale para cualquier fecha: la aplicación pone las horas reales.
Como máximo hay siete capas activas a la vez. La cuenta de referencia está en `prueba/escena.js` y, en Python, en `fuente/revelado.py`.
Los anclajes y los recorridos están en fracción de la imagen, con el origen arriba a la izquierda; los tramos con `oculto` pasan por
detrás de algo o bajo tierra y no se pintan; `prof` ordena de lejos (mayor) a cerca.

Probar: `python3 -m http.server -d packages/escenas 8123 --bind 127.0.0.1` y abrir `/prueba/?e=casa` (`&cerca=1` acerca a los equipos, `&flujo=1` enseña los cables).

Rehacer una escena, desde `fuente/`: `python3 recursos.py`, `./pre.sh casa salida.png 9,18,21` para ver, `./det.sh casa salida.png` para la zona de equipos
con sus cables, `./nube.sh abrir T4`, `./finales.sh casa` y `./vigila.sh` (baja y cierra sola la sesión) para los finales, y
`python3 empaquetar.py casa`. Si solo cambia la opacidad, `./mascaras.sh casa` la rehace
aquí, sin Colab. Láminas: `lamina.py` (una escena) y `sexteto.py` (las seis). Calidades distintas de las normales:
casa `--calidad 85 --calidad-detalle 67`, finca `--calidad 83`, comercio `--calidad-detalle 69`, fábrica `--calidad-detalle 72`.

**Recorridos en SVG:** pásalos a píxeles (`viewBox="0 0 1500 1250"`). Con `viewBox="0 0 1 1"` Chromium deja trazos sueltos al animarlos.
