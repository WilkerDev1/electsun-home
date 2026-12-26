# Auditoría interna 2

26 de diciembre de 2026. Lectura y pruebas sobre el commit 0d678cc; lo último, sobre 4476430. Alcance: todo el repo. Solo lectura del código; no se abrió ningún adaptador real.

**Recuento: 1 crítico, 10 importantes y 17 menores (uno ya corregido).**

Marcas: **[comprobado]** se reprodujo; **[leído]** sale del código. Tamaños: S (horas), M (uno o dos días), L (más). Las pruebas de la API corrieron con PGlite, no con PostgreSQL.

## Solo lectura hacia el inversor

No encontré ningún camino para que salga una escritura. Se revisaron `modbus`, `link`, `lab`, `/lector`, las órdenes MQTT, las grabaciones, Modbus TCP y los archivos que escribe el laboratorio. Lo que queda es interferir en el bus: I4 e I9.

## Crítico

### C1. La cola sin señal tira el trabajo del técnico, o lo manda con la sesión de otra persona [comprobado]

- **Dónde:** `apps/app/src/datos/visita.ts:25` (`esRed`), `apps/app/src/datos/cola.ts:29-33`, `apps/app/src/datos/consultas.tsx:54-58`.
- **Cómo se produce:** la cola solo reintenta con estado 0 o 5xx. Un 401 cuenta como rechazo y borra el pendiente del disco. Al cerrar sesión la cola no se vacía ni se separa por usuario.
- **Reproducir:** `crearCola` contra la API real, con la misma regla. Una respuesta guardada sin señal, se quita el token y vuelve la red: en disco pasa de 1 a 0, con el motivo «Inicia sesión». Con otra respuesta pendiente y entrando el administrador, se guardó con su sesión.
- **Consecuencia:** sesión vencida o cerrada con pendientes: se pierden respuestas y fotos. Si entra otro usuario, sale a su nombre o, sin acceso, se descarta con 404. Al salir hay un aviso de pendientes, pero deja seguir; al vencer la sesión no hay ninguno.
- **Arreglo (M):** el 401 detiene la cola sin borrar. Guardar el dueño en cada pendiente y enviar solo con su sesión.

## Importantes

| # | Qué pasa y consecuencia | Dónde | Cómo se reproduce | Arreglo |
| --- | --- | --- | --- | --- |
| I1 | El límite de intentos de entrada se salta pidiendo en paralelo: mira el contador antes de comprobar la clave y anota después. Permite probar claves en masa. **Crítico si se publica** [comprobado] | `apps/api/src/rutas/cuenta.ts:32-36` | 100 claves malas a la vez: 100 veces 401, ningún 429. La siguiente ya da 429 | Anotar antes de comprobar y descontar si acierta (S) |
| I2 | Una respuesta que el servidor no acepta tira el lote entero. Sin señal, todo lo contestado seguido va en un solo lote [comprobado en el servidor; el descarte es el de C1] | `apps/api/src/rutas/visitas.ts:212-217`, `apps/app/src/datos/cola.ts:44` | Un `PUT` de respuestas con una buena y `string_corriente#ya-no-existe`: 400, y la buena no se guarda | Guardar las válidas y devolver las rechazadas, o partir el lote (M) |
| I3 | Un Link que pasa de una casa a otra mete en la nueva las lecturas atrasadas de la anterior, hasta 3 días [comprobado] | `apps/api/src/ingesta.ts:79-86` | Vincular a la casa nueva y publicar una lectura de hace 30 h: se guarda en ella | Guardar cuándo se vinculó y descartar lo anterior (S) |
| I4 | El Link transmite sin oír antes y no nota que otro pregunta en el mismo cable. Además, sin el adaptador RS485 toma cualquier USB con puerto, en contra de su README [comprobado] | `apps/link/src/agente.ts:160-166`, `packages/modbus/src/maestro.ts:59-63`, `adaptadores.ts:24-26` | Con otro maestro simulado, 2 de 100 lecturas devolvieron el valor de otro registro, sin fallo. Con un módem `ttyACM0` como único USB, es el elegido | Escuchar unos segundos al abrir, como el laboratorio, y avisar de tramas ajenas; quitar el peso 0 en el Link (M) |
| I5 | `GET /sistemas` cuesta unos 100 ms por sistema: la salud relee 30 días de cubos de cada uno. Con cien serían unos 10 s, extrapolado [comprobado con 23] | `apps/api/src/consultas/sistemas.ts:39-54`, `salud.ts:28-52` | 23 sistemas con 31 días de cubos: 2306 ms como administrador | Servir la salud del día ya guardada en `saludes` y recalcularla en la tarea periódica (M) |
| I6 | Dos procesos abren la misma base PGlite y se pierden filas sin error. Basta un segundo `pnpm api` o `pnpm sembrar` con la API en marcha [comprobado] | `apps/api/src/bd/conexion.ts:29-35` | Dos procesos insertan 9000 filas en total: al reabrir hay 8872 | Archivo de bloqueo en la carpeta, como el turno del Link (S) |
| I7 | Al cerrar sesión quedan en el teléfono las visitas, los sistemas con nombre, teléfono, dirección y coordenadas del cliente, la cola y las fotos. Si se sale sin señal, la cookie y la sesión del servidor siguen valiendo hasta 30 días [leído] | `apps/app/src/datos/consultas.tsx:54-58`, `visita.ts:12`, `tecnico.ts:13-24` | `salir` solo borra dos claves; nada borra `electsun.copia.*` ni `electsun.visita.*` | Borrar las copias al salir y dejar pendiente el cierre en el servidor (S) |
| I8 | Un técnico obtiene nombre y teléfono de cualquier cliente si sabe su correo, y le cuelga un sistema en la cuenta [comprobado] | `apps/api/src/rutas/sistemas.ts:67-68` y `:97` | `POST /sistemas` con el correo de un cliente ajeno: `contacto` trae su nombre y teléfono | Si el cliente existe y no es suyo, pedir confirmación al administrador (M) |
| I9 | Los escaneos profundos no tienen límite: cada petición manda otra orden al Link y todas hacen cola en el inversor [comprobado en la API; el efecto en el Link, leído] | `apps/api/src/rutas/monitoreo.ts:79-93`, `apps/link/src/agente.ts:235` | 30 `POST` a la vez: 30 órdenes MQTT | Uno en curso por sistema; los demás esperan ese resultado (S) |
| I10 | Sin servidor y sin poder escribir en disco, el Link muere: el fallo de la cola no se recoge [comprobado con carpeta sin permiso de escritura, no con un disco lleno] | `apps/link/src/servidor.ts:83`, `cola.ts:36` | Cola en carpeta 0500 y una lectura: el proceso sale con código 1 | Recoger el error, avisar y seguir leyendo (S) |

## Menores

| # | Qué pasa | Dónde | Arreglo |
| --- | --- | --- | --- |
| m1 | Un evento con fecha del futuro abre la alerta con esa fecha; la telemetría sí se filtra [comprobado: 2031] | `apps/api/src/alertas.ts:95` | S |
| m2 | `campo: hallazgo:abc` al subir una foto da 500 en vez de 400. La app no lo envía hoy [comprobado] | `apps/api/src/rutas/visitas.ts:257` | S |
| m3 | Las copias del teléfono no se borran nunca y un fallo al guardar la cola se calla. Con unos 20 KB por visita y sistema, 5 MB dan para unas 250 [tamaños medidos; el llenado, leído] | `apps/app/src/datos/visita.ts:23` y `:40` | S |
| m4 | Cualquier cliente ve todos los Links sin vincular; era m11 de la auditoría 1 [comprobado] | `apps/api/src/rutas/monitoreo.ts:40-46` | S |
| m5 | Disco a cien sistemas y una lectura cada 5 s: unos 12 GB de `crudo` (2,3 KB por fila, 3 días) y 5 GB de `cubos` (400 días) [tamaño medido, total extrapolado] | `apps/api/src/config.ts:24-25` | M |
| m6 | Los registros de la demo son legibles por otros usuarios de la máquina e incluyen el código de vinculación [comprobado] | `scripts/demo.ts:45-46` | S |
| m7 | Si la demo muere de golpe, API, emulador y Links siguen vivos y ocupan los puertos [comprobado] | `scripts/demo.ts:48` | S |
| m8 | Con red de más de 4 s, `waitUntil` llega tarde y la versión nueva no se guarda [leído] | `apps/app/public/sw.js:45` | S |
| m9 | La demostración decide distinto que el servidor: el contrato cubre averías de inversor y daños físicos, y el cliente ve todas las visitas programadas [leído] | `apps/app/src/datos/demo/servicios.ts` (`cobertura`, `visitas`) | S |
| m10 | La posición del sol está escrita tres veces, y el umbral de 50 V y el ruido de 50 W, dos. La consola importa de `apps/app`, también la copia de demostración de la situación [leído] | `reloj/sol.ts`, `dominio/sol.ts`, `emulador/src/sol.ts`; `lector.ts:56`; `apps/consola/src` | M: moverlo a `packages/` |
| m11 | La prueba del único punto de escritura no mira `apps/emulador` ni detecta `import()` dinámico o escribir en `/dev` con `fs` [leído] | `packages/modbus/test/bloqueo.test.ts` | S |
| m12 | Una cuenta de cliente nueva nace con clave aleatoria y no hay ruta para asignarle una [leído] | `apps/api/src/rutas/sistemas.ts:70-73` | M |
| m13 | Dependencias: 11 avisos (2 altos), los altos en `domutils` vía `react-native-svg`. El binario de `sharp` trae libvips, LGPL-3.0, sin anotar en `docs/investigacion/`. No hay dependencias solo GPL o AGPL [comprobado; si `domutils` es alcanzable, no] | `pnpm-lock.yaml` | S |
| m14 | **Ya corregido por el autor:** con el disco lleno, el Link decía «ya hay otro en marcha» [leído; el arreglo no lo revisé] | `apps/link/src/identidad.ts` | — |
| m15 | Treinta entradas fallidas bloquean 15 minutos a todos los que lleguen por el mismo proxy: el servidor ve una sola IP e ignora `X-Forwarded-For` [comprobado: clave buena, 429]. En esta máquina hay un `tailscale serve` activo, hacia otro puerto (8097) | `apps/api/src/servidor.ts:76`, `rutas/cuenta.ts:25` | S: `trustProxy` solo para el proxy local |
| m16 | Una foto que termina de guardarse después de enviar la visita la devuelve a «en curso». Solo si la visita seguía «programada» al empezar la subida [comprobado; el envío se simuló cambiando el estado en la base] | `apps/api/src/rutas/visitas.ts:272` | S: cambiar el estado solo si sigue «programada» |
| m17 | La web sale sin `content-security-policy`, `x-content-type-options`, `referrer-policy` ni bloqueo de marcos; la consola del emulador sí los lleva. La sesión se guarda en `localStorage`, así que un XSS la leería. No encontré ninguno [cabeceras comprobadas; lo demás, leído] | `apps/api/src/servidor.ts:200-204`, `apps/app/src/datos/consultas.tsx:47` | S |

## Qué se corrigió de la auditoría 1

«Suite» quiere decir que hay una prueba con ese caso y pasa; no repetí la reproducción original.

| Hallazgos | Estado |
| --- | --- |
| C1 | Corregido: `tcp://` ya no existe y se saltan las transacciones ambiguas (código y suite) |
| C2 | Corregido en el código: el fondo de conexiones recoge el error. No lo probé: haría falta PostgreSQL |
| C3, I1, I2, I3, I4 | Corregidos (suite) |
| I5 | Corregido: usa el ritmo del perfil (código) |
| I6 a I13, I19 | Corregidos (suite) |
| I14, I16, I17, I18 | Corregidos (código y suite) |
| I15 | Corregido. Lo intenté contra mi demo: clave ajena, identificador ajeno, órdenes ajenas y publicar en rama ajena, todo rechazado |
| m5, m6, m7, m17 | Corregidos (código) |
| m8 | Sigue y pesa más: ver I5 |
| m9 | Índices añadidos y purga hecha. `GET /salud` sigue escribiendo |
| m11 | Sigue: ver m4 |
| m12 | A medias: prefiere el adaptador, pero sin él toma cualquier USB (I4) |
| m14 | Sigue en parte el umbral de 50 V (m10) |
| m15 | Sigue: SSE, fotos y alta del Link fuera de `RUTAS` |
| m16 | A medias: hay cambios de equipo y avería. Falta editar sistema, asignar técnicos y cobrar facturas |
| m1, m2, m3, m4, m10, m13 | No los volví a comprobar uno a uno |

## Comprobado y bien

- Suites: API 349 y 1 omitida, perfiles 82, emulador 144, laboratorio 33, Link 19, contratos 11, consola 66, tokens 15, app y Modbus sin fallos.
- `/lector` da 409 si ya lee un Link; la consola rechaza otro `Origin` y otro `Host`, y no sirve archivos fuera de su carpeta. En mi demo, 0 escrituras.
- API, MQTT y emulador escuchan solo en 127.0.0.1.
- La base PGlite abre tras matar la API; la migración 0001 pasa sobre una base 0000 con datos, y el esquema coincide con las migraciones.
- Una lectura tarda 3,8 ms en guardarse (PGlite en memoria): sobra para cien Links. La historia de un año, 16 ms.
- Un lector del vivo que no lee no tumba el proceso.

## Qué no pude probar

- **PostgreSQL:** ni la caída (C2) ni los tiempos. Todo lo medido es PGlite.
- **Un año de datos con cien sistemas:** medí 23 sistemas con 31 días de cubos y un año de totales diarios; el resto es extrapolación.
- **Disco lleno de verdad:** en I10 usé una carpeta sin permiso. Mi intento con `/dev/full` agotó la memoria del equipo y no lo repetí. Tampoco probé la API ni PostgreSQL con el disco lleno.
- **La app en un teléfono o navegador:** C1, I7, m3 y m8 salen del código y de probar la cola en Node.
- **Interferencia en un cable real:** I4 se simuló sin choques eléctricos.
- **Límite al adivinar el código de un Link (`monitoreo.ts:49-52`):** tiene la misma forma que I1. Con PGlite aguantó (1000 a la vez: 5 probados y 995 con 429); con PostgreSQL podrían pasar más.
