# API: cambios 08b (26-dic-2026)

Lo que salió al conectar `apps/web` con la demo (`apps/web/PENDIENTE.md`). Ejemplos de la siembra ficticia.

## Rutas y campos

| Qué | Dónde |
| --- | --- |
| `POST /yo/avisos/leidos` `{ids}` → `{marcados}` | Los tres papeles. 404 si uno no es tuyo o no existe, y no se marca ninguno |
| `alertas[].leido` | `/flota`. Vuelve a `false` si el aviso pasa otra vez |
| `agenda[].llevar` | `/flota`, solo técnico y administrador. La misma lista que da la visita |
| `red` | Entra en `POST /sistemas` y `PUT /sistemas/:id` (técnico y administrador). Sale en la ficha |
| `casos[].medir[].falta` = `red` | Ficha |
| `corrientesCalculadas` `{calle, casa, inversor}` | `lectura`, en la ficha y por SSE |
| `rendimiento.motivo` = `averiado` | `/flota` y listas |

Migración `0010`: tabla `avisos_leidos`, `sistemas.red` y `alertas.strings` (se rellena desde el texto de los avisos que ya los nombraban).

## Un string caído

A la media hora de sol sin corriente sale **un** aviso, y de él salen el caso, la lista, la campana, el estado y la frase:

```json
{"titulo":"String 1 sin corriente","detalle":"Los demás sí producen.","tecnico":"Corriente 0 A · Sin corriente: String 1"}
{"titulo":"Parte de tus paneles no produce","detalle":"Los demás sí producen. Escríbenos y lo revisamos.","tecnico":null}
```

(técnico y cliente). Se va con la primera lectura en que vuelve a dar (0,5 A o más). Si luego lo dice el inversor, es el mismo aviso, con su código. Si el equipo lo marca como crítico, se queda con su frase. De noche y en sistemas de una sola entrada no se decide nada.

## Avisos repetidos

El mismo aviso que se va y vuelve el mismo día se reabre: «El inversor reporta una falla 21 veces hoy». Una línea en la actividad y en el historial; la gravedad es la de ahora. Cada vuelta queda guardada con su hora. Al día siguiente es un aviso nuevo.

## La red y el breaker

```json
"red": {"tensionFasesV":208,"tensionNeutroV":120,"fases":3,"frecuenciaHz":60,"origen":"anotada","anotadaPor":"Instalador de demostración","fecha":null}
```

- El rango sale **solo de lo anotado**: L1-L2 y L1-N, cada una con su medida (`tension_calle` y `tension_calle_ln`). Para 240 y 120 V, los de la plantilla (208–252 y 108–132); para las demás, ±10 %.
- Sin anotar: «Tensión en el breaker de entrada (falta anotar la red)», sin rango.
- Sin anotar, al técnico y al administrador les llega `origen: "propuesta"`, sacada de lo medido en 30 días. No sirve de valor esperado.
- Es un campo aparte; `tensionFasesV`, `tensionNeutroV` y `fases` dan el `voltaje` y las `fases` de `packages/instalacion`.

## Amperios

`{"calle":6.2,"casa":3.7,"inversor":null}`: potencia y tensión **de la misma lectura**, suponiendo fases parejas y factor de potencia 1. Sin red anotada no viene el campo. Nulo: falta una de las dos, o la tensión medida no es ninguna de esa red. No hay ningún equipo que las dé todavía.

## Rendimiento

Ausente si la semana no llega hasta ayer (`sin_datos`: Villa Coral) o si está averiado o con una falla crítica ahora (`averiado`: Haina). El componente de salud «Produce el X % de lo esperado», de 30 días, no cambia.

## Lo demás de la lista

- **Cortes contra `llegadas`:** arreglado en la 08; ahora con prueba.
- **Cotización sin fecha, equipos sin «quién instaló»:** la siembra actual ya los pone. La demo conectada es anterior: `pnpm demo --sembrar`.
- **`inversor.temperatura` en el histórico:** una línea en `apps/emulador/src/historico.ts`. También se arregla al volver a sembrar.
- **Visitas cerradas hoy** (`hechas`, 08), **serie y quién instaló** (`equipos[]` de la ficha): ya estaban.
