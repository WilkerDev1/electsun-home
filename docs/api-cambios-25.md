# API 25: el cobro del plan deja de ser automático, y el cliente puede pararlo

Sin migración. Los contratos que ya existen quedan **apagados**.

## La cuota (`contrato.cuota`)

Campos nuevos, todos opcionales. Si al guardar no se mandan, se quedan como estaban.

- `automatica`: si el cobro de cada período se apunta solo. Al encenderla no se cobran los viejos: cuentan los que empiecen desde ese día.
- `cancelable`: `true`, `false` o `null` (sin anotar). Con `false` hace falta `comprometidoHasta` o `motivoCompromiso`; pasada la fecha, ya se puede parar. El cliente ve los dos.

Con qué nace una cuota nueva que no lo dice: ajuste del servidor `CUOTA_AUTOMATICA` (`1` = sí; vacío = no). No toca las que ya existen. Cambiarlo pide reiniciar; desde la app no se cambia.

## `cobroDelPlan`

En `GET /sistemas/:id` y en cada sistema de `/flota`, junto a `contrato` (no dentro: no se devuelve al guardar). Solo si hay cuota; al técnico no le llega.

`{ automatico, proximo, cancelable: 'si'|'no'|'sin_anotar', puedeParar, parado: { cuando, quien } | null, sinCobro? }`

El botón del cliente sale solo con `puedeParar`. `sinCobro` (solo oficina) son los períodos empezados sin cobro, hasta un año atrás: `{ desde, hasta, concepto, moneda, total }`.

## Rutas nuevas

- `POST /sistemas/:id/cuotas { desde }` (oficina): apunta el cobro de ese período. Repetirlo devuelve el mismo. `409 anulado`, `400 periodo_desconocido`.
- `POST /sistemas/:id/cuota/parar` (cliente): para los automáticos desde el período siguiente. Lo apuntado, el contrato y las visitas no cambian. `409 no_cancelable`, `sin_anotar` o `no_automatica`. Repetirlo contesta igual.
- `PUT /sistemas/:id/contrato`: para volver a encender lo que paró el cliente hace falta `reactivar: true`; sin él, `409 parada_por_cliente`.

## Al cambiar las condiciones

Lo que faltaba por cobrar se queda con el importe de antes (también el período en curso). Para corregir un importe mal puesto, mandar `cuota.desde` con otra fecha: desde ella rige lo nuevo. Quitar la cuota quita también la lista de lo que faltaba.
