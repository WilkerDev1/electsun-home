# API: lo nuevo para la app (auditoría de funciones)

Todos los datos son ficticios. Los campos nuevos de respuesta son opcionales en el contrato; el servidor los manda siempre.

**Para usar una ruta nueva:** borrar su nombre de `PorAdoptar` (`packages/contracts/src/rutas.ts`) y escribirla en la demostración de la app. Mientras esté ahí, la app no la ve y compila igual.

## Rutas nuevas

| Ruta (nombre) | Quién | Entrada → salida |
| --- | --- | --- |
| `PUT /visitas/:id` (`moverVisita`) | técnico, admin | `{ "programada": "2027-01-08T13:00:00Z" }` → visita. Cambiar `tecnicoId`, solo admin |
| `POST /visitas/:id/cancelar` (`cancelarVisita`) | técnico, admin | `{ "motivo": "No había nadie" }` → visita |
| `POST /visitas/:id/cambios` (`agregarCambio`) | técnico, admin | `{ "accion": "retirado", "equipoId": "…", "catalogoId": null, "cantidad": 1, "clienteId": "…" }` → visita entera |
| `DELETE /cambios/:id` (`quitarCambio`) | técnico, admin | `:id` es `cambios[].id` → visita entera. 404 si ya no está |
| `GET /tecnicos` (`tecnicos`) | admin | `[{ "id": "…", "nombre": "Técnico Ficticio", "correo": "tecnico@ejemplo.test", "sistemas": 3 }]` |
| `PUT /sistemas/:id/tecnico` (`asignarTecnico`) | admin | `{ "tecnicoId": "…" }` o `null` → sistema |
| `PUT /sistemas/:id` (`editarSistema`) | técnico, admin | `{ "sector": "Naco", "strings": [{ "id": "…", "mppt": 1, "nombre": "Techo sur", "panelId": "…", "enSerie": 8 }], "cliente": { "correo": "cliente@ejemplo.test" }, "unir": false }` → `{ sistema, avisos }` |
| `PUT /sistemas/:id/contrato` (`editarContrato`) | admin | `{ "contrato": { "nombre": "Plan Ficticio", "vence": "2027-12-31", "cubreMantenimiento": true } }` o `null` → sistema |
| `PUT /equipos/:id` (`editarEquipo`) | técnico, admin | `{ "garantias": [{ "concepto": "Del fabricante", "vence": "2031-05-01" }], "serie": "FICTICIA-1" }` → sistema |
| `PUT /hallazgos/:id` (`editarHallazgo`) | técnico, admin | `{ "equipoId": "…" }` o `{ "descartar": { "motivo": "Falsa alarma" } }` → hallazgo |
| `POST /facturas/:id/pago` (`pagarFactura`) | admin | `{ "fecha": "2026-12-26", "forma": "transferencia" }` (`efectivo`, `tarjeta`, `cheque`, `otro`) → factura |
| `POST /solicitudes/:id/atender` (`atenderSolicitud`) | técnico, admin | `{ "nota": "Se explicó por teléfono" }` → solicitud |
| `GET /sistemas/:id/escaneos` (`escaneos`) | técnico, admin | `[escaneo]`, el último primero (20) |

## Campos nuevos

| Dónde | Campo y ejemplo |
| --- | --- |
| Visita (resumen) | `"porConfirmar": true` (pasó su hora sin empezar: no enseñar la fecha) · `"tecnicoId": "…"` · `"cancelada": { "motivo": "…", "fecha": "…" }` |
| Visita (detalle) | `"sistemaInicial": { "equipos": [...], "strings": [...] }`: el informe sale de aquí; `null` en las antiguas, usar el sistema actual |
| `cambios[]` | `"id": "…"` |
| Hallazgo | `"equipoId": "…"` · `"motivoDescarte": "…"` (al cliente, `null`) |
| Cobertura | `"faltaEquipo": true`: pedir el equipo, no decir «no cubierto» |
| Cotización | `"visita": { "id": "…", "programada": "2026-12-29T13:00:00Z", "porConfirmar": false }` al aceptarla |
| Factura | `"pagada": "2026-12-26"` · `"formaPago": "transferencia"` |
| Solicitud | `"visitaId": "…"` · `"nota": "…"` (al cliente, `null`) |
| Sistema | `"tecnico": { "id": "…", "nombre": "…" }` · `"cuenta": { "correo": "…", "clavePuesta": true, "enlace": { "creadoPor": "…", "creado": "…", "usado": "…" } }` (`enlace`, solo admin) |
| Entradas | `tecnicoId` al programar visita y al crear sistema · `equipoId` al anotar hallazgo |

## Cambios de comportamiento

- **Visitas del cliente:** llegan las cerradas y, sin contenido, todas las `programada`, `en_curso` y `pendiente_validacion`. La app debe leer `porConfirmar`; su detalle sigue dando 404.
- **Cambios de equipo:** usar `agregarCambio` y `quitarCambio`. `guardarCambios` (lista entera) sigue, pero pisa lo de otro.
- **Mover:** solo `programada`, o `en_curso` sin nada anotado, que vuelve a `programada`.
- **Próxima visita:** una reparación no propone otra; `proxima` del informe es la de la agenda o `null`.
- **Un aviso, una visita:** `crearVisita` con un aviso que ya tiene una abierta devuelve esa.
- **Enlace de acceso:** con la clave ya puesta, el técnico recibe 409 `clave_ya_puesta`. Ocultarle el botón si `cuenta.clavePuesta`.
- **Alta de cliente:** `avisos` trae `cliente_existente` si el correo ya era de un cliente.
- **Alertas de temperatura:** `accion` es `esperar` (`contactar` si es crítica).
- **Catálogo:** inversores y baterías ya no traen `powerW`.

## Errores nuevos (`codigo`)

400: `fecha_pasada`, `no_es_tecnico`, `equipo_ajeno`, `string_ajeno`, `fecha_futura` · 403: `solo_oficina` · 409: `ya_empezada`, `clave_ya_puesta`, `correo_de_equipo`, `correo_con_cuenta`, `correo_de_otro_cliente` (repetir con `"unir": true`), `con_visita`, `no_pendiente`, `resuelto`, `cotizado`, `retirado`.
