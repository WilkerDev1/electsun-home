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

## Lo que falta en la API para el administrador

La 09 está conectada: solicitudes en todos sus estados, líneas, envío, visita y duración de cada cotización, concepto de cada cobro y cuota de cada
plan. Lo que se cobra cada trimestre, semestre o año se enseña repartido al mes. Un plan sin cuota anotada no se suma, y se dice: «6 de 7 planes».

| Dato | Pantalla | Mientras no esté |
| --- | --- | --- |
| Contrato de cada sistema en `/flota` o en una lista | Contratos, Inicio | Se pide `/sistemas/:id` de cada uno |
| Rendimiento de cada sistema por día, `GET /flota/rendimiento?dias=15`, con el motivo del día sin medir (`sin_datos`, `bateria_llena`, `averia`) | Rendimiento, Inicio | Una petición por sistema, guardada por día |
| Deshacer un cobro, una solicitud atendida y un envío | «Deshacer» del aviso | Se pregunta antes y no se deshace |
| Enviar un borrador y reenviar una vencida, `POST /cotizaciones/:id/enviar` con `{ "vence": "2027-01-15" }` | Cotizaciones | El botón no sale |
| Teléfono y provincias del técnico en `/tecnicos`. Su base, jornada y ausencias ya las tiene la agenda | Técnicos; «el más cerca» | Provincias, las de sus sistemas; lo demás «—» |
| `GET` y `PUT /yo/preferencias/:clave`, un objeto de hasta 8 KB que el servidor no mira | Inicio: paneles que se ordenan y se quitan | En el teléfono, solo en ese |
| `demo: true` en una ruta sin sesión | Entrar | Se abre y se cierra una sesión de cliente |

**Está en la API y no hay dónde hacerlo:** anular un cobro y anotar su comprobante fiscal. Falta dibujarlo.

### Decidido

- **Cuotas del plan:** las crea la API como cobro pendiente por período, no como factura fiscal. Falta que la empresa diga cada cuánto cobra.
- **Comprobante fiscal:** solo un campo para anotar su número.
- **Pesos y dólares:** no se suman nunca. Cada pantalla lleva un total por moneda (`Total` y `enMoneda` en `pantallas/admin/comun.tsx`).
- **Clientes:** sin pantalla hasta que la dibuje el diseñador. Hoy se llega a ellos por el buscador y por su sistema.
- **Agenda de la oficina:** fuera del menú y de las direcciones hasta que llegue la suya (`AGENDA` en `src/datos/app.ts`). Una visita suelta
  se abre, se mueve y se quita en una hoja (`pantallas/admin/Suelta.tsx`).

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
- El prototipo no cierra las hojas con el botón Atrás de Android. Aquí sí (`src/ui/atras.ts`): se puede llevar tal cual.
- `GraficaDia` se acercaba sin pedir más lecturas y sin franja. Aquí las tiene, y las fichas leen el mismo detalle que la línea.
- En `GraficaDia` acercada, la pastilla con el tramo tapa el principio de la curva cuando la hora que se lee queda a la derecha.
- Sin facturas por cobrar no hay nada elegido en Cobros. Aquí la columna de la derecha se queda con las barras de los meses.
- El historial con doce medidas pasa a dos filas; strings de distinta orientación no se comparan y no se dice por qué.
- **La cadena de «Monitoreo»** se rehacía con cada lectura, porque su tramo estaba definido dentro de `Cadena`, y su luz volvía a empezar. Aquí ya está fuera; falta en el prototipo.
- **La prisa de las gotas** (`Corriente.tsx`) cambia sin reiniciarlas. Falta en el prototipo.
- **La etiqueta del inversor** es el modo que dice el equipo («Prioridad a la batería»); si no lo dice, no hay etiqueta. Si es larga va en dos líneas.
- **Dos modelos de panel** son dos tarjetas en «Equipos», y cada una lleva a su string.
- **Mover una visita** no dice que se pierde la confirmación del cliente. El servidor la quita al cambiar el día.
- **WeCo XTS:** aviso y falla encienden la misma luz roja. Hoy se distinguen por el texto; si se anima, los ritmos están en `equipos.json`.
