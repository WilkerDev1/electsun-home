# API 29: deshacer una respuesta anotada, y números de cotización que no se repiten

Migración `0031` (tabla `contadores`).

## Deshacer lo que anotó la oficina

`DELETE /cotizaciones/:id/dicho` (oficina), hasta 24 h después, como los cobros y los envíos. La cotización vuelve a `enviada`; si nació un cobro, queda **anulado** (no se borra); queda en el historial quién lo deshizo.

No se puede (`409`): `la_contesto_el_cliente` (la respondió él en su app), `ya_cobrado`, `con_visita` (hay una visita puesta por ella: cancelarla antes), `ya_hecha`, `ya_cotizado` (tras un «no» se hizo otra por lo mismo), `sin_respuesta`, `fuera_de_plazo`. Las anotadas antes de este cambio dan `fuera_de_plazo`.

## Borrar y numerar

- `DELETE /cotizaciones/:id` solo borra un borrador que nunca salió. El que se envió y se retiró contesta `409 ya_salio` y se queda, con su rastro.
- El número de una cotización borrada no se vuelve a dar.

## Pendiente en la app

El botón «deshacer» en las que llevan `anotada`, y no ofrecer «borrar» cuando conteste `ya_salio`.
