# Estado

27 de diciembre de 2026, 8:00 am.

| Pieza | Estado |
| --- | --- |
| Contratos, API, emulador, laboratorio, perfiles, Link | Hechos y con pruebas. El Link lee un inversor real por Bluetooth desde el 26-dic |
| Diseño, tokens y casa 3D definitiva | Hechos. La app es `apps/web`; la consola del emulador guarda en `apps/consola/src/casa` su copia de la casa y el cielo |
| Los seis edificios 3D | Terminados y en la app (`packages/escenas/salida`). La app usa el detalle a 2,5× al acercarse a un equipo |
| Auditorías 1 (interna y de interfaz) | Hechas (`docs/auditorias/01-*`). C1 interno corregido |
| Correcciones de Link, perfiles, laboratorio y emulador | Hechas y con pruebas (commit c42c4de) |
| API: situación única y correcciones de la auditoría interna 1 | Hechas (ab197b3, ya en GitHub). `pnpm demo --sin-web --comprobar` arranca las tres casas con PostgreSQL |
| App vieja (`apps/app`, Expo) | Retirada el 27-dic. Estuvo entera por última vez en el commit `380b4e2` (`git show 380b4e2:apps/app/…`). La app nativa de más adelante no saldrá de ella |
| Lo que solo tenía la app vieja | Queda un resto: los mandos del emulador en la ficha del técnico, que solo sirven para la demostración |
| Consola visual del emulador (`apps/consola`) | Rehecha para el teléfono, con combinaciones por marca, ficha del Electsun Link y planta «Real» (9a8bb8c) |
| App de los Electsun Link (`apps/banco`) | Esqueleto: abre en Linux y enseña los Link emulados y el de este ordenador, con su cable, registro y pruebas, y la biblioteca de protocolos. USB, Bluetooth, grabar el ESP32 y fábrica, en `docs/banco-link.md`. Sin probar con un inversor real ni en Windows |
| Integración | `apps/web/herramientas/recorrido*.mjs` recorren la app contra la demo; `recorrido.mjs` provoca en el emulador un apagón y una falla y espera a verlos en la app abierta |
| La app con el diseño nuevo (`apps/web`) | Los tres roles con datos en vivo, hojas que suben con el dedo, zoom en las gráficas y la visita de mantenimiento entera, también sin señal. El cliente pone su clave desde su enlace. El diagrama toma el tamaño de cada pantalla y dice la corriente de cada línea. Cada aviso lleva su hora y cuánto duró. Falta lo de `apps/web/PENDIENTE.md` |
| Agenda | Hecha: el día del técnico y la semana de la oficina, con lo que falta por agendar y por decidir. El técnico cambia de día y pone visitas sin señal (`docs/api-cambios-22.md`) |
| Oficina | Clientes, crear un sistema tocando su dibujo (el taller), cotizar una avería de punta a punta con borradores y respuestas que se deshacen, y volver a abrir una visita cerrada. Los repartos de strings del taller faltan por revisar con un técnico |
| Energía e hitos | En la ficha de cada sistema, «Energía»: lo producido, consumido, comprado, vendido y de la batería por semana, mes, año o desde siempre, en una sola columna o con las barras lado a lado, con récords y lo que evitó. El tablero de la oficina suma los hitos de la empresa (`docs/api-cambios-43.md`) |
| Papeles del cliente | Ahorro, visitas, cotizaciones, facturas, garantías y documentos. De una visita solo le llega lo que la plantilla marca (`docs/api-cambios-27.md`) |
| Ahorro por factura | Sale de comparar la factura sin paneles con la de ahora, con los tramos de cada distribuidora, el crédito y el cargo por uso de la red. El cliente confirma quién le cobra y si tiene medición neta (`docs/api-cambios-76.md`). Los cuadros de precios hay que renovarlos: avisa «Por vencer» |
| Cobros del plan | La oficina anota la cuota en el contrato y apunta cada cobro. El automático se enciende contrato por contrato, apagado por defecto, y el cliente lo para si su contrato lo permite (`docs/api-cambios-25.md`) |
| Funciones en prueba | Cotizaciones, cobros, planes y el formulario de mantenimiento se encienden y se apagan en Ajustes (solo quien da accesos). **De fábrica, las cuatro apagadas.** Apagada no se ve ni manda datos; lo guardado se conserva (`docs/api-cambios-funciones.md`) |
| Inversor real | WeCo XTS-8K en vivo, una lectura cada 5 s, solo lectura (`docs/investigacion/weco-xts.md` y su bitácora). La batería ya se vio cargar y descargar; está puesta de respaldo, así que con calle no descarga. El 26-dic, de 5:16 a 5:27 pm, el inversor se soltó de la calle con 130 V presentes (aviso A6, «Red anormal») y volvió solo. Lo más probable es que viniera de la calle: la tensión llevaba minutos moviéndose y dio un salto en las dos líneas a la vez. Falta un apagón y una falla de verdad |
| Auditorías internas 3 y 4 | Hechas (`docs/auditorias/`). Corregido lo encontrado en el servidor y en la app, menos mover y anotar visitas sin señal |
| Sistemas grandes | Reglas en `docs/sistemas-grandes.md`. El servidor suma varios inversores y dice «4 de 5» si falta alguno; la app enseña la planta por bloques, con cada inversor y cada string, también a una hora pasada. Un solo Link lee varios inversores del mismo cable, sin probar con dos de verdad (`docs/api-cambios-19d.md`) |
| Revisión a fondo (fase 3) | Funciones y pantallas, cada una con su informe en `docs/auditorias/05-*`, corregidas. Los cabos que quedaban: el día de lo sumado a una visita, «¿Quedó hecho?» al cerrar, planes nuevos y elegir la visita al agendar (`docs/api-cambios-33.md`) |
| Cuentas del equipo | Tres papeles: técnico, oficina y administrador. La oficina puede con todo menos dar y quitar accesos a la gente de Electsun, que es de los administradores (`docs/api-cambios-38.md`). A cada uno se le manda su enlace (`docs/api-cambios-34.md`). La primera cuenta sale de `pnpm cuenta`. Cómo se pone en marcha con la base vacía: `docs/arranque.md` |
| La vuelta entera | De una base vacía a la factura del cliente, con los tres papeles y la señal cortada a mitad de la visita: `apps/web/herramientas/recorrido-vuelta.mjs`, en seis tramos (`docs/api-cambios-37.md`). Mientras nadie revise el corte, cada visita deja para otra lo que toca bornes |
| Cuando no se puede entrar | La app distingue la clave mala, demasiados intentos, el teléfono sin internet y Electsun caído, y vuelve a probar sola. Un enlace gastado se sabe al abrirlo. El servidor de respaldo se anuncia a la gente de Electsun, y `apps/web/public/fuera.html` es la página para cuando ni la app carga (`docs/api-cambios-40.md`, `recorrido:caidas`) |
| Alertas | Cada una lleva el color de su gravedad, se quita de la vista previa con una X y al tocarla explica qué pasó con sus lecturas. De ahí se va a ese momento en las gráficas (`docs/api-cambios-45.md`) |
| Historial | En lista por días, con tarjetas que se amplían, o en una línea de tiempo que se lleva con el dedo; los mismos filtros en las dos. Probado con toques simulados; falta un teléfono de verdad (`docs/api-cambios-46.md`, `recorrido:historial`) |
| Mapa | Se explora con los dedos en el inicio y, a pantalla completa, con calles servidas por nosotros (`docs/mapa.md`). Los sistemas cercanos van en grupos con el color del peor, y en el grande se encienden capas: rutas, visitas y sin red eléctrica. Falta probarlo en un teléfono de verdad |
| Menús | Cada entrada de los tres papeles tiene su pantalla: Alertas, Por vencer, Visitas, Electsun Link, Catálogo, Ayuda y Ajustes (`docs/api-cambios-35.md`). `pruebas/menus.test.ts` impide que vuelva a haber una sin ella y `recorrido:menus` las abre todas. Diagnóstico se quitó: repetía Alertas y la ficha. |
| Ficha del sistema | Desde ella se suben y corrigen documentos, se cambia el técnico (y se ve qué visitas pasan con él), se anotan garantías a mano, se cambia el edificio, se vincula un Link y se ve quién cambió qué (`docs/api-cambios-36.md`). Un cobro o una solicitud atendida se deshacen durante 24 h. El QR del Link se lee también en iPhone y Firefox, sin probar aún en uno de verdad. Un documento elegido y sin subir se pierde si se recarga la página |
| Servidor | Desde el 27-dic, en el servidor de la empresa: https://app.electsun.net, por un túnel de Cloudflare (`docs/arranque.md`). Por ahora es el de pruebas: lleva los datos de ejemplo y «Mi casa». Copia de la app y del equipo entero cada noche, a otro disco |
| Servidor de respaldo | Otro equipo, en otra casa, trae una copia cada 10 minutos. Con el principal 10 minutos caído atiende él, y se lo devuelve todo cuando lleva 5 bien (`docs/relevo.md`). Nadie tiene que volver a entrar |
| Ver como | La oficina y el técnico abren un sistema como lo ve su cliente, y la oficina como lo ve el técnico, solo mirando (`docs/api-cambios-41.md`) |
| Personalizar | Cada quien ordena, quita y añade tarjetas en su inicio, la ficha, Energía y Equipos; la oficina lo hace también para un cliente, con plantillas (`docs/personalizar.md`) |
| Colores y palabras | El tema no cambia al recorrer las horas, la noche se marca en las gráficas de línea, cada string tiene su color y las alertas usan términos técnicos. Los límites de temperatura van con su curva |
| Revisión del código | Cada tanda va en un PR que revisa Codex; se corrige o se contesta cada comentario antes de fusionar. PR 1 a 37 fusionados y publicados. El 9 lo revisó además otro agente, mientras Codex estaba sin cupo: seis fallos, corregidos |
| Limpieza | Hecha en los PR 61 a 71, a la espera de fusionarse. `pnpm lint` avisa de lo que sobra. Lo que cambió, lo que no se tocó y tres dudas para el dueño, en `docs/limpieza.md` |
| Pruebas completas | En GitHub Actions, al empujar a `prueba/**`: 8 grupos. El repositorio es público desde el 27-dic a las 7:15 am para que sean gratis; se volverá privado más adelante, y entonces cuenta el límite de minutos del mes. Mientras, **nada de datos de personas ni de la empresa** en commits, PR ni registros. Si no arrancan, se corren en la Legion (la API, por sextos, con `node test/con-postgres.ts --shard=1/6`) |

## En marcha

- **La app**: https://app.electsun.net, en el servidor. Allí corre `scripts/demo.ts` como servicio, con cuentas con clave. Los enlaces viejos de la Legion reenvían allí.
- **El lector de la casa** sigue en la Legion, que es la que está al lado del inversor: servicio `electsun-link-casa`, por Bluetooth. Manda las lecturas al servidor; si no contesta, las guarda y las entrega al volver.
- **La revisión del técnico** (pasos del corte y formulario): puerto 8094 de la Legion, solo por Tailscale, fuera de git en `~/Proyectos/electsun-home-material/revision-tecnico/`. Lo contestado queda en su carpeta `respuestas`.
- **El prototipo del diseño**: puerto 8093, archivos fijos de `~/Proyectos/electsun-home-material/rediseno/prototipo-12`.

Publicar, consultar la base y lo demás del servidor está en las notas privadas, `~/Proyectos/electsun-home-material/servidor/`, fuera de git.

Si la Legion se reinició a mitad: `git status` muestra el trabajo sin subir de cada agente; mirar si quedó abierta una sesión de Colab (`colab sessions`) y retomar cada hilo delegado.

Lo siguiente, por orden:

1. Tras un reinicio de la Legion, `bash ~/.cache/electsun-limpio/levanta.sh` arranca el lector de la casa y lo poco que queda aquí, y no toca lo que ya esté en marcha.
2. Segunda ronda de auditorías (interfaz, funciones, interna) contra la demo en marcha.
3. Lo esperado ya sale del sol de cada zona y, en los sistemas reales, del que hubo cada día (`docs/api-cambios-42.md`). Falta contrastarlo: PVGIS estaba fuera de servicio el 26-dic (anunciaban hasta el 4 de enero); volver a probarlo entonces y comparar con PVWatts, siempre con un punto genérico.

Mejora para más adelante:

- **La cola del Link al volver de un corte.** Cada lectura guardada cuesta 9 consultas, unos 4 ms, y se confirma una a una. Tres días de corte a una lectura cada 5 s son unas 52.000: entre tres y cuatro minutos, calculado, no visto. Con un solo sistema vale. Contaría tras un apagón general, con muchos volviendo a la vez: entonces, que el Link mande varias lecturas por mensaje (cambia el protocolo). Números en `docs/api-cambios-11c.md`.

## Visto en la demo, para la segunda auditoría

- Lista de sistemas: el inversor de inyección dormido sale como «Sin datos» en ámbar; de noche eso es normal.
- Alta de cliente: el ejemplo «809 000 0000» del teléfono parece un valor ya escrito.
- Ficha del técnico: la caja del inversor en falla lleva borde rojo (era la app vieja).
- El texto de las alertas tutea también al técnico (no hay voz de campo).
