# Preguntas para el jefe

Lo que solo puede contestar la empresa. Mientras no haya respuesta, la app se construye con lo supuesto. Cambiarlo después es cambiar un dato, no rehacer pantallas.

| # | Pregunta | Mientras tanto suponemos |
|---|---|---|
| 1 | ¿Cada cuánto cobran el plan de mantenimiento: al mes, por visita, al año? | Al mes. Cada contrato guarda su período |
| 2 | ¿Cobran en pesos, en dólares o en los dos? | En los dos, con totales separados que nunca se suman |
| 3 | ¿Hacen las facturas fiscales en otro programa? | Sí. La app no las emite: solo anota su número |
| 4 | ¿Qué zona cubre cada técnico? Son unos cuatro | Que cualquiera va a cualquier provincia |
| 5 | ¿Qué falla hoy al repartir las visitas por WhatsApp? | Que se pierden mensajes y no se sabe quién confirmó |
| 6 | ¿Nos pasan el formulario de mantenimiento que usan? | Uno ficticio, que se cambia sin tocar la app |
| 7 | ¿Cuándo estará lista electsun.net? Hoy solo dice «en mantenimiento», con el contacto | Se usa ya para identificarnos ante el servicio del clima. Lo que diga de planes y servicios se copiará cuando esté |
| 8 | ¿Hay una hoja con lo que la empresa espera de la app? | Seguimos el plan (`docs/PLAN.md`) |
| 9 | ¿Qué límites de la red eligen al instalar un WeCo, y quién puede confirmarnos qué protecciones lleva activas? | Que se quedan como vienen. La app no dice nada de lo que no cuadra con la ficha |
| 10 | ¿Cuál es el sistema más grande que han montado: cuántos paneles y cuántos inversores? | Hasta unos 600 paneles y 5 inversores. Las pantallas y el servidor se prueban con eso |
| 11 | ¿Suelen dejar la batería solo de respaldo o para usarla cada noche? | Que depende de la casa. El técnico lo anota en cada una, y sin anotar no se supone |
| 12 | ¿La cuota del plan se apunta sola cada período? ¿Para qué clientes? ¿Puede el cliente pararla cuando quiera, o hay contratos con un tiempo mínimo? | En las pruebas, no: la apunta la oficina. La idea es que después sea automática y que el cliente la pueda parar, salvo que su contrato diga que no |
| 13 | Cuando Odoo funcione, ¿qué se hará allí y qué aquí: cotizaciones de reparaciones, cobros, facturas? | Mientras tanto, cotizaciones y cobros viven en la app; la factura fiscal, fuera, y aquí se anota su número |
| 14 | Para un técnico: ¿qué temperatura mínima usan al calcular los strings, y es otra en Constanza o Jarabacoa? | 10 °C en todas partes. Con más frío, los paneles dan más voltaje. La app no recomienda un reparto: enseña los que caben según las fichas para anotar lo que ya hay |
| 15 | En las pruebas entran unos cuatro administradores y dos o tres personas de oficina. ¿Qué no debería poder hacer la oficina: dar y quitar accesos, tocar contratos, anular o deshacer cobros? | Que los dos pueden lo mismo |

La seguridad no se supone. Los pasos para cortar la corriente no saldrán como procedimiento de la empresa hasta que los revise un técnico de Electsun; esa revisión va aparte.
