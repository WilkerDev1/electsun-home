# Cambios de API 76: el ahorro sale de dos facturas

Las fuentes y lo que está sin confirmar, en `docs/investigacion/tarifas.md`. Migración `0041_factura_luz`: añade `sistemas.factura_luz`, nulo.

| Dónde | Qué cambia |
| --- | --- |
| `PUT /sistemas/:id/dinero` | Acepta `factura: {distribuidora, codigo} \| null` y `medicionNeta: boolean \| null`. La medición neta se apunta en la instalación, con quién y cuándo. Escribir `tarifaKwh` quita la factura |
| `Dinero.factura` | Tarifa elegida, distribuidora propuesta por el sitio, las dos cuentas de cada mes, crédito, cargo por uso de la red y lo que saldría con cada opción |
| `Dinero.recuperacionEntre` | Las dos fechas entre las que se recupera |
| `Flota.vencimientos.tarifas` | Cuadros que se acaban. Solo al administrador |

- Quien tiene un precio escrito sigue con él: ve las dos cifras y elige.
- Una app anterior sigue leyendo `tarifaKwh`: con factura elegida lleva lo que vale el kWh usado en casa, como estimado.
- El ahorro al año cuenta la temporada. Con precio fijo también cambia.
- Al técnico no le llega nada de esto. Un aislado no lo tiene y contesta 422 si se le pone.
