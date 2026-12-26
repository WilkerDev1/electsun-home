# Auditoría 02: funciones

26 de diciembre de 2026. Hecha por un agente que no escribió el código.

**Recuento: 2 críticos, 17 importantes, 20 menores.**

**Veredicto:** el tronco está conectado de verdad. Una falla emulada llega a la app en segundos y con la misma frase en todas partes; la visita cambia el equipo, cierra la alerta y crea lo que se cotiza. Falla en dos sitios graves: el técnico puede perder lo que hizo sin señal, y la app dice «Todo en orden» de una casa que se quedó sin luz. Lo demás son caminos sin salida: lo que se crea casi nunca se puede corregir después.

## Cómo se probó

- Demo propia y aislada (`API_PUERTO=8390 MQTT_PUERTO=1993 EMULADOR_PUERTO=8391 --pglite`), con un segundo emulador y un segundo Link para vincular y desconectar. Ya están borrados. La demo del dueño no se tocó.
- App web real en Chromium, a 390×844, con los tres roles. Además, peticiones directas a la API y comparación con `/plantas/:nombre/detalle` del emulador.
- La demo arrancó a las 6:47 am, sobre `0d678cc` más los cambios que había sin confirmar. Mientras auditaba entraron `1c59e64` y `6e55116`. Leí esos cambios y no tocan la causa de los dos críticos. Al terminar había en la carpeta más cambios de otros agentes, sin confirmar, que no revisé: algún hallazgo puede estar ya en arreglo. Los números de línea son de `6e55116`.
- Marcas: **[C]** comprobado con la app o la API en marcha. **[L]** leído en el código, sin ejecutarlo.
- **Sin probar:** el paso real de medianoche (el servidor usa la hora real; solo moví el reloj del emulador), QR con cámara, teléfono real, app nativa y PostgreSQL. No repetí pantallas de escritorio: están en `02-interfaz.md`.

En los pasos, Villa Naco es `casa-hibrida`, Casa Gazcue es `casa-inyeccion` y Finca Arroyo Hondo es `casa-deye`.

## Las conexiones de la sección 12

| Desde → hacia | Veredicto | Qué se probó |
| --- | --- | --- |
| Catálogo → perfil, compatibilidad, producción esperada, emulador | **Funciona** | [C] Alta de un cliente desde la app con equipos del catálogo: la ficha se llena sola y salen los avisos de compatibilidad. La salud compara con lo esperado. El uso del catálogo en el emulador, [L] |
| Escaneo → perfil | **Funciona, con límites** | [C] Detectó «Modelo no coincide». Al aplicar cambió modelo, serie y potencia, y el segundo escaneo ya coincidió. Los strings nunca se pueden aplicar y el resultado se pierde al salir (I15) |
| Lectura en vivo → casa 3D, frase, alertas, salud, formulario | **Funciona, salvo al apagarse el inversor** | [C] Mismas cifras que el emulador en las tres casas. Con aislamiento, string caído, sobretemperatura y BMS mudo, la alerta llega y frase, ficha, salud y WhatsApp coinciden. Los campos del técnico salen marcados «Tomado del inversor». Se rompe en C2 |
| Alerta → solicitud, visita, historial | **Funciona, con un cabo suelto** | [C] El mensaje lleva alerta, equipo y hora. La visita nace con el motivo. La solicitud no se entera de la visita (I10) |
| Visita → hallazgos, salud, equipos, historial, próxima visita | **A medias** | [C] Al cerrar cambia el equipo, retira el viejo, cierra la alerta y publica el informe. La próxima visita sale con dos fechas (I6) |
| Hallazgo → cotización → factura | **Funciona, sin final** | [C] Cotizar, aceptar, factura y visita de reparación. La factura no se puede marcar pagada (I12) |
| Garantía y contrato → alertas, solicitudes, cotización | **A medias** | [C] Avisa de contrato y garantía por vencer. El contrato cubre solo. La garantía del inversor se ignora si el hallazgo es «avería», que es el tipo por defecto (I9) |
| Hora y lugar → tema, luz, gráficas, «hoy» | **Funciona** | [C] «Hoy» coincide en Inicio y Energía. La historia va por el día real aunque se mueva el reloj del emulador. El cambio de día real, [L]: tiene pruebas propias |
| Perfil de registros → laboratorio, Link, emulador, escaneo | **Funciona** | [C] Link, emulador y escaneo coinciden en las tres marcas. Laboratorio, [L] |

## Críticos

### C1. El trabajo hecho sin señal se borra si la sesión ya no vale [C]

- **Pasos:** técnico, empezar una visita, cortar la red. Responder 4 preguntas y hacer 3 fotos; la app dice «Sin señal. Puedes seguir: nada se pierde». Cerrar esa sesión en el servidor (`DELETE /api/sesion`) y devolver la red.
- **Esperaba:** que pidiera entrar y luego enviara todo.
- **Pasó:** cuatro respuestas 401 y la cola queda vacía. En pantalla, solo «No se guardó: Inicia sesión.» En el servidor, 0 fotos y 0 respuestas. La app se queda en la visita, sin llevar a la entrada.
- **Otra forma, más fácil:** con 3 fotos pendientes, pulsar **Salir**. La app avisa «Faltan 3 cosas», pero deja salir. Al volver la señal, la cola se vacía sin sesión. Al entrar otra vez, 0 fotos.
- **Causa:** `apps/app/src/datos/visita.ts:25` solo reintenta fallos de red y 5xx. `apps/app/src/datos/cola.ts:30-31` descarta todo lo demás.
- **Qué haría:** ante un 401, parar la cola, conservarla y pedir la clave. Cola por usuario. «Salir» no se permite con pendientes, o los conserva. Nada rechazado se borra sin poder recuperarlo.

### C2. La casa se queda sin luz al agotarse la batería y la app dice «Todo en orden» [C]

- **Pasos:** Finca, de noche, cortar la red con todos los aparatos encendidos y esperar a que el emulador marque `casa.recibe = 0`. Se repitió en Villa Naco.
- **Esperaba:** «Se fue la luz y no queda batería».
- **Pasó:**

| | Emulador | App |
| --- | --- | --- |
| Finca | Casa sin energía, batería en 15,9 % | «Sin datos desde las 6:49 am», salud 100, «Todo en orden», «No tienes que hacer nada» |
| Villa Naco | Casa sin energía, batería en 12 % | «Sin datos desde las 7:00 am», salud 98 «bien», «Suele resolverse solo» |

- En la Finca duró unos 10 minutos. Después la salud pasa a «desconocida» y se añade «Revisa el internet de la finca», que tampoco es la causa.
- El aviso previo sí llega: «Se fue la luz y queda poca batería: te alcanza hasta las 7:20 am» salió con 19 %. Lo que falla es el momento en que se apaga.
- **Causa:** `apps/api/src/dominio/situacion.ts:132` exige una lectura fresca con la batería en 11 % o menos, por el mínimo general de 10 (`config.ts:31`). Estos inversores se apagan antes, en 12 y 15 %, y dejan de contestar.
- **Qué haría:** usar el mínimo de cada equipo. Si la última lectura era «sin calle y batería casi en el mínimo» y luego hay silencio, decir «Probablemente te quedaste sin batería desde las…». La salud no puede decir «bien» sin lectura vigente.

## Importantes

| # | Qué pasa | Pasos | Qué esperaba | Qué haría |
| --- | --- | --- | --- | --- |
| I1 | **Un cliente creado en la app no puede entrar nunca.** El formulario dice «Con él entra a ver su sistema», pero la cuenta nace con una clave al azar que nadie ve. «Olvidé mi clave» promete una nueva y no hay ruta ni pantalla para darla. [C] el 401; [L] que no hay otra vía | Admin o técnico, Nuevo cliente con correo; intentar entrar con él | Invitación o clave inicial | Enlace de un solo uso para poner la clave, que sirva también para recuperarla |
| I2 | **El sistema que crea el administrador se queda sin técnico.** La visita sale con `tecnico: null`, y el técnico recibe 404 y no la ve en su lista. No hay dónde asignarlo. [C] | Admin crea cliente y programa visita; entrar como técnico | Elegir técnico al crear o al programar | Ruta y selector de técnico en ficha y visita |
| I3 | **Una visita no se puede mover ni cancelar.** El estado «cancelada» existe y nada lo pone. La API acepta fechas pasadas, y el cliente ve «Próxima visita: 1 de enero de 2020». [C] | `POST /sistemas/:id/visitas` con fecha de 2020; abrir Inicio como cliente. La app sí impide elegir una fecha pasada, pero cualquier visita atrasada queda igual | Mover, cancelar y no anunciar fechas pasadas | Rutas de mover y cancelar. Al cliente, solo fechas futuras o «por confirmar» |
| I4 | **Cuando el técnico pulsa Empezar, la cita desaparece para el cliente:** «No hay ninguna programada. Pedir un mantenimiento». Tampoco se puede volver atrás desde «en curso». [C] | Empezar la visita de Casa Gazcue; mirar como cliente | «El técnico está trabajando» | Mostrar al cliente las visitas en curso y por validar, sin contenido (`rutas/visitas.ts:159-160`) |
| I5 | **Cambiar el equipo de monitoreo no tiene salida.** La pantalla dice «Si conectas otro, lo reemplaza»; el servidor contesta 409 «Quítalo primero», y ninguna pantalla lo quita. [C] | Mi sistema, vincular otro código en un sistema ya conectado | Que lo reemplace tras confirmar | Usar la ruta `desvincular`, que ya existe y nadie llama |
| I6 | **Dos fechas para la próxima visita.** El informe de una reparación dice 26 de junio de 2027; Salud dice 12 de febrero de 2027. [C] | Cerrar una reparación con el preventivo pendiente | Una sola | Que solo el preventivo proponga fecha, o leerla siempre de la agenda (`rutas/visitas.ts:319-326`) |
| I7 | **«No se pudo medir» falta en medidas obligatorias**: corriente por string y carga de la batería. De noche solo queda escribir 0, y el cliente lee «Corriente · String 1: 0 A», con salud calculada 0. Rompe la regla de «nunca cero». [C] | Hacer la visita de noche con el inversor dormido y enviarla | La opción que sí tienen las demás medidas | Añadirla en `MedidasRepetidas` (`ui/formulario.tsx:135`). Permitir volver a tomar la lectura, que hoy solo se toma al empezar [L] |
| I8 | **Los hallazgos dicen lo contrario de lo que pasa.** Contestar «No» a «Cables y conectores bien» crea una avería llamada «Cables y conectores bien». Con ese nombre llega al informe del cliente, la cotización, la factura y la visita. [C] | Contestar «No» en ese paso, enviar, validar y abrir el informe | «Cables o conectores en mal estado» | Un título de falla por campo en la plantilla (`contracts/src/visita.ts:89`) |
| I9 | **La garantía del equipo se pasa por alto.** Con el inversor en garantía hasta el 15 ene 2027, el hallazgo «El inversor no arranca» de tipo «avería» da «No hay contrato de mantenimiento». Con el tipo «inversor» sí da garantía. «Avería» es el tipo por defecto, y es el que sale de «Sin fallas activas: No». Se le cobraría algo cubierto. [C] | Casa Gazcue, anotar los dos hallazgos y pedir `/hallazgos/:id/cobertura` | «Garantía de instalación» | Pedir qué equipo es y buscar su garantía. Las de los paneles no se consultan nunca y, con dos equipos iguales, solo se mira el primero [L] |
| I10 | **La solicitud del cliente se queda «Enviada» para siempre** si la visita se crea desde la alerta que esa misma solicitud lleva. Tampoco se puede cerrar una solicitud sin crear visita. Tras cerrar la visita, 7 seguían «Enviada». [C] | Cliente escribe desde la alerta; técnico programa desde la alerta y admin cierra | «Resuelta» | Enlazar las solicitudes de la misma alerta y un botón «Atendida» |
| I11 | **El informe pierde datos al cambiar el equipo.** Tras reemplazar la batería, sus medidas (carga, SOH, ciclos, temperatura) desaparecen de «Todo lo que se revisó». [C] Los informes antiguos usan la misma lógica [L] | Reemplazar la batería en la visita, cerrar y abrir el informe | Lo que se midió ese día | Guardar en la visita la foto del sistema (`InformeVisita.tsx:128`) |
| I12 | **Lo creado no se puede corregir.** No hay forma de editar strings, dirección, contrato ni garantías, renovar un contrato, poner garantía a la batería recién cambiada, descartar un hallazgo ni marcar una factura pagada. [L] en las rutas; [C] que la batería nueva queda sin garantía | Buscar cómo cambiarlo desde la ficha | Editar el perfil | Editor del sistema, contrato y garantías, y «Pagada» en la factura. Ya lo avisó la interna 1 (m16) |
| I13 | **USB y Bluetooth están en la pantalla y no hacen nada:** «Por cable todavía no se puede». El encargo los pide. Por Wi-Fi funciona: 11,9 s hasta la primera lectura, y un código malo se explica bien. [C] | Mi sistema, Conectar, pestañas | Que vinculen, o que no estén | Ocultarlas hasta que existan y acordarlo con el dueño |
| I14 | **Aceptar una cotización promete algo que nadie hace:** «Te escribimos para la fecha». El servidor ya puso la visita, tres días después a las 9:00, sin avisar. Dos cotizaciones aceptadas caen a la misma hora, y el cliente solo ve una. [C] | Aceptar dos cotizaciones; mirar la agenda | Que la app diga la fecha puesta, o que la pida | Decir «Propuesta: 29 dic, 9:00 am» y dejar cambiarla, con I3 |
| I15 | **El resultado del escaneo se pierde al salir o recargar**, y la pantalla dice «No hace falta quedarse en esta pantalla mirando». [C] | Escanear, volver atrás y entrar otra vez | Ver el último escaneo | Listar escaneos por sistema (falta la ruta) y abrir el último |
| I16 | **Dos personas en la misma visita se pisan los cambios de equipos**, sin aviso. Las respuestas sí se mezclan bien. [C] | Técnico guarda «panel retirado»; admin, con la visita ya abierta, guarda «batería agregada» | Los dos cambios | Guardar cada cambio por separado, no la lista entera |
| I17 | **La sesión caducada no lleva a la entrada.** La app sigue en la pantalla con errores hasta recargar. Es la puerta a C1. [C] | Cerrar la sesión en el servidor con la app abierta | Pedir la clave y volver al mismo sitio | Tratar el 401 en un solo punto (`datos/api.ts`) |

## Menores

| # | Qué pasa | Marca |
| --- | --- | --- |
| M1 | Alerta «El inversor está muy caliente»: dice «Revisa que tenga aire libre» y, debajo, «No tienes que hacer nada» | [C] |
| M2 | Un calentamiento sale como tres alertas: «muy caliente», «un aviso» y «una falla» | [C] |
| M3 | Con el string caído, el técnico lee «Pérdida de string» sin saber cuál, aunque la lectura ya muestra el 2 en 0. Con paneles sucios no avisa nadie; el propio emulador lo marca como avería sin alarma | [C] |
| M4 | Energía dice «Sin luz de la calle desde las 6:45 am» minutos después de volver, con la calle ya funcionando. Se corrige con el siguiente tramo de datos (`Energia.tsx:163`) | [C] |
| M5 | «Lo que vamos a mandar» no enseña el equipo ni «Ahora», que sí van en el WhatsApp. Al pedir una ampliación con una falla activa, la adjunta sin mostrarla | [C] |
| M6 | Una consulta de contrato sale con «Equipo: inversor» y «Tu contrato está por vencer», tuteando a Electsun. Su botón abre «Tengo un problema» | [C] |
| M7 | La solicitud queda «Enviada» al pulsar el botón, aunque el mensaje no se mande en WhatsApp | [C] |
| M8 | El «Por qué» de un cambio de equipo se publica al cliente, y al técnico no se le avisa. En «Marcar como averiado» sí se avisa | [C] |
| M9 | La «Mejora o expansión propuesta» del cierre no crea hallazgo: no se puede cotizar ni sale en «Te recomendamos» | [C] |
| M10 | El informe de la demo dice «Voltaje en operación: 0 V» en tres strings. Sale de un `?? 0` en `sembrar.ts` | [C] |
| M11 | De noche, el inversor de inyección salía como «Sin datos» y contaba entre los que necesitan atención. `1c59e64` parece corregirlo | [C] antes; el arreglo, [L] |
| M12 | «Monitoreo en línea · Aún sin lecturas» en Mi sistema, mientras Inicio enseña la última lectura, tras reiniciar el Link | [C] |
| M13 | Una dirección desconocida abre una página en inglés: «Unmatched Route · Page could not be found · Sitemap» | [C] |
| M14 | Un `?sistema=` ajeno enseña el propio sin decirlo. Una visita que no existe ofrece «Reintentar» | [C] |
| M15 | Tras aceptar una cotización, «Pagos» no aparece hasta recargar o pasar 30 s | [C] |
| M16 | Si la falla sigue tras cerrar la visita, la alerta se reabre en menos de un minuto y sale dos veces en el historial con el mismo inicio | [C] |
| M17 | Alta con un correo que ya existe: se ignoran el nombre y el teléfono escritos, sin aviso. Con el correo de un técnico, el cliente queda sin cuenta | [C] |
| M18 | La API acepta dos visitas para la misma alerta | [C] |
| M19 | «Salud 100» en Salud y «Salud del sistema tras la visita: 96» en el informe: mismo nombre, dos números | [C] |
| M20 | En la demo, el contrato vence el 10 de febrero y el mantenimiento que cubre es el 12. En el catálogo se mezclan «16000 W» y «16 kW» | [C] |

## Situaciones difíciles

| Situación | Resultado |
| --- | --- |
| Apagón con batería | Bien. Frase, hora hasta la que alcanza y casa encendida, en segundos [C] |
| Apagón sin batería | Bien. «Se fue la luz. Tu casa está sin energía», sin consumo inventado [C] |
| Batería que se agota | Avisa a tiempo y luego falla: C2 [C] |
| Inversor de inyección dormido | Bien: «Es de noche. El inversor descansa» [C] |
| Falla | Bien. Alerta en 7 s y la misma frase en todas partes [C] |
| Link desconectado y con atrasos | Bien. Seis minutos sin internet: dice «Sin datos desde las 7:04 am» y, al volver, el tramo vacío de la historia se llena solo en menos de 40 s [C] |
| Cambio de día | Con el reloj del emulador pasando la medianoche, los totales no se duplican ni se ponen en cero [C]. El cambio real no se probó |
| Dos personas en la misma visita | Respuestas bien, equipos mal: I16 [C] |
| Envío doble | Bien. Un solo envío, y el segundo dice «Ya se envió: espera la validación» [C] |
| Sesión caducada | Mal: C1 e I17 [C] |
| Sistema recién creado | Bien. «Aún no está conectado», salud «—», historia vacía, sin ceros [C] |
| Dirección ajena | Bien. 404 en todas las rutas de sistema y visita que probé; el cliente en pantallas del técnico vuelve al inicio [C] |
| Atrás y recargar | Bien en alertas, ayuda, energía y visita. Mal en el escaneo: I15 [C] |
| Sin señal | Bien. La lista de visitas y el paso a medias siguen al recargar, y todo sube al volver, salvo C1 [C] |

## Rutas y pantallas que no se encuentran

- **Rutas sin pantalla:** solo `desvincular` (I5). El resto de `RUTAS` se usa. [L]
- **Lo que la app promete o necesita y no tiene ruta:** poner o recuperar la clave (I1), asignar técnico (I2), mover o cancelar visita (I3), cerrar solicitud (I10), editar sistema, contrato y garantías, descartar hallazgo y cobrar factura (I12), listar escaneos (I15). [L]
- **Estados que nunca se alcanzan:** visita «cancelada» y hallazgo «descartado». [L]

## Lo que está bien y no hay que tocar

- **Permisos:** el técnico no ve cotizaciones ni facturas; el cliente no puede escanear, marcar averías ni mover la planta. La serie le llega enmascarada, y el informe solo existe para él tras validarlo. Al salir, los datos en vivo se cortan (interna 1, I16, corregido).
- **Validación del administrador:** cambiar la salud pide motivo, y publicar actualiza equipo, alerta e informe de una vez.
- **Cobertura por contrato:** sale sola, con total 0 y factura «cubierta».

## Orden sugerido

1. C1 con I17: son el mismo arreglo.
2. C2.
3. I7, I8 e I9: ensucian el informe o cobran de más.
4. I1, I2, I3 e I5: sin ellos no se puede atender a un cliente real.
5. El resto, con I12 como pieza grande.

Ya conocidos antes de esta auditoría: M10 y M11 (interfaz 2, I3 e I4) y parte de I12 (interna 1, m16).
