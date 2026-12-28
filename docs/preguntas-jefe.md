# Preguntas para el jefe

Lo que solo puede contestar la empresa. Mientras no haya respuesta, la app se construye con lo supuesto. Cambiarlo después es cambiar un dato, no rehacer pantallas.

«Función»: la función en prueba que la pregunta tiene parada (`cotizaciones`, `cobros`, `planes`, `hoja`). La app la enseña en Ajustes leyendo esta tabla: al añadir una pregunta, dilo aquí.

| # | Pregunta | Mientras tanto suponemos | Función |
|---|---|---|---|
| 1 | ¿Cada cuánto cobran el plan de mantenimiento: al mes, por visita, al año? | Al mes. Cada contrato guarda su período | planes |
| 2 | ¿Cobran en pesos, en dólares o en los dos? | En los dos, con totales separados que nunca se suman | cotizaciones, cobros |
| 3 | ¿Hacen las facturas fiscales en otro programa? | Sí. La app no las emite: solo anota su número | cobros |
| 4 | ¿Qué zona cubre cada técnico? Son unos cuatro | Que cualquiera va a cualquier provincia | |
| 5 | ¿Qué falla hoy al repartir las visitas por WhatsApp? | Que se pierden mensajes y no se sabe quién confirmó | |
| 6 | ¿Nos pasan el formulario de mantenimiento que usan, y el de reparaciones si es otro? | Uno ficticio, que se cambia sin tocar la app | hoja |
| 7 | ¿Cuándo estará lista electsun.net? Hoy solo dice «en mantenimiento», con el contacto | Se usa ya para identificarnos ante el servicio del clima. Lo que diga de planes y servicios se copiará cuando esté | planes |
| 8 | ¿Hay una hoja con lo que la empresa espera de la app? | Seguimos el plan (`docs/PLAN.md`) | |
| 9 | ¿Qué límites de la red eligen al instalar un WeCo, y quién puede confirmarnos qué protecciones lleva activas? | Que se quedan como vienen. La app no dice nada de lo que no cuadra con la ficha | |
| 10 | ¿Cuál es el sistema más grande que han montado: cuántos paneles y cuántos inversores? | Hasta unos 600 paneles y 5 inversores. Las pantallas y el servidor se prueban con eso | |
| 11 | ¿Suelen dejar la batería solo de respaldo o para usarla cada noche? | Que depende de la casa. El técnico lo anota en cada una, y sin anotar no se supone | |
| 12 | ¿La cuota del plan se apunta sola cada período? ¿Para qué clientes? ¿Puede el cliente pararla cuando quiera, o hay contratos con un tiempo mínimo? | En las pruebas, no: la apunta la oficina. La idea es que después sea automática y que el cliente la pueda parar, salvo que su contrato diga que no | planes, cobros |
| 13 | Cuando Odoo funcione, ¿qué se hará allí y qué aquí: cotizaciones de reparaciones, cobros, facturas? | Mientras tanto, cotizaciones y cobros viven en la app; la factura fiscal, fuera, y aquí se anota su número | cotizaciones, cobros |
| 14 | Para un técnico: ¿qué temperatura mínima usan al calcular los strings, y es otra en Constanza o Jarabacoa? | 10 °C en todas partes. Con más frío, los paneles dan más voltaje. La app no recomienda un reparto: enseña los que caben según las fichas para anotar lo que ya hay | |
| 15 | Al cliente sin plan de mantenimiento, ¿se le cobra la visita? ¿Cuánto? | La app no la cobra sola: el cobro lo apunta la oficina | cobros, planes |
| 16 | ¿Cuántos clientes tienen medición neta, y desde cuándo cada uno? | Que no se sabe: la app se lo pregunta al cliente y, hasta entonces, no cuenta lo que manda a la red. El contrato se toma de la fecha de instalación | |
| 17 | ¿Pueden prestarnos una factura con energía inyectada posterior al 1 de noviembre, y otra de antes, del mismo cliente si se puede? | Que antes no quitaban nada a lo mandado y que desde entonces Edesur cobra RD$ 3.78 por kWh a los contratos de más de cinco años | |
| 18 | ¿Edenorte y Edeeste ya cobran el uso de la red a contratos viejos? | Que no, porque no han dado fecha. La app lo dice en la cuenta | |

La seguridad no se supone. Los pasos para cortar la corriente no saldrán como procedimiento de la empresa hasta que los revise un técnico de Electsun; esa revisión va aparte.
