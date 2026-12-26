# Construir la app con el diseño nuevo

Encargo para quien construya `apps/web`. El dueño lo decidió el 26-dic-2026: la app de verdad sale **del código del prototipo tal cual, con datos reales**. En el teléfono se abre en el navegador. La app nativa vendrá después y hará su propia interfaz; de aquí reutilizará contratos, API y reglas, no pantallas.

El criterio de éxito es uno: que el dueño no distinga la app del prototipo que aprobó, salvo porque los datos son de verdad y todo funciona. La app anterior le pareció «barata» y se descarta. No simplifiques nada del diseño para que encaje; si algo no encaja, dilo.

## Lee antes

- `CLAUDE.md`, y de `docs/rediseno/`: `encargo.md` (qué quiere el dueño, con sus palabras), `sistema.md` (el sistema visual) y `prototipo/LEEME.md`. Abre el prototipo y recórrelo antes de escribir código.
- `docs/rediseno/para-construir.md`: lo que ya existe debajo en `apps/app/src/datos` (sesión, cola sin señal, copias, borradores, relectura).
- `docs/api-cambios-02.md` a `06.md`. Las rutas y sus tipos están en `packages/contracts/src`.

## De dónde sale el código

`apps/web` (Vite, React, TypeScript, dentro del espacio de pnpm) nace como copia de `docs/rediseno/prototipo/src` en el commit `40cc7d0`, **con el mismo árbol de carpetas y los mismos nombres de archivo**. El diseñador sigue trabajando en el prototipo: visita del técnico, cliente, entrada y estados. Sus cambios llegarán como parche sobre ese árbol, así que:

- No muevas ni renombres archivos de las vistas, ni les pases un formateador.
- En las vistas cambia solo de dónde vienen los datos. Un fallo visual o una mejora de diseño se anota y se le pasa al diseñador; no se arregla en dos sitios.
- No edites nada dentro de `docs/rediseno/`.

## Cómo entran los datos

Hoy las vistas llaman directamente a funciones que simulan (`diaFlota`, `casoDe`, `historialDe`, `FLOTA`, `HOY`…). Hay que separarlo:

1. **Modelo de cada pantalla:** el tipo con lo que la vista necesita ya calculado. La vista lo recibe de un gancho y no sabe de dónde viene.
2. **Fuente real:** adaptadores puros de las respuestas de la API a ese modelo, con pruebas sobre respuestas reales grabadas de la demostración.
3. **Fuente ficticia:** la del prototipo, solo para diseñar y para pruebas. Comprueba que no entra en lo que se publica.

Reglas que no se negocian:

- **Un dato ausente se ve ausente (`—` o su motivo), nunca cero ni inventado.** Si la API no da algo que la pantalla enseña, la celda queda ausente y se apunta en la lista de lo que falta. No lo simules «mientras tanto».
- Medido, calculado y estimado se distinguen como dice `sistema.md`. La «respiración» del dato en vivo del prototipo no pasa a producción: el número se mueve cuando llega una lectura.
- La hora y la zona son las del sistema, no las del teléfono. El día y la noche de la interfaz salen de ahí.
- Los pasos de «Qué revisar» no salen como instrucciones hasta que los revise un técnico de Electsun. Se enseña la prueba, las medidas con su valor esperado y qué llevar; los pasos quedan detrás de una marca apagada.
- El técnico no recibe importes. El cliente no recibe registros crudos ni números de serie enteros. Eso lo decide el servidor: si algo sobra en una respuesta, avisa, no lo escondas en la pantalla.
- Nada de datos reales de clientes en el repo.

## Lo que ya está hecho y se conserva

De `apps/app/src/datos` interesa la lógica, no el envoltorio de React Native: llévala a `apps/web` con sus pruebas (`cola`, `sesion`, `copias`, `borrador`, `lectura`, `visita`, `api`, `consultas`). Costó varias auditorías: red cortada a mitad de visita, sesión vencida, otra cuenta en el mismo teléfono. `apps/app` se queda intacta hasta que la nueva la sustituya.

El servidor manda los cambios por SSE (`vivo`). La API sirve la web desde `WEB_DIR`, y `scripts/demo.ts` exporta hoy la app vieja: tendrá que construir la nueva.

## Orden

1. **Primera entrega, una rebanada entera de arriba abajo:** entrar con cuenta; inicio del técnico en móvil y escritorio; la ficha de un sistema completa; todo contra la demostración con sus tres Links emulados, en vivo. Rutas de verdad (`/sistemas/:id`…) con «atrás», enlaces que se pueden compartir y las transiciones del prototipo. Para aquí y avisa.
2. Administrador, con paneles editables guardados en la cuenta. La agenda, según `docs/agenda.md`: el dueño la quiere distinta a las que se hacen siempre.
3. **El modo visita.** El dueño quiere el mantenimiento entero dentro de la app, en tableta y casi como un modo aparte: a pantalla completa, sin la navegación normal, primero para 1280 × 800 y 800 × 1280, y sin señal de principio a fin. El teléfono es su versión compacta.
4. Cliente, cuando llegue el parche del diseñador.
5. Sustituir a `apps/app` en la demostración: instalable, con su icono y funcionando sin señal (pide https).

La respuesta única del detalle de sistema la está haciendo ahora el agente de la API. Hasta que esté, usa las rutas sueltas detrás del mismo adaptador.

## Comprobar

- Tipos y pruebas de adaptadores, sesión y cola con Vitest, en `test` y `tipos` del paquete.
- Un guion de navegador contra la demostración real: entrar, abrir un sistema, ver llegar una lectura, provocar una falla en el emulador y verla aparecer, cortar la red y recuperarla.
- Capturas de la app al lado de las del prototipo, misma pantalla y mismo tamaño: 390, 820, 1440 y 1920, de día y de noche. Míralas tú y corrige antes de entregar.
- Fluidez como la del prototipo: sin tirones al desplazar y nada dibujándose cuando no se ve.
- Lo construido, servido como en producción, no solo el servidor de desarrollo.

## La máquina

- La Legion comparte 14 GB entre varios agentes. Todo lo pesado con tope: `systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 timeout … `. Un navegador a la vez; cierra lo que abras.
- Puerto de desarrollo: 8141. No toques 8090 a 8093, 8097, 8101 a 8113, 8140, 8390 a 8392, 1883, 1993, 1994 ni 9881 a 9884, ni procesos que no sean tuyos. Para probar contra el servidor levanta tu propia copia con otros puertos y su propia carpeta de datos (`DEMO_DIR`, variables de `.env.example`).
- Sin commit, sin `git stash`. Deja el árbol estable al entregar; el hilo principal prueba en copia limpia y sube. Otros agentes escriben en `apps/api`, `packages/contracts`, `apps/link` y `docs/rediseno`: si necesitas algo ahí, pídelo.
- Librerías mantenidas y de licencia permisiva; anota las nuevas en `docs/investigacion/licencias.md`.
