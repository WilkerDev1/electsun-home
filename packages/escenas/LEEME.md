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

# Fotos de los equipos

`salida/equipos/<pieza>/` trae cada equipo sobre fondo transparente, y `salida/equipos/equipos.json` dice qué hay y dónde. Las genéricas valen
para cualquier marca; las demás recuerdan a los equipos instalados, sin logotipos ni nombres. Las excepciones son `weco-xts` y `weco-bateria-16k`, hechos a medida y con su logotipo.

- **Qué imagen usar:** `porCatalogo[<id del catálogo>]` da la `pieza`, la `generica` que la sustituye y si es `exacta`. Con `exacta: false` la imagen se parece, no es ese modelo.
- **Estados y vistas:** `piezas[p].estados[e]["tres-cuartos" | "frontal"]`. Por ejemplo, la batería de pared `cerrada` y `abierta`, o la apilable `1` a `4` y `abierta`.
- **Capas:** todas miden lo mismo que `archivo` y se apilan encima con mezcla normal, en el orden de `orden_capas`. Sin capas, el equipo está apagado.
  `luz-bien`, `luz-aviso` y `luz-falla` se excluyen entre sí; `pantalla` va aparte. En la casa, `pantalla` son las ventanas encendidas.
- **Nivel de carga:** recorta `carga` (o `carga-baja`, ámbar) de abajo arriba dentro de `zonas.carga` (el corte va de borde a borde, inclinado como la zona), cuatro puntos en el orden inferior izquierdo, inferior derecho,
  superior derecho y superior izquierdo. En la batería cerrada, pon antes `interior`, que abre una ventana y tapa la franja con sus luces. En la apilable abierta la
  zona es la tapa del cajón: ahí el nivel avanza de delante atrás. Las variantes de marca no traen capa de carga, solo la zona del frente o la de cada módulo.
- **Link:** `luz-en-linea`, `luz-vinculando`, `luz-sin-internet` y `luz-sin-inversor`. Cambia el dibujo de los puntos además del color.
- **WeCo XTS:** la luz de estado es el logotipo. A las tres de siempre se suma `luz-espera`, azul. `luz-aviso` y `luz-falla` son del mismo rojo: en el equipo se distinguen por el
  parpadeo, así que hay que animarlas o decirlo con texto. `piezas["weco-xts"].luces` trae los ritmos del manual, en segundos: `enciende` y `apaga`, o `ritmo: "fija"`.
  Dentro de `luz-bien`, `sin_calle` es el parpadeo lento sin la calle; dentro de `luz-espera`, `actualizando` es el rápido.
  Tiene además el estado `abierta`, con la contratapa puesta, y la vista `inferior`, con las conexiones y sin el módulo Wi-Fi. Su `frontal` se ve 10° desde abajo; las demás, casi a nivel.
- **WeCo 16K0-LV:** la luz de estado es la ranura del frente. `inversor` es la salida de las cuatro prensas de atrás, por la derecha; `comunicacion`, la de los puertos, por la izquierda. La `caja` cuenta las
  pestañas de pared y la antena, que sobresalen de los 480 mm.
- **Anclas y `caja`:** en fracción de la imagen, con el origen arriba a la izquierda. Si un ancla queda detrás de la pieza, es el punto de salida del cable. Un valor fuera de 0 a 1 cae fuera del encuadre.
- **Tamaño:** 1400 px de lado mayor, y lo mismo en `480/`. `mm_por_px` sirve para ponerlas juntas a escala real.
- **Vuelta completa:** `giro` en el inversor híbrido y la batería de pared, con las luces ya puestas. Cárgala solo al tocar.

Las pantallas no enseñan cifras: son dibujos, no lecturas. El QR del Link lleva un texto de muestra.

Rehacer, desde `fuente/fotos/`: `python3 graficos.py`, `./nube.sh abrir T4`, `./nube.sh probar vista.png <pieza> --lado 700 --muestras 48` para ver,
`./nube.sh lanzar <piezas> --muestras 384 --umbral .007`, `./nube.sh bajar`, `./nube.sh cerrar`, `python3 entrega.py <pieza>` y `python3 lamina.py <carpeta>`.
Las piezas están en `p_*.py`; una nueva se apunta en `colector.py` y en `PAQ` de `entrega.py`.

## Modelo 3D del WeCo XTS

`~/Proyectos/electsun-home-material/3d/equipos/weco-xts/` guarda `weco-xts.blend` (completo) y `weco-xts.glb` (ligero, metros, piezas con nombre en español). `tapa_inferior` gira sobre su
bisagra, en el eje vertical (-112° es abierta), y lleva consigo las letras y la pegatina. `modulo_wifi` se separa hacia abajo y `logo_luz` se puede apagar o cambiar de color.

**Sin confirmar:** las piezas que acaban en `_sin_confirmar` están detrás de la contratapa. Su posición sale del dibujo del manual y sus colores son supuestos. No se usan en imágenes
de la app ni para guiar a nadie hasta que un técnico las confirme. `weco-xts-bornes` las enseña y por eso no se entrega.

Rehacer: `python3 xts_dibujos.py` y, en Colab, `blender -b -P xts_glb.py -- weco-xts.glb 60000`, que escribe los dos archivos.

## Modelo 3D de la batería WeCo 16K0-LV

`~/Proyectos/electsun-home-material/3d/equipos/weco-16k0/` guarda `weco-16k0.blend`, `weco-16k0.glb` (metros, el suelo en z = 0) y `comparacion.png`, con la foto de la ficha al lado: es de WeCo y no entra
en el repositorio. Se quitan sueltos `logo_weco`, `letras_16k0`, `letras_battery`, `antena`, `modulo_wifi` (accesorio opcional), `soportes_pared`, `tapa_lateral` y `tapa_trasera`. `luz_estado` cambia de color.

**Visto en foto y en plano:** cuerpo, tapa y zócalo curvos, 16 tornillos, ranura, logotipo, letras, asas, tapa del costado con sus 10 tornillos, esquina recortada, las cuatro prensas, botón, antena, pestañas y ruedas.

**Sin confirmar:** lo que acaba en `_sin_confirmar` solo sale en el dibujo del manual V2.1 y nadie lo ha comprobado en un equipo: `puertos_comunicacion` (LINK-A, CAN, LINK-B y OPERATOR), `rotulos_conexiones` (también el
B+, B−, B+, B− de las prensas), `borne_tierra`, `valvula_alivio` (qué es ese círculo es una suposición), `tapa_fusible` y `bornes_potencia`, detrás de la tapa del costado. Sus colores son supuestos. No se usan para
guiar a nadie hasta que un técnico los confirme. `weco-bateria-16k-conexiones` los enseña y por eso no se entrega. El fondo del asa y el mecanismo de las ruedas, por dentro, son aproximados.

Rehacer: `python3 w16_dibujos.py` y, en Colab, `blender -b -P xts_glb.py -- weco-16k0.glb 60000 weco-bateria-16k`.
