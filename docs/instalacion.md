# La instalación de cada cliente

Pedido del dueño, 26-dic-2026. Tres cosas que son una sola:

1. Casi ningún sistema tiene medidor, breakers ni protecciones inteligentes. Lo normal es que lo único que lea sea el **monitoreo del inversor**. Eso tiene que funcionar bien. Lo demás trabaja con datos pasivos: lo anotado y lo que se deduce de la carga. Que un día puedan ser inteligentes sigue siendo la meta.
2. En el teléfono, el montaje y el plano se amontonan y no se entienden. Y los componentes se tienen que poder **mover** en un modo edición.
3. Crear el perfil de un cliente a mano tiene que terminar en uno tan completo como los del diseño, y al conectar el monitoreo se desbloquea lo que va en vivo.

## Cómo se crea hoy, y qué falla

| Hoy | Qué pasa |
|---|---|
| Un equipo es panel, inversor, batería, monitoreo u «otro» | No hay dónde poner medidor, tablero, breakers, protector de sobretensión, seccionador, transferencia, generador ni tierra. Se quedan en «otro» o en ningún sitio |
| `circuito` guarda calibre, conductores y protección de siete tramos fijos | Sin largo, sin segunda protección en el mismo cable, sin marca. Y **no se pide al crear**: es otra llamada que ninguna pantalla hace |
| El prototipo calcula calibres y breakers con una fórmula | En la demostración se ve completo. Con un cliente real saldría vacío, o peor, inventado |
| Todo o nada: el alta exige inversor y paneles y no se guarda a medias | La oficina no tiene los datos de la casa, y el técnico en la casa no tiene los del contrato |
| Después de crear no se puede añadir un equipo ni corregir su modelo o cantidad | Solo con una visita y un «cambio de equipo». Un error al escribir obliga a inventar una visita |
| El tipo de sistema no se puede corregir | Ídem |
| No se pregunta cómo está conectada la casa | Si toda pasa por el inversor o solo un tablero de respaldo, y si hay pinza en la entrada. **De eso depende qué ve el inversor** y qué significan sus números |
| No se anota el servicio de la calle | 120/240, 120/208 o 277/480, amperios de la acometida, medición neta, número de contrato |
| Nada dice cuánto le falta a un perfil | Nadie sabe cuáles están a medias |
| Las fotos solo entran con una visita | La placa del inversor o el tablero abierto, que es de donde salen los datos, no tienen sitio al crear |
| Al vincular el Link, se compara el inversor | Bien. Pero nada más del perfil se confirma con lo que lee |

## La idea

**El diagrama es el formulario.** Se elige cómo es el sistema, aparece dibujado con sus piezas, y lo que falta por anotar se ve con el borde a trazos. Se toca una pieza y se rellena. No hay un formulario largo por un lado y un dibujo por otro.

**Lo escribe una persona una vez; lo demás se deduce.** Se guarda lo que alguien anotó: qué piezas hay, cómo se conectan, cuánto aguantan y dónde van en el dibujo. Todo lo que cambia con el tiempo se calcula.

## De dónde sale cada valor

| | Qué es | Cómo se ve |
|---|---|---|
| **Medido** | Lo leyó el inversor, el Link o un aparato propio | La cifra |
| **Calculado** | Sale de lo medido sin suponer nada: en paneles y baterías, amperios = vatios ÷ voltios | La cifra |
| **Estimado** | Hace falta suponer algo, y se sabe qué | «≈» y, al tocar, qué se supuso |
| **Anotado** | Lo escribió alguien: 100 A, 3/0 AWG | Con quién y cuándo |
| **Sin dato** | No se sabe | «—». Nunca cero |

El porcentaje de carga de un breaker o cable **solo sale si alguien anotó cuánto aguanta**. Sin eso, se enseñan los amperios. Un calibre o un breaker no se inventan nunca; si el manual del inversor dice cuál lleva dentro, se propone con su fuente y alguien lo confirma.

### Con el monitoreo del inversor y nada más

Es el caso normal.

| Pieza | Qué se puede decir | |
|---|---|---|
| Strings | Voltios, amperios y vatios de cada entrada. Si dos strings comparten entrada, solo la suma | medido |
| Fusible y cable de cada string | Amperios por él y % de lo que aguanta | medido |
| Batería, su cable y su breaker | Voltios, amperios, sentido, %. Con varias en paralelo, el reparto igual | medido; el reparto, estimado |
| Salida, tablero, breaker principal | Vatios. Los amperios, solo si el inversor los da; si no, vatios ÷ voltios es **lo menos** que pasa: un motor pide más, y una fase puede ir más cargada | medido; los amperios, estimado |
| Cada breaker del tablero | Lo anotado: qué alimenta y de cuánto es. **No su consumo**: nadie lo mide | anotado |
| La calle | Voltios, frecuencia, lo que entra y sale. Sin voltaje: o se fue la luz o el breaker está abierto; se dicen las dos, y los vecinos ayudan | medido |
| Medidor | Lo que pasa por él ahora, y **cuánto debería marcar**: la última lectura anotada más lo comprado desde entonces | estimado |
| Protector de sobretensión, tierra, seccionador | Su último estado visto en una visita, y cuándo | anotado |
| Cables | Amperios y %. Con el largo anotado, la caída de voltaje, que depende de lo caliente que esté | como sus amperios; la caída, estimado |

**Lo que el inversor no ve se dice.** Si solo alimenta un tablero de respaldo y no hay pinza en la entrada, su «consumo de la casa» no es el de toda la casa, y lo que marca el medidor no se puede estimar con él. Por eso hay que anotar la conexión.

**Lo normal en Electsun** (dicho por el dueño, 26-dic-2026): toda la casa pasa por el inversor, y las pinzas van dentro de él o al lado. Es la plantilla por defecto. Lo que cuelgue entre el medidor y la pinza no se ve, y se pregunta. Mientras nadie diga dónde va la pinza, lo de la casa sale con «≈», salvo que el inversor dé aparte lo que sale por su respaldo: ese es el cable que va a la casa.

**El bypass es una pieza.** Algunas casas lo llevan para tener luz de la calle sin pasar por el inversor. Con él puesto, el consumo de la casa y el medidor quedan ausentes, nunca en cero, y la calle puede llegar a la salida del inversor. Nadie lee su posición: si la casa marca casi 0 W y hay calle, se pregunta. Si el inversor ve salir corriente hacia la casa, se supone que no está puesto y se dice («≈»): sin enclavamiento, la casa puede tomar de los dos lados a la vez.

Cada lectura del medidor que alguien anote (un número y una foto, o el recibo) sirve para corregir: la diferencia con lo estimado es lo que el inversor no está viendo.

### Sin monitoreo

El perfil no se ve roto ni vacío. Tiene su diagrama, sus equipos con límites y garantías, visitas, fotos, lo que **deberían** dar los paneles según el sol y el clima («≈»), y el gasto del mes si alguien anotó el recibo. Nada se mueve por los cables: no hay corriente que enseñar. Conectar el monitoreo es una pieza más del dibujo, a trazos, y dice qué se desbloquea.

### Con aparatos inteligentes

Cualquier pieza puede tener su propia lectura. Cuando la tenga, manda sobre lo deducido en esa pieza y mejora lo de al lado. Quien pinta no distingue: pide el valor de una pieza y le llega con su tipo. No se construye ningún aparato ahora; se deja el sitio.

## Qué se guarda

- **Piezas:** clase (calle, inversor, panel, batería, medidor, tablero, breaker, seccionador, fusible, protector de sobretensión, transferencia, bypass, generador, transformador, pinza, tierra, carga, monitoreo). Una por string y una por batería, nombre, marca y modelo si se saben, y los datos de su clase: amperios y polos; en el medidor, si cuelga algo antes del inversor, si da una cifra o dos y si lleva transformadores; en un tablero, si están todos sus circuitos. Fotos. Quién y cuándo.
- **Cables:** de qué pieza a cuál, calibre, material, conductores y largo.
- **Cómo está conectada:** no se guarda aparte: lo dicen los cables, y la pinza es una pieza más en el cable que mide. La lista campo a campo está en `packages/instalacion/LEEME.md`.
- **El servicio:** voltaje, fases, amperios, medición neta.
- **Lecturas del medidor:** número, fecha y foto.
- **Dónde va cada pieza en el dibujo:** una disposición para el teléfono y otra para pantalla ancha. Vacías: se ordena sola.

Paneles, inversor, batería y Link siguen siendo los equipos de siempre, con su catálogo, serie y garantías. No se duplican.

## Cómo se crea, en cuatro momentos

Cada uno se guarda solo y se puede dejar a medias.

1. **La oficina, en dos minutos.** Cliente, sitio en el mapa y cómo es el sistema: una de unas pocas plantillas (híbrido con toda la casa, híbrido con tablero de respaldo, inyección, aislado; con o sin generador, con o sin bypass). Inversor, paneles y baterías del catálogo. Ya existe, con lo demás a trazos.
2. **En la casa, con la tableta.** Tocar cada pieza a trazos: foto de la placa, serie, amperios del breaker, calibre, strings, lectura del medidor. Sin señal también. Es la puesta en marcha, o la primera visita a un cliente que ya existía.
3. **Conectar el monitoreo.** Lo que el inversor dice de sí mismo se compara con lo anotado, y lo que no cuadra se pregunta: modelo, número de strings con sol, batería. Se desbloquea lo vivo.
4. **Después.** Corregir algo mal escrito es corregirlo, con quién y cuándo. Cambiar un equipo de verdad es un cambio en una visita, y queda en la historia.

**Cuánto falta** se dice con lo que se gana: «Anota el breaker principal para ver qué tan cargado va», no «perfil al 62 %». Se puede buscar por ello: los sistemas a los que les falta algo.

## El dibujo

### En el teléfono

Un reparto propio, no el de escritorio encogido.

- La energía baja: paneles arriba, inversor en medio, casa abajo; batería a un lado y calle al otro.
- **Una cifra por pieza**, la del lente elegido. El resto, al tocarla.
- Los avisos no van encima de las piezas. En el dibujo se ve el que se está mirando; la lista está en la hoja de abajo.
- Muchos strings se juntan en un grupo que se abre. Las protecciones son un símbolo pequeño en su cable, y se abren.
- Nada menor de 12 px. **Nada se tapa**: ni textos, ni cifras, ni avisos, ni cables sobre piezas. Lo comprueba una prueba que mide las cajas en el navegador, en todos los sistemas de ejemplo, lentes, estados, montaje y plano, a 360, 390 y 412 de ancho.

### Modo edición

- Se mueve una pieza con el dedo, el ratón, el lápiz o las flechas; se ajusta a una rejilla y los cables se recolocan solos. No se puede soltar encima de otra.
- Deshacer, rehacer y «Ordenar solo».
- Se añade una pieza sobre el cable donde va, y se quita. Tocar un cable lo anota.
- El montaje y el plano comparten posiciones: es la misma instalación dibujada de dos formas.
- La disposición de la oficina y del técnico es la del sistema. Si el cliente mueve algo, cambia la suya.

## Quién hace qué

1. `packages/instalacion`: puro, como `packages/agenda`. Las piezas y sus reglas, las plantillas, el valor de cada pieza según lo que se lee, y qué falta. Con pruebas.
2. Diseño: el dibujo en el teléfono, el modo edición y crear un cliente sobre el dibujo.
3. API: guardar la instalación, crear a medias, corregir, fotos, lecturas del medidor.
4. `apps/web`.
