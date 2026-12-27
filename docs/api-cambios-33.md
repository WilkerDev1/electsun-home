# API 33: los cabos de uso

Sin migración. Todo es añadido u opcional: la app publicada funciona igual.

## El día de una cotización que se suma a una visita
`visita` de una cotización aceptada (rutas y listas de cotizaciones) sale ya de la agenda, no solo de lo guardado en la visita: si se sumó a una visita puesta, la trae (`id`, `programada`). Si la visita se cancela, vuelve a `null`. Al cerrarse, sigue nombrándola si quedó hecha; si el técnico dijo que no, vuelve a `null` y a lo pendiente por agendar.

Solo entran en la agenda las cotizaciones de un hallazgo, como hasta ahora. La ficha del sistema sigue sin traer `visita`.

## «¿Quedó hecho?»
El teléfono guarda cada respuesta en las notas de campo de la visita (`PUT /visitas/:id/campo`, `notas`), con la clave `sumado:<id del motivo>` y el valor `si` o `no`. Lo que dice `si` va además en `resueltos` del «terminé». En `cierre.pendientes` (solo oficina y técnico) salen también los `no`.

## Un cobro del plan
`Factura` y las filas de `/listas/facturas` pueden traer `apuntada` (fecha y hora en que se apuntó). Solo los del plan apuntados desde ahora: `emitida` sigue siendo el primer día de su período.

El apunte queda en el registro (`que: 'cuota_apuntada'`), con quién: el de la oficina o «Automático».
