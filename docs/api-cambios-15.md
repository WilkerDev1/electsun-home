# API 15: lo del cliente

Migración `0018` (una columna: `sistemas.tarifa_fuente`). No escribe nada en ningún equipo.

## La tarifa necesita fuente

Ningún importe sale de una tarifa que no se sabe quién dijo.

- `PUT /sistemas/:id/dinero` acepta `notaTarifa` («Factura de noviembre»), opcional. Quién la puso (`cliente` u `oficina`) y el día los anota el servidor.
- `dinero.fuenteTarifa` devuelve `{ quien, nota, anotada }`.
- **Una tarifa guardada antes de esta versión no tiene fuente**: el ahorro, el retorno y `historia.totales.ahorroEstimado` salen ausentes con `sin_tarifa`. `Sistema.tarifaKwh` sigue trayendo el número, para ofrecer «¿Sigue siendo RD$ 11.50?». Mandar la misma tarifa la confirma.
- La demo hay que **volver a sembrarla** para que sus tarifas lleven fuente.

## De dónde sale cada tarjeta

Rutas bajo `/sistemas/:id`. **N**: nuevo en esta versión. Si algo no se sabe, llega `{ valor: null, motivo }`.

| Tarjeta | Dato | Ruta y campo |
|---|---|---|
| Tu casa, Ahora | Las cuatro potencias, en vivo | `/ahora` y `/vivo` (SSE) |
| | kWh de hoy de cada una | `/historia?periodo=dia` → `totales` |
| | Curvas del día | `/historia?periodo=dia` → `puntos` |
| Aviso | Qué pasa y qué hacer | `situacion` de `/sistemas/:id`, `/alertas?activas=true` |
| El día | Producido y cambio frente a ayer a esta hora | `/ahorro?periodo=dia` → `actual.generacionKwh`, `cambio.generacion` |
| | Previsto de hoy y su curva | `/pronostico` → `hoy.esperadoKwh`, `horas` |
| Hoy | Gastado (≈ si `tipo` es `calculado`) | `/ahorro?periodo=dia` → `actual.consumoKwh` |
| | Pico y su hora | `/rendimiento?periodo=dia` → `pico` |
| | Sol pleno, en horas | `/rendimiento?periodo=dia` → `kwhPorKwp` |
| De dónde y adónde | De dónde salió lo gastado | `/historia` → `origenConsumo` |
| | Adónde fue el sol | `/historia` → `destinoSolar` **N** |
| Energía propia, Sin la calle | «Consumo sin la calle», las cuatro cifras | `/ahorro` → `propia.{hoy,mes,anio,siempre}.autosuficiencia` **N** |
| | «Sol que se queda», las cuatro cifras | `/ahorro` → `propia.….autoconsumo` **N** |
| Tu inversión | Parte recuperada | `/ahorro` → `dinero.retorno`; sin costo anotado, `sin_costo` |
| | Cuándo se recupera | `/ahorro` → `dinero.recuperacion` |
| Ahorro | Doce meses | `/ahorro` → `dinero.porMes` (los 12 últimos) |
| | Con y sin paneles | `actual.costoCalle` **N**, y sumado a `actual.ahorro` |
| CO₂ | De este mes, ≈ | `/ahorro?periodo=mes` → `actual.co2EvitadoKg`, `factorCo2` |
| Batería | Carga, respaldo, hora en que se llena | `/bateria` → `ahora.socPct`, `autonomiaMin`, `estimacion` |
| | kWh guardados, ≈ | `/bateria` → `ahora.guardadoKwh` **N** |
| | Entró y salió hoy | `/bateria?periodo=dia` → `resumen` |
| | Temperatura, salud, ciclos, entre celdas | `/bateria` → `ahora` |
| | Curva de carga | `/historia?periodo=dia` → `puntos[].soc` |
| Tus equipos | Modelo, cantidad, garantías | `/sistemas/:id` → `equipos` |
| | Lectura y su límite de ficha | `/equipos/:id` |
| Electsun Link | En línea, vía, señal, última lectura | `/monitoreo` |
| Producción | Barras y % de lo esperado | `/rendimiento?periodo=…&corridos=true` **N** |
| A qué hora produces más | Rejilla por hora | `/calor?dato=pv` |
| Tus mejores días | Cada día de los últimos 30 | `/rendimiento?periodo=mes&corridos=true` → `puntos`, ordenados |
| Clima, por horas | Temperatura, nubes, humedad, viento, sol ≈ | `/clima` → `ahora`, `horas` |
| Pronóstico de tu techo | Siete días y su margen | `/pronostico` → `dias`; temperaturas, `/clima` → `dias` |
| | Lo dicho y lo que fue | `/pronostico` → `pasados` **N** |
| La calle, 7 días | Horas sin luz, apagones, cada corte | `/calle?periodo=semana&corridos=true` **N** |
| | «Los cubrió todos» | `/calle` → `cubrio` **N**: `no` y `noSeSabe` en 0 |
| Tensión y frecuencia | Ahora, y mínima y máxima de hoy | `/ahora`, `/calle?periodo=dia` |
| Salud | Nota y sus partes | `/salud` |
| Próxima visita | Día, hora aproximada y quién va | `/visita` |
| Tu plan | Días que quedan | `/sistemas/:id` → `contrato.vence` |
| Servicio y papeles | Visitas, cotizaciones, facturas | `/visitas`, `/cotizaciones`, `/facturas` |
| El reloj de la casa | Gasto medio por hora y quién lo da | `/reloj?dias=14` **N** |

## Lo nuevo, con sus bordes

- **`propia`** no depende del periodo pedido. `siempre` cuenta desde que hay lecturas (`desde`, `dias`), no desde que se instaló. Al técnico también le llega: no es dinero. En un aislado, `autoconsumo` es `sin_calle`.
- **`corridos=true`**, en `historia`, `rendimiento`, `ahorro`, `bateria` y `calle`: los 7 días, los 30 días o los 12 meses que terminan en `fecha`. Sin él, todo sigue como estaba: semana de lunes a domingo, mes y año del calendario.
- **`autoconsumo`** solo cuenta los días en que se midió lo producido y lo entregado. Antes, un día sin lo entregado lo subía.
- **`destinoSolar.resto`** es lo que se pierde al convertir o no cuadra entre medidas. Lo que la batería toma de la calle no se le apunta al sol mientras el sol no alcance para explicarlo.
- **`cubrio`** mira si la casa siguió gastando en los tramos de cinco minutos enteros dentro del corte. Un corte más corto va a `noSeSabe`. Nulo sin batería.
- **`costoCalle`** es lo comprado por la tarifa. No lleva cargos fijos ni descuenta lo entregado, así que no es la factura.
- **`dinero.porMes`** usa la tarifa de ahora para todos los meses.

## Lo que no se puede saber

- La proyección a 25 años del diseño: la API da `ahorroAnual` y `recuperacion`. La degradación de los paneles sería un supuesto sin fuente.

## Temperatura de las celdas

`crudo.bateria.celda.temperaturaMax` y `temperaturaMin` ya salen en `/series` y `/series/detalle`, solo para el técnico y la oficina: en los dos perfiles que las traen están marcadas como dudosas. En `/series` hay historia desde que se instale esta versión; en `/series/detalle`, además, lo que quede guardado en crudo.
