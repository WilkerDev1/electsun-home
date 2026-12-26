# API, entrega 09: lo del administrador (puntos 1 a 4)

Migración `0011_cuotas_y_cobros`. Los puntos 5 a 10 de `apps/web/PENDIENTE.md` quedan para después de juntar la agenda; el 11 salió en la 08b.

## Rutas nuevas (solo administrador)

| Ruta | Qué hace |
|---|---|
| `GET /listas/solicitudes` | Todas, con filtros `estado`, `tipo`, `sistema`, `desde`, `hasta`, `q`, sus `opciones` y CSV |
| `GET /dinero` | Por cobrar, tramos y doce meses, una entrada por moneda |
| `POST /facturas/:id/anular` `{motivo}` | Quita un cobro pendiente. 409 si está cobrado o ya anulado |
| `PUT /facturas/:id/comprobante` `{comprobante}` | Anota el número fiscal; `null` lo borra. La app no lo emite |

## Campos nuevos

- `/listas/cotizaciones`: `enviada`, `lineas`, `subtotal`, `impuesto`, `hallazgoId`, `visita {id, programada}`, `duracionMin`.
- `POST /hallazgos/:id/cotizacion` admite `duracionMin` (15 a 720). La visita que se crea al aceptar **todavía no lo usa**: esa parte es de la agenda.
- Facturas (listas y por sistema): `concepto`, `periodo {desde, hasta}`, `comprobante`, `anulada`. Lo anulado solo sale con `?anuladas=true` en la lista.
- `/flota`, en cada sistema: `contrato` (nulo para el técnico).
- Contrato: `cuota {moneda, total, cada: mes|trimestre|semestre|anio, desde}`.
- `red.duda`, solo en una propuesta de red.

## La cuota

```json
{ "contrato": { "nombre": "Plan Cuidado", "vence": "2027-12-31", "cubreMantenimiento": true,
  "cuota": { "moneda": "DOP", "total": 1500, "cada": "mes" } } }
```

- El servidor apunta un cobro pendiente por período (`CUO-…`), al guardar el contrato y cada seis horas. No es una factura fiscal: `total` es lo que se cobra, sin impuesto aparte.
- Dos cobros del mismo sistema no pueden empezar el mismo día (índice único), así que reiniciar no duplica.
- Sin `desde`, se cobra desde el período que empieza de este mes en adelante y queda escrito en `cuota.desde`. Lo de antes no se inventa. A mano se puede pedir hasta un año atrás.
- Si al editar el contrato no se manda `cuota`, se queda la que había; `null` la quita. Lo ya apuntado no cambia: un importe nuevo vale desde el período siguiente.
- Vencido el contrato no se apunta más; al renovarlo no se cobra el hueco.
- Sin cuota anotada no se apunta nada y `cuota` llega en `null`.

## Ejemplos de la demostración

```json
// GET /dinero (una de las dos monedas, dos de los doce meses)
{ "moneda": "DOP", "porCobrar": 79844, "facturas": 10, "tramos": { "hasta30": 69044, "de31a60": 6800, "masDe60": 4000 },
  "meses": [ { "mes": "2026-11", "facturado": 18564, "cobrado": 11764 }, { "mes": "2026-12", "facturado": 72494, "cobrado": 3450 } ] }

// fila de /listas/solicitudes
{ "sistema": "Villa Coral Bávaro", "sector": "Bávaro", "tipo": "problema", "estado": "en_proceso",
  "visita": { "id": "…", "programada": "2026-12-28T14:00:00.000Z", "tecnico": "Rafael Demo" }, "cerrada": null }

// /flota → sistemas[].contrato
{ "nombre": "Plan Cuidado (demo)", "desde": null, "vence": "2027-02-05", "cubreMantenimiento": true,
  "visitas": { "incluidas": 2, "usadas": 1 }, "cuota": { "moneda": "DOP", "total": 2400, "cada": "mes", "desde": "2026-01-01" } }
```

Con la demostración de doce sistemas en PostgreSQL: `/dinero`, `/listas/solicitudes` y `/listas/cotizaciones` menos de 5 ms; `/listas/facturas` (200 filas) 9 ms; `/flota` 35 ms.

## El consumo que no contó el equipo

El XTS no lleva contador de consumo: el del día sale de sol + comprado + batería − entregado.

- `/ahorro`: `consumoKwh` es `calculado` salvo que el equipo lo haya contado todos los días del período. Los días guardados antes de esta entrega no dicen de dónde salió su consumo, así que también van como `calculado`.
- `/historia`: `totales.cargaCalculada`. Si es `true`, **no se sacan pérdidas** restando ese consumo de los demás totales: da cero siempre. Ninguna ruta de la API las calcula.
- Las potencias de una lectura pueden no ser del mismo instante. Ninguna regla de avisos las compara entre sí, y si falta el consumo llega ausente. La única resta es la de `autonomiaMin` sin calle (consumo − sol − generador), que es una estimación.

## En qué difiere de lo pedido

- En `meses`, los anteriores al primer cobro anotado de esa moneda vienen en `null`, no en `0`.
- `cerrada.por` es quien la atendió: el técnico si fue con visita, la oficina si no. Las cerradas antes de esta entrega sin visita llegan con `cerrada: null`.
- Los cobros y lo anulado cuentan igual para `/flota`: lo anulado no está en `facturas` ni deja su cotización «sin cobrar».

## La demostración

Hay que sembrar otra vez (`pnpm demo --sembrar`). Trae cuotas en pesos y una en dólares, un contrato vencido, dos por vencer y uno sin cuota, un año de cobros con dos o tres sin pagar en cada tramo, cotizaciones en los cinco estados y solicitudes en los tres. Todo inventado. La finca aislada lee ahora con el perfil `weco-xts` y, como el de verdad, sin contador de consumo.

## La red (aviso del inversor real)

La propuesta admite ahora un 10 % (antes 8). Con dos fases de 120 V propone 120/240 y lo pone en duda: con 120/208 cada fase mide lo mismo, así que hay que medir entre L1 y L2. Sigue sin servir de valor esperado.
