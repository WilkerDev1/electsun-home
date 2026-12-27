# API 36: lo que la ficha necesitaba saber

Tres datos que faltaban y cómo deshacer entre varias personas. Ninguno cambia lo que ya había: todo es nuevo y opcional.

| Dónde | Campo | Para qué |
| --- | --- | --- |
| `GET /listas/facturas` | `filas[].deshacerHasta` | Solo a la oficina y solo de un cobro que aún se puede deshacer: hasta cuándo (24 h desde que se apuntó) |
| `GET /listas/solicitudes` | `filas[].deshacerHasta` | De la atendida sin visita que aún se puede volver a abrir (la lista es de la oficina) |
| `PUT /equipos/:id` y lo que devuelve un equipo | `garantias[].da` | Quién da la garantía (fabricante, distribuidor, Electsun). Sin anotar no viene |

Y para que dos personas a la vez no se deshagan lo del otro:

| Dónde | Cambio | Para qué |
| --- | --- | --- |
| `POST /facturas/:id/pago` y `POST /solicitudes/:id/atender` | Devuelven `deshacerHasta` | La solicitud, solo si la cerró esa petición: sin él, ya la había cerrado otro |
| `DELETE /facturas/:id/pago` y `DELETE /solicitudes/:id/atender` | `?hasta=`, opcional: el `deshacerHasta` que se tenía a la vista | 409 `ya_cambio` si después alguien lo deshizo y lo volvió a hacer. Sin él, como antes: lo último que haya |

Corregir la serie o la fecha de un equipo ya no borra quién da la garantía que salió del catálogo.

La garantía se guarda en la columna `equipos.garantias`, que ya era JSON: no hay migración.
