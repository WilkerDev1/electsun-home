# API: los datos del diseño, la ficha sin Link y la búsqueda del inversor

Una migración, que se aplica sola al arrancar: `0007_preparar_la_visita` (`visitas.duracion_min` y `visitas.llevar`). Las visitas que ya había quedan con las dos vacías.

Los ejemplos son respuestas reales sobre la demostración recién sembrada en PostgreSQL (todo ficticio), recortadas: `…` marca lo quitado. Todo lo nuevo es opcional en el contrato, para que la demostración de `apps/app` compile sin tocarla.

## Qué cambia

| | Cambio |
|---|---|
| `Monitoreo` (sistema, resúmenes, SSE y ficha) | `senalDbm`, `enCola`, `llegaron` |
| `SistemaResumen` | `foto` |
| `VisitaResumen` | `duracionMin`, `tramo` |
| `Visita` | `llevar` |
| `EntradaVisita` | `duracionMin` |
| `PUT /visitas/:id/preparacion` | nueva: admin y técnico; el cliente, 403; lo ajeno, 404. En `POR_ADOPTAR` |
| `GET /flota` | el técnico recibe cotizaciones, sin importes |
| `GET /sistemas/:id/monitoreo` | sin Link, 200 con `monitoreo: null`; 50 cortes y `totalCortes` |

## Monitoreo

`monitoreo` dentro de `GET /sistemas/:id`:

```json
{ "linkId": "EL-DEMO-0002", "enLinea": true, "…": "…", "salida": "wifi", "version": "0.1.0",
  "senalDbm": -58, "enCola": 0, "llegaron": {"hoy": 1, "dias30": 1} }
```

Otro, con tres mensajes en cola y uno de sus cuatro tramos sin lectura:

```json
"senalDbm": -67, "enCola": 3, "llegaron": {"hoy": 0.75, "dias30": 0.75}
```

- `senalDbm` y `enCola` son de «ahora»: sin conexión, nulos. La señal solo llega por Wi-Fi.
- `llegaron` va de 0 a 1 y es la parte de los tramos de 5 minutos esperados que trajo lectura. Sin batería solo se esperan los de sol: de noche el inversor se apaga. `hoy` es nulo hasta que hay un cuarto de hora que medir. `dias30` junta los días enteros desde que el equipo está en ese sistema (un día del que no llegó nada cuenta 0) y lo de hoy, con su peso.

## La ficha sin Link y los cortes

`GET /sistemas/:id/monitoreo` de un sistema sin equipo:

```json
{"sistemaId": "547ab2bc-…", "monitoreo": null, "imagen": "electsun-link", "senalDbm": {"valor": null, "motivo": "sin_datos"}, "disponibilidad": {"fraccion": {"valor": null, "motivo": "sin_historia"}, "desde": null, "dias": 0}, "cortes": [], "totalCortes": 0, "diagnostico": null, "ajustes": null}
```

Las órdenes (`ritmo`, `identificar`) siguen contestando 409 `sin_link`, y la excepción de `listas.test.ts` está quitada. `cortes` trae los 50 más recientes; `totalCortes`, cuántos hubo en los 30 días.

## Preparar la visita

`GET /visitas/:id` (el cliente recibe `llevar: null`):

```json
{ "duracionMin": 120,
  "llevar": [
    {"id": "multimetro", "tipo": "herramienta", "nombre": "Multímetro", "cantidad": 1, "listo": false, "por": "visita"},
    {"id": "candado", "tipo": "herramienta", "nombre": "Candado de bloqueo", "cantidad": 1, "listo": false, "por": "visita"},
    {"id": "crimpadora", "tipo": "herramienta", "nombre": "Crimpadora MC4", "cantidad": 1, "listo": false, "por": "visita"},
    {"id": "link-repuesto", "tipo": "pieza", "nombre": "Electsun Link de repuesto", "cantidad": 1, "listo": false, "por": "aviso"},
    {"id": "llave-bornes", "tipo": "herramienta", "nombre": "Llave aislada para bornes", "cantidad": 1, "listo": false, "por": "equipo"},
    "…" ] }
```

`PUT /visitas/:id/preparacion`, con lo que cambió:

```json
{ "duracionMin": 150,
  "llevar": { "multimetro": { "listo": true }, "escalera": { "quitar": true } },
  "nuevos": [ { "id": "6b0f2f3e-…", "tipo": "pieza", "nombre": "Abrazaderas", "cantidad": 12 } ] }
```

Contesta la visita entera (aquí, tres de sus 14 cosas):

```json
{ "duracionMin": 150,
  "llevar": [
    {"id": "multimetro", "tipo": "herramienta", "nombre": "Multímetro", "cantidad": 1, "listo": true, "por": "visita"},
    {"id": "pinza", "tipo": "herramienta", "nombre": "Pinza amperimétrica DC", "cantidad": 1, "listo": false, "por": "visita"},
    {"id": "6b0f2f3e-…", "tipo": "pieza", "nombre": "Abrazaderas", "cantidad": 12, "listo": false, "por": "mano"},
    "…" ] }
```

- **Duración**: la que se diga al programar o al preparar (15 a 720 minutos); si nadie la dice, 90 la preventiva, 120 la correctiva y 240 la puesta en marcha.
- **Qué llevar** sale de una tabla (`dominio/llevar.ts`): lo de siempre (incluido lo necesario para cortar y comprobar que no hay tensión), lo del tipo de visita, lo del aviso o hallazgo que la motivó y lo de sus equipos. `por` dice cuál. No son pasos de trabajo, y la tabla la tiene que revisar un técnico de Electsun.
- Hasta que alguien la toca, la lista se propone en cada consulta; con la primera marca o cambio queda guardada.
- **Sin señal**: cada cosa va por su `id` y lo nuevo trae el `id` que le puso el teléfono, así que mandar el mismo lote dos veces no cambia nada, y una marca atrasada no devuelve lo que ya se quitó.
- Cerrada o cancelada: 409 `bloqueada`. Máximo 100 cosas.

## Agenda

`GET /visitas/pendientes` (y `agenda` de `/flota`):

```json
[ {"id": "fb97cf8c-…", "programada": "2026-12-28T13:00:00.000Z", "duracionMin": 150, "tramo": null},
  {"id": "4d3d16fa-…", "programada": "2026-12-28T13:00:00.000Z", "duracionMin": 90, "tramo": {"desdeVisitaId": "fb97cf8c-…", "km": 199.9, "estimado": true}},
  {"id": "31f7976a-…", "programada": "2026-12-28T14:00:00.000Z", "duracionMin": 120, "tramo": {"desdeVisitaId": "4d3d16fa-…", "km": 199.9, "estimado": true}}, "…" ]
```

`tramo` es la distancia desde la parada anterior del mismo técnico ese día: línea recta × 1.3, con `estimado: true`. Nulo en la primera y sin técnico. Sin servicio de rutas ni minutos de viaje.

## Foto del sistema y cotizaciones del técnico

`foto` en `GET /sistemas/:id` (y en `/sistemas`):

```json
"foto": "/api/fotos/6751ccd7-3d07-4161-8b93-f1350ada1bba"
```

`GET /flota` del técnico:

```json
{ "cotizaciones": [ {"id": "a9d9a64d-…", "numero": "COT-DEMO-0001", "sistemaId": "c97a42fa-…", "sistema": "Villa Naco", "moneda": null, "total": null, "estado": "enviada", "vence": "2027-01-15"}, "…" ],
  "facturas": null }
```

- `foto` sale de la visita **cerrada** más reciente que tenga alguna; dentro de ella, paneles después, paneles antes, equipos después o inversor antes. La sirve `/api/fotos/:id`, con los mismos permisos que el sistema: el cliente puede abrirla.
- El técnico ve las cotizaciones enviadas y aceptadas de sus sistemas, con estado y fechas; `total` y `moneda`, nulos. `facturas` sigue nulo.

## El Link

Comprobado contra un inversor de mentira por puerto virtual y contra `apps/emulador` (una instancia aparte).

1. **Dirección distinta de 1** (cierto para todo lo que no sea Luxpower): no lo encontraba nunca. Ahora, si en las direcciones de fábrica no contesta nadie, la segunda búsqueda (y una de cada tres desde ahí) sigue con las direcciones 2 a 10, a la velocidad de cada perfil. Van detrás de todo lo probable y no cambian su orden: el arranque normal tarda lo mismo.
2. **Cambiar de inversor sin cerrar el puerto** (cierto): además de tardar 20 vueltas, si el nuevo contestaba en la misma dirección se leía con el mapa del anterior **sin límite**, y podía contar un «sin red eléctrica» falso. Ahora comprueba que sigue siendo el mismo (la serie; sin serie, las pruebas de su perfil) tras cualquier silencio, cada minuto y antes de dar un aviso nuevo, y vuelve a identificar a la segunda negativa. Tras 30 s callado vuelve a buscar, sin esperar las 20 vueltas (salvo dormido de noche).

Contra el emulador (al cambiar de combinación recrea el puerto, así que el cambio **sin cerrarlo** solo está probado con el inversor de mentira):

| Caso | Tarda |
|---|---|
| Arranque normal (Deye, dirección 1) | 28 s (lo de fábrica se busca en el mismo orden que antes) |
| Cambio de inversor | 33 a 50 s, sin avisos falsos |
| Primer arranque en la dirección 7 | 87 s |
| Reinicio, ya sabiendo que está en la 7 | 32 s |
| Le cambian la dirección a 5 mientras lee | 137 s |
| Comprobar que es el mismo | una lectura, en las 12 combinaciones; con otra serie dice que no |

De cada búsqueda, unos 25 a 30 s son reconocer al que contesta (se le hacen las pruebas de todos los perfiles y las que ignora agotan su espera); ya pasaba y no lo he tocado. Cada dirección extra cuesta 2.6 s.

`Vista` (`ventana.ts`):

- `equipo` se conserva mientras reconecta, con `visto` (cuándo contestó por última vez). Si está o no, lo dice `fase`.
- `busqueda`: `null`, o `{ van, lista: [{ baudios, id }] }` mientras busca. `lista[van]` es la que está probando; `id: null` es la trama de Luxpower, que no necesita dirección.

Solo lecturas; la prueba del bloqueo de `packages/modbus` pasa.

## Pruebas

- API: 699 pruebas, todos los archivos en verde sobre PostgreSQL 18. Sobre PGlite, también (en la pasada completa falló una de `flota.test.ts` que aún exigía cotizaciones nulas al técnico; corregida y repetida).
- `packages/modbus` 202 (con la del bloqueo), `apps/link` 34, `apps/lab` 33, `apps/app` 197 sin tocarla, contratos 14, `sol` 5.
- `apps/emulador`: solo `combinaciones.test.ts`, 51, que es la que mueve el Link.
- Tipos limpios en todos los paquetes; contratos regenerados.

## Tiempos

Sobre PostgreSQL, con la demostración (12 sistemas), mediana (y peor) de 15 a 25 peticiones:

| Petición | Mediana | Peor |
|---|---|---|
| `GET /sistemas (admin)` | 48.1 ms | 52.5 ms |
| `GET /sistemas/:id (flota)` | 6.5 ms | 9.6 ms |
| `GET /flota (admin)` | 10.1 ms | 13.8 ms |
| `GET /flota (técnico)` | 8.1 ms | 8.7 ms |
| `GET /visitas/pendientes` | 14.4 ms | 17.4 ms |
| `GET /visitas/:id` | 4.9 ms | 5.7 ms |
| `PUT /visitas/:id/preparacion` | 5.9 ms | 7.9 ms |

`GET /sistemas` sube de 34 a 48 ms con 12 sistemas: es `llegaron`, que se calcula por sistema (unas tres consultas cada uno). Si la lista no lo va a enseñar y la flota crece, se puede dejar solo en el detalle.
