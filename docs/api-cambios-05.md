# API: el monitoreo como un equipo más, y volver a leer en la visita

Dos migraciones, que se aplican solas al arrancar:

- `0005_monitoreo_como_equipo`: tablas `link_cortes` y `ordenes_link`, y `links.registrado_desde`.
- `0006_releer_en_la_visita`: `visitas.lecturas_anteriores` y `visitas.del_inversor`.

Los ejemplos son respuestas reales sobre la demostración recién sembrada en PostgreSQL (todo ficticio), recortadas: `…` marca lo quitado.

## Qué hay

| Ruta | Cliente | Técnico | Admin |
|---|---|---|---|
| `GET /sistemas/:id/monitoreo` | sí, sin diagnóstico | sí | sí |
| `POST /sistemas/:id/monitoreo/ritmo` | no (403) | sí | sí |
| `POST /sistemas/:id/monitoreo/identificar` | no (403) | sí | sí |
| `POST /visitas/:id/lectura` | no (403) | solo quien la atiende | solo si la atiende |

Lo ajeno contesta 404. Un sistema sin Link: 409 `sin_link`.

Las cuatro están en `POR_ADOPTAR`: la demostración de `apps/app` no las tiene que hacer todavía.

`Monitoreo` (en `Sistema`, el resumen y el SSE) gana `desde` (desde cuándo está conectado o sin conexión), `salida` (`ethernet`, `wifi`, `movil` u `otra`) y `version`. Nulos si no se saben.

## La ficha

### `GET /sistemas/:id/monitoreo`

Al cliente (`diagnostico` y `ajustes` llegan nulos):

```json
{ "sistemaId": "11e45693-…",
  "monitoreo": { "linkId": "EL-DEMO-0002", "enLinea": true, "origen": "emulado", "metodo": "qr", "inversorDetectado": "LuxpowerTek 10K",
    "ultimaLectura": "2026-12-26T16:00:00.000Z", "desde": "2026-12-14T04:32:00.000Z", "salida": "wifi", "version": "0.1.0" },
  "imagen": "electsun-link",
  "senalDbm": { "valor": -58, "tipo": "medido" },
  "disponibilidad": { "fraccion": { "valor": 0.9989, "tipo": "calculado" }, "desde": "2026-11-26T16:00:00.000Z", "dias": 30 },
  "cortes": [ { "desde": "2026-12-14T04:08:00.000Z", "hasta": "2026-12-14T04:32:00.000Z", "minutos": 24 }, "…" ],
  "diagnostico": null, "ajustes": null }
```

Al técnico y al administrador, además:

```json
"diagnostico": { "fase": "leyendo", "puerto": "/dev/ttyUSB0", "chip": "CH340 · USB Serial", "baudios": 19200, "paridad": "N", "direccion": 1,
  "perfil": { "id": "luxpower-sna", "version": "0.1.0", "marca": "LuxpowerTek" },
  "confianza": { "valor": { "valor": 1, "tipo": "calculado" }, "puntos": 17, "umbral": 6, "segundo": { "perfil": "luxpower-lxp", "puntos": 3 } },
  "equipo": { "marca": "LuxpowerTek", "modelo": "10K", "serie": "DEMO-LAVEGA-01", "firmware": null },
  "ritmoS": 5, "enCola": 0, "lecturas": { "buenas": 103423, "fallidas": 257, "ilegibles": 51, "desde": "2026-12-20T16:00:00.000Z" },
  "respuestaMs": 511, "otroEquipo": false, "ip": "192.168.1.22" },
"ajustes": [ { "id": "ac13be9e-…", "pedido": "2026-11-16T16:00:00.000Z", "quien": "Daniela Demo", "accion": "identificar", "segundos": null, "estado": "hecho", "error": null } ]
```

- **Sin conexión** llegan nulos `fase`, `enCola`, `respuestaMs`, `otroEquipo` y la señal (`sin_datos`): son de «ahora». El puerto, el perfil y el ritmo son los últimos conocidos.
- **Señal**: solo con Wi-Fi. La de un módem LTE el Link no la lee: ausente (`sin_medida`).
- **Disponibilidad**: fracción del tiempo conectado en los últimos 30 días, sin contar lo de antes de empezar a anotar ni de antes de llegar a ese sistema. Con menos de una hora, `sin_historia`.
- **Cortes**: se abre cuando el Link se despide, se cierra su conexión, o lleva 10 minutos sin verse; se cierra cuando vuelve. Los de menos de un minuto cuentan en el porcentaje y no salen en la lista. Reiniciar el servidor no apunta cortes. La lista no tiene tope.
- **Links que ya existían**: su historia empieza en la primera conexión tras la migración.
- `confianza` es nula si no hay perfil que lo reconozca.
- `imagen` es `electsun-link`, del juego de `packages/escenas`.

### Órdenes

`POST …/monitoreo/ritmo` con `{ "segundos": 10 }` (2 a 300) y `POST …/monitoreo/identificar` sin cuerpo. Devuelven el ajuste, que queda también en `ajustes` (los últimos 20):

```json
{ "id": "edf18fa6-…", "pedido": "2026-12-26T16:00:00.000Z", "quien": "Rafael Demo", "accion": "ritmo", "segundos": 10, "estado": "hecho", "error": null }
```

- Se espera la respuesta del Link hasta `ESPERA_ESCANEO_MS` (45 s). Si no llega, `pendiente`; una respuesta tardía la cierra. `fallido` trae `error`.
- Sin conexión: 409 `sin_conexion` y no se anota.
- Las dos son del Link. `identificar` vuelve a buscar el inversor leyendo (funciones 3 y 4); ninguna escribe en él.
- En la demostración, los Link ficticios (`EL-DEMO-…`) dan la orden por hecha.

## Lo que publica el Link

`MsgEstado` gana campos, todos opcionales. Se manda al conectar, al cambiar de fase y cada 60 s. Grabado en la prueba del Link (red simulada; aquí con el puerto y la IP cambiados):

```json
{ "v": 1, "ts": "2026-12-26T13:56:59.410Z", "enLinea": true, "firmware": "0.1.0", "inversorDormido": false, "plataforma": "linux", "ip": "192.168.1.23",
  "senal": -61, "enCola": 0, "red": "wifi", "fase": "leyendo", "ritmoS": 5, "adaptador": { "puerto": "/dev/ttyUSB0", "chip": null },
  "lecturas": { "buenas": 1, "fallidas": 0, "ilegibles": 0 }, "arrancado": "2026-12-26T13:56:59.209Z", "respuestaMs": 25, "otroEquipo": false }
```

- `red` y `senal` salen de `/proc` y `/sys` (`apps/link/src/red.ts`), sin ejecutar nada ni preguntar fuera.
- `lecturas` cuenta desde `arrancado`. `ilegibles`: llegaron bytes sin sentido o de otro equipo.
- El ritmo puesto desde el servidor se guarda en `ajustes.json` y sobrevive a un reinicio; `--ritmo` en la orden de arranque manda sobre él.
- `MsgOrden` `identificar` gana `forzar`: busca de nuevo aunque lo que hay conteste.
- Al despedirse (`enLinea: false`) el servidor conserva lo último que sabía.

## Volver a leer en la visita

### `POST /visitas/:id/lectura`

Devuelve la visita. `lecturaInversor` es la vigente y `lecturasAnteriores`, las que dejó atrás, de la más vieja a la más nueva; el informe las trae (al cliente, solo lo que puede ver). Con la demostración, la segunda vez, habiendo corregido a mano la carga de la batería a 70:

```json
{ "lecturaInversor": { "ts": "2026-12-26T18:10:00.000Z", "valores": { "pv.potencia": 3100, "bateria.soc": 72, "…": "…" } },
  "lecturasAnteriores": [ { "ts": "2026-12-26T18:00:00.000Z", "valores": { "pv.potencia": 2400, "bateria.soc": 64, "…": "…" } } ],
  "respuestas": { "potencia_fv": 3.1, "energia_hoy": 12.3, "temp_inversor": 45, "soc#0b09445f-…": 70, "…": "…" } }
```

| Caso | Respuesta |
|---|---|
| La visita no está en curso | 409 `no_en_curso` |
| No es quien la atiende (también el administrador, si la visita es de otro) | 403 `no_es_tu_visita` |
| No hay lectura reciente | 409 `sin_lectura`, «El inversor no contesta: no hay una lectura reciente.» No se guarda nada |
| La misma lectura de antes (dos toques) | 200, sin apuntarla otra vez |

- Solo cambia las respuestas vacías y las que puso una lectura y nadie ha tocado. Lo que llega por `responder` es del técnico, **aunque coincida** con lo leído.
- Lo que la lectura nueva no trae se queda como estaba. Un cero medido vale; de noche no toca los strings.
- Los borradores de hallazgo siguen a las respuestas, igual que al escribirlas.
- Visitas empezadas antes de la migración: se toma por del inversor lo que sigue igual que su lectura.
- Reprogramar la visita olvida las lecturas, como ya hacía con la primera.

**Para `apps/app`:** `useLecturaVisita` hoy escribe las medidas con `responder`, así que el servidor las da por hechas a mano. Al adoptarlo, que llame a esta ruta.

## Tiempos

PostgreSQL 18, demostración con flota (12 sistemas), 25 repeticiones, mediana / peor:

| Llamada | ms |
|---|---|
| Ficha, administrador | 3 / 7 |
| Ficha, cliente | 2 / 3 |
| Ficha de un Link con 2 000 cortes y 5 000 órdenes en el mes (172 KB) | 9 / 16 |
| `GET /sistemas`, administrador | 34 / 259 |
| Visita con su informe | 4 / 5 |
| Releer | 7 / 9 |

`/sistemas` y las demás listas que llevan `Monitoreo` hacen una consulta más por sistema con Link (`desde`); no se ha vuelto a medir con 100 sistemas.

## Pruebas

- Nuevas: `apps/api/test/monitoreo.test.ts` (12) y `releer.test.ts` (7).
- Ampliadas: `apps/link/test/link.test.ts` (estado, ritmo tras reinicio, `forzar` y que solo lee, salida a internet), `migracion` (0005 y 0006 sobre datos), `permisos`, `dinero` y `listas`.
- La prueba del bloqueo de escritura y `packages/modbus` no se tocan.
