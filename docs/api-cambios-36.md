# API 36: lo que la ficha necesitaba saber

Tres datos que faltaban. Ninguno cambia lo que ya había: son campos nuevos y opcionales.

| Dónde | Campo | Para qué |
| --- | --- | --- |
| `GET /listas/facturas` | `filas[].deshacerHasta` | Solo a la oficina y solo de un cobro que aún se puede deshacer: hasta cuándo (24 h desde que se apuntó) |
| `GET /listas/solicitudes` | `filas[].deshacerHasta` | De la atendida sin visita que aún se puede volver a abrir (la lista es de la oficina) |
| `PUT /equipos/:id` y lo que devuelve un equipo | `garantias[].da` | Quién da la garantía (fabricante, distribuidor, Electsun). Sin anotar no viene |

La garantía se guarda en la columna `equipos.garantias`, que ya era JSON: no hay migración.
