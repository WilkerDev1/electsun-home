# Pendiente

Lo visto al conectar el técnico y el administrador con la demostración (26 de diciembre de 2026). Todo lo de aquí sale hoy en pantalla como «—»
o no sale.

## Datos que faltan en la API

| Dato | Unidad | Pantalla |
| --- | --- | --- |
| Base del técnico, provincias que cubre y km hasta la primera parada | km | Inicio: ruta de hoy, «Cómo llegar» |
| Temperatura ambiente | °C | Análisis, «Calor»: línea del aire |
| Documentos del sistema | | Servicio. Mientras, la lista son los informes |
| Si la casa la contó el equipo, día por día (en el día ya lo dirá `totales.cargaCalculada`, de la 09) | | Pérdidas: sin esa marca no se enseñan |
| Los registros del escaneo por número | | Monitoreo, «Registros» |
| Ajustes del instalador leídos del inversor, con su nombre | | «Ajustes» de la ficha no sale |
| Estado del BMS en palabras | | Batería, «Otros datos» |
| Lo que daba cada inversor y cada string a una hora pasada, `series` por inversor | kW, V, A | Planta de varios inversores: a una hora pasada, «—» en cada uno |
| Un aviso cuando un string de la planta da mucho menos que los demás. El dibujo lo marca en ámbar; la salud y «Todo bien» no lo saben | | Ficha de la planta |

**La 08b ya está conectada:** avisos leídos, `llevar` en la agenda, la red anotada, `corrientesCalculadas` y el motivo del rendimiento que falta.
La red de la casa se anota y se confirma en la ficha de «La calle» (diseño 8). Una propuesta sale «Sin confirmar» y no sirve para juzgar la tensión.

**De la agenda** (`3cdb621`) ya salen lo que se le dijo al cliente, si confirmó («El cliente confirmó», con deshacer), las visitas sin día, el
día del técnico (`miAgenda`) y sus horas. La semana de la oficina ya está.

## Vincular un Link

Conectado (`pantallas/vincular/`): desde la ficha, los atajos, el buscador y el enlace del QR. Quitarlo, en «Monitoreo».

- El QR lleva el código en `?c=`: la app lo saca de la dirección al cargar, pero la primera petición de la página llega al servidor con él. Con `#c=`
  no saldría del teléfono; lo arma `apps/link`.
- El cliente puede vincular el suyo llegando por el QR. En sus pantallas no hay botón.
- Varios inversores en un cable: falta preguntar cuál es cada dirección (`canales` en `POST /sistemas/:id/vinculo`). Los que no se reconocen salen
  como «Inversor sin saber». El escaneo no trae `idModbus`, así que de esos solo se ve el que se acaba de pedir.

## Para la API: el inicio del cliente

- **Los papeles** (`pantallas/cliente/Papeles.tsx`, `Dinero.tsx`; `datos/papeles.ts`, `dinero.ts`) están conectados. Lo que la API no da:

  | Dato | Mientras no esté |
  | --- | --- |
  | kWh propios desde el primer día | Salen de los pesos entre la tarifa, con «≈»; sin tarifa, los de 12 meses. El CO₂ de siempre sale de ahí |
  | Lo que se cargó de la calle a la batería, aparte del ahorro | `ahorro` cuenta esa energía como propia al salir de la batería: sale más de lo real |
  | Garantía de la mano de obra | No sale |
  | Cuánto duró de verdad cada visita, y cuántas averías quedaron, en la lista `/visitas` | Se sabe al abrir el informe |
  | Una cotización aceptada no deja nada en `/visitas` hasta que la oficina le pone día | La cotización dice «Falta poner el día» |
  | A qué cuenta se transfiere, y un sitio para subir el comprobante | Se pide y se manda por WhatsApp; sin número de la empresa, va como solicitud y «Preguntar» no sale |

- **En escritorio, la cotización que se enseña al lado de la lista cuenta como vista**: la primera se abre sola.
- **«De dónde y adónde»** sale de `repartoEnergia`. Lo que nadie midió va aparte y rayado, «Sin saber», y la planta eléctrica, si el equipo la mide, con lo suyo.
  Si el servidor da la autonomía por no sabida (`motivo: 'sin_origen'`), «sin la calle» queda en «—».
- **«La calle, 7 días»** pinta las horas que dice el servidor y dice de cuántas sale. En los de solo inyección la noche no se juzga.

## Para la API: la batería

- La reserva se anota en la ficha de la batería, la oficina y el técnico. Sin anotar no hay franja, y lo que dura lleva «≈».
- `crudo.bateria.celda.temperaturaMax/Min` no se guarda en las series: el calor de las celdas solo se ve ahora, no a otra hora.

## Para la API: la visita

Con la API 13 y la auditoría 3, todo lo anotado sube solo: averías (corregir y quitar), cambios fuera de catálogo, la hora de cada cosa y qué quedó sin
resolver.

**Cambiar de día y poner una visita sin señal** (API 22) van con `era` y `clienteId`. Faltan dos cosas en la API: `era` no lleva de quién era la
visita (si la oficina cambia al que la lleva y quien la mueve es un acompañante, se mueve igual), y crear una visita no rechaza la segunda de una casa,
así que la app la sigue mirando justo antes. No se ha probado con un teléfono de verdad sin red.

**Dos pestañas a la vez** se turnan con `navigator.locks`, que solo existe con https. Sin él se escribe igual, y repetir un envío no duplica nada.

**Validar** (`pantallas/admin/Validar.tsx`) no deja cambiar la salud propuesta: la API pide un motivo y falta dónde escribirlo.

**Para el corte**, cuando un técnico lo revise:

- Por pregunta de la plantilla: qué sitios toca (`calle`, `salida`, `dc`, `bat`, un string) y si se mide con tensión.
- Por visita: tensión medida en cada sitio, las dos pruebas del multímetro, corriente del string, cuándo empezó la espera, los minutos de la
  etiqueta y el paso previo.
- Por modelo de inversor: su tabla de maniobra (orden de apagado y encendido, minutos) con el manual de donde sale.

## Lo que falta en la API para el administrador

La 09 está conectada: solicitudes en todos sus estados, líneas, envío, visita y duración de cada cotización, concepto de cada cobro y cuota de cada
plan. Lo que se cobra cada trimestre, semestre o año se enseña repartido al mes. Un plan sin cuota anotada no se suma, y se dice: «6 de 7 planes».

| Dato | Pantalla | Mientras no esté |
| --- | --- | --- |
| Deshacer un cobro, una solicitud atendida y un envío | «Deshacer» del aviso | Se pregunta antes y no se deshace |
| Si un borrador ya llegó a salir: la lista no lo dice y se sabe al intentar borrarlo (`409 ya_salio`) | Cotizaciones | Contesta por qué no se borra |
| `vence` en `POST /hallazgos/:id/cotizacion` | Hoja de cotizar | Con otra fecha se guarda el borrador, se corrige y se envía |
| Si la respuesta anotada todavía se puede deshacer | Cotizaciones | «Deshacer la respuesta» durante 24 h; si no se puede, dice por qué |
| Teléfono y provincias del técnico en `/tecnicos`. Su base, jornada y ausencias ya las tiene la agenda | Técnicos; «el más cerca» | Provincias, las de sus sistemas; lo demás «—» |
| `GET` y `PUT /yo/preferencias/:clave`, un objeto de hasta 8 KB que el servidor no mira | Inicio: paneles que se ordenan y se quitan | En el teléfono, solo en ese |

**Anular un cobro y anotar su comprobante** ya están conectados (diseño 8). Las anuladas se piden con `anuladas=true` y no cuentan como dinero.

### Decidido

- **Cuotas del plan:** son cobros pendientes por período, no facturas fiscales, y nada saca dinero. Falta que la empresa diga cada cuánto cobra.
- **La app no anota una cuota:** ni el importe, ni cada cuánto, ni desde cuándo (contrato, Contratos). Enciende, apaga y apunta las que ya hay.
- **Cobros sin apuntar:** no cuentan en el número del menú; se ven al abrir Cobros y en cada contrato.
- **Comprobante fiscal:** solo un campo para anotar su número.
- **Pesos y dólares:** no se suman nunca. Cada pantalla lleva un total por moneda (`Total` y `enMoneda` en `pantallas/admin/comun.tsx`).
- **Clientes** (`pantallas/admin/Clientes.tsx`, `Cliente.tsx`, `ClienteHojas.tsx`): lista y ficha con todo lo suyo, crear, corregir y dar acceso.
- **Cotizar** (`pantallas/admin/CotizarHoja.tsx`): desde Cotizaciones, la ficha del cliente y la del sistema, también a quien aún no tiene sistema; enviar un
  borrador, reenviar una vencida, anotar lo que contestó el cliente (y deshacerlo) y pasar la cotización al que se le dé de alta. Guardar sin enviar, corregir y
  borrar. Una avería abierta se cotiza desde la visita cerrada, la ficha del sistema y lo pendiente de la agenda, y antes dice si la cubre la garantía o el contrato.
- **Una visita ya cerrada** (`pantallas/cerrada/Cerrada.tsx`, `datos/cerrada.ts`): el informe, lo que quedó, las notas, las fotos con sus marcas y lo
  anotado paso a paso; desde el historial y los documentos del sistema, la ficha del cliente, la agenda y la pantalla de enviada. El cliente ve en
  «Visitas e informes» solo el informe (`informeCliente`), sin lo que es de puertas adentro. La demostración no guarda visitas cerradas.
- **Agenda de la oficina** (`pantallas/admin/Agenda.tsx`, `AgendaLado.tsx`, `datos/semana.ts`): la semana de todos, por agendar y por decidir. Cada casilla lleva sus visitas en
  orden, no a escala de horas. En el teléfono y en tableta se mueve desde la ficha; arrastrar es solo con ratón. Falta pantalla para de dónde sale cada técnico y su horario
  (`PUT /agenda/tecnicos/:tecnico`), para quién acompaña y para recuperar un descarte ya aceptado: la API ya lo hace.
  El número del menú cuenta lo que sale de `/flota` y la lista, todo lo de `/agenda` (también el mantenimiento que aún no llega): pueden no coincidir.
  `/agenda` no trae las visitas de otras semanas: la de una casa se busca en `/flota` y se salta a su semana.
- **Crear un sistema** (`pantallas/alta/`): `Formulario.tsx` pide de quién es, cómo es, dónde queda y quién lo atiende (`POST /sistemas`, sin equipos) y abre
  el taller (`Taller.tsx`, `datos/taller.ts`), que lo completa sobre el dibujo. Falta el alta del técnico en la casa. Lo que la API no da:
  - **Descartar uno creado por error:** no hay ruta para borrar un sistema; no hay botón.
  - **Lo que dice el inversor contra lo anotado** sale solo de `equipo.distinto` y de lo que trae el escaneo. De paneles, strings y batería no se compara nada.
  - **Lo que decía antes** un equipo corregido: la ficha no lo devuelve.
  - **«Cómo se llega»** (`direccion`) se escribe al crear y la ficha no lo devuelve: no se ve ni se corrige después.
  - **Más de 500 paneles de un modelo:** es el tope de `cantidad` en `instalacion/cambios`. Pasado de ahí la cantidad se ve y no se cambia; se parte con «Otro modelo».
  - **Los incompletos en la lista de sistemas:** `/flota` no dice qué falta; se ve al abrir la ficha.
  - **30 de los 46 inversores del catálogo no traen la corriente por entrada.** Con ellos no se ofrecen formas de repartir los strings: se escriben uno a uno.
- **Las formas de repartir los strings** (`atajosDe`, `packages/instalacion/src/strings.ts`) pasan por voltaje en frío, corriente y entradas, y son para escribir
  lo que ya está montado, no una recomendación. **Falta que las revise un técnico.**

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

- **Del cliente**: Equipos (`pantallas/cliente/Paginas.tsx`) y «Pedir servicio» están hechas aquí con piezas del sistema. En los papeles, también lo está
  «Falta poner el día» de una cotización aceptada.
- **Para qué se usa la batería** (respaldo o cada día, en su ficha, junto a la reserva) y las horas sin luz de la semana en la tarjeta del cliente: hechos aquí.
- **«Vincular un Link»** (`pantallas/vincular/`): hecha con las piezas de «Dar acceso», la visita y la puesta en marcha.
- **«De dónde y adónde»**: una cifra de cinco dígitos (el año) se salía de su caja en el prototipo. Aquí baja a 15 px y la caja gana 8. Lo que no se sabe
  de dónde salió solo sale si pasa del 0.5 %.
- **Clima sin margen de error todavía** (casa recién conectada): la curva del techo se salía de la gráfica en el prototipo, porque la escala solo miraba el margen.
- **Los avisos de hoy en Análisis** que se pisan bajan un renglón, y dicen su hora y lo que duraron. Hecho aquí.
- **Avisos** del cliente (`pantallas/cliente/Capas.tsx`, `cliente.css`): hechos aquí con piezas del sistema.
- «Ver consejos» en un apagón: el prototipo solo enseña un aviso. En la app el botón no sale.
- **La reserva de la batería** (`Bateria.tsx`): fila en su ficha, con «Anotar» o «Cambiar», y una hoja con las más comunes y otra cifra. Hecha aquí
  con piezas del sistema.
- **Dar acceso al cliente** (`pantallas/sistema/Acceso.tsx`, en «Servicio») y **«Pon tu clave»** (`entrada/Puerta.tsx`): hechos con piezas del sistema.
  A un cliente sin sistema se le da desde su ficha.
- **Validar una visita**, en la oficina: hecho aquí con piezas del sistema, como pestaña de Solicitudes y fila en el inicio. Con tres pestañas o más,
  la última queda cortada a 1440.
- **Una visita sin día** (la soltó su técnico, no pudo seguir o no había nadie), en la oficina: hecho aquí como fila en «Solicitudes» y en su
  tarjeta del inicio, con quién y por qué; al tocarla se le busca hueco (`AvisoSinDia`). Al tocarla se abre en la agenda.
- **Qué quedó sin resolver**, en el Cierre del técnico: por cada motivo, «Resuelto» o «Sin resolver» y qué faltó (`.vi-motivo`).
- **«No entró»** con Reintentar, Corregir y Descartar, y el aviso de visita cancelada o reasignada (`pantallas/visita/Guardado.tsx`).
- **«Cambiar de día»**, antes de salir a una visita (`pantallas/visita/Salida.tsx`): hecho aquí con las filas de la propia pantalla. En «No entró»,
  lo que no sirve volver a mandar tiene solo «Entendido».
- La red de la casa anotada sin fecha: aquí se dice quién y se calla el día. El prototipo pone «hoy».
- Herramientas: destornilladores, escalera, arnés, crimpadora, fusibles, medidor de aislamiento, USB a RS485. Hoy salen con un icono; pinza
  y multímetro comparten dibujo. Y qué hacer cuando son diez o más: en escritorio la lista se desplaza.
- El administrador en tableta (`e020605`) está dibujado y sin traer.

**No va bien**

- **Al validar, lo que dijo cada técnico** si fueron varios (`Validar.tsx`): hecho aquí con la celda de las averías.
- **«Sin saber»**, rayado, y **«Planta»** en «De dónde y adónde» (`Balance.tsx`) y «en 138 h leídas» en «La calle, 7 días»: hechos aquí con piezas del sistema.
- **Una escena que no llegó por falta de señal** no se volvía a pedir y dejaba un error en la consola. Corregido aquí (`revelador.ts`, `Escena.tsx`); falta en el prototipo.
- **El tamaño del diagrama** en escritorio crecía con el sistema. Aquí lo pide la pantalla (tabla en `LEEME.md`), con la barra del día baja en ventanas de menos de
  820 px de alto. Además: la pastilla «Faltan N por anotar», trazos solo para lo que no se sabe si existe, «× 5» si hay más de los tres que se dibujan, y una
  sola cifra cuando todos los strings dan lo mismo o a varios les falta la lectura. Falta en el prototipo.
- **Los inversores apaisados** (la nave) se ven bajos: 95 px de alto a 1366×768 y 172 a 2560×1440. Con dos filas de strings no cabe más sin quitar algo.
- **Un circuito suelto anotado** (un aire) salía como otra casa, encima de la primera. Corregido aquí: la casa es la que lleva `resto`, y lo demás va en tarjeta
  con un enchufe (`montaje.ts`, `simbolos.tsx`). Falta en el prototipo.
- **Con la borna de la batería a la izquierda** (WeCo), el símbolo de su breaker quedaba cortado en el borde. Corregido aquí en `montaje.ts`; falta en el prototipo.
- **Las baterías de rack**, más anchas que altas, se salían de su tarjeta en teléfono y tableta. Corregido aquí en `Dibujo.tsx`; falta en el prototipo.
- **En el teléfono, con un circuito suelto**, el dibujo no cabe entero y la última tarjeta queda detrás de la barra del día.
- **«Todavía no se puede cerrar»** salía pegado a «Faltan 33 cosas». Corregido aquí (`.vi-antes`); falta en el prototipo.
- **El plano de un string de un solo panel** dibujaba con «NaN». Corregido aquí en `Unifilar`; falta en el prototipo.
- **«La calle, 7 días»** no tenía cómo decir «ese día no se leyó»: aquí la pista va vacía con «Sin leer», y la cifra dice de cuántos días sale.
- **«Energía propia»** enseña solo los periodos que suman días: con un día leído, solo «Hoy». **«Tu inversión»** no sale mientras falte la tarifa.
- **Dos modelos de panel**, en la tarjeta y en la tabla del cliente: una línea por modelo con su cantidad.
- **«El equipo»**, en el inicio de la oficina: una visita antes de las 8 tapa el nombre del técnico.
- **La tarjeta del clima** era de día si llovía de noche. Corregido aquí: manda la hora, no el cielo.
- **«Dentro de su límite»** salía lleno si la lectura estaba por debajo del tramo, y la batería al 100 %, en ámbar. Corregido en `TablaEquipos`.
- **Sin datos**, los equipos decían «Bien». Aquí dicen «Sin lectura».
- **Lluvia por horas:** la fuente da milímetros, no probabilidad. Aquí «0.3 mm», y nada si no llueve; el prototipo pone «%».
- **Una casa que nunca ha leído** esconde las tarjetas de energía y se queda con la casa, los equipos, el clima y el servicio.
- El eje de las gráficas redondea sus marcas: con pasos de 1,5 o 2,5 escribe «0, 2, 3, 5» en 0, 1,5, 3 y 4,5. Corregido aquí en `Traza`.
- Con el Link callado, el tramo RS485 de «Monitoreo» sigue en verde, y en realidad no se sabe.
- La pestaña «Monitoreo» nunca se marca: la última sección es corta y gana «Servicio».
- Con las teclas J y K, la pestaña deja de seguir a la sección (aquí ya corregido, en `useSeccion`).
- «Energía» no sale marcada en un sistema sin batería.
- Queda un hueco grande debajo de «Potencia» en los híbridos, con una sola gráfica.
- «Te necesitan» con menos de cinco tarjetas deja media fila vacía.
- De noche, el dibujo de los conectores MC4 casi no se ve.
- En la firma del teléfono, un nombre largo empujaba el botón de cerrar fuera de la pantalla. Aquí ya no; falta en el prototipo.
- «Cuándo se fue la luz»: las fechas chocan con las barras.
- Un nombre largo («Nave Industrial Haina») se corta en las tarjetas y empuja la ficha de al lado.
- En tableta, seis fotos de una visita quedan en tiras sin rótulo, y «1 abierto» se come la fecha del hecho.
- «El equipo», en el inicio de la oficina, está dibujado para cinco técnicos: con dos queda media tarjeta vacía.
- «Técnicos», en escritorio, reparte el alto entre las tarjetas: con dos, se estiran y quedan casi vacías.
- «Sábado 26 de diciembre» no cabe en una línea en el teléfono, en el inicio: el título pasa a dos.
- El prototipo no cierra las hojas con el botón Atrás de Android. Aquí sí (`src/ui/atras.ts`): se puede llevar tal cual.
- `GraficaDia` se acercaba sin pedir más lecturas y sin franja. Aquí las tiene, y las fichas leen el mismo detalle que la línea.
- En `GraficaDia` acercada, la pastilla con el tramo tapa el principio de la curva cuando la hora que se lee queda a la derecha.
- En el teléfono, el botón de avería de la visita no tenía nombre para quien usa lector de pantalla. Aquí sí.
- Sin facturas por cobrar no hay nada elegido en Cobros. Aquí la columna de la derecha se queda con las barras de los meses.
- El historial con doce medidas pasa a dos filas; strings de distinta orientación no se comparan y no se dice por qué.
- **La cadena de «Monitoreo»** se rehacía con cada lectura, porque su tramo estaba definido dentro de `Cadena`, y su luz volvía a empezar. Aquí ya está fuera; falta en el prototipo.
- **La prisa de las gotas** (`Corriente.tsx`) cambia sin reiniciarlas. Falta en el prototipo.
- **La etiqueta del inversor** es el modo que dice el equipo («Prioridad a la batería»); si no lo dice, no hay etiqueta. Si es larga va en dos líneas.
- **Dos modelos de panel** son dos tarjetas en «Equipos», y cada una lleva a su string.
- **WeCo XTS:** aviso y falla encienden la misma luz roja. Hoy se distinguen por el texto; si se anima, los ritmos están en `equipos.json`.
- **La batería** tiene ficha propia (`pantallas/sistema/Bateria.tsx`, `bateria.css`): no viene del prototipo. Al cliente se le quitaron tensiones, temperatura, ciclos y diferencia entre celdas; ve carga, kWh, cuánto dura y salud.
- **El eje de un porcentaje** llegaba a 120 al acercar la gráfica. Corregido aquí en `Traza`, que también admite dos gráficas pegadas con un solo aviso de tramo (`sinTramo`).
- **Serie, puesto y por quién** no salen en la ficha del equipo si no están anotados.
- **Sin https** no hay cámara dentro de la app: se dice y se usa la del aparato o se elige una foto (`SinCamara`, `camara.css`). Falta dibujarlo en el prototipo.
- **Un dibujo que no se bajó** deja su hueco cerrado, nunca el icono de imagen rota (`useSinFoto` en `estudio.tsx`, `data-sin` en `Vista`). Falta en el prototipo.
- **El aviso con «Deshacer»** sube hasta quedar encima de la fila de acción de la hoja o del lateral (`useSobreElPie` en `App.tsx`). Falta en el prototipo.
- **En el teléfono, el cobro a media altura** deja el comprobante detrás de «Marcar cobrada» y «Anular»: hay que subir la hoja para verlo.
- **El número de factura largo** se parte en tres líneas en la tabla de Cobros.
- **Una hoja que se cierra mientras aún sube** se quedaba puesta y sin poder cerrarse: el muelle de subir ganaba a la despedida. Corregido aquí en `src/ui/Hoja.tsx`; falta en el prototipo.
- **«4 de 5»** (varios inversores y alguno callado) va en letra de 13 junto a la unidad, y en la tabla de sistemas, debajo. El sitio lo elegí yo: falta dibujarlo.
- **Los Links de una planta**, uno por inversor, en una fila debajo de la cadena de «Monitoreo»; el elegido es el que se escanea. Falta dibujarlo.
