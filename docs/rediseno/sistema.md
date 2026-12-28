# Sistema visual de Electsun Home

Con lo que ya usan los tres inicios, la ficha de un sistema y las pantallas del administrador. Los valores están en [`tokens.ts`](tokens.ts), que es la fuente única: el prototipo los convierte en variables CSS y la app los lee tal cual.

## La idea

1. **El sol es el reloj y el medidor.** Cruza el cielo según la hora. En casa del cliente su borde se abre de círculo a galleta de 12 puntas con la potencia, y sus 18 puntos (los del emblema) dicen cuánto falta para el tope. En el inicio del técnico recorre la jornada y las visitas son paradas en su camino. De noche es una luna que dice cuánto aguanta la batería.
2. **La interfaz es un panel solar.** Celdas juntas en bloques, con junta de 3, esquina de 32 por fuera y de 8 por dentro. Un bloque es un tema y cada celda, un dato.
3. **Lo tuyo tiene color; la calle es gris.** Sol naranja, batería celeste, casa marino (blanco de noche), calle gris y a rayas. El rojo se reserva para apagones, fallas y pagos vencidos.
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
| Botón partido | Junta de 2. El de la visita cambia con el momento: Salgo, Llegué, Seguir (con lo que falta) y Ver el informe |
| Botón de icono | 48, o 40 con zona táctil de 48 |
| Grupo conectado | Esquinas de 22 por fuera y 8 por dentro; el elegido, redondo |
| Ficha de serie | Leyenda, interruptor y lectura a la vez |
| Barra flotante (móvil) | 64; se encoge al bajar |
| Barra lateral (escritorio) | 252 abierta, 76 recogida, tecla `[` |
| Rótulo sobre la casa | Icono, nombre y cifra, unido a su equipo por una línea de puntos |
| Tabla | Fila de 49 px; elegida en `bateriaCaja`; flechas para moverse, espacio para marcar |
| Hoja y panel | En móvil sube desde abajo (ver «La hoja»); en escritorio ocupa la columna derecha sin tapar nada |

### La hoja

Una sola pieza para todo lo que sube desde abajo (`ui/Hoja.tsx`); las cuentas, puras, en `ui/paradas.ts`.

- **Tres alturas:** cerrada, media (la mitad de la pantalla, 300 px como poco) y entera (hasta el 94 %, o hasta la barra de arriba en el diagrama). Si lo que lleva cabe en unos tres cuartos de pantalla, abre entera, sin media altura y **sin asa**: el asa solo sale cuando hay más que ver.
- **El dedo manda desde cualquier parte.** A media altura, deslizar hacia arriba primero la abre y, sin soltar, sigue desplazando lo que lleva. En lo alto del contenido, tirar hacia abajo la baja. Al soltar decide la posición y la velocidad: un tirón de 420 px/s salta a la siguiente; uno de 2400 hacia abajo la cierra.
- **La acción principal no se esconde.** `.vi-hb`, `.ad-acc` y `.ad-h-b` se quedan en el pie de lo que se ve, a cualquier altura (`--pie`).
- **Las que son para llenar** (las de la visita) abren enteras: `entera`.
- **`fija`:** la del diagrama. No lleva velo; bajada enseña la hora en vez de irse, y avisa cuánto tapa (`alMedir`) para que el equipo elegido quede en medio de lo que queda libre.
- Asa: tocarla cambia entre media y entera; flechas arriba y abajo con teclado. Escape cierra. Con movimiento reducido, salta sin recorrido.
- Lo que ya tiene gesto propio (un plano, una firma, un deslizador) no mueve la hoja: `touch-action: none` o `data-propio`.

Iconos propios de dos tonos, a 24, trazo de 2 con relleno al 25 %. Los equipos salen en foto de estudio con sus capas (pantalla, luz de estado, interior y carga). Si una foto no existe se usa el recorte de la escena o el dibujo.

**Atrás** (el botón o el gesto de Android) cierra lo que está encima, de lo último a lo primero, y solo cuando no queda nada sale de la pantalla. Todo lo que se pone encima se apunta con `useAtras(abierta, cerrar)` de `ui/atras.ts`; una pieza nueva que tape la pantalla tiene que hacerlo también.

## Gráficas

- Un solo eje de valores. Si las unidades son distintas, carriles separados con el mismo eje de tiempo.
- El tiempo que se mira es uno para toda la pantalla: mover el cursor en una gráfica cambia la casa, las cifras y las demás gráficas.
- Se leen arrastrando el dedo, con el ratón o con las flechas. La lectura sale en las fichas de arriba, para que el dedo no la tape.
- Medido: relleno y línea entera. Previsto: puntos, con margen a rayas. Ayer: línea cortada. Apagón: tramo rojo en el eje. Sin lectura: hueco con borde cortado.
- **Acercar.** Pellizco donde están los dedos, un dedo de lado para correrla cuando está acercada, doble toque para volver. Sin acercar, un dedo lee; hacia arriba o abajo siempre se desplaza la página. Con ratón: Ctrl + rueda, pellizco del panel táctil o recuadro. Con teclado: flechas para leer (si la lectura se sale, la gráfica la sigue), `+` y `−` para acercar, `0` o Inicio para volver. Lo mínimo, 15 minutos.
- **El tramo es uno por pantalla** (`Tramo`, en `graficas/useZoom.ts`): todas las gráficas se acercan juntas. Se dice en una ficha pequeña dentro de la gráfica («8:36 – 10:36 am ×»; la × vuelve al día) y en la tira de sucesos, donde el marco se arrastra. Vive fuera del estado de la pantalla: al pellizcar solo se redibujan las gráficas.
- **El eje vertical se ajusta** a lo que se ve.
- **Acercada enseña más, no lo mismo estirado.** Pide el detalle a `fuenteFina.pide` (`datos/finas.ts`): `{ sistema, ids, desde, hasta, paso }`, con horas del día y `paso` en horas. Mientras llega, o si falla, se queda la línea del día. Un hueco es `null` y se dibuja como hueco.
- **Un día con poca historia** (recién instalado) abre ajustado al tramo que tiene lecturas; lo demás no se inventa.
- **Pantalla completa:** botón en cada gráfica. Las series y la lectura van arriba, y al girar el teléfono ocupa todo el ancho.
- Semana y mes no se acercan: se cambia de periodo.
- **Elegir una pieza** (barra, cuña, día): `elige`, en `graficas/elige.ts`. El ratón la suelta al salir; con el dedo se queda, para poder leerla; flechas y Escape con teclado. Lo elegido se lee arriba, en la misma leyenda (`Lee`).
- El color va con la energía, nunca con el puesto en la lista. Casa y calle son neutras, así que además cambian de trazo.
- Un límite se dibuja como tramo: bueno, visto hoy y la aguja. Sin lectura no hay aguja, y el «—» va sin unidad.
- **Muchas líneas de lo mismo** (`graficas/muchos.ts`). Hasta ocho strings, una línea cada uno. Con más: una franja con todos, la línea de en medio, hasta tres que se salen (dan menos del 78 % de lo normal) y el elegido. Si van parejos no se señala a nadie. Dejar de leerse no es rendir menos: ese se compara solo en las horas que tiene.
- **Mapa de calor** (`graficas/filas.ts`): doce filas como mucho. Con más strings, una fila por inversor que se abre. Si nadie anotó de qué inversor es cada uno, salen los doce que más piden y «Ver los 35».

## Avisos

Todo aviso dice **a qué hora empezó y cuánto duró**, en su propia fila, sin abrirlo.

| Cómo está | Se lee |
|---|---|
| Sigue | «Hoy, 5:16 pm, lleva 2 h» |
| Terminó | «Hoy, 5:16 pm, duró 11 min» |
| De ayer o de antes | «Ayer, 7:20 pm, duró 40 min», «24 dic, 3:00 pm, duró 1 h 5» |
| En el historial, sin cerrar | «Hoy, 9:40 am, sigue abierto, lleva 1 h 56» |

- Nunca «Hoy» solo, ni «hace 2 h», ni una fecha sin hora. Lo de segundos es «menos de 1 min», no «0 min».
- Vale para la tarjeta del caso, «Último aviso», el historial, «Te necesitan», la tabla de sistemas, la ficha rápida, el cliente en la oficina, el buscador, la salida del técnico y el CSV (`aviso_desde`, `aviso_lleva`). La campana, cuando tenga su pantalla, también.
- La tabla lleva la columna «Aviso», que se ordena por lo que lleva. Con el filtro «Avisos» sale siempre; si no cabe, la hora va bajo el nombre.
- En la tarjeta de un sistema en la lista solo cabe una cosa: el asunto y cuánto hace («Sin conexión, hace 3 h»). La hora entera está al tocarla.
- Sale de `cuandoCaso`, `avisoDe` y `hechosDe` (`datos/ficha.ts`). En un `Hecho`: `cuando`, `hasta` y `lapso`, los mismos nombres que en la app.

## La tarjeta de un sistema

Cuatro renglones a la altura de la foto (100 px): nombre, dónde está o qué le pasa, la cifra que manda y las otras. Lo decide `queEnsena` (`ui/tarjeta.ts`).

| Cuándo | Manda | Debajo | A la derecha |
|---|---|---|---|
| Hay sol | Lo que da el sol, kW | Casa y batería | El día del sol y sus kWh |
| De noche, o el sol ya no da nada | Lo que gasta la casa, kW | De dónde sale: batería con «≈ 6 h», o red | Igual |
| De noche y sin saber lo que gasta | Los kWh de hoy | Casa «—» y de dónde sale | La gráfica |
| Callado, o con la lista vieja | «—» | Nada | La gráfica en gris, hasta donde llegó |
| Sin Electsun Link | Nada | Dónde está | Nada |

Un cero con el sol alto sí se enseña. Lo que va mal lleva la forma y el color que tiene en el mapa. Si no cabe, se va la gráfica antes que una cifra.

## La ficha de un sistema

El circuito va al centro y todo lo demás cuelga de él.

- **Diagrama.** Se dibuja solo a partir de lo que hay instalado; lo cuenta la sección siguiente. Tocar un equipo abre su ficha al lado (móvil: en una hoja) sin perder el dibujo de vista.
- **La falla se señala donde ocurre.** El paso de «Qué revisar» que se está mirando pone su número en la pieza o el cable del dibujo. Los demás están en la lista, en el orden en que conviene hacerlos. Cada paso dice qué valor esperar.
- **Primero cortar, después tocar.** El orden es siempre el mismo: mirar y medir sin abrir nada, cortar con candado (cuadro oscuro con el interruptor abierto), comprobar 0 V donde se va a tocar (cuadro blanco con un 0) y solo entonces abrir. Cortar y comprobar no llevan número. Lo que se mide con tensión va antes del corte o dicho aparte. Donde el valor esperado puede matar va un triángulo ámbar y se dice en la fila. Una prueba (`pruebas/seguridad.test.ts`) no deja pasar un caso que se salte ese orden.
- **Sin firma, el corte no sale.** Mientras `REVISADO` (`datos/corte.ts`) sea nulo, «Qué revisar» enseña solo lo que se mira sin abrir ni tocar nada y «Pendiente de revisar por un técnico». No salen los cortes, su orden, sus números, las medidas con algo abierto ni el candado y los guantes de «Qué llevar». Lo decide `publica()` en `datos/ficha.ts`, así que la lista y el dibujo no pueden decir cosas distintas. Cada paso que se puede enseñar lleva `mira`; uno nuevo sin esa marca queda guardado. Al rellenar `REVISADO` vuelve todo.
- **Nada tapa una pieza, una cifra ni un texto.** En las tarjetas sale por construcción: el nombre y la cifra son parte de ellas y los cables las rodean. En el montaje, cada pastilla, símbolo y paso busca un sitio libre. Lo mide `herramientas/cajas.mjs`. En el mapa de la visita, que todavía usa el dibujo anterior, cada marca busca el hueco más cercano (`diagrama/coloca.ts`) y lo mide `visita.mjs cajas1 cajas2`.
- **La cuenta cuadra.** `casa = 0,975 × (paneles + batería) + calle`: la pérdida del inversor se resta una vez y en el mismo sitio, así que el diagrama, el análisis y el inicio dan lo mismo. La batería es positiva cuando entrega.
- **Diagnóstico.** Qué falla, desde cuándo, la gráfica que lo prueba, si ya pasó antes, qué revisar y qué llevar. Si no falla nada, la revisión automática enseña cada medida dentro de su rango.
- **Análisis.** Una gráfica por unidad, nunca dos ejes. Los sucesos cruzan todas las gráficas en su hora. En varios días, los strings van en un mapa contra la mediana de todos: el que falla se queda solo en rojo. Hoy va siempre incluido, hasta la hora que es.
- **Cada estado.** Suelto de la calle: hay luz, pero el inversor no la usa. No es un corte ni una falla: va en ámbar, con lo que marca la calle, el cable abierto en el inversor y nada que cortar. Sin luz: la calle en rojo a trazos y la batería alimentando. Sin datos: todo en gris con «—». Recién instalado: la lista de puesta en marcha en vez de la salud, que necesita siete días.
- **Pleno sol** (móvil): blanco y negro puros, filos y letra más gruesa. Se recuerda en el teléfono.
- **Entrar y volver.** La casa pequeña crece hasta la cabecera. Al volver, la lista está igual: orden, filtro, altura y fila elegida.

- **Qué ver primero.** La chincheta de cada sección la sube justo debajo del diagrama, en todos los sistemas, y su pestaña cambia de sitio con ella. El diagrama y el diagnóstico no se mueven.

Quien la construya: lo que cambia al desplazar (barra, secciones, acciones) vive aparte del diagrama y las gráficas. Junto, cada cambio de sección volvía a dibujarlo todo y daba tirones de 200 ms.

### El dibujo de la instalación

Sale de `Instalacion` (`packages/instalacion`): piezas, cables y equipos. El código está en `src/instalacion/` y es puro salvo la vista, así que vale en nativo.

| Archivo | Qué hace |
|---|---|
| `grupos.ts` | Junta lo repetido (strings, inversores en paralelo, baterías) y mete en el cable lo que solo lo protege |
| `orden.ts` | Da sitio a cada tarjeta y lleva los cables rodeándolas, en una rejilla de 8. Lleva también los cables del montaje, que terminan en una borna y no en un borde |
| `montaje.ts` | El reparto con los equipos grandes: tamaños, bornas sacadas de las anclas de cada foto, strings con su cable y el hueco que se reserva para lo que baja al inversor |
| `pintura.ts` | La cifra de cada equipo según el lente, el color y el sentido de cada cable, y qué falta anotar |
| `perfil.ts` | Lo anotado, lo añadido, lo movido, y su deshacer y rehacer |
| `useInstalacion.tsx` | Un solo objeto con todo eso para la pantalla. En la app lo arma quien habla con el servidor |
| `Montaje.tsx` | Los equipos, sus cables y lo que se lee encima: pastillas, nombres, calibres y pasos |
| `Dibujo.tsx`, `Pantalla.tsx`, `FichaPieza.tsx`, `Plano.tsx` | La vista, la pantalla con sus mandos, la hoja de una pieza o un cable, y el plano que se guarda como imagen |

Hay tres formas, y cada una guarda sus propias posiciones (`disp.alta`, `disp.ancha`, `disp.montaje`):

| Forma | Dónde | Cómo |
|---|---|---|
| `montaje` | De 900 px en adelante, apaisado | Equipos grandes con su sombra, sin tarjeta. 944 de ancho; un bypass, un segundo tablero o un generador piden su columna |
| `alta` | Teléfono, y tableta de pie a pantalla completa | Tarjetas, 344 de ancho |
| `ancha` | De 720 a 900 px, y el plano en pantalla o descargado | Tarjetas, 688 de ancho |

**El montaje**

- **El inversor y la batería mandan.** Miden 240 y 192 de alto, algo menos si el equipo de verdad es pequeño. El inversor nunca baja del 30 % del alto del lienzo a 1440.
- **El cable llega a su borna.** Sale de las anclas de la foto (`paneles`, `red`, `respaldo`, `bateria`…). Cada string lleva el suyo: entran por detrás del inversor y suben a sus bornas de abajo. Varias baterías se juntan en un cable.
- **La cifra va en su pastilla sobre el cable.** Si no cabe, al lado, sin pisar un cable ajeno. Lo que es del equipo va encima de él: carga de la batería, lo que hace el inversor, temperatura. Lo que marca el medidor va junto al medidor.
- **Breakers, seccionadores y pinzas** van en el cable. Se tocan.
- **Sin zonas muertas.** Lo que sobra a la izquierda se le quita al lienzo y todo crece.
- **Al acercarse** salen los nombres; más cerca, el calibre de cada cable y las otras medidas de cada string. La letra no crece con el zoom. Un mapa pequeño dice dónde se está.
- **«Qué revisar»** pone todos sus pasos a la vez, cada uno en su sitio. En el teléfono solo sale el que se está mirando.
- Lo que no tiene foto (bypass, transferencia, otra carga) va en tarjeta.

**Las tarjetas**

- **Una tarjeta por pieza:** foto o símbolo, nombre y una cifra, la del lente elegido (kW, V, A, °C). Hasta cuatro strings van uno por fila; con más, una barra por string.
- **El cable es la energía:** color de su origen, puntos en su sentido. Lo que lleva en medio es un símbolo de 26; se toca y se ve el cable estirado, con cada calibre y cada protección en orden.
- **Letra:** 13 en el dibujo. Nunca baja de 12 en pantalla: en el teléfono, si no cabe a lo alto, se desplaza; en el montaje la letra se mantiene y los equipos se separan.
- **«≈» y «—»** se tocan y dicen qué se supuso o por qué falta. Que el medidor y el inversor cuenten igual no pone «≈» a la potencia de la calle: solo a lo que debería marcar el contador.
- **Sin monitoreo** las cifras son lo que aguanta cada pieza, con «de» delante. Nada se mueve.
- **A trazos** lo que falta por anotar, con lo que se gana al anotarlo. Un calibre o un breaker nunca se deducen de la potencia. Si el manual del inversor dice cuál lleva dentro, se propone con su fuente y alguien lo confirma.
- **El plano** va siempre en tarjetas. Guardado, numera cada cable y dice debajo lo que lleva.

**Editar.** Arrastrar con dedo, ratón o lápiz, o flechas con la pieza elegida; un hueco marca dónde cae y el borde rojo avisa que ahí no cabe. Deshacer, Rehacer, «Ordenar solo» y Añadir. Al añadir una pieza de cable las tarjetas se apagan y los cables se encienden. Moverla guarda el sitio de todas en esa forma, para que ninguna se corra después; añadir o quitar bypass, generador o tablero de respaldo vuelve a ordenar. El cliente todavía no tiene este dibujo; cuando lo tenga, lo que mueva cambiará solo el suyo y no podrá anotar.

### Sistemas grandes

El dibujo sube de escalón solo (`escalonDe`, en `instalacion/planta.ts`):

| Lo que hay | Qué se dibuja |
|---|---|
| Hasta 4 strings | Cada panel |
| Más, con un inversor o sin saber de quién es cada string | Un bloque con un renglón por string |
| De 2 a 5 inversores | Un bloque de strings encima de cada inversor, un cable por inversor y una canaleta común |
| 6 o más | Cuadrícula de bloques numerados y un inversor con «× 12» |

- **El tamaño lo pone la pantalla, no el sistema.** Medido, con todo a la vista:

| Ventana | Alto de la caja | Alto del inversor |
|---|---|---|
| 1366 × 768 | 442 | 118 a 133 |
| 1440 × 900 | 492 | 146 a 164 |
| 1920 × 1080 | 560 | 192 a 216 |
| 2560 × 1440 | 640 | 225 |

  La cabecera, el dibujo y la barra del día caben enteros y asoma lo siguiente. Los equipos nunca pasan de 0,94 de su medida; lo que sobra es aire. «Pantalla completa» quita ese tope.
- **Siete cifras a la vez** en el dibujo. La primera que se calla es la salida del inversor, que es la suma de las de arriba. De noche los paneles dicen su cero una vez y el inversor no lo repite. Al mover piezas, las cifras de los cables se esconden.
- **Lo normal va callado.** El bloque que pide ojo lleva su número en ámbar o rojo y el string marcado. El que no se lee va gris, con «Sin leer».
- **La cuadrícula va por número**, no con lo malo primero: si se reordenara, los bloques saltarían al mover la hora. Lo malo primero va en la lista de al lado.
- **Nada se da por sabido.** «209 kW, 4 de 5 inversores», nunca un total con uno en cero. Sin anotar a qué inversor llega cada string, se sabe el total y cada string va en «—», y la ficha dice que falta anotarlo.
- **A trazos solo al editar.** Fuera de ahí, el botón de editar lleva la cuenta de lo que falta.
- **Entrar por partes:** planta, inversor, string (`Partes.tsx`). La ruta está siempre a la vista («‹ Planta · Inversor 3 · String 3.4») y Escape o Atrás suben uno. En escritorio, lista y detalle a la vez; en el teléfono, en la misma hoja.
- **Menos de 800 elementos** en el dibujo con cualquier sistema: van de 165 a 351, de 96 a 1.800 paneles.

### La red de la casa

Qué tensión llega de la calle (120/240, 120/208, 277/480 o 120) y con cuántas fases. Va en la hoja de «La calle» (`sistema/Red.tsx`), dibujada con sus fases.

- **Anotada:** alguien la confirmó. Es la única que juzga una lectura de tensión.
- **Propuesta:** la dedujo el servidor. Va a rayas, con «≈», y pide confirmarla en la casa. La lectura se enseña, pero sin zona buena ni mala.
- **Sin anotar:** se dice, y la revisión de la calle queda «por confirmar».
- El editor reconoce la red con lo que marcó el multímetro. Si cuadra con dos, dice cuál medida falta; no escoge.

### Lo que dice el inversor

- **A la vista del cliente:** «Energía propia» (`CeldaPropia`): qué parte de su consumo no vino de la calle y qué parte de su sol se quedó en casa, hoy, mes, año y total. Las ocho cifras a la vez, sin selector.
- **Reserva:** lo que la batería guarda en un apagón (`planta.reserva`, en %). La franja buena de «Carga» empieza ahí. Sin ese dato no hay franja ni números: no se supone un 20.
- **Batería:** la aguja es la temperatura del paquete y el tramo oscuro va de la celda más fría a la más caliente. Los límites del BMS van abajo, con los datos fijos.
- **Inversor:** pico de hoy y horas de trabajo entre los datos. Los ajustes del instalador van en su propia hoja (`sistema/Ajustes.tsx`), con «Solo lectura»: el horario en 24 horas, la batería en un riel de 0 a 100 % y las protecciones de red en una escala de voltios.
- **El modo del inversor** va en su ficha («Modo ahora»), tal como lo dice el equipo. Si no lo dice, «—».
- «≈» lleva lo que se calcula. Si el equipo da la cifra (WeCo da autoconsumo, pico y horas), va sin él (`loDice`).

### Cuando falta algo

| Falta | Qué se ve |
|---|---|
| Electsun Link | El dibujo sin él, todo en «—», «Vincular un Link» y lo que hay por medir. Análisis es un solo aviso, no diez gráficas vacías |
| Garantía, contrato, historial | «Sin anotar», «Sin contrato», «Sin visitas ni cambios anotados». Nunca «Vencida» |
| Un registro en el escaneo | «—» en su fila. Lo que cambió desde el anterior sale primero, con el valor de antes |
| Conexión | La pastilla de la hora dice «Sin conexión» y la hora de los últimos datos; en el teléfono, bajo el nombre. Nada flota encima |

Dos modelos de panel son dos filas en «Equipos», cada una con sus strings. Los strings que miran a lados distintos se dibujan en grupos y solo se comparan dentro del suyo.

## Las secciones del cliente

`pantallas/cliente`. Cada una es una vista que recibe todo en un objeto (`VistaEnergia`, `VistaCalle`, `VistaClima`, en `datos/secciones.ts`, con la ruta de la API anotada en cada campo) y un contenedor que lo busca. La app cambia el contenedor y deja la vista.

- **Armazón (`Seccion`).** Escritorio: barra lateral, el periodo arriba y todo en una ventana, dos filas. Teléfono: cabecera con volver y menú, el periodo pegado arriba y la barra de abajo del inicio.
- **El periodo va en la dirección** (`?ver=energia&de=mes&eq=1`). Cambiarlo no deja historia; entrar de un mes a un día, sí, y Atrás vuelve al mes.
- **`Hueco`:** cargando, o un periodo que no está guardado y no hay señal.

### Energía

- **`Doble`.** Hacia arriba lo producido, con lo normal detrás a rayas; hacia abajo lo gastado, partido en sol, batería y calle. La misma escala en los dos lados. Tocar una barra cambia las cuatro cifras y ofrece «Ver el día» o «Ver el mes». El día es la gráfica de siempre, con su zoom.
- **`RelojCasa`.** Un día en 24 cuñas, con el mediodía arriba y la noche en gris. El largo es lo que gasta la casa a esa hora; el color, quién se lo da. En el centro, la hora elegida.
- **Hora a hora.** Los últimos 14 días. La hora que no se leyó o no ha llegado no se dibuja.
- **Sin calle** se van Comprado, Entregado y Energía propia, que siempre sería 100.

### La calle

- **`Cortes`.** Una columna por día y 24 horas de alto. El corte es un tramo rojo en su hora, con vena celeste si la batería lo cubrió y pálido si no se sabe. Arriba, los minutos de cada día; a la derecha, a qué horas se va más. En el año, una celda por mes y hora.
- **Lo gris es lo leído.** Un rato sin lecturas queda en blanco: no se sabe si hubo luz. Si falta algo se dice «Leído el 91 %». Un día del que no constan las horas lleva solo el borde cortado.
- **Suelto no es un corte.** En ámbar, «Hay luz, y tu casa va por su cuenta». Conserva la tensión y la frecuencia, y no suma en ninguna cuenta.
- En el teléfono, cómo está la calle ahora va antes que las cuentas.

### Clima

- **`Cielo48`.** Hoy y mañana con un solo cursor: el color del cielo según el sol y las nubes, la lluvia cayendo, la temperatura y lo que dará el techo contra lo que la casa suele gastar. Lo que sobra se dice en una ficha y se toca para verlo.
- **`Techo`.** Siete días atrás, hoy y seis adelante. Lo que fue es una barra con la raya de lo que se dijo; lo que viene, un tubo entre lo menos y lo más.
- La fuente va siempre escrita. Sin conexión lleva la hora del dato.

### Ahorro

`cliente/Dinero.tsx` pinta lo que le da `datos/dinero.ts`. Sin un precio del kWh que alguien haya dicho no sale ni un peso; sin lo que costó, no se habla de recuperarlo.

| Lo que se sabe | Qué se ve |
|---|---|
| Sin precio | Anotarlo es la pieza de color. Al lado, los kWh mes a mes; al ir escribiendo ya responden en pesos |
| Precio | Este mes, desde que se encendió y al año; mes a mes; la luz con y sin paneles, en la misma escala |
| Precio y costo | Además, lo recuperado (arco) y el camino hasta recuperarlo (`graficas/Camino.tsx`): lleno lo ahorrado, a rayas lo que falta |
| Menos de dos meses | Los días en vez de los meses |
| Menos de 30 días | Sin «al año» y sin fecha para recuperarlo |

- El precio se escribe o se saca de la factura de la luz: total entre kWh, con «≈». Más de RD$ 150 escritos a mano, o más de RD$ 1,000 por la factura, se avisan: va el precio de uno solo.
- Un precio de antes, sin decir quién lo puso, se ofrece («Sigue en RD$ 13.20») y no se usa hasta que alguien toque.
- Se guarda al momento, con «Deshacer». Dice de dónde salió, quién lo puso y qué día.

### Los papeles

`cliente/Papeles.tsx`, con los datos de `datos/papeles.ts`. En el teléfono, una lista con fichas arriba para pasar de una sección a otra, y cada papel es su página. En escritorio, lista (de 340 a 480) y papel a la vez, con el papel a 820 como mucho (940 desde 1700). Cada uno tiene su dirección.

| Pantalla | Lo primero | Se puede |
|---|---|---|
| Visitas e informes | La próxima, con su día y lo que se dijo de la hora | Decir que viene bien; pasarla a otro de los días que caben; abrir el informe |
| Cotizaciones | La que espera respuesta | Aceptar (se confirma con el total), preguntar por WhatsApp o decir que no |
| Facturas | Lo que se debe, o «Al día» | Pedir la cuenta por WhatsApp o mandar el comprobante |
| Garantías | La primera en vencer | Se lee: todas en la misma escala de años, gastado claro y lo que queda lleno |
| Documentos | La foto, o una hoja con el signo de su tipo | Abrir, descargar |

- Los botones que responden van fijos abajo en el teléfono. Sin conexión se lee todo, pero no se responde: el botón lo dice.
- Ningún dato de cuenta en la pantalla: los manda la oficina.
- Una factura por pagar va en `sol`, no en rojo. Lo cubierto por el plan o la garantía sale en el total como cero, con su renglón.

### La batería de respaldo

Con `usoBateria: 'respaldo'`, llena y quieta es lo normal. La tarjeta lleva «Lista» con el escudo, la carga y las horas que aguanta «si se va la luz», y abajo las horas sin luz de los últimos siete días en lugar de una línea plana. «Lista» pide 90 % o más; por debajo solo se dice la carga. En «Ahora» su cifra es la carga, nunca 0.0 kW. Si el uso no se sabe, la tarjeta de siempre.

## La visita

Un modo aparte: al llegar desaparece la navegación y solo existe esa casa. Se diseñó para la tableta y el teléfono es la versión compacta.

| Forma | Reparto |
|---|---|
| Acostada (desde 900 de ancho) | Diagrama a la izquierda y trabajo a la derecha, mitad y mitad. «Trabajo a la izquierda» lo invierte |
| De pie (desde 600) | Diagrama arriba, 38 % del alto; trabajo debajo, al alcance del pulgar |
| Teléfono | Sin diagrama: una tira de equipos con lo que falta en cada uno, y el diagrama a un toque |

- **Blancos de 56 o más**, 60 en los botones y 64 en el teclado: se usa con guantes. Solo los dos de la cabecera del teléfono bajan a 52.
- **Cuánto falta.** Una barra con una celda por equipo, del ancho de su trabajo. La medalla de cada equipo lleva el número que falta y un aro que se llena; al terminar, un visto. Con avería, una punta roja.
- **Un solo botón manda.** En azul lleva al hueco exacto que falta y lo hace latir una vez; en naranja pasa al siguiente equipo o envía. El orden lo elige el técnico.
- **El corte.** Cinco tramos: abrir y poner candado, esperar, medir, tocar y volver a encender. Se detalla abajo.
- **Medidas.** Las que da el inversor ya vienen puestas, con su hora. Las demás, con un teclado propio que se queda abierto y pasa solo a la siguiente. Cada una enseña su rango y la de la visita anterior. Fuera de rango pide una nota. «No se pudo» guarda el porqué, nunca un cero.
- **Fotos.** La cámara va de una a otra sin cerrarse. Encima se marca con el dedo o con el lápiz. Antes y después salen juntas en el informe.
- **Una marca va pegada a la foto.** Se guarda en puntos de la foto (100 de ancho) y se dibuja dentro del mismo marco que la imagen (`Marco`), con una sola escala. En una miniatura el recorte sigue a lo marcado; si no cabe, la foto se encoge y los lados se rellenan con ella misma desenfocada. Nunca se estira.
- **El lápiz ayuda, no hace falta.** Con S Pen, la firma y la nota a mano siguen la presión, y sobre la foto el trazo sale fino. Su botón borra el trazo que toca. Con el lápiz cerca, la palma no dibuja ni toca botones; medio segundo después de retirarlo, el dedo vuelve a mandar. Todo está en `lapiz.ts`.
- **Guardado.** Siempre a la vista, con señal o sin ella: «Guardado» y cuánto falta por subir. Estar sin señal no se pinta de error.
- **Tengo un problema.** Cuatro casos. Antes de aceptar se ve a quién se le mueve la hora y si sale de lo que se le dijo. Se deshace.
- **El informe se escribe solo** con lo anotado, y se corrige a mano. Es la misma pieza en la firma, al enviar y donde lo lea el cliente (`Informe`).

### El corte

Las reglas y sus fuentes están en `docs/investigacion/corte-seguro.md`. Todo lo que un técnico de Electsun tiene que confirmar vive en un solo archivo, `src/datos/corte.ts`: qué sitio toca cada tarea, el orden, la espera y el paso previo de cada modelo, y qué lectura se da por cero. Mientras `REVISADO` esté vacío, es provisional.

- **Lo que abre un candado es la tensión, en voltios, de su sitio.** Los sitios son cuatro: lado de la casa del breaker de la calle, breaker de salida, entrada de paneles del inversor y bornes de la batería. Solo se piden los que se van a tocar.
- **El multímetro se prueba en algo vivo antes y después.** Si falla en la segunda, lo medido no vale.
- **La espera es del modelo.** 5 minutos en Luxpower y Deye, 15 en WeCo, que además se apaga primero desde su app. Sin manual, se lee en la etiqueta. Lo que diga la etiqueta puede alargarla, nunca acortarla. La cuenta sigue con la tableta dormida.
- **Lo vivo se ve.** En el diagrama esos tramos quedan en rojo con su tensión, y el resto se apaga. La cinta dice lo que se midió («0 V en 4 sitios»), nunca que todo está cortado.
- **Con tensión en un sitio, no se toca ninguno.** La cinta pasa a rojo y dice cuántos voltios y dónde.
- **Lo que se mide con tensión va aparte** (Voc, aislamiento, tensión del string). La corriente solo se pide para separar un MC4 o abrir un portafusibles, en ese string, y se avisa de que el cable sigue vivo.
- **Lo medido caduca.** Al pausar, cerrar o recargar, los breakers siguen abiertos, pero se mide otra vez. Volver a cerrar uno solo también cierra todos los candados.

**La hora.** Lo marcado va tal cual; lo calculado, con «≈» y de cinco en cinco minutos. Al cliente se le dice el día y, si acaso, un tramo: «≈ 10 am» es de 9 a 11, «por la mañana», «por la tarde» o la hora que exigió. Debajo de la hora estimada va lo que se le dijo; si la estimación se sale, en rojo. Una visita de otro día dice cuál es y su botón es «Ir hoy»: al tocarlo pasa a ser de hoy y lo demás se corre.

**Datos.** Todo sale de un objeto (`DatosVisita`) y vuelve por otro (`hacer`). Solo `pantallas/visita/datos.ts` y `almacen.ts` saben de dónde vienen.

### Lo que puede salir mal

- **«No entró»:** lo que el servidor rechazó no se borra solo. La pastilla de «Guardado» se pone roja y abre la lista: qué era, el mensaje entero, «Corregir» (lleva al puesto) y «Descartar».
- **«Sin espacio»:** lo anotado sigue guardado; lo que no cabe son fotos nuevas. Se dice eso y qué hacer.
- **Visita sin bajar:** lo que se sabe por la agenda alcanza para llegar. Con señal se baja sola.
- **Aparato que no lee códigos:** no se abre una cámara que no va a leer; enseña dónde está la serie en la etiqueta y se escribe.
- **Corte sin revisar:** nadie ha aprobado el orden. El puesto sigue en su sitio, dice que no se abra nada y lista lo que queda «Para otra visita», que tampoco impide cerrar. No se ofrece un orden sin aprobar.
- **En vertical**, la barra de avance no se aprieta: cede el nombre.

## Tablero propio

**Escritorio, «Personalizar».** Vale para los tres papeles. Al entrar, la barra se apaga, asoma la rejilla y sube la galería con las tarjetas que faltan, dibujadas con sus datos.

| Acción | Ratón | Teclado |
|---|---|---|
| Mover | Arrastrarla; las demás se apartan con muelle | Flechas |
| Cambiar de talla | La esquina; salta entre las tallas que admite | `+` y `−`, o `Mayús` con flechas |
| Quitar | La equis, o soltarla en la galería | `Supr` |
| Añadir | Pulsarla o arrastrarla desde la galería | `Intro` |
| Deshacer y rehacer | Botones | `Ctrl Z`, `Ctrl Mayús Z` |
| Volver a como venía | «Original», que también se deshace | |

- Son 24 columnas y se guarda solo el orden y la talla de cada tarjeta. El sitio lo calcula `acomoda()`: el primer hueco donde cabe. Por eso no hay forma de solaparlas, y la misma lista sirve en otro ancho de ventana.
- Cada tarjeta declara sus tallas, de una a cuatro, cada una diseñada. No se estira a una medida libre.
- **De fábrica, ocho piezas y pantalla y media como mucho.** En el inicio del cliente: los flujos, la casa y la batería, la curva del día, y luego solo lo que contesta algo de hoy (el mes, el pronóstico, de dónde y adónde, lo pendiente). El título de cada una lleva a su página. Lo demás sigue en la galería y en su página. Salud, ciclos y celdas de la batería son de Equipos.
- **Una pieza de color fuerte por pantalla**, además de la casa: la batería o, si no hay, el ahorro del mes.
- La composición de fábrica es la diseñada. En el inicio del cliente depende de la casa: `fabricaDe()` (`datos/inicio.ts`) recibe lo que hay (días leídos, batería, calle, Link, tarifa, plan, visita, papeles) y arma filas cerradas. Lo que no tiene nada que contar no sale o se junta en una tarjeta pequeña: sin tarifa, «¿A cuánto te sale el kWh?»; sin visitas ni papeles, «Pedir servicio».
- **Sin huecos.** Fuera de «Personalizar», `cierra()` estira las tarjetas vecinas hasta cerrar el hueco que quede, con cualquier composición guardada. Es solo cómo se ve: el orden y la talla guardados no cambian.
- Una tarjeta nueva del producto aparece en la galería, no en medio del tablero de nadie.

**Móvil, y las páginas de tarjetas** (la ficha, Energía y Equipos, también en la computadora). Mantener pulsada una tarjeta o «Personalizar», al final de la página y en el menú: las tarjetas se encogen con sus datos, se llevan por el asa, se recogen, se quitan y se añaden desde la galería. Abajo, «Deshacer», «Original», «Añadir» y «Listo». Sin tallas. Detalle en `docs/personalizar.md`.

## La oficina

- **Una fila por técnico.** Cada uno tiene su forma y sus iniciales; no gasta un color. En su inicio se ve el día de todos, con la carretera entre visitas, y la línea de la hora los cruza.
- **Agenda.** Una visita cambia de sitio solo si cabe en la jornada y entre las demás; soltada encima de otra, busca el hueco más cercano. Si no da tiempo a llegar por carretera desde la anterior, entra con un aviso. Los huecos que se proponen para una visita nueva ya cuentan la carretera, la carga de cada quien y la espera. Confirmada, relleno; por confirmar, borde cortado; hecha, verde; en curso, ámbar. Cambiarla de día u hora la deja por confirmar, y cancelar pide motivo.
- **Todo se deshace.** Cobrar, renovar, enviar, mover y cancelar se hacen de una vez y dejan «Deshacer». Solo se pregunta antes cuando falta un dato.
- **Dinero.** Por edad: celeste hasta 30 días, ámbar hasta 60 y rojo desde ahí. Es el otro sitio donde vale el rojo.
- **Rendimiento.** Una fila por sistema y una celda por día, contra lo que ese día permitía. Los días sin lectura van a rayas.
- **Tablas en el móvil:** pasan a filas con el nombre entero y la cifra a la derecha. No hay tablas que se arrastren de lado.
- **Tablas estrechas:** una columna que ya no cabe se va entera (`cede`), nunca queda cortada. La primera y el dinero no se van.
- **Dos monedas.** Nunca se suman ni se convierten. `Total` pone la de más peso en grande y la otra debajo; Cobros tiene una celda por moneda, y la gráfica de meses enseña una y se cambia. Con una sola moneda no se nota que existe la otra.
- **Sin nada que enseñar.** `Nada`: el dibujo de esa pantalla y qué falta, en tres o cuatro palabras. Se van la cabecera de la tabla, la descarga y las barras en cero. Un anillo o un eje vacío se queda, porque enseña dónde caerá lo primero. `oficina=vacia` abre la oficina sin un papel.

- **Mover de día** quita la confirmación del cliente, y se dice antes de moverla. Cambiar solo la hora no la quita.
- **Cobros:** el comprobante fiscal se anota, la app no lo emite. Solo se anula lo pendiente y con un motivo; lo anulado no suma y solo se ve en su pestaña.
- **Un equipo de dos** llena el mismo espacio que uno de cinco: los carriles y las tarjetas se reparten el alto.
- **En la regla del día**, dos visitas cortas y seguidas bajan hasta caber (`enRegla`); solo van en columnas si coinciden a la vez.

### Clientes

- **La cara de un cliente son sus sistemas**, juntos en un mosaico de una a cinco vistas. Lo cotizado y sin montar sale desteñido. Sin sistema, sus iniciales en un marco por llenar.
- **Lista.** Arriba, un punto por cliente en los días que lleva sin visita, tan grande como su potencia: rojo si debe hace más de 30 días, ámbar si pide algo, celeste el resto. Los cuatro contadores son filtros.
- **Por hacer.** Todo lo que la oficina puede hacer hoy por él, lo grave primero y cada cosa con su botón. Lo que se resuelve ahí mismo se hace y deja «Deshacer»; lo demás abre su pantalla con eso elegido. Es la misma cuenta que lleva el menú.
- **El año.** Doce meses atrás y seis adelante, con hoy marcado. Un carril por sistema; si solo tiene uno, un carril por cosa. El plan es una barra con una cuenta por cuota: llena si se pagó, hueca si se debe. Se lee con el ratón, el dedo o las flechas, e Intro abre lo elegido.
- **Según cuántos tenga.** Uno: la casa en grande con sus seis datos. De dos a cinco: una columna por sistema. Solo cotizado: la casa desteñida, la propuesta entera y los cuatro pasos hasta estar en línea. Ninguno: crear su sistema, y nada más que no exista.
- **Acceso.** Entra, invitado o sin acceso. Lo que falta de un contacto sale como «—»; el botón de un canal que no tiene, no sale.

## Crear un sistema

El dibujo es el formulario. No hay pasos numerados, ni botón de terminar, ni porcentaje: el sistema existe desde que se sabe de quién es y se deja cuando se quiera. Lo crean la oficina y el técnico. Se entra por «Sistema nuevo» en Sistemas y en Clientes, o por la ficha de un cliente sin sistema.

| Pantalla | Qué lleva |
|---|---|
| De quién es | Buscador, los que aún no tienen sistema primero, y «Cliente nuevo» con lo justo: nombre, teléfono, persona o empresa |
| Cómo es | Cuatro dibujos: toda la casa, un tablero de respaldo, inyección, sin calle. «Generador» y «Bypass» cambian los cuatro a la vez. Tocar uno lo elige |
| El taller | El dibujo con lo que falta a trazos y, al lado, lo que falta o lo que se tocó |

### El taller

- **Escritorio:** dibujo y una columna de 360 a 420. Desde 1720, tres: lo que falta (380) a la izquierda, siempre a la vista, y la ficha (420) a la derecha. En la tableta de pie, el dibujo arriba.
- **Teléfono:** el dibujo es la pantalla. Abajo asoma lo primero que falta, con la cuenta; al subirla sale la lista, y al tocar una pieza, su ficha.
- **Lo que falta** va en tres grupos por quién lo sabe: «Para empezar» (oficina), «En la casa» y «Al final» (el Link). Cada fila dice lo que se gana, no cuánto falta. Solo la primera lleva color fuerte y lo cede a «Agendar la puesta en marcha», que sale cuando hay inversor, paneles y ubicación.
- **Cada equipo** abre su ficha: catálogo con foto (los más puestos primero; se busca por marca, modelo o tamaño), cantidad, serie con la cámara y foto de la placa. Lo que no está en el catálogo se escribe y queda sin sus datos, no con unos parecidos.
- **Los strings:** atajos con los repartos parejos que el inversor aguanta, y cada string con sus paneles, su entrada y su voltaje sin carga («≈», a 25 °C) contra el máximo del inversor. Si la suma no da, lo dice y no se guarda.
- **La ubicación** se pega (enlace de Google Maps o coordenadas) o se toma del aparato. Un enlace corto no trae el punto: se explica qué hacer.
- **Sin señal** todo sigue igual y dice «Guardado aquí, sin señal».

### Conectar el Link

Se escanea y se pone lo que dice el inversor al lado de lo anotado: modelo, serie, paneles con sol, batería y la calle. Lo que cuadra lleva su marca; lo que nadie había anotado, un «+», y se anota solo; lo que no cuadra se pregunta: «Usar lo que dice», «Corregir» o «Dejar lo anotado». No se pone en línea con algo sin aclarar. De noche no se comparan los paneles. Al inversor no se le manda nada.

### Corregir después

Con el dibujo en edición, tocar un equipo de un sistema que ya funciona abre la misma ficha con «Corregir». Queda escrito qué decía antes, quién lo cambió y cuándo. Cambiar un equipo de verdad es otra cosa: va en una visita.

## Tamaños

| Ancho | Qué cambia |
|---|---|
| Hasta 719 | Una columna y barra flotante |
| 720 a 1119 | Escena a sangre y dos columnas |
| Desde 1120 | Otro producto: barra lateral, buscador, tablero a todo el ancho y detalle al lado |
| Administrador, 720 a 959 | El escritorio en una tableta de pie: barra de iconos, la lista a todo el ancho y el detalle en una hoja a la derecha. Agenda, técnicos y solicitudes se parten arriba y abajo |
| Administrador, 960 a 1119 | Lista y detalle lado a lado, con columnas más justas |

### Pantallas anchas

El ancho de sobra pone más cosas a la vez, no las mismas más grandes.

| Desde | Qué se suma |
|---|---|
| 1560 de contenido | Equipos en dos columnas; una visita, con las fotos a un lado y lo medido al otro |
| 1720 | Tercera columna en la ficha (`Lado.tsx`): la lista de inversores con sus strings o, si solo hay uno, el día en carriles. En la agenda del técnico, el recorrido del día sobre el mapa, debajo de los días libres |

- Una lista de texto no va de borde a borde: pasa a columnas.
- Un reloj, un anillo o un mapa crecen con su celda hasta un máximo. Una fila de tablero mide 74 como mucho, así el inicio cabe entero a 2560.
- Aprovechar no es llenar: a 2560 siguen siendo ocho piezas.

En escritorio el tablero llena el alto de la ventana. A partir de 1360 la barra lateral empieza abierta.

| Tecla | Hace |
|---|---|
| `Ctrl K` o `/` | Buscar |
| `[` | Recoger la barra |
| `↑` `↓` | Recorrer la tabla con la ficha al lado |
| `Espacio` | Marcar para comparar |
| `Esc` | Volver a la casa entera |

## Qué no hacer

- Rojo para algo que no sea falla, apagón o un pago vencido.
- Cristal, degradados de adorno o sombras en las celdas.
- Tarjetas iguales en fila: cada dato pide su propio dibujo.
- Repetir en una celda lo que ya se lee encima.
- Frases que no expliquen una falla ni pidan una acción.
- Dos cifras de 64 juntas.
- Un aviso con solo «Hoy», o con «hace 2 h».
- Un dibujo que crezca con el número de paneles.
- Llenar porque sobra sitio.

## Paso a React Native

Todo sale de SVG, muelles y gestos. La hoja y el zoom usan cuentas puras (`paradas.ts`, `ventana.ts`) que valen dentro de un gesto nativo. Tres cosas cambian de herramienta:

- **Escena con hora:** aquí mezcla las capas de luz con WebGL; en la app, Skia o `expo-gl` con el mismo sombreador.
- **Carga de la batería:** aquí es un recorte CSS; allí, `ClipPath` de react-native-svg o máscara de Skia.
- **Curvas CSS:** allí se usa el muelle directamente, que es el original.

El tablero, el orden del móvil y las secciones fijadas son listas cortas (`{ id, t }`, `{ orden, fuera }`, `string[]`) por persona y papel. En el prototipo viven en el navegador; en el producto van en la cuenta, para que sigan a la persona de un equipo a otro.
