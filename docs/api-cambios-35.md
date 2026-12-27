# API 35: los menús

Sin migración. Todo es añadido: la app publicada funciona igual.

| Ruta | Qué cambia |
| --- | --- |
| `GET /listas/alertas` | Filtros `provincia`, `tecnico` (id del técnico asignado al sistema), `antes` (las que empezaron antes de ese momento) y `vencimientos` (`false`: sin garantías ni contratos por vencer). `opciones.provincia` dice cuántas hay de cada una. Al cliente, `tecnico` no le devuelve nada. |
| `GET /listas/equipos` | Filtro `catalogo` (id del modelo). La respuesta trae `modelos`: de cada uno, en cuántos sistemas de los que ve esa cuenta está y cuántas unidades suman. No cambia con los filtros. |
| `GET /flota` | `alertas` llega hasta 1000 para el técnico y la oficina (eran 50): el menú las cuenta y Alertas las enseña todas. El cliente sigue en 50. |
| `GET /flota` | `sistemas[].averiado`: motivo y desde cuándo, si alguien lo marcó a mano. Al cliente no le llega ahí. |

## Qué usa cada pantalla
- **Alertas**: lo de ahora sale de `flota`, también sin señal; lo que ya pasó y las veces anteriores, de `listas/alertas`.
- **Catálogo**: `catalogo` y `listas/equipos`.
- **Por vencer, Visitas por hacer, Electsun Link**: `flota`. Las visitas hechas, de su lista.

El número del menú es el de líneas de la pantalla. Un apagón o un voltaje malo que empieza en varios sistemas a menos de 6 km y de 20 minutos es una sola línea.
