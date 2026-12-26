# Pendiente

Lo visto al conectar el técnico y el administrador con la demostración (26 de diciembre de 2026). Todo lo de aquí sale hoy en pantalla como «—»
o no sale.

## Datos que faltan en la API

| Dato | Unidad | Pantalla |
| --- | --- | --- |
| Base del técnico, provincias que cubre y km hasta la primera parada | km | Inicio: ruta de hoy, «Cómo llegar» |
| `tensionMaxV` y `corrientePorEntradaA` de los inversores de la demo | V, A | Plano y strings: margen hasta el límite |
| Temperatura ambiente | °C | Análisis, «Calor»: línea del aire |
| Documentos del sistema | | Servicio. Mientras, la lista son los informes |
| Si la casa la contó el equipo, día por día (en el día ya lo dirá `totales.cargaCalculada`, de la 09) | | Pérdidas: sin esa marca no se enseñan |
| Cómo lee el Link al inversor (`bluetooth`, `rs485`, `red`), como campo. Hoy se saca de `diagnostico.puerto` | | Monitoreo y diagrama; sin saberlo pone «Datos» |
| Lo que dice la ficha junto a lo que leyó el escaneo, y los registros por número | | Monitoreo, «Registros» |

**La 08b ya está conectada:** avisos leídos, `llevar` en la agenda, la red anotada, `corrientesCalculadas` y el motivo del rendimiento que falta.
Queda sin sitio donde hacerlo **anotar o confirmar la red** (`PUT /sistemas/:id` con `red`): falta dibujarlo. Mientras, una red propuesta se
enseña como «Sin confirmar» y no sirve para decir si la tensión está bien.

**De la agenda** (`3cdb621`) ya salen lo que se le dijo al cliente, si confirmó («El cliente confirmó», con deshacer) y las visitas sin día, que
no se cuentan como puestas. Queda por conectar `miAgenda` y los hechos del técnico (con el modo visita) y la semana de la oficina, cuando llegue su diseño.

## Lo que falta en la API para el administrador (entrega 09)

**La 09 ya está en `main`, pero estas pantallas aún no la usan.** Es lo siguiente. La tabla se queda hasta entonces.

Mirado contra la entrega 08 en marcha, con la sesión de `admin@`. Va por orden: sin las cuatro primeras no se puede dar por buena una pantalla
que el dueño ya aprobó. Fechas y formas, como en el resto del contrato; todo lo nuevo, solo para el administrador si no se dice otra cosa.

| Nº | Dato | Unidad | Pantalla | Mientras no esté |
| --- | --- | --- | --- | --- |
| 1 | Todas las solicitudes, no solo las «enviada» | | Solicitudes: «Con visita», «Atendidas»; contador | Solo las que esperan |
| 2 | Cotizaciones con envío, líneas, visita y duración | moneda, h | Cotizaciones: ficha, «enviada hace 4 días» | Se piden las del sistema al abrir una |
| 3 | Facturas con su concepto, y lo cobrado por mes | moneda | Cobros: lista, barras de 12 meses; Inicio: «cobrados en enero» | Se bajan todas y se suman aquí; concepto «—» |
| 4 | Contrato de cada sistema, con su cuota | moneda al mes | Contratos; Inicio: «al mes»; tabla de sistemas | Se pide `/sistemas/:id` de cada uno; cuota «—» |
| 5 | Rendimiento de cada sistema por día | %, kWh | Rendimiento: matriz de 15 días; Inicio | Una petición por sistema, guardada por día |
| 6 | Deshacer un cobro, una solicitud atendida y un envío | | «Deshacer» del aviso | Se pregunta antes y no se deshace |
| 7 | Enviar un borrador y reenviar una vencida | | Cotizaciones | El botón no sale |
| 8 | Base, provincias, teléfono, jornada y ausencias del técnico | km, h | Técnicos; «el más cerca» al dar una visita | Provincias, las de sus sistemas; lo demás «—» |
| 9 | Ajustes guardados en la cuenta | | Inicio: paneles que se ordenan y se quitan | En el teléfono, solo en ese |
| 10 | Si el servidor es de demostración | | Entrar | Se abre y se cierra una sesión de cliente |

### Formas que vendrían bien

**1. `GET /listas/solicitudes`**, con `estado` y `tipo` como filtros y sus `opciones`, igual que las otras listas:

```json
{ "id": "…", "sistemaId": "…", "sistema": "Casa Costambar", "sector": "Costambar", "cliente": "…", "tipo": "expansion", "detalle": "…",
  "creada": "2026-12-25T11:35:59Z", "estado": "en_proceso", "alertaId": null, "equipoId": null, "nota": null,
  "visita": { "id": "…", "programada": "2026-12-28T13:00:00Z", "tecnico": "…" },
  "cerrada": { "ts": "2026-12-26T15:00:00Z", "por": "…" } }
```

**2. En cada fila de `/listas/cotizaciones`**: `enviada`, `lineas`, `subtotal`, `impuesto`, `visita {id, programada}` (ya están en
`/sistemas/:id/cotizaciones`) y, nuevo, `duracionMin`: lo que ocupa el trabajo, para agendarlo al aceptarse.

**3. En cada fila de `/listas/facturas`**: `concepto` («Plan Cuidado, enero», o el motivo de la cotización) y `cotizacionId`. Aparte, `GET /dinero`:

```json
{ "monedas": [ { "moneda": "DOP", "porCobrar": 128400, "facturas": 9,
    "tramos": { "hasta30": 61200, "de31a60": 42000, "masDe60": 25200 },
    "meses": [ { "mes": "2026-01", "facturado": 98000, "cobrado": 91200 }, "… 12, el último es el que corre" ] } ] }
```

`cobrado` va por la fecha del pago y `facturado` por la de emisión. Una lista por moneda: pesos y dólares no se suman.

**4. En cada sistema de `/flota`** (nulo para el técnico y sin `cuota` para nadie más que el administrador y el dueño de la casa):

```json
"contrato": { "nombre": "Plan Cuidado", "desde": "2026-02-28", "vence": "2027-02-28", "cubreMantenimiento": true,
  "visitas": { "incluidas": 2, "usadas": 1 }, "cuota": { "moneda": "DOP", "total": 4720, "cada": "mes" } }
```

Hoy `vencimientos.contratos` solo trae los que vencen entre −30 y 60 días, y la pantalla los enseña todos. Para renovar vale `editarContrato`.

**5. `GET /flota/rendimiento?dias=15`**:

```json
{ "dias": ["2026-12-12", "…"], "sistemas": [ { "sistemaId": "…", "kwh": [41.2, null], "esperadoKwh": [44.0, 43.8], "rinde": [0.94, null], "sinMedir": [null, "sin_datos"] } ] }
```

Nulo si ese día no hubo lecturas bastantes. `sinMedir` dice por qué: `sin_datos`, `bateria_llena` (un aislado que ya no tiene dónde meter la
energía no rinde menos) o `averia`. Que lo decida el servidor: es el mismo cálculo que `rendimiento`.

**6. Deshacer**: `DELETE /facturas/:id/pago`, `DELETE /solicitudes/:id/atender` y `DELETE /cotizaciones/:id/enviar`. Con un plazo corto (10
minutos, por ejemplo) o con 409 si el cliente ya lo vio o contestó. Queda en el historial quién lo hizo.

**7. `POST /cotizaciones/:id/enviar`** con `{ "vence": "2027-01-15" }`, desde `borrador` o `vencida`. Los borradores no se pueden crear por la API:
el prototipo tampoco lo dibuja, solo los envía.

**8. En `/tecnicos`**: `telefono`, `provincias`, `base {lat, lon}`, `jornadaMin` por semana y `ausencias [{desde, hasta, motivo}]`. Si la agenda trae
base, jornada y ausencias, mejor que salgan de ahí y no dos veces.

**9. `GET /yo/preferencias`** → `{ "panel-admin": {…} }` y `PUT /yo/preferencias/:clave` con el objeto entero (hasta 8 KB). Es de quien está dentro,
cualquiera de los tres papeles; el servidor no mira qué hay.

**10. `demo: true`** en una ruta sin sesión (`/soporte`, o `/estado`).

### Decidido

- **Cuotas del plan:** las crea la API como cobro pendiente por período, no como factura fiscal. Falta que la empresa diga cada cuánto cobra.
- **Comprobante fiscal:** solo un campo para anotar su número.
- **Pesos y dólares:** no se suman nunca. Cada pantalla lleva un total por moneda (`Total` y `enMoneda` en `pantallas/admin/comun.tsx`).
- **Clientes:** sin pantalla hasta que la dibuje el diseñador. Hoy se llega a ellos por el buscador y por su sistema.
- **Agenda de la oficina:** fuera del menú y de las direcciones hasta que llegue la suya (`AGENDA` en `src/datos/app.ts`). Una visita suelta
  se abre, se mueve y se quita en una hoja (`pantallas/admin/Suelta.tsx`).

### Datos de la demostración

El dueño va a probar el panel aquí, y casi no hay con qué: cuatro cotizaciones, tres facturas (una pendiente, una cobrada y una cubierta) y ninguna
solicitud atendida. Contratos hay cinco, sin cuota. Haría falta la cuota, alguno vencido y dos por vencer, doce meses de facturas del plan con dos o
tres sin cobrar de más de 30 y de más de 60 días, y cotizaciones y solicitudes en todos sus estados. Todo inventado, como lo demás.

## Lo que no cuadraba en lo que contesta la API

**El esperado se queda corto en invierno y se pasa en verano.** `esperadoDia` (`apps/api/src/dominio/produccion.ts`) usa el sol medio sobre un plano
horizontal, y el panel está inclinado al sur. Con Liu y Jordan, a 18,47° N y 15° al sur, el panel recibe en diciembre 1,18 veces esa cifra, y en
junio 0,93. Caso: Casa Costambar, 5,9 kWp a 180°/15°: espera 19,98 kWh al día y rinde 124 %. Corregido, 23,5 kWh y 105 %. En junio pasaría al
revés: un sistema sano saldría por debajo.

**Un aislado con la batería llena «produce menos de lo esperado».** Finca El Limón: 77 % y un caso abierto desde el 26 de noviembre. No tiene dónde
meter la energía; no es una falla.

Visto con la demo sembrada con la 08b: Haina y Villa Coral ya no dan rendimiento (averiado y sin datos), y el breaker pide el rango de la red
anotada. Sin comprobar aquí: el aviso del string caído, los cortes contra `llegadas`, la cotización sin fecha y la historia de temperatura.

## Para el diseñador

**Falta dibujar**

- Entrar, sesión vencida, sin conexión y la cuenta con «Salir». Están hechos aquí con sus piezas (`src/entrada/`). El aviso de sin conexión
  tapa un poco la línea del día del diagrama.
- Técnico sin visitas, visita con la hora ya pasada y próxima visita dentro de varios días.
- Sistema sin Link instalado y ficha recién abierta con todo por medir.
- Falla del inversor (no de un string) en la casa viva y en «Te necesitan».
- Herramientas: destornilladores, escalera, arnés, crimpadora, fusibles, medidor de aislamiento, USB a RS485. Hoy salen con un icono; pinza
  y multímetro comparten dibujo. Y qué hacer cuando son diez o más: en escritorio la lista se desplaza.
- Sin contrato, historial vacío y garantía sin anotar.
- Un escaneo que contesta por secciones: no hay dónde ver el valor leído, solo la cuadrícula.
- Clientes, en la oficina: lista y ficha.
- Anotar la red de la casa (tensión, fases) o confirmar la que propone el servidor.
- Dos monedas en la misma pantalla. Aquí, una cifra debajo de otra.
- La oficina sin nada que enseñar: sin solicitudes, sin cobros, un mes sin facturas. Aquí, una línea en gris.
- El administrador en tableta. Sale el de escritorio desde 1120 px de ancho y el del teléfono por debajo.

**No va bien**

- El eje de las gráficas redondea sus marcas: con pasos de 1,5 o 2,5 escribe «0, 2, 3, 5» en 0, 1,5, 3 y 4,5. Corregido aquí en `Traza`.
- Con el Link callado, el tramo RS485 de «Monitoreo» sigue en verde, y en realidad no se sabe.
- La pestaña «Monitoreo» nunca se marca: la última sección es corta y gana «Servicio».
- Con las teclas J y K, la pestaña deja de seguir a la sección (aquí ya corregido, en `useSeccion`).
- «Energía» no sale marcada en un sistema sin batería.
- Queda un hueco grande debajo de «Potencia» en los híbridos, con una sola gráfica.
- «Te necesitan» con menos de cinco tarjetas deja media fila vacía.
- De noche, el dibujo de los conectores MC4 casi no se ve.
- En el teléfono, la barra de abajo va Inicio, Sistemas, Agenda en el inicio y Inicio, Agenda, Sistemas en «Sistemas».
- «Cuándo se fue la luz»: las fechas chocan con las barras.
- Un nombre largo («Nave Industrial Haina») se corta en las tarjetas y empuja la ficha de al lado.
- En tableta, seis fotos de una visita quedan en tiras sin rótulo, y «1 abierto» se come la fecha del hecho.
- «El equipo», en el inicio de la oficina, está dibujado para cinco técnicos: con dos queda media tarjeta vacía.
- «Técnicos», en escritorio, reparte el alto entre las tarjetas: con dos, se estiran y quedan casi vacías.
- «Sábado 26 de diciembre» no cabe en una línea en el teléfono, en el inicio: el título pasa a dos.
- Sin facturas por cobrar no hay nada elegido en Cobros. Aquí la columna de la derecha se queda con las barras de los meses.
- «Solicitudes» con una sola pestaña (hoy solo hay las que esperan) deja el selector suelto.
- El historial con doce medidas pasa a dos filas; strings de distinta orientación no se comparan y no se dice por qué.
- **La cadena de «Monitoreo»** se rehacía con cada lectura, porque su tramo estaba definido dentro de `Cadena`, y su luz volvía a empezar. Aquí ya está fuera; falta en el prototipo.
- **La prisa de las gotas** (`Corriente.tsx`) cambia sin reiniciarlas. Falta en el prototipo.
- **La etiqueta del inversor** es el modo que dice el equipo («Prioridad a la batería»); si no lo dice, no hay etiqueta. Si es larga va en dos líneas.
- **Dos modelos de panel** son dos tarjetas en «Equipos», y cada una lleva a su string.
- **Mover una visita** no dice que se pierde la confirmación del cliente. El servidor la quita al cambiar el día.
- **WeCo XTS:** aviso y falla encienden la misma luz roja. Hoy se distinguen por el texto; si se anima, los ritmos están en `equipos.json`.
