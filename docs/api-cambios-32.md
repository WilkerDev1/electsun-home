# API 32: los cabos de las pantallas

Sin migración. Todo es añadido u opcional: la app publicada funciona igual.

## Antes de probar a romperlo (solo la oficina)
En las tres listas de cotizaciones, la ficha del cliente y lo que contestan las rutas de cotizar:
- `salio`, en cada borrador: `true` si ya se envió alguna vez, así que borrarlo da `409 ya_salio`.
- `noSeDeshace`, en las que llevan `anotada`: `null` si la respuesta todavía se deshace; si no, el código del 409 (`ya_hecha`, `con_visita`, `ya_cotizado`, `ya_cobrado`, `fuera_de_plazo`).

La ficha del sistema no lleva borradores ni `anotada`: trae `noSeDeshace` solo en las que la oficina contestó.

Sale de la misma función que decide el 409. Es lo de cuando se preguntó: el 409 sigue mandando.

## Plazo al cotizar un hallazgo
`POST /hallazgos/:id/cotizacion` admite `vence`. Sin él, 30 días. Uno pasado: `400 fecha_pasada`.

## Escaneo
`idModbus`: la dirección a la que se preguntó, o `null` si no se sabe. Los escaneos de antes no lo traen.

## Quién es cada dirección, sin volver a vincular
`PUT /sistemas/:id/vinculo/canales` (oficina y técnico del sistema), `{ canales: [{ idModbus, inversorId }] }`. Con varios Link, `?link=`. Contesta el monitoreo.

Como al vincular: la lista sustituye a lo dicho antes, y lo que no se nombra queda sin dueño. Lo ya guardado de un inversor se queda con él; lo de una dirección sin dueño pasa al que se diga. Errores: `sin_link`, `cual_link`, `un_solo_inversor`, `repetido`, `direccion_desconocida`, `inversor_desconocido`, `inversor_con_link`.

Vale también para `POST /vinculo` con `canales`: la dirección que no cambia ya no olvida qué aparato se le había visto.

## Pendiente en la app
Usar los campos en los botones «borrar» y «deshacer», el plazo al cotizar un hallazgo y la pantalla para asignar direcciones.
