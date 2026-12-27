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
| Media | Una cotización aceptada que se sumaba a una visita ya puesta le decía al cliente «Falta poner el día» | Le dice qué día es; si la visita se cancela, vuelve a faltar (`docs/api-cambios-33.md`) |
| Media | Al enviar el informe no se preguntaba por lo que se sumó | «¿Quedó hecho?», uno por uno; sin contestar no se envía y «No» vuelve a lo pendiente por agendar |
| Media | A un sistema sin contrato no se le podía crear desde la app | «Crear plan» en Contratos («Sin plan») y en su ficha |
| Media | «Asignar», en la ficha, ponía siempre preventivo | Se elige: puesta en marcha, mantenimiento o reparación |
| Media | Inicio de la oficina y «Técnicos»: quien aún no había empezado salía como si hubiera terminado | Su primera hora; «Sin visitas hoy» si no tiene |
| Media | Inicio del técnico a 390: el rótulo de una falla larga se salía de la pantalla | Se recoloca y cabe entero |
| Baja | Un cobro de cuota recién apuntado decía «emitida hace 26 días» | Dice cuándo se apuntó; los de antes, su período |
| Baja | El aviso «Deshacer» tapaba botones de la hoja de avería; a 390, «No entró» pisaba el botón de llamar | Sobre una hoja el aviso va arriba; el rótulo se recorta |
| Baja | El plazo de la cotización de una avería no salía con ella | Se manda `vence` (API 32) |
| Baja | «Lee desde» sin hora en un Link que aún no ha leído | «Aún no ha leído» |
| Baja | Tras publicar una visita, la ficha del sistema seguía como antes | Se vuelve a pedir |
| Prueba | `recorrido-soltar` fallaba con dos «Deshacer» a la vez y con los huecos propuestos | Busca el de su aviso y elige día y técnico |

## Queda

Ninguno impide las pruebas internas.

| Gravedad | Qué | Por qué no se tocó |
| --- | --- | --- |
| Baja | Un cobro ya pagado no se puede anular | Así está la API |
| Baja | El técnico pide la ficha de un sistema que ya no es suyo: un 404 en la consola, sin efecto | |
| Prueba | `recorrido-gestos … ficha` falla de madrugada (no hay lecturas que acercar) | Pasa de día (`HORA=14`) |
