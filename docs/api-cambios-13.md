# API, entrega 13: la visita, la reserva y los límites del inversor

Migración `0017_visita_y_reserva`: `hallazgos.queda`, `visitas.soltada`, `visitas.quitados`, `ausencias.nota` y `sistemas.reserva_pct`. Lo que ya había queda igual.

| Ruta | Quién | Qué |
|---|---|---|
| `PUT /hallazgos/:id` | quien va a la visita, y la oficina | Además de `equipoId` y `descartar`: `tipo`, `severidad`, `titulo`, `descripcion`, `queda` |
| `DELETE /hallazgos/:id` | quien va a la visita, y la oficina | Quita uno anotado por error |
| `POST /visitas/:id/soltar` `{ "id": "…", "dia": "2026-12-27", "motivo": "Esta se alarga" }` | el técnico que la lleva | Vuelve a estar por agendar |

## Hallazgos

- `clienteId` pasa a ser el `id`. Sin señal ya se puede corregir, quitar o ponerle fotos (`hallazgo:<clienteId>`) sin esperar la respuesta. Solo si ese identificador ya existe en otra visita se le da otro: manda el `id` de la respuesta.
- `queda`: `aqui`, `pendiente` o nulo. Lo que queda `aqui` no pide otra visita y, al cerrarla, pasa a `resuelto`. Se puede mandar al anotarlo.
- `campo`: la pregunta de la que salió; nulo si lo anotó alguien por su cuenta.
- El técnico corrige y quita hasta enviar la visita; la oficina, hasta cerrarla. De qué equipo es y descartar siguen como estaban.
- Quitarlo dos veces contesta 200. Si después llega el envío que lo creaba, 409 `quitado`: no revive.
- Sus fotos se quedan en la visita, sin él.

No se quita, y el mensaje dice por qué:

| Código (409) | Cuándo |
|---|---|
| `cotizado` | Está en una cotización. Tampoco se corrige lo que dice |
| `con_visita` | Ya hay una visita para arreglarlo |
| `sale_de_pregunta` | Sale de una respuesta: se corrige la respuesta. Lo mismo al cambiar el texto de la mejora propuesta |
| `enviada`, `bloqueada` | La visita ya se envió o se cerró. Si no es suya, 403 `no_es_tu_visita` |

## Un equipo fuera del catálogo

En un cambio, `catalogoId: null` y `modelo` con lo que dice la placa; `marca` si se ve. Al agregar hace falta `tipo` (`panel`, `inversor`, `bateria`, `otro`); el que reemplaza es de lo mismo que el que sale. Al cerrar entra en la ficha con `catalogoId` nulo, sin datos de fábrica y con `marca` vacía si no se dijo.

De él no se sabe la potencia. Por eso, si uno de los paneles, inversores o baterías no está en el catálogo, el total de ese tipo sale nulo: antes salía la suma de los demás.

## Soltar una visita

- `id` lo pone el teléfono. Repetir la petición no la suelta otra vez, aunque la oficina ya se la haya vuelto a poner.
- `dia` es el que veía el técnico. Si ya es otro, 409 `cambio`. Si ya empezó, 409 `ya_empezada`. Quien acompaña no la suelta: 403 `no_es_tu_visita`.
- Pierde el técnico, el día, lo dicho al cliente y su confirmación. **Al cliente no se le avisa: lo hace la oficina.**
- `soltada` (`quien`, `motivo`, `dia`, `fecha`) sale en las visitas de `/agenda` y en el resumen de la visita mientras siga sin día. Al cliente no le llega.
- `POST /agenda/no-puedo` admite `nota`. Sale en la ausencia y como `soltada` en cada visita que llevaba.

## Lo que puso el inversor

`delInversor` en la visita: las claves de las respuestas que puso una lectura y nadie ha tocado. Nulo si no se sabe. Al cliente no le llega.

## La reserva de la batería

`reservaPct`, de 0 a 95, en el alta y en `PUT /sistemas/:id`; `null` la borra. La anotan la oficina y el técnico, y sale en el sistema y en su ficha. Es hasta dónde baja la batería **en un apagón**, no lo que se guarda mientras hay luz de la calle.

- `/bateria` trae `ahora.reserva: { "pct": 10, "supuesta": true }`, y la situación, `reservaSupuesta`. Sin anotar se usa el 10 % de siempre (`BATERIA_MINIMO_PORCIENTO`).
- Se acabó sacarla del registro de apagado del inversor. Ese registro solo sirve ya para saber si la batería se agotó.
- En la reserva y sin que salga nada, la casa sale apagada. Si la batería aún da luz, manda lo medido.

## Lo que admite el inversor

Tensión máxima y corriente por entrada de 12 inversores de la demo, de la hoja del fabricante. El enlace va en `datasheetUrl`, en `packages/catalog/data/equipment.json`.

- `corrientesPorEntradaA`: la de cada entrada, en su orden. Si no son iguales, `corrientePorEntradaA` es nula.
- **Sin dato:** Huawei SUN2000-80K-MGL0 (no se encontró su hoja) y la corriente del WeCo XT-6K.
- El SUN2000-20KTL-M3 lleva 800 V, de la hoja de Huawei para Latinoamérica. La de Japón dice 750 V, según el buscador: no se pudo abrir.

## Cómo lee el Link

`via` (`bluetooth`, `rs485`, `red`) está también en `monitoreo`, que llega con el sistema y con `/flota`. Ya estaba en `diagnostico.via` de `GET /sistemas/:id/monitoreo`.

## Demostración

Villa Naco (12 %), Colmado La Esquina (20 %) y Finca El Limón (15 %) tienen la reserva anotada; las demás, no. Colmado La Esquina tiene una visita que su técnico soltó ayer. En la última revisión de Finca Arroyo Hondo hay un hallazgo que quedó arreglado allí.
