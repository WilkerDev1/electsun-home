# Escenas 3D

Cada edificio se entrega en `salida/<id>/` como capas de luz que la aplicación suma según la hora. No se carga ninguna malla.

- `escena.json`: capas y su escala, curva de pesos por momento del día, variantes, anclajes y recorridos de energía.
- `<capa>.webp`: `lineal = (pixel/255)² × escala`, premultiplicado por `alfa.webp`. Siete soles, tres cielos, interior y exterior.
- `<variante>-<capa>.webp`: recorte que se pega sobre la base en `recorte` = [x, y, ancho, alto] píxeles. La base es el híbrido.
- `profundidad.webp`: 1 cerca, 0 lejos, para una paralaje de no más del 1 % del ancho.
- `respaldo-dia.webp`, `respaldo-noche.webp`: compuestas con fondo transparente, para el selector y sin WebGL.

El momento del día `d` va de 0 (salida del sol) a 1 (puesta). Así vale para cualquier fecha: la aplicación pone las horas reales.
Como máximo hay siete capas activas a la vez. La cuenta de referencia está en `prueba/escena.js` y, en Python, en `fuente/revelado.py`.
Los anclajes y los recorridos están en fracción de la imagen, con el origen arriba a la izquierda; los tramos con `oculto` pasan por
detrás de algo y `prof` ordena de lejos (mayor) a cerca.

Probar: `python3 -m http.server -d packages/escenas 8123 --bind 127.0.0.1` y abrir `/prueba/?e=casa`.

Rehacer una escena, desde `fuente/`: `python3 recursos.py`, `./pre.sh casa salida.png 9,18,21` para ver, `./nube.sh` para los finales en
Colab y `python3 empaquetar.py casa`.

**Recorridos en SVG:** pásalos a píxeles (`viewBox="0 0 1500 1250"`). Con `viewBox="0 0 1 1"` Chromium deja trazos sueltos al animarlos.
