# Sistema visual de Electsun Home

Primera versión, con lo que ya usan los dos inicios. Los valores están en [`tokens.ts`](tokens.ts), que es la fuente única: el prototipo los convierte en variables CSS y la app los lee tal cual.

## La idea

1. **El sol es el reloj y el medidor.** Cruza el cielo según la hora. En casa del cliente su borde se abre de círculo a galleta de 12 puntas con la potencia, y sus 18 puntos (los del emblema) dicen cuánto falta para el tope. En el inicio del técnico recorre la jornada y las visitas son paradas en su camino. De noche es una luna que dice cuánto aguanta la batería.
2. **La interfaz es un panel solar.** Celdas juntas en bloques, con junta de 3, esquina de 32 por fuera y de 8 por dentro. Un bloque es un tema y cada celda, un dato.
3. **Lo tuyo tiene color; la calle es gris.** Sol naranja, batería celeste, casa marino (blanco de noche), calle gris y a rayas. El rojo se reserva para apagones y fallas.
4. **Lo que no se midió se nota.** Lo estimado va con `≈`, en puntos o a rayas. Lo que falta es `—`, nunca cero.

## Color

Paletas tonales HCT sacadas de los tres colores de marca (`npm run color`). Las pantallas usan roles, nunca tonos sueltos.

| Rol | Uso |
|---|---|
| `fondo`, `celda`, `celda2` a `celda4` | Suelo y capas. La profundidad sale del tono, no de la sombra |
| `tinta`, `tinta2` | Texto y texto de apoyo |
| `primario`, `sobrePrimario` | Lo elegido y la acción de siempre |
| `sol`, `bateria`, `casa`, `calle` | Relleno de cada energía |
| `solTrazo`, `bateriaTrazo` | La misma energía en líneas finas, con contraste sobre blanco |
| `solCaja`, `bateriaCaja`, `calleCaja`, `bienCaja`, `fallaCaja` y su `sobre…` | Celda entera de un color, con su texto |
| `fallaViva` | Relleno de falla y apagón. Para texto, `falla` |
| `flotante` | Barra flotante, avisos y la lectura bajo el cursor |

La noche tiene sus propios tonos; no es una inversión. Cambia sola con la altura del sol (por debajo de −0,6°).

Un aviso que no es falla (rinde menos, está caliente) va en `solCaja`, no en rojo.

## Letra

`Electsun Sans` para leer y `Electsun Cifra` para números y titulares: cortes fijos de Google Sans Flex (OFL), porque en nativo no hay ejes variables.

| Estilo | Tamaño / línea | Dónde |
|---|---|---|
| `cifraXl` | 64 / 62 | Una por pantalla o por bloque grande |
| `cifraL`, `cifraM`, `cifraS` | 44, 30, 21 | Dato principal, secundario y de celda |
| `titular` | 28 / 32 | Nombre de lo que se mira |
| `titulo`, `subtitulo` | 18, 15 | Cabeza de celda |
| `etiqueta`, `mini` | 13, 12 | Nombre del dato y ejes. Nada baja de 12 |

La unidad va pegada a la cifra a la mitad de su tamaño. El nombre del dato va debajo de la cifra. Sin mayúsculas sostenidas.

## Formas

Formas de Material 3 Expressive (`src/formas.ts`), con transformación entre cualquiera de ellas.

| Forma | Significa |
|---|---|
| Galleta de 12, soleada | Sol, crear |
| Cuadrado, galleta de 4 | Batería, visita |
| Pentágono | Casa; en el mapa, aviso |
| Gema | La calle; en el mapa, sin luz |
| Estallido | Falla |
| Círculo de puntos | Sin datos |

Una forma se transforma cuando la tocan o cuando cambia el dato, nunca porque sí. En celdas con muchos números no se usan esquinas grandes por dentro.

## Movimiento

Muelles «expressive» de `androidx.compose.material3` (`ExpressiveMotionTokens`). Reanimated y motion aceptan los mismos números.

| Muelle | Amortiguación / rigidez | Para |
|---|---|---|
| `espacio.rapido` | 0,6 / 800 | Botones, casillas, formas pequeñas |
| `espacio.normal` | 0,8 / 380 | Hojas, paneles, posición |
| `espacio.lento` | 0,8 / 200 | El sol, la cámara, la carga de la batería |
| `efecto.*` | 1 / 3800, 1600, 800 | Color y opacidad; nunca se pasan |

- **Cifra:** cada dígito rueda hasta su valor.
- **Bloques:** entran una vez, al llegar a la pantalla.
- **Botón:** al pulsar pierde redondez (56 pasa a esquina de 12); el grupo conectado ensancha el pulsado.
- **Recargar:** la forma se transforma con el dedo y gira al soltar, una cada 650 ms.
- **Casa:** al elegir un equipo la cámara se acerca, y sus lecturas salen de ahí.
- **Movimiento reducido:** todo queda en su sitio final; no se pierde ningún dato.

## Piezas

| Pieza | Medida y estados |
|---|---|
| Botón | 56 (44 en celdas). Normal, encima +8 %, pulsado +14 % y esquina de 12, foco con anillo de 3 |
| Botón partido | Junta de 2. «Empezar visita» cambia a reloj en marcha |
| Botón de icono | 48, o 40 con zona táctil de 48 |
| Grupo conectado | Esquinas de 22 por fuera y 8 por dentro; el elegido, redondo |
| Ficha de serie | Leyenda, interruptor y lectura a la vez |
| Barra flotante (móvil) | 64; se encoge al bajar |
| Barra lateral (escritorio) | 252 abierta, 76 recogida, tecla `[` |
| Rótulo sobre la casa | Icono, nombre y cifra, unido a su equipo por una línea de puntos |
| Tabla | Fila de 49 px; elegida en `bateriaCaja`; flechas para moverse, espacio para marcar |
| Hoja y panel | En móvil sube desde abajo y se arrastra; en escritorio ocupa la columna derecha sin tapar nada |

Iconos propios de dos tonos, a 24, trazo de 2 con relleno al 25 %. Los equipos salen en foto de estudio con sus capas (pantalla, luz de estado, interior y carga). Si una foto no existe se usa el recorte de la escena o el dibujo.

## Gráficas

- Un solo eje de valores. Si las unidades son distintas, carriles separados con el mismo eje de tiempo.
- El tiempo que se mira es uno para toda la pantalla: mover el cursor en una gráfica cambia la casa, las cifras y las demás gráficas.
- Se leen arrastrando el dedo, con el ratón o con las flechas. La lectura sale en las fichas de arriba, para que el dedo no la tape.
- Medido: relleno y línea entera. Previsto: puntos, con margen a rayas. Ayer: línea cortada. Apagón: tramo rojo en el eje. Sin lectura: hueco con borde cortado.
- El color va con la energía, nunca con el puesto en la lista. Casa y calle son neutras, así que además cambian de trazo.
- Un límite se dibuja como tramo: bueno, visto hoy y la aguja.

## La ficha de un sistema

El circuito va al centro y todo lo demás cuelga de él.

- **Diagrama.** Cada equipo con la foto de su modelo (`porCatalogo`), a escala entre sí. La energía corre por el cable con el color de su origen. Tocar un equipo abre su ficha al lado (móvil: en una hoja) sin perder el diagrama de vista. Rueda, pellizco, doble toque, arrastre, flechas, `+`, `−` y `0`. El plano es el mismo circuito en símbolos, y se guarda como imagen.
- **La falla se señala donde ocurre.** Los números rojos del diagrama son los pasos de «Qué revisar», en el orden en que conviene hacerlos. Cada paso dice qué valor esperar.
- **Diagnóstico.** Qué falla, desde cuándo, la gráfica que lo prueba, si ya pasó antes, qué revisar y qué llevar. Si no falla nada, la revisión automática enseña cada medida dentro de su rango.
- **Análisis.** Una gráfica por unidad, nunca dos ejes. Los sucesos cruzan todas las gráficas en su hora. En varios días, los strings van en un mapa contra la mediana de todos: el que falla se queda solo en rojo. Hoy va siempre incluido, hasta la hora que es.
- **Cada estado.** Sin luz: la calle en rojo a trazos y la batería alimentando. Sin datos: todo en gris con «—». Recién instalado: la lista de puesta en marcha en vez de la salud, que necesita siete días.
- **Pleno sol** (móvil): blanco y negro puros, filos y letra más gruesa. Se recuerda en el teléfono.
- **Entrar y volver.** La casa pequeña crece hasta la cabecera. Al volver, la lista está igual: orden, filtro, altura y fila elegida.

Quien la construya: lo que cambia al desplazar (barra, secciones, acciones) vive aparte del diagrama y las gráficas. Junto, cada cambio de sección volvía a dibujarlo todo y daba tirones de 200 ms.

## Tamaños

| Ancho | Qué cambia |
|---|---|
| Hasta 719 | Una columna y barra flotante |
| 720 a 1119 | Escena a sangre y dos columnas |
| Desde 1120 | Otro producto: barra lateral, buscador, tablero a todo el ancho y detalle al lado |

En escritorio el tablero llena el alto de la ventana. A partir de 1360 la barra lateral empieza abierta.

| Tecla | Hace |
|---|---|
| `Ctrl K` o `/` | Buscar |
| `[` | Recoger la barra |
| `↑` `↓` | Recorrer la tabla con la ficha al lado |
| `Espacio` | Marcar para comparar |
| `Esc` | Volver a la casa entera |

## Qué no hacer

- Rojo para algo que no sea falla o apagón.
- Cristal, degradados de adorno o sombras en las celdas.
- Tarjetas iguales en fila: cada dato pide su propio dibujo.
- Repetir en una celda lo que ya se lee encima.
- Frases que no expliquen una falla ni pidan una acción.
- Dos cifras de 64 juntas.

## Paso a React Native

Todo sale de SVG, muelles y gestos. Tres cosas cambian de herramienta:

- **Escena con hora:** aquí mezcla las capas de luz con WebGL; en la app, Skia o `expo-gl` con el mismo sombreador.
- **Carga de la batería:** aquí es un recorte CSS; allí, `ClipPath` de react-native-svg o máscara de Skia.
- **Curvas CSS:** allí se usa el muelle directamente, que es el original.
