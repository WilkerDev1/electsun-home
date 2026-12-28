# Limpieza

28 de diciembre de 2026. Hacer lo mismo con menos código, y que se entienda mejor. La gente no nota nada, salvo que vaya más rápido.

## Punto de partida

Sobre 246178d6 (PR 60). «Código» no cuenta lo generado, las migraciones ni las pruebas; «letras», en miles.

| Paquete | Líneas | Letras | Letras por línea | Líneas de prueba |
| --- | --- | --- | --- | --- |
| `apps/web` | 31.445 | 4.052 | 129 | 8.652 |
| `apps/api` | 21.630 | 1.402 | 65 | 19.218 |
| `packages/escenas` (Blender) | 10.206 | 576 | 56 | 0 |
| `apps/consola` | 5.861 | 535 | 91 | 1.753 |
| `packages/contracts` | 4.781 | 288 | 60 | 106 |
| `apps/movil` | 4.004 | 161 | 40 | 22 |
| `apps/emulador` | 3.760 | 204 | 54 | 2.277 |
| `packages/instalacion` | 2.325 | 166 | 72 | 2.479 |
| `packages/modbus` | 1.948 | 97 | 50 | 1.499 |
| `apps/link` | 1.844 | 96 | 52 | 1.309 |
| `apps/lab` | 1.680 | 104 | 62 | 870 |
| Lo demás | 4.443 | 264 | 59 | 2.355 |
| **Total** | **93.927** | **7.945** | **85** | **40.540** |

| Otras medidas | |
| --- | --- |
| Archivos de más de 600 líneas | 15: 11 de código y 4 de pruebas. El mayor, `packages/escenas/fuente/estudio.py` (1.505) |
| Líneas de más de 200 letras | 7.583 de código y 2.419 de pruebas |
| Generado en git | 153.263 líneas de `openapi.json` (6,8 MB) y 190.000 de los `snapshot` de las migraciones (4,7 MB) |
| Lo que baja un teléfono al entrar | Cliente 1,5 MB; técnico 1,9 MB; oficina 2,0 MB. De eso, 647 KB de guion y 78 KB de estilos, iguales para los tres |
| Arranque de la API | 3 s con la base embebida ya sembrada; 429 MB, con PostgreSQL dentro |
| Consultas por petición, con 13 sistemas | `GET /sistemas` 356 · `GET /visitas/pendientes` 171 · `GET /agenda/mia` 122 · la ficha 99 · `GET /flota` 44 |
| Pruebas en GitHub | API 183, 185 y 255 s · Link 185 · Laboratorio y Modbus 153 · Pantallas 140 · Emulador 62 · Tipos 31. En total, 4 min 25 s |

## La lista

Por lo que quita o acelera de verdad. Riesgo: B, bajo; M, medio; A, alto.

| | Qué | Dónde | Cuánto | Riesgo |
| --- | --- | --- | --- | --- |
| | **Solo borra** | | | |
| 1 | Los contratos generados, fuera de git: nadie los lee. GitHub los sigue generando para saber que se puede | `packages/contracts/generado` | −156.000 líneas, −6,9 MB | B |
| 2 | Lo que nadie usa: importaciones, variables, funciones, y la palabra `export` en lo que no sale de su archivo | casi todo | ~600 sitios | B |
| 3 | Estilos de clases que ya no existen, y una prueba que avise de la misma clase en dos hojas | `apps/web/src/*.css` | ~94 reglas, −7.800 letras | B |
| 4 | Lo que el diagrama sabe hacer y nadie le pide | `diagrama/*` | −40 líneas, ~−11.000 letras | M |
| | **Va más rápido** | | | |
| 5 | La agenda entera se vuelve a leer por cada visita (16 consultas cada una) | `consultas/visitas.ts` y quien la llama | 171 → ~50 y 122 → ~40 consultas | B |
| 6 | `GET /sistemas` va sistema a sistema: con 300 serían más de 5.000 consultas | `rutas/sistemas.ts` | 356 → ~45, las mismas con 300 | M |
| 7 | Lecturas repetidas dentro de la ficha | `consultas/ficha-sistema.ts` | 99 → ~60 | M |
| 8 | Cada papel baja las pantallas de los otros dos | `App.tsx`, `pantallas/mapa.tsx` | ~−25 % del guion del cliente | M |
| 9 | Pruebas: sembrar la base una vez y copiarla; Bluetooth en varios archivos; laboratorio y Modbus a la vez | `apps/api/test`, `apps/link/test`, `pruebas.yml` | por medir | B |
| | **Cambia la estructura** | | | |
| 10 | Una sola fuente de datos. Lo ficticio pasa a ser la misma API, en memoria, con los datos de ejemplo y la hora parada | `fuentes/ficticia` y lo que la sostiene | ~−4.000 líneas, −460.000 letras, y cada dato nuevo se escribe una vez | M |
| 11 | Lo que está escrito varias veces: el mensaje de un fallo (8), quitar acentos al buscar (7), el enlace de acceso (3), el sol (2), el correo de la cola (2) | `datos/*`, `pantallas/admin`, `emulador/src/sol.ts` | ~−10.000 letras | B |
| 12 | `servidor.ts` mezcla quién entra, qué se descarga y las tareas de fondo | `apps/api/src/servidor.ts` | 0 líneas; tres archivos con un oficio cada uno | B |
| | **Fallos vistos de paso** | | | |
| 13 | Dos animaciones llamadas `sube`: la de los paneles pisa la de las gráficas | `estilos.css`, `panel.css` | | B |
| 14 | El técnico ve en el teléfono los kilómetros estimados sin su «≈» | `pantallas/TecnicoMovil.tsx` | | B |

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
