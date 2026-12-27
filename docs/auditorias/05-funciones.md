# Auditoría 5: funciones, antes de las pruebas internas

27 de diciembre de 2026, sobre `7bbc886` con el repaso de interfaz (`05-interfaz.md`) puesto. Demo propia con PGlite, Link emulados y datos
ficticios. No se probó con teléfono ni inversor de verdad.

## Recorrido

- **Oficina:** cliente y sistema nuevos, taller, Link emulado, puesta en marcha, cuota, cobro apuntado, pagado y uno anulado.
- **Técnico, a 390:** mantenimiento entero con avería y foto, sin señal a mitad; cambio de día sin señal mientras la oficina movía la misma visita.
- **Vuelta:** validar, cotizar, aceptar como cliente, agendar, recibirlo el técnico.
- **Cliente:** inicio, energía, apagón emulado y la calle, ahorro, papeles, pedir servicio (también sin señal), parar los cobros.
- **Permisos:** como cliente y como técnico, las rutas de lectura y las que llevan identificador, con identificadores ajenos, y sus direcciones en el navegador.
- **Escala:** la flota de la siembra y la planta de 630 paneles y 5 inversores (ficha y taller abren en 1 s).
- Los `herramientas/recorrido*.mjs`.

No se encontró nada que enseñe datos a quien no debe.

## Arreglado

| Gravedad | Qué fallaba | Ahora |
| --- | --- | --- |
| Alta | Con el servidor fallando, las listas de la oficina se quedaban cargando | Lo común (`Carga` y la franja de `Puerta`) lo dice y deja reintentar; con datos guardados, los enseña con su hora |
| Alta | Sin señal, «Cotizar» cargaba sin fin | «Hace falta señal», «Reintentar», y lo escrito no se pierde |
| Media | Lo que se sumaba a una visita ya puesta (una cotización aceptada) contaba en su duración y el técnico no lo veía | Sale en el motivo, en su día y en la visita |
| Media | Un dibujo aún sin datos (al salir de la cuenta) rompía la página | No dibuja nada (`montaje.ts`) |
| Baja | El plazo de la cotización de una avería no salía con ella | Se manda `vence` (API 32) |
| Baja | «Lee desde» sin hora en un Link que aún no ha leído | «Aún no ha leído» |
| Baja | Tras publicar una visita, la ficha del sistema seguía como antes | Se vuelve a pedir |
| Prueba | `recorrido-soltar` fallaba con dos «Deshacer» a la vez y con los huecos propuestos | Busca el de su aviso y elige día y técnico |

## Queda

Ninguno impide las pruebas internas. Los cuatro primeros piden decidir algo.

| Gravedad | Qué | Por qué no se tocó |
| --- | --- | --- |
| Media | Una cotización aceptada que se suma a una visita ya puesta le sigue diciendo «Falta poner el día» al cliente | `visita` sale de lo guardado en la visita. Hay que decidir si sumarse ya es tener día; se cambia en la API |
| Media | Al enviar el informe no se pregunta por lo que se sumó; si se hizo, queda pendiente | El servidor solo da por hecho lo que se decidió. Preguntarlo arriesga darlo por hecho sin estarlo |
| Media | A un sistema sin contrato no se le puede crear desde la app («Ofrecer un plan» es un WhatsApp) | Es una pantalla nueva |
| Media | La puesta en marcha solo se agenda desde el taller y mientras no haya Link; «Asignar», en la ficha, pone preventivo | Decidir de dónde más |
| Baja | Un cobro ya pagado no se puede anular | Así está la API |
| Baja | Un cobro de cuota recién apuntado dice «emitida hace 26 días» (cuenta desde que empezó el período) | Decidir qué fecha enseñar |
| Baja | El técnico pide la ficha de un sistema que ya no es suyo: un 404 en la consola, sin efecto | |
| Baja | El aviso «Deshacer» tapa un rato los botones de la hoja de avería; a 390, «No entró» pisa el botón de llamar | Visual |
| Prueba | `recorrido-gestos … ficha` falla de madrugada (no hay lecturas que acercar) | Pasa de día (`HORA=14`) |
