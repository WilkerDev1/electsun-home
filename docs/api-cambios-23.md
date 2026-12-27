# API 23: cotizaciones en borrador, y la respuesta que anota la oficina

Migración `0030` (tres columnas y un índice). Sin usar lo nuevo, las respuestas son las de antes.

## Crear

`POST /clientes/:id/cotizaciones` y `POST /hallazgos/:id/cotizacion` aceptan:

- `borrador: true`: se guarda sin enviarla. Al cliente no le llega, y la avería sigue por atender. Se envía con `POST /cotizaciones/:id/enviar { vence }`.
- `nota` (500 letras): **la lee el cliente**.
- `clienteId` (uuid que pone la app): repetir el envío devuelve la ya guardada. `409 id_usado` si ese identificador es de otra.

## Corregir y borrar un borrador (oficina)

- `PUT /cotizaciones/:id`: `motivo`, `moneda`, `lineas`, `vence`, `nota` (nula o vacía la quita), `duracionMin`. Solo cambia lo que se manda. Cambiar la moneda no convierte los precios.
- `DELETE /cotizaciones/:id`.
- Una enviada contesta `409 no_es_borrador`: se reenvía (si venció) o se hace otra.

Al enviar un borrador de un hallazgo, contrato y garantía se miran con los de ese día.

## Lo que contestó el cliente

`POST /cotizaciones/:id/dicho { acepta, via? }` (`whatsapp`, `telefono`, `persona`) ya vale para la oficina **también en las de un sistema** (antes `409 con_sistema`), con el mismo efecto en cobros que si lo dice él, y una sola vez (`409 no_pendiente`). Queda `anotada: { quien, cuando, via }`, que solo ve la oficina; lo que él contesta en su app no la lleva. El cliente en una de sistema sigue usando `/respuesta`.

No se anota en una vencida (reenviarla primero) ni se deshace.

## Pendiente en la app

Guardar borrador, corregirlo y borrarlo; el botón «lo dijo por WhatsApp» en las de un sistema; enseñar `nota` al cliente.
