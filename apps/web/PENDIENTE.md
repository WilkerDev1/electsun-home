# Pendiente

Lo visto al conectar el técnico con la demostración (26 de diciembre de 2026). Todo lo de aquí sale hoy en pantalla como «—» o no sale.

## Datos que faltan en la API

| Dato | Unidad | Pantalla |
| --- | --- | --- |
| Zona horaria de cada sistema en `/flota` ¹ | | Inicio: hora de las visitas y de los avisos |
| Vía del Link, señal y parte de lecturas que llegan, en `/flota` ¹ | dBm, % | Inicio: «Señal», «con señal floja»; ficha de al lado |
| Capacidad y carga de las baterías de la flota ¹ | kWh | Inicio: «% en baterías» |
| Día de toda la flota, con lo esperado y el consumo ¹ | kW | Inicio: curva grande. Hoy se suma la chispa por horas y no hay casa ni esperado |
| Modelo del inversor y foto, en `/flota` ¹ | | Lista: columna de inversor, buscador, vista |
| `llevar` en las visitas de la agenda | | Inicio: qué llevar a una visita que no es la de ese aviso |
| Visitas cerradas hoy | | Inicio: la jornada con lo ya hecho |
| Base del técnico, provincias que cubre y km hasta la primera parada | km | Inicio: ruta de hoy, «Cómo llegar» |
| Avisos leídos y sin leer | | Campana |
| Corriente de la calle, de la casa y de la salida del inversor | A | Diagrama con la lente «A», tablero, inspector |
| Fases o tipo de red de la acometida | | Plano, inspector de la calle |
| `tensionMaxV` y `corrientePorEntradaA` de los inversores de la demo | V, A | Plano y strings: margen hasta el límite |
| Temperatura ambiente | °C | Análisis, «Calor»: línea del aire |
| Documentos del sistema | | Servicio. Mientras, la lista son los informes |
| Lo que dice la ficha junto a lo que leyó el escaneo, y los registros por número | | Monitoreo, «Registros» |
| Quién instaló cada equipo, y su número de serie | | Equipos |

¹ Ya está en el contrato (`packages/contracts/src/analisis.ts`), sin subir. Falta leerlo en `src/datos/flota.ts` y `app.ts`.

## Cosas que no cuadran en lo que contesta la API

- **Un string caído que no avisa.** A la media hora la ficha trae el caso `string_sin_corriente`, pero no hay alerta y `/flota` sigue diciendo
  `bien`: no sale en «Te necesitan», ni en la lista, ni en la campana. Aquí la ficha ya no enseña «Bien» con un caso abierto, pero quien no
  la abra no se entera.
- «Tensión en el breaker de entrada» pide 208 a 252 V también donde la calle mide 120 V (Nave Industrial Haina, Finca Arroyo Hondo): la
  plantilla no mira la red del sistema. Es un valor esperado que un técnico se va a creer.
- Nave Industrial Haina: 60,9 kWh hoy y 108 % de rendimiento con todas las lecturas de los paneles en cero.
- Villa Coral Bávaro: 123 % de rendimiento sin conexión desde hace dos días.
- `monitoreo.cortes` trae cortes en medias horas que `llegadas` da por recibidas (Haina, 16 dic, 10:55 am).
- Una cotización «enviada» con la fecha de envío nula.
- La demo no guarda la historia de `inversor.temperatura`: «Calor» sale vacío en los días pasados.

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
- El historial con doce medidas pasa a dos filas; strings de distinta orientación no se comparan y no se dice por qué.
