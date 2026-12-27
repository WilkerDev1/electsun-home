# API 28: el ahorro, sin la energía de la calle que pasó por la batería

Sin migración. Cambian las cifras de los sistemas con batería; sin batería, las mismas.

## La regla
Ahorro = lo que la casa gastó de sus paneles, directo o guardado en la batería. No cuenta lo que la batería había cargado de la calle o de la planta, ni lo que no se sabe de dónde salió.

La batería devuelve la mezcla de lo que le entró ese día y los dos de antes (si no cargó, la de la última vez, hasta un mes atrás). Si de alguno de esos días no se leyó cuánto cargó, no se sabe de dónde salió. La mezcla sale de la cuenta de `repartoEnergia`. Es una estimación: el ahorro sigue con «≈».

Vale en `/ahorro`, `/historia` (`totales.ahorroEstimado` y `autonomia`), `dinero` (acumulado, por meses, recuperación) y `propia`. `origenConsumo` no cambia: dice por dónde llegó.

## En `/ahorro`
- `costoCalle` es **todo** lo comprado (`compradoKwh` × tarifa), también lo que fue a la batería. Antes era solo lo que fue directo a la casa: por eso «Con paneles» y «Comprado a la calle» daban distinto.
- «Sin paneles» = `costoCalle` + `ahorro`: lo comprado más lo que pusieron los paneles. No es consumo × tarifa: con batería se diferencian en lo que se pierde al guardarla.
- No hay crédito por lo entregado: la API no lo calcula.
- Nuevos en `actual` y `anterior`: `propioKwh`, `calleEnBateriaKwh`, `sinSaberKwh`.
- Nuevos en `propia.hoy|mes|anio|siempre`: `propioKwh` y `sinSaberKwh`. **`propia.siempre.propioKwh` son los kWh propios desde el primer día** (no hace falta sacarlos de los pesos).

Si lo que no se sabe pasa del 5 % de lo gastado, el ahorro sale ausente (`sin_origen`), como antes, con `sinSaberKwh` para decirlo.

**Sin probar:** con datos de un equipo real que cargue de la calle. Los tres días de la mezcla son un supuesto. Una batería que entrega sin que conste ninguna carga en un mes (un respaldo recién instalado, ya cargado) sale como «sin saber».
