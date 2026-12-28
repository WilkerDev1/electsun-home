# Limpieza

28 de diciembre de 2026. Hacer lo mismo con menos código, y que se entienda mejor. La gente no nota nada, salvo que vaya más rápido.

## Cómo quedó

| | Antes | Después |
| --- | --- | --- |
| Consultas de `GET /sistemas`, con 13 sistemas | 356 | 45 (163 la vez que además calcula la salud del día) |
| Consultas de `GET /visitas/pendientes`, oficina y técnico | 171 y 124 | 21 y 21 |
| Consultas de `GET /agenda/mia` | 122 | 24 |
| Consultas de `GET /flota` | 44 | 47: tres más, y sirve también a `GET /sistemas` |
| Consultas de la ficha, administrador y cliente | 99 y 82 | 72 y 53 |
| Lo que tarda `GET /visitas/pendientes`, oficina | 101 ms | 18 ms |
| Lo que tarda `GET /agenda/mia` | 73 ms | 21 ms |
| Generado en git, sin contar las migraciones | 153.263 líneas, 6,8 MB | 0 |
| Código | 93.927 líneas, 7.945 miles de letras | 93.834 y 7.907 |
| `servidor.ts` | 481 líneas | 169, y cinco archivos con un oficio cada uno |
| Guion y estilos de la web | 2.364 y 464 KB | 2.348 y 454 KB |
| Pruebas | 40.540 líneas | 40.607 |
| Batería entera en GitHub | 4 min 25 s | 4 min 2 s, dentro de lo que varía de una vez a otra |
| Lo que sobra, vigilado | nada lo miraba | `pnpm lint`, en cada empujón |

**El código casi no baja: un 0,5 %.** Lo que se nota son las consultas, y que lo repetido ya está en un sitio. La única pieza grande que
quedaba por quitar es la fuente ficticia (el 10 de la lista), y es una decisión del dueño.

977 respuestas de la API, por ruta y por papel, salen iguales que al empezar; en cinco listas los empates ya salían en
orden distinto cada vez. 216 capturas de las pantallas, de día y de noche, en teléfono y escritorio, también, menos los dos arreglos de #67. Y
una tecla: con el foco en un deslizador encima del plano, las flechas mueven el deslizador y ya no arrastran además el plano (#69).

## Los PR, en el orden en que se fusionan

Cada uno va encima del anterior.

| PR | Qué |
| --- | --- |
| #61 | Esta lista |
| #62 | El verificador: Oxlint y Knip |
| #63 | Lo que nadie usaba |
| #64 | Los contratos generados, fuera de git |
| #65 | Estilos muertos o escritos dos veces, y la prueba que avisa |
| #66 | Visitas, agenda y ficha: cada cosa se lee una vez, no una por visita |
| #67 | Los dos fallos vistos de paso. **Cambia algo que se ve:** el «≈» de los kilómetros en el teléfono del técnico, y cómo entran las gráficas |
| #68 | El diagrama de la visita, sin los modos que nadie usaba |
| #69 | Lo escrito varias veces, una sola |
| #70 | El servidor, repartido |
| El siguiente | Este cierre |

## Punto de partida y después, en detalle

El antes, sobre 246178d6 (PR 60); el después, sobre #70. «Código» no cuenta lo generado, las migraciones ni las pruebas; «letras», en miles.

| Paquete | Líneas | Después | Letras | Después | Líneas de prueba | Después |
| --- | --- | --- | --- | --- | --- | --- |
| `apps/web` | 31.445 | 31.303 | 4.052 | 4.013 | 8.652 | 8.657 |
| `apps/api` | 21.630 | 21.713 | 1.402 | 1.406 | 19.218 | 19.284 |
| `packages/escenas` (Blender) | 10.206 | 10.206 | 576 | 576 | 0 | 0 |
| `apps/consola` | 5.861 | 5.854 | 535 | 535 | 1.753 | 1.751 |
| `packages/contracts` | 4.781 | 4.781 | 288 | 288 | 106 | 106 |
| `apps/movil` | 4.004 | 4.004 | 161 | 161 | 22 | 22 |
| `apps/emulador` | 3.760 | 3.735 | 204 | 202 | 2.277 | 2.278 |
| `packages/instalacion` | 2.325 | 2.325 | 166 | 166 | 2.479 | 2.479 |
| `packages/modbus` | 1.948 | 1.948 | 97 | 97 | 1.499 | 1.498 |
| `apps/link` | 1.844 | 1.844 | 96 | 96 | 1.309 | 1.307 |
| `apps/lab` | 1.680 | 1.678 | 104 | 103 | 870 | 870 |
| Lo demás | 4.443 | 4.443 | 264 | 264 | 2.355 | 2.355 |
| **Total** | **93.927** | **93.834** | **7.945** | **7.907** | **40.540** | **40.607** |

| Otras medidas | Antes | Después |
| --- | --- | --- |
| Archivos de más de 600 líneas | 15: 11 de código y 4 de pruebas. El mayor, `packages/escenas/fuente/estudio.py` (1.505) | Los mismos 15: son datos, contratos o escenas, o tienen un solo oficio |
| Líneas de más de 200 letras | 7.583 de código y 2.419 de pruebas | 7.523 y 2.423 |
| Generado en git | 153.263 líneas de `openapi.json` (6,8 MB) y 190.000 de los `snapshot` de las migraciones (4,7 MB) | Solo los `snapshot` |
| Lo que baja un teléfono al entrar | Cliente 1,5 MB; técnico 1,9 MB; oficina 2,0 MB. De eso, 647 KB de guion y 78 KB de estilos, iguales para los tres | 5 KB menos de guion y estilos, ya comprimidos. No se nota |
| Arranque de la API | 3 s con la base embebida ya sembrada; 429 MB, con PostgreSQL dentro | No se tocó |
| Consultas por petición, con 13 sistemas | `GET /sistemas` 356 · `GET /visitas/pendientes` 171 · `GET /agenda/mia` 122 · la ficha 99 · `GET /flota` 44 | 45 · 21 · 24 · 72 · 47 |
| Pruebas en GitHub | API 183, 185 y 255 s · Link 185 · Laboratorio y Modbus 153 · Pantallas 140 · Emulador 62 · Tipos 31. En total, 4 min 25 s | API 222, 233 y 205 s · Link 186 · Laboratorio y Modbus 166 · Pantallas 132 · Emulador 72 · Tipos 52. En total, 4 min 2 s |

## La lista

Por lo que quita o acelera de verdad, como se calculó antes de empezar. Riesgo: B, bajo; M, medio; A, alto.

| | Qué | Dónde | Cuánto | Riesgo | Al final |
| --- | --- | --- | --- | --- | --- |
| | **Solo borra** | | | | |
| 1 | Los contratos generados, fuera de git: nadie los lee. GitHub los sigue generando para saber que se puede | `packages/contracts/generado` | −156.000 líneas, −6,9 MB | B | #64 |
| 2 | Lo que nadie usa: importaciones, variables, funciones, y la palabra `export` en lo que no sale de su archivo | casi todo | ~600 sitios | B | #63 |
| 3 | Estilos de clases que ya no existen, y una prueba que avise de la misma clase en dos hojas | `apps/web/src/*.css` | ~94 reglas, −7.800 letras | B | #65 |
| 4 | Lo que el diagrama sabe hacer y nadie le pide | `diagrama/*` | −40 líneas, ~−11.000 letras | M | #68 |
| | **Va más rápido** | | | | |
| 5 | La agenda entera se vuelve a leer por cada visita (16 consultas cada una) | `consultas/visitas.ts` y quien la llama | 171 → ~50 y 122 → ~40 consultas | B | #66 |
| 6 | `GET /sistemas` va sistema a sistema: con 300 serían más de 5.000 consultas | `rutas/sistemas.ts` | 356 → ~45, las mismas con 300 | M | #66 |
| 7 | Lecturas repetidas dentro de la ficha | `consultas/ficha-sistema.ts` | 99 → ~60 | M | #66 |
| 8 | Cada papel baja las pantallas de los otros dos | `App.tsx`, `pantallas/mapa.tsx` | ~−25 % del guion del cliente | M | No: abajo |
| 9 | Pruebas: sembrar la base una vez y copiarla; Bluetooth en varios archivos; laboratorio y Modbus a la vez | `apps/api/test`, `apps/link/test`, `pruebas.yml` | por medir | B | No: abajo |
| | **Cambia la estructura** | | | | |
| 10 | Una sola fuente de datos. Lo ficticio pasa a ser la misma API, en memoria, con los datos de ejemplo y la hora parada | `fuentes/ficticia` y lo que la sostiene | ~−4.000 líneas, −460.000 letras, y cada dato nuevo se escribe una vez | M | Espera al dueño |
| 11 | Lo que está escrito varias veces: el mensaje de un fallo (8), quitar acentos al buscar (7), el enlace de acceso (3), el sol (2), el correo de la cola (2) | `datos/*`, `pantallas/admin`, `emulador/src/sol.ts` | ~−10.000 letras | B | #69 |
| 12 | `servidor.ts` mezcla quién entra, qué se descarga y las tareas de fondo | `apps/api/src/servidor.ts` | 0 líneas; tres archivos con un oficio cada uno | B | #70 |
| | **Fallos vistos de paso** | | | | |
| 13 | Dos animaciones llamadas `sube`: la de los paneles pisa la de las gráficas | `estilos.css`, `panel.css` | | B | #67 |
| 14 | El técnico ve en el teléfono los kilómetros estimados sin su «≈» | `pantallas/TecnicoMovil.tsx` | | B | #67 |

## El verificador

Probados sobre este código, con las mismas reglas (sin usar, promesas sueltas, hooks):

| | Licencia | Tiempo | Qué dio |
| --- | --- | --- | --- |
| **Oxlint** con tipos | MIT | 5 s, todo el repo | Lo mismo que ESLint, y entiende TypeScript 7. **Elegido** |
| ESLint | MIT | 40 s, solo la web | Trae otro TypeScript (6) para poder leer los tipos |
| Biome | MIT o Apache-2.0 | 0,4 s | 674 avisos de efectos, casi todos falsos; sin los tipos del compilador |
| **Knip**, para lo que sobra | ISC | 2 s | Archivos, exportaciones y dependencias sin usar. **Elegido** |

`pnpm lint` los corre los dos. Sin formateador.

## Lo que no se toca

- El bloqueo de escritura, las puertas de solo lectura, las migraciones con sus `snapshot`, `REVISADO` y `packages/profiles`.
- **La vuelta del orden viejo** (`bloques-*`, `primero-*`, `panel-*`) y la ruta `preferencias`: la app 0.5.0 la usa, y quien actualice desde ella perdería cómo tenía sus tarjetas. Se puede quitar cuando nadie entre con una anterior a la 0.6.
- **Las colas**: la de lo pendiente, la de las vistas y las copias se parecen por fuera, pero una guarda operaciones en orden, otra junta el último estado y la tercera se puede tirar. Juntarlas daría una pieza con tres modos.
- **La copia de la casa, la hoja y el zoom en la consola**: es a propósito (`docs/ESTADO.md`).
- **Hojas, selectores, gráficas y arrastres**: ya queda uno de cada. Los que parecen iguales se comportan distinto y unirlos cambiaría lo que se ve.
- **Repartir el guion por papel** (el 8): el teléfono ya se guarda la app entera, y la de Android la lleva dentro. Solo ayudaría en la
  primera visita, a cambio de pantallas que no abren si se publica una versión con la app abierta.
- **Las pruebas** (el 9): la base sembrada cuesta unos 5 s y se siembra unas 90 veces. Copiarla ahorraría, calculado, unos 25 s de los cuatro
  minutos, porque después manda el Bluetooth, que es un solo archivo de 163 s. Es más maquinaria que ahorro.
- **`llano`, una vez en la web y otra en la API**: `frontera.test.ts` no deja que una pantalla importe de los contratos, y la regla vale más
  que la línea repetida.
- **Las líneas larguísimas** (7.523 de más de 200 letras): se arreglan con un formateador, y se acordó no usarlo.

## Para el dueño

1. **La fuente ficticia** (`apps/web/src/fuentes/ficticia`, unas 3.800 líneas y 460.000 letras). Obliga a escribir dos veces cada dato nuevo.
   Pero es por donde entran los parches del diseñador, y el único sitio donde se ven las pantallas de cortar la corriente mientras `REVISADO`
   esté vacío. ¿Se sigue usando?
2. **El prototipo del rediseño** (`docs/rediseno/prototipo`, 245 archivos y 3,1 MB). Nadie lo ejecuta. Quitarlo de git no lo borra de la historia.
3. **Dos detalles de estilo que ya estaban así y se dejaron igual**: `.en-cielo` perdió su fundido cuando otra hoja repitió la clase, y `.cr`
   toma la letra de las cifras. Puede que ninguno sea a propósito.

## Si hubiera otra vuelta

1. La fuente ficticia, si el dueño dice que sí: es donde está el código que sobra de verdad.
2. `apps/web/src/datos/*` y los archivos de pantallas con líneas de mil letras, partidos por piezas con nombre. Con cada pantalla que se toque,
   no todos de golpe.
3. Las pruebas: la base sembrada una vez y copiada, y el Bluetooth del Link en dos archivos. Las dos juntas, que por separado no se notan.
