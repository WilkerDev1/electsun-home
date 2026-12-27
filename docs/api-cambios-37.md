# API 37: cuándo toca el mantenimiento, también a meses vista

Un dato nuevo y opcional. No cambia lo que ya había y no hay migración.

| Dónde | Campo | Para qué |
| --- | --- | --- |
| `GET /flota` | `sistemas[].mantenimiento` | El día en que le toca el mantenimiento, sea cuando sea. Nulo si no hay ninguna visita cerrada desde la que contar |

`vencimientos.mantenimientos` sigue trayendo solo los de los próximos 30 días (es lo que pinta «Por vencer»). La ficha y las listas usaban eso para «Próxima visita» y decían «—» de una casa a la que le toca dentro de seis meses, cuando su dueño ya veía la fecha.

Va también al cliente y al técnico: es la misma fecha que ya ven en la ficha del cliente y en los vencimientos.

## «Próxima visita» de un cliente

En `GET /clientes/:id` (`sistemas[].proximaVisita`) y en `GET /listas/clientes` (`proximaVisita`) ya no cuenta una visita programada sin día. Esa está por agendar y su hora es la de cuando le toca: se enseñaba como una cita («27 jun») después de quitar a su técnico.

## La salud que se propone al validar

`GET /visitas/:id` (`propuesta.salud`) sale de lo medido en los strings y del pico. Con una avería grave sin arreglar ni descartar en esa visita no pasa de 74, el mismo tope que ya tenía la salud del sistema: antes proponía 100 con un borne quemado pendiente. La oficina puede poner otra diciendo por qué.
