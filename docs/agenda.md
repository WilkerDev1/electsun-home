# La agenda del equipo

El dueño, el 26-dic-2026: «me gusta la idea pero […] es una función bastante pesada y muchas veces se diseña mal, está incompleta y es muy tosca y pesada de mantener; espero que este intento sea diferente».

Este documento dice en qué va a ser diferente. Quien toque la agenda, en el diseño, el servidor o la app, parte de aquí. Lo marcado **supuesto** está por confirmar con el dueño.

## Por qué suelen salir mal

| Lo que pasa siempre | Aquí |
|---|---|
| Hay que alimentarla a mano. El día que alguien no lo hace, miente, y nadie vuelve a mirarla | Se llena con lo que ya ocurre en el sistema. Nada se escribe dos veces |
| Es un calendario vacío donde la oficina juega al Tetris | Llega propuesta y con su porqué. Se acepta con un toque; arrastrar es la excepción |
| Solo contempla el día perfecto. A las 9 se rompe y hay que rehacerla entera | El día que se tuerce es el caso principal, con su remedio hecho |
| Promete horas exactas que nadie cumple | Al cliente se le promete una franja; la hora es una estimación que se corrige sola |
| Estados, permisos, turnos y ajustes por todas partes | Tres datos por técnico, y ya |
| Mover una visita obliga a tocar otras tres cosas | Hay una sola verdad; todo lo demás se calcula de ella |

## La idea: se guarda lo que decidió una persona, lo demás se calcula

De cada visita se guarda:

- **Quién y qué día.** Sin día, está «por agendar».
- **En qué orden** va dentro de ese día. No una hora.
- **La franja prometida** al cliente: mañana, tarde o unas horas concretas. Puede no haberla.
- **Hora fija**, solo si el cliente la exigió.
- **Si el cliente confirmó**, y quién lo anotó.
- **Los motivos** por los que se va.

De ahí salen, siempre calculados y nunca guardados: la hora estimada de cada parada, los kilómetros, la carga de cada técnico, quién va tarde, qué franja peligra y qué falta por agendar.

Lo que hace el técnico (salgo, llegué, terminé) sustituye a la estimación. Si la primera visita se alarga una hora, las demás se corren solas y se ve al momento cuál incumple su franja. Nadie tiene que mover nada para que la agenda diga la verdad.

## De dónde sale el trabajo

«Por agendar» no es una lista que alguien mantenga: es una consulta. Entra lo que no tiene visita puesta:

- mantenimiento del contrato que toca pronto: uno, el próximo, contado desde el último cerrado; no hay series que se repitan;
- alerta abierta que necesita ir;
- solicitud de un cliente;
- cotización aceptada;
- avería anotada en una visita y sin resolver;
- visita que no se hizo: el día pasó y no empezó. Vuelve sola, con «no se hizo el martes».

**Una casa, una visita.** Si un sistema tiene una alerta, el mantenimiento a dos semanas y una cotización aceptada, es una sola fila con tres motivos, y una sola visita los atiende. Si después aparece otro motivo y ya hay visita, se le suma. Si un motivo se resuelve solo, se quita y se dice.

El orden de la lista: lo grave, quien lleva más tiempo esperando, lo que vence antes.

## Proponer

Para cada fila, hasta tres sitios donde cabe, con la razón en pocas palabras: «Yeison pasa cerca el jueves, +4 km», «Es quien la instaló», «Mañana, antes de que venza». Se calcula probando a meter la visita en cada hueco de los próximos días y mirando cuánto camino añade, si respeta las franjas y cómo queda la carga. Con pocos técnicos basta: sin optimizador, sin servicio de rutas y sin nada que no se pueda explicar en una línea.

Una propuesta nunca mueve a un cliente que ya confirmó.

## Cuando el día se tuerce

Cada caso tiene un remedio que enseña la consecuencia completa antes de aceptarla («se mueven 2, ninguna confirmada») y se deshace de un toque.

| Qué pasa | Quién lo dice | Qué ofrece |
|---|---|---|
| Se alargó una visita | nadie, se nota sola | Dejarlo si las franjas aguantan. Si no: pasar la que peligra a otro técnico cercano o a otro día |
| Entra una urgencia | la oficina, o una alerta grave | Quién llega antes y a quién se corre |
| Un técnico no viene | la oficina o él | Repartir su día entero, o dejarlo por agendar |
| No había nadie en la casa | el técnico | Otro día, con la visita y lo anotado intactos |
| Falta una pieza, no se terminó | el técnico | Una segunda visita que sigue donde quedó la primera |
| El cliente pide otro día | el cliente | Elige entre franjas que de verdad caben |
| El cliente cancela | el cliente o la oficina | El hueco queda libre y se ofrece lo que cabe cerca |
| Feriado, lluvia fuerte en el techo | nadie, se nota solo | Aviso en las visitas afectadas |

## Lo que ve cada quien

- **Oficina.** Una pantalla con tres cosas: **hoy** en vivo, **la semana** y **por agendar**. Arriba, solo lo que pide una decisión; si no hay nada, se dice. Arrastrar sigue existiendo, y con teclado.
- **Técnico.** Su día en orden, con lo que lleva. Tres botones según el momento: salgo, llegué, terminé. Y uno, «Tengo un problema», con los casos de arriba. Funciona sin señal.
- **Cliente.** El día y la franja, quién va, y cuando sale hacia allá, la hora aproximada. Confirma o pide otro día.

## Lo que hay que configurar

De cada técnico: de dónde sale, qué días y horas trabaja, y sus ausencias (un solo concepto para vacaciones, enfermedad o curso). De la empresa: el horario por defecto. Los feriados dominicanos vienen puestos. Nada más.

## Lo que el sistema no hace por su cuenta

No mueve una visita confirmada, no le escribe a un cliente y no borra nada. Propone, y una persona acepta. Los mensajes de WhatsApp salen redactados para que los mande quien quiera mandarlos.

## Fuera, a propósito

Optimizar la semana entera, sincronizar con Google u Outlook, matrices de habilidades, turnos, costos por hora, chat y ubicación por GPS de los técnicos. La hora estimada sale de lo que marcan, no de seguirlos. Si alguno hace falta, se decide con el dueño y con un caso real delante.

## Para que no pese mantenerla

- **Toda la lógica en un paquete puro, `packages/agenda`**, sin base de datos, sin red, sin reloj propio y sin dependencias. El servidor y la app usan el mismo, así que lo que se ve al arrastrar es lo que se guarda.
- Cuatro funciones: la jornada de un técnico, lo que está por agendar, las propuestas y los remedios. Si hace falta una quinta, primero se pregunta por qué.
- Sin tareas programadas ni procesos de fondo: se calcula al leer.
- Dos personas a la vez: cada cambio dice sobre qué versión del día se hizo. Si otra persona lo movió antes, se enseña cómo quedó en vez de pisarlo.
- Los datos del equipo sin señal son hechos con su hora («terminé a las 10:40»). Llegan tarde, en desorden o repetidos, y el resultado es el mismo.

## Cómo se comprueba que está completa

Se simulan meses enteros con imprevistos al azar: retrasos, ausencias, cancelaciones, urgencias, hechos que llegan tarde, dos oficinas moviendo a la vez. En todo momento tiene que cumplirse:

1. Ningún motivo se pierde ni sale dos veces: está por agendar, en una visita o resuelto.
2. Nadie está en dos sitios a la vez.
3. Una visita confirmada no se mueve sin que una persona lo acepte.
4. Nada queda «programado» en el pasado.
5. Deshacer devuelve exactamente lo que había.
6. Los mismos hechos en otro orden dan la misma agenda.

Y con personas: agendar lo propuesto, un toque. Resolver que un técnico no viene, tres. Una semana sin que la oficina toque nada, y la agenda sigue diciendo la verdad.

## Supuestos por confirmar con el dueño

- Pocos técnicos (menos de quince) y de lunes a sábado, de 8 a 6.
- Una visita tiene un responsable y puede llevar acompañantes; ocupa el tiempo de todos.
- Al cliente se le da mañana o tarde, no la hora exacta.
- La oficina reparte; el técnico no se asigna trabajo solo.

## De dónde sale esto

Lecturas del 26-dic, casi todas de quien vende estos programas, así que sirven de pista y no de prueba: [franjas en lugar de horas exactas](https://help.servicetitan.com/how-to/use-arrival-windows) (allí mover la visita no cambia la franja y hay que editarla aparte: justo lo que evitamos), [cómo un retraso arrastra el resto del día](https://elogii.com/blog/cascading-delays-in-field-service-schedules) y [lo que piden los talleres pequeños es una sola fuente de verdad, no más funciones](https://www.fieldpromax.com/blog/how-does-job-scheduling-software-help-dispatchers/).
