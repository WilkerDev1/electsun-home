# La agenda del equipo

El dueño, el 26-dic-2026: «me gusta la idea pero […] es una función bastante pesada y muchas veces se diseña mal, está incompleta y es muy tosca y pesada de mantener; espero que este intento sea diferente».

Este documento dice en qué va a ser diferente. Quien toque la agenda, en el diseño, el servidor o la app, parte de aquí. Lo marcado **supuesto** está por confirmar con el dueño.

## Por qué suelen salir mal

| Lo que pasa siempre | Aquí |
|---|---|
| Hay que alimentarla a mano. El día que alguien no lo hace, miente, y nadie vuelve a mirarla | Se llena con lo que ya ocurre en el sistema. Nada se escribe dos veces |
| Es un calendario vacío donde la oficina juega al Tetris | Llega propuesta y con su porqué. Se acepta con un toque; arrastrar es la excepción |
| Solo contempla el día perfecto. A las 9 se rompe y hay que rehacerla entera | El día que se tuerce es el caso principal, con su remedio hecho |
| Promete horas exactas que nadie cumple | Al cliente se le promete un día y, si acaso, un tramo; la hora es una estimación que se corrige sola |
| Estados, permisos, turnos y ajustes por todas partes | Tres datos por técnico, y ya |
| Mover una visita obliga a tocar otras tres cosas | Hay una sola verdad; todo lo demás se calcula de ella |

## La idea: se guarda lo que decidió una persona, lo demás se calcula

De cada visita se guarda:

- **Quién y qué día.** Sin día, está «por agendar». Va una persona; si alguna vez hace falta otra, se anota quién más. Cuando empieza, cuenta quien lo marca y quien iba con él, salvo que ese día marque en otra casa.
- **En qué orden** va dentro de ese día. No una hora.
- **Lo que se le dijo al cliente además del día**, si se le dijo algo: un tramo de ese día. «≈ 10 am» es de 9 a 11; «por la mañana», hasta las 12; y si exigió una hora, el tramo es ese cuarto de hora. Son lo mismo. Lo normal es solo el día.
- **Si el cliente confirmó** ese día y ese tramo, y quién lo anotó. Si cambia alguno de los dos, hay que volver a preguntarle.
- **Los motivos** que había al decidirla. Los de ahora se calculan; con estos se sabe cuál se sumó y cuál sobra.
- **Cuánto tardará**, solo si alguien lo dijo. Si no, la suma de lo que se suele tardar en cada motivo.
- **De cuál viene**, si sigue a una que quedó a medias. Y si se canceló, cuándo y por qué.
- **Qué se dejó para después a propósito**, si se va ya solo por lo grave.

Y aparte de las visitas, **lo que alguien descartó**: por qué motivo ya no hace falta ir, quién lo dijo, cuándo y una nota.

De ahí salen, siempre calculados y nunca guardados: la hora estimada de cada parada, los kilómetros, la carga de cada técnico, quién va tarde y qué falta por agendar.

Lo que hace el técnico (salgo, llegué, terminé, no había nadie) sustituye a la estimación. Si la primera visita se alarga una hora, las demás se corren solas y se ve al momento cuál se sale de lo que se le dijo al cliente. Nadie tiene que mover nada para que la agenda diga la verdad, y a nadie se le cambia la hora a sus espaldas: se avisa, y una persona decide.

**Lo que pasó manda sobre lo decidido.** Si la oficina movió al jueves una visita que el técnico ya estaba haciendo sin señal, cuando lleguen sus hechos la visita es de hoy. Un hecho vale para el día en que ocurrió.

## De dónde sale el trabajo

«Por agendar» no es una lista que alguien mantenga: es una consulta. Entra lo que no tiene visita puesta:

- mantenimiento del contrato que toca pronto: uno, el próximo, contado desde el último cerrado; no hay series que se repitan;
- alerta abierta que necesita ir;
- solicitud de un cliente;
- cotización aceptada;
- avería anotada en una visita y sin resolver;
- lo que la oficina apunte a mano: una puesta en marcha, una visita de cortesía. Es una solicitud más;
- visita que no se hizo: el día pasó y no empezó, o no había nadie. Vuelve sola, con «no se hizo el martes»;
- lo que un técnico no resolvió al terminar. Vuelve solo, con «quedó a medias el martes».

**Una casa, una visita.** Si un sistema tiene una alerta, el mantenimiento a dos semanas y una cotización aceptada, es una sola fila con tres motivos, y una sola visita los atiende. Si después aparece otro motivo y ya hay visita, se le suma. Si un motivo se resuelve solo, se quita y se dice.

**Lo grave no espera a lo largo.** Si en la casa hay una alerta grave y además una ampliación de dos días, se puede ir hoy solo por la alerta. La visita guarda qué se dejó fuera, para que no se le vuelva a sumar solo; lo nuevo que aparezca sí se le suma. Lo que se dejó espera a que acabe esa visita y entonces vuelve a la lista. Sigue habiendo una visita por casa: si la ampliación ya tenía día, lo pierde, se dice, y se le vuelve a dar.

**Un motivo se da por atendido cuando el técnico lo dice al terminar**, no porque la visita acabe: lo que apareció mientras estaba allí, o lo que no pudo hacer, no se pierde. Por defecto están marcados todos los que veía.

Cancelar una visita no resuelve por qué se iba: la casa vuelve a la lista con «se canceló el martes».

**Ya no hace falta ir** es otra decisión: alguien descarta uno o varios motivos con una nota, y queda quién y cuándo. Vale desde «por agendar» y desde una visita puesta, que se cancela si no le queda nada, y se deshace como todo. Solo dice que no hay que ir: la solicitud, la cotización o la avería siguen abiertas donde nacieron hasta que alguien las cierre. En un mantenimiento es saltarse ese, y el siguiente se cuenta desde el día que tocaba. Una alerta que empeora o vuelve a saltar es otro motivo: vuelve a la lista aunque la anterior se descartara.

Lo que no cabe en un día ocupa el día entero y sigue en otra visita, como cualquier trabajo que queda a medias.

El orden de la lista: lo grave y, dentro de eso, por la fecha desde la que hace falta. Así quien lleva más tiempo esperando va antes, y detrás lo que aún no ha llegado, según lo que vence primero.

## Proponer

Para cada fila, hasta tres sitios donde cabe, con la razón en pocas palabras: «Yeison pasa cerca el jueves, +4 km», «Es quien la instaló», «Mañana, antes de que venza». Se calcula probando a meter la visita en cada hueco de las próximas dos semanas y mirando cuánto camino añade, si respeta lo que se les dijo a los demás y a qué hora acaba el día. Con pocos técnicos basta: sin optimizador, sin servicio de rutas y sin nada que no se pueda explicar en una línea.

No hay puntuación: cada propuesta es la mejor en una sola cosa, y esa cosa es su razón. La que menos camino añade, la que llega antes y la de quien la instaló. En lo grave va primero la que llega antes; en lo demás, la que menos camino añade dentro de la semana, o antes de que venza. Solo se ofrece ir hoy si es grave o si ya se iba hoy.

Si en la casa hay algo grave y con todo lo demás no cabe hasta otro día, la primera propuesta es ir antes solo por lo grave, y lo dice con su duración: «Yeison, hoy, solo por lo grave (1 h). Lo demás, después».

Una propuesta no mueve a nadie de día ni hace que nadie llegue fuera de lo que se le dijo.

Las distancias son en línea recta por 1,3. Los primeros 15 km de cada tramo se cuentan a 30 km/h, porque se sale y se llega entre calles, y el resto a 75. Son estimaciones, y lo que marca el técnico las corrige.

## Cuando el día se tuerce

Cada caso tiene un remedio que enseña la consecuencia completa antes de aceptarla («se mueven 2, ninguna confirmada») y se deshace de un toque.

| Qué pasa | Quién lo dice | Qué ofrece |
|---|---|---|
| Se alargó una visita | nadie, se nota sola | Nada, si todos llegan dentro de lo que se les dijo. Si no, con la que se sale: cambiar el orden, que vaya otro técnico, avisar al cliente de la hora nueva, o dejarla para otro día |
| Entra una urgencia | la oficina, o una alerta grave | Quién llega antes y a quién se corre. A quien ya confirmó no se le mueve: se dice que llegaría tarde. Se va por todo lo de la casa si no le cuesta a nadie; si no, solo por lo grave |
| Un técnico no viene, o no puede seguir | la oficina o él | Repartir su día entero, o dejarlo por agendar. Si lo dice él, vuelve a por agendar y la oficina lo reparte |
| No había nadie en la casa | el técnico | Otro día, con la visita y lo anotado intactos |
| Falta una pieza, no se terminó | el técnico, al marcar qué quedó sin resolver y por qué | Una segunda visita que sigue donde quedó la primera |
| Va a tardar más | el técnico | Lo dice, las demás se corren solas, y si una se sale de lo que se le dijo, la oficina lo ve |
| Olvidó marcar que terminaba | nadie, se nota solo | La agenda cuenta que se fue al salir hacia la siguiente, y se le pregunta cómo quedó |
| El cliente pide otro día | el cliente | Elige entre los días que de verdad caben, por la mañana o por la tarde |
| El cliente cancela | el cliente o la oficina | El hueco queda libre y se ofrece lo que cabe cerca |
| Ya no hace falta ir | la oficina | Descartar ese motivo con una nota. Si la visita se queda sin nada, se cancela con ella |
| Feriado, lluvia fuerte en el techo | nadie, se nota solo | Aviso en las visitas afectadas |

Un remedio que no lo arregla todo lo dice: avisar al cliente de la hora nueva no quita la lluvia, y la consecuencia es «se mueve 1, con lluvia fuerte».

**Urgencia con el técnico ya de camino a otra casa.** La agenda cuenta con que termina allí y no propone desviarlo: que ya salió lo dijo él, y una decisión de la oficina no puede borrar lo que pasó. Desviarlo es llamarlo. En cuanto marca «salgo» hacia la urgente, la otra vuelve sola a su sitio, detrás, y si ya no llega a la hora que se le dijo, se avisa.

## Lo que ve cada quien

- **Oficina.** Una pantalla con tres cosas: **hoy** en vivo, **la semana** y **por agendar**. Arriba, solo lo que pide una decisión; si no hay nada, se dice. Arrastrar sigue existiendo, y con teclado.
- **Técnico.** Su día en orden, con lo que lleva. Tres botones según el momento: salgo, llegué, terminé. Y uno, «Tengo un problema», con los casos de arriba. Funciona sin señal.
- **Cliente.** El día, el tramo si se le dijo, quién va, y cuando sale hacia allá, la hora aproximada. Confirma o pide otro día.

**Hoy todo esto se reparte por WhatsApp**, y la agenda no puede costar más que eso. El día de un técnico sale ya redactado para mandárselo: paradas en orden, hora aproximada, por qué va y qué lleva. Y el mensaje del cliente también, con el día y lo que se le dijo, nunca con una estimación que luego se mueva sola.

## Lo que hay que configurar

De cada técnico: de dónde sale, qué días y horas trabaja, y sus ausencias (un solo concepto para vacaciones, enfermedad o curso). De la empresa: el horario por defecto. Los feriados dominicanos vienen puestos, con la ley que pasa algunos al lunes. Nada más.

Mientras no se diga de dónde sale un técnico, su día empieza en la primera casa y ese camino no se cuenta: no se inventa.

## Lo que el sistema no hace por su cuenta

No mueve una visita confirmada, no le escribe a un cliente y no borra nada. Propone, y una persona acepta. Los mensajes de WhatsApp salen redactados para que los mande quien quiera mandarlos.

## Fuera, a propósito

Optimizar la semana entera, sincronizar con Google u Outlook, matrices de habilidades, turnos, costos por hora, chat, ubicación por GPS de los técnicos y desviar a quien ya va de camino. La hora estimada sale de lo que marcan, no de seguirlos. Si alguno hace falta, se decide con el dueño y con un caso real delante.

## Para que no pese mantenerla

- **Toda la lógica en un paquete puro, `packages/agenda`**, sin base de datos, sin red, sin reloj propio y sin dependencias. El servidor y la app usan el mismo, así que lo que se ve al arrastrar es lo que se guarda.
- Cuatro funciones: la jornada de un técnico, lo que está por agendar, las propuestas y los remedios. Si hace falta una quinta, primero se pregunta por qué. Aparte, una sola forma de cambiar la agenda: aplicar una decisión, y deshacerla es aplicar la contraria. Los textos de WhatsApp solo redactan lo que ya está calculado.
- Sin tareas programadas ni procesos de fondo: se calcula al leer.
- Dos personas a la vez: cada cambio dice sobre qué versión del día y de la casa se hizo. La versión es lo que hay decidido en ellos, no un número que mantener. Si otra persona lo movió antes, se enseña cómo quedó en vez de pisarlo.
- Los datos del equipo sin señal son hechos con su hora («terminé a las 10:40»). Llegan tarde, en desorden o repetidos, y el resultado es el mismo.

## Cómo se comprueba que está completa

Se simulan meses enteros con imprevistos al azar: retrasos, ausencias, cancelaciones, urgencias, hechos que llegan tarde, dos oficinas moviendo a la vez (`packages/agenda/test/simulador.ts`). Cuando algo falla, cuenta la historia más corta que lo provoca. Y se prueba a la inversa: se quitan las reglas una a una y el simulador tiene que notarlo (`pnpm romper`), y se comprueba que cada imprevisto haya ocurrido, porque el que no ocurre no prueba nada. En todo momento tiene que cumplirse:

1. Ningún motivo se pierde ni sale dos veces: está por agendar, en una visita (o esperando a que acabe), resuelto o descartado.
2. Nadie está en dos sitios a la vez.
3. Una visita confirmada no se mueve sin que una persona lo acepte.
4. Nada queda «programado» en el pasado.
5. Deshacer devuelve exactamente lo que había.
6. Los mismos hechos en otro orden dan la misma agenda.

Y además: lo que se dice antes de aceptar es exactamente lo que cambia, una propuesta no trae problemas, y lo que se arrastra cae donde se suelta.

Y con personas: agendar lo propuesto, un toque. Resolver que un técnico no viene, tres. Una semana sin que la oficina toque nada, y la agenda sigue diciendo la verdad.

## Supuestos por confirmar con el dueño

- Pocos técnicos (menos de quince) y de lunes a sábado, de 8 a 6.
- La oficina reparte; el técnico no se asigna trabajo solo.

Ya contestados, el 26-dic: las visitas se reparten hoy por WhatsApp; los técnicos van solos casi siempre; al cliente se le da el día, y le parece bien añadir una hora aproximada.

## De dónde sale esto

Lecturas del 26-dic, casi todas de quien vende estos programas, así que sirven de pista y no de prueba: [franjas en lugar de horas exactas](https://help.servicetitan.com/how-to/use-arrival-windows) (allí mover la visita no cambia la franja y hay que editarla aparte: justo lo que evitamos), [cómo un retraso arrastra el resto del día](https://elogii.com/blog/cascading-delays-in-field-service-schedules) y [lo que piden los talleres pequeños es una sola fuente de verdad, no más funciones](https://www.fieldpromax.com/blog/how-does-job-scheduling-software-help-dispatchers/).
