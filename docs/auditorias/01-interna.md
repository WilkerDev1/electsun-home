# Auditoría interna 1

26 de diciembre de 2026, sobre el commit 859a559. Alcance: `packages/{contracts,modbus,profiles,catalog}`, `apps/{api,link,lab,emulador}`, `scripts` y `compose.yaml`. No cubre `apps/app` ni `packages/escenas`.

**Resultado: 3 críticos, 19 importantes y 17 menores.**

Todo se probó contra el emulador o contra esclavos simulados, con base de datos, carpeta de datos y puertos propios. No se abrió ningún puerto serie real. No se cambió código del proyecto.

Cada hallazgo lleva una marca:

- **[ejecutado]**: se reprodujo y se vio el daño.
- **[leído]**: sale de leer el código, sin ejecutarlo.

Tamaños: S (horas), M (uno o dos días), L (más).

## Críticos

### C1. Hay un camino que escribe en un equipo: `tcp://` contra un servidor Modbus TCP [ejecutado]

- **Dónde:** `packages/modbus/src/transporte.ts:135-137`, `packages/modbus/src/bloqueo.ts:15-21`.
- **Causa:** `tcp://` manda tramas RTU sin envolver y acepta cualquier dirección y puerto, también el 502. El bloqueo solo comprueba que la trama sea una lectura en los dialectos de ese transporte. Un servidor Modbus TCP lee los mismos bytes corridos, y el CRC cae donde él espera la función.
- **Reproducir:** levantar un `ServerTCP` de `modbus-serial` en 127.0.0.1:15021 con `setRegister` que imprima. Ejecutar `pnpm lab crudo 4 53 6 --id 1 --baudios 9600 --puerto tcp://127.0.0.1:15021`. El servidor imprime `setRegister dir 260 valor 53 unidad 96`.
- **Daño:** una lectura legítima se convierte en una escritura real. Rompe la regla principal del proyecto.
- **Alcance:**
  - Hace falta que la persona ponga `tcp://` donde iba `modbus-tcp://`, y que el servidor no compruebe el identificador de protocolo. Los servidores estrictos la rechazan.
  - Para el ID 1 con 6 registros hay 512 direcciones así.
  - De las 742 tramas que mandan los perfiles de fábrica, 17 se leerían como función de escritura en un servidor permisivo. Varios `volcar` con valores por defecto no la provocaron en `modbus-serial`.
  - El caso inverso (`modbus-tcp://` contra una pasarela RTU cruda) da 11 números de transacción peligrosos, por ejemplo 3334 y 52486. Está calculado, no ejecutado.
- **Arreglo (S):** rechazar toda trama que en otro dialecto sea una escritura, sea cual sea el transporte. Negar `tcp://` al puerto 502. Saltar esos números de transacción. Añadir la prueba cruzada a `bloqueo.test.ts`.

### C2. Reiniciar PostgreSQL tumba la API y nadie la levanta [ejecutado]

- **Dónde:** `apps/api/src/bd/conexion.ts:17`.
- **Causa:** `new pg.Pool` no tiene `on('error')`.
- **Reproducir:** con la API en marcha, `docker restart` del contenedor de su base. La API sale con `Unhandled 'error' event … terminating connection due to administrator command`.
- **Daño:** una actualización o un reinicio de la base deja a todos los clientes sin app ni monitoreo hasta que alguien ejecute `pnpm api`.
- **Arreglo (S):** escuchar el error del pool y registrarlo. Correr la API como servicio con reinicio automático.

### C3. En los sistemas de inyección, consumo y autonomía son falsos [ejecutado]

- **Dónde:** `apps/api/src/dominio/energia.ts:66-108`.
- **Causa:** el inversor de inyección duerme de noche y no tiene contador de consumo. El consumo sale de sumar solo las horas de sol, mientras que lo comprado sale del contador total, que incluye la noche.
- **Reproducir:** pasar por `resumirDia` el histórico del emulador de la casa de inyección, quitando las lecturas nocturnas. Se probaron 8 días y todos dan lo mismo.

| | Real | Lo que muestra la API |
| --- | --- | --- |
| Consumo de un día | 15,1 kWh | 5,0 kWh |
| Autonomía | 0,23 a 0,37 | 0,86 a 0,97 |
| Comprado frente a consumido | menor | mayor: 11,2 a 12,8 comprados, 4 a 6 consumidos |

- **Daño:** al cliente se le dice que casi no depende de la calle cuando compra la mayor parte. El ahorro sale casi bien.
- **Por qué no se ve hoy:** el histórico sembrado tiene 24 horas de datos.
- **Arreglo (M):** sin contador de consumo, calcularlo del balance del día: solar + comprada − exportada, más batería. Si falta un término, devolver nulo.

## Importantes

### Datos falsos o ausentes

**I1. Los sistemas de inyección nunca tienen salud [ejecutado].**
`apps/api/src/consultas/salud.ts:22`, `apps/api/src/dominio/indice.ts:45`. Con 30 días seguidos de sol completo, la cobertura queda en 0,65 y se exige 0,8. Salen «0 de 20 días necesarios» y salud nula para siempre.
Arreglo (S): medir la cobertura sobre las horas de sol en estos equipos.

**I2. El contador del día depende del reloj del inversor [ejecutado].**
`apps/api/src/dominio/energia.ts:35-50`. Solo se perdona un reinicio en la primera hora.

| Reloj del inversor | Muestra | Real |
| --- | --- | --- |
| 40 min atrasado, a las 00:20 | 28,4 kWh | 0 |
| 90 min atrasado | 38,4 kWh | 10 |
| 12 h corrido | 39 kWh | 25 |

Arreglo (M): restar el valor con que empezó el día local, o usar el contador total cuando el reinicio no cae cerca de medianoche.

**I3. La cobertura de un día se congela con el último dato [ejecutado].**
`apps/api/src/consultas/historia.ts:47-65` y `:93`. Solo se recalcula hoy. Un día con 10 horas de datos (120 de 288 cubos) queda con cobertura 1 y la salud lo toma como completo.
Arreglo (S): recalcular ayer al cambiar de día.

**I4. La historia no dice el origen y mezcla emulado con real [ejecutado].**
Tablas `cubos` y `diarios` en `apps/api/src/bd/esquema.ts`, y `Historia` en los contratos. Al pasar un sistema de emulado a real, el mes sumó 534,968 kWh emulados con los reales, sin aviso.
Arreglo (M): guardar `origen` por cubo y día, no sumar orígenes distintos y devolverlo.

**I5. Corrientes que aparecen y desaparecen [ejecutado].**
`apps/api/src/consultas/vivo.ts:10`. La API decide qué claves son lentas con una expresión regular propia, aunque el perfil ya trae `ritmo`. En Luxpower, `pv.N.corriente` y `bateria.corriente` salen ausentes en unas 11 de cada 12 lecturas.
Arreglo (S): usar el `ritmo` del perfil.

### Alertas y salud

**I6. Reiniciar el Link deja alertas fantasma [ejecutado].**
`apps/link/src/inversor.ts:92-105`, `apps/link/src/agente.ts:46` y `:76-80`. El apagón y la falta de comunicación solo se recuerdan en memoria. Tras reiniciar, `red.sin_red` siguió abierta con 122,4 V en la calle, e `inversor_sin_respuesta` siguió abierta leyendo cada segundo.
Arreglo (S): guardarlos en disco como ya se hace con `alarmas.json`, o mandar el estado completo al arrancar.

**I7. Un apagón cuenta como avería del inversor [ejecutado, 3 plantas].**
`apps/api/src/alertas.ts:47-72`. El aviso «sin red» del fabricante (Luxpower W016, Huawei 2032, Deye F35) abre una segunda alerta, «El inversor reporta un aviso». «Equipos» baja de 100 a 60, y la salud de 100 a 90 en dos plantas y de 86 a 74 en la otra.
Arreglo (M): poner la clase de cada alarma en el perfil de registros y clasificar por ella.

**I8. Cada noche, el inversor de inyección parece averiado [ejecutado].**
`apps/api/src/consultas/salud.ts:53`. Se excluye el código `sin_comunicacion`, pero no la clase `comunicacion`, en contra de lo que dice `indice.ts:19`. De noche sale «Sin conexión desde las 03:20», «Equipos» en 60 y salud 74.
Arreglo (S para la salud, M para la frase): excluir la clase entera y tratar «sin sol y sin respuesta» como dormido.

**I9. Una falla activa antes de vincular no llega nunca [ejecutado].**
`apps/api/src/ingesta.ts:50-52`. Los eventos sin sistema se descartan y el Link manda cada alarma una sola vez. Con una falla crítica F24 encendida antes de vincular: cero alertas y la frase «En espera».
Arreglo (M): que el Link reenvíe las activas al vincularse. Encaja con I6.

**I10. Desvincular no cierra las alertas del Link [ejecutado].**
`apps/api/src/rutas/monitoreo.ts:65-69`. Un mes después sigue activa «Problema de comunicación con el inversor».
Arreglo (S): cerrar en la misma transacción las alertas que vienen del Link.

### Servicio

**I11. Una cotización vencida deja atascado el hallazgo [ejecutado; el tope de salud, leído].**
`apps/api/src/rutas/servicios.ts:92` y `:112`. No se puede responder (409 `no_pendiente`) ni volver a cotizar (409 `ya_cotizado`). Si es de severidad alta, la salud queda topada en 74 (`salud.ts:75-78`).
Arreglo (S): permitir recotizar cuando la anterior venció.

**I12. Cerrar la visita no toca el equipo ni la alerta que la originó [ejecutado; ya conocido en lo del equipo].**
`apps/api/src/rutas/visitas.ts:192-215`. Se cerró una correctiva con «Cambiado el inversor»: la alerta siguió abierta y el equipo igual. No existe forma de marcar un equipo como averiado ni de registrar un reemplazo.
Arreglo (M): estado del equipo, cambio de equipo en el cierre, y pedir ahí qué pasa con la alerta.

**I13. El escaneo rara vez completa el perfil [ejecutado].**
`apps/api/src/consultas/escaneo.ts:46-63`. Compara nombres de texto con el catálogo. «Luxpower LXP-LB (BR/US)», «Deye Híbrido monofásico» y «Luxpower SNA-US 12K / 12000XP» no casan con nada. En la casa Luxpower dice que el inversor no coincide, aunque es el correcto. Batería y strings nunca se pueden aplicar.
Arreglo (M): poner el id de catálogo en el perfil de registros.

### Permisos

**I14. Con la clave de alta se roba un Link ya vinculado [ejecutado].**
`apps/api/src/servidor.ts:155-166`. `onConflictDoUpdate` cambia la clave de un Link existente. Un alta con el `linkId` de otro devolvió 200, publicó 99999 W como dato real, la API lo mostró y el Link legítimo quedó fuera. La clave es la misma en todos los Links, y `/links/cercanos` enseña los `linkId` sin vincular.
Hoy MQTT solo escucha en local. **Pasa a crítico en cuanto se publique.**
Arreglo (S): si el Link ya existe, exigir su clave anterior o un administrador.

**I15. Un Link puede expulsar a otro [ejecutado].**
`apps/api/src/broker.ts:22-31`. No se comprueba que el `clientId` sea el del Link autenticado. Usando el ajeno, la víctima se desconecta y sale «sin conexión».
Arreglo (S): exigir que coincidan.

**I16. El vivo sigue tras cerrar sesión [ejecutado].**
`apps/api/src/servidor.ts:122-138`. Después de `DELETE /sesion` llegaron 5 lecturas en 22 s, mientras las demás rutas ya daban 401. Por lectura, pasa igual al quitar el acceso a un técnico.
Arreglo (S): revalidar en cada latido y cortar al cerrar sesión.

### Fallos y recuperación

**I17. Si la base falla, los datos se dan por recibidos y se pierden [ejecutado].**
`apps/api/src/broker.ts:45-47`. El error se registra pero se confirma igual, y el Link borra su copia. Con las tablas fuera de servicio, una lectura y un apagón QoS 1 recibieron confirmación y no quedó ninguna fila.
Arreglo (M): no confirmar y desconectar al cliente, para que reintente desde su cola. Hay que separar el fallo de base del mensaje inválido, que sí se descarta.

**I18. Dos Links a la vez se expulsan en bucle [ejecutado].**
`apps/link/src/index.ts`. Comparten identidad y cola sin bloqueo. Se vio «Reenviados -3 mensajes guardados».
Arreglo (S): archivo de bloqueo en la carpeta de datos.

**I19. `pnpm sembrar` borra sistemas cargados a mano [ejecutado].**
`apps/api/src/datos/sembrar.ts:144-150`. La protección solo mira si hay usuarios con correo ajeno a la demo. Un cliente sin correo no crea usuario: su sistema se borró sin aviso y sin `--forzar`.
Arreglo (S): comprobar también clientes y sistemas.

## Menores

| # | Qué pasa | Dónde | Tamaño |
| --- | --- | --- | --- |
| m1 | `red.tension` es L1 (121 V) en Deye y L1-L2 (238 a 240 V) en Luxpower y Huawei [ejecutado] | `packages/contracts/src/metricas.ts:44` | S |
| m2 | En respaldo, Deye informa «en_red» y el emulador dice respaldo [ejecutado] | perfil Deye, `inversor.estado` código 2 | S |
| m3 | El escaneo de Luxpower muestra «Código 0» como aviso sin haber alarma [ejecutado] | `escaneo.ts:30`, `decodificar.ts:59` | S |
| m4 | El escaneo profundo de Luxpower tarda 18,5 s y el límite es 25 s. Deye 3,0 s, Huawei 1,75 s [ejecutado] | `apps/api/src/config.ts:26` | S |
| m5 | Un Link con el reloj 10 min adelantado pierde toda la telemetría sin registro ni aviso [ejecutado] | `apps/api/src/ingesta.ts:63` | S |
| m6 | Arrancar una segunda API marca todos los Links sin conexión antes de fallar por el puerto. Se corrige con la siguiente lectura [ejecutado] | `apps/api/src/servidor.ts:69` | S |
| m7 | `consolidar` quita la marca de pendiente antes de terminar. Si falla, ese día no se rehace [leído] | `historia.ts:33-37` | S |
| m8 | Coste: `GET /sistemas` hace 53 consultas con 3 sistemas y 851 con 60 (335 ms) [ejecutado] | `apps/api/src/consultas/` | M |
| m9 | Faltan índices en `sistema_id`, `visita_id`, `cliente_id` y `tecnico_id` de varias tablas. `GET /salud` escribe. `escaneos` y `saludes` no se purgan [leído] | `apps/api/src/bd/esquema.ts` | S |
| m10 | Cada lectura relee el cubo entero de 5 min. Hoy son 5 consultas y 1,6 ms, y unos 74 MB por sistema para 3 días de crudo, extrapolado de 300 filas [ejecutado] | `ingesta.ts:69` en adelante | S |
| m11 | `/links/cercanos` enseña a cualquier cliente todos los Links sin vincular, y siempre dice «wifi» [ejecutado] | `rutas/monitoreo.ts:41-47` | S |
| m12 | El Link toma el primer USB por nombre: con otra placa en `ttyACM0` ignora el RS485 en `ttyUSB0`. El laboratorio ya lo resuelve mejor [ejecutado] | `apps/link/src/inversor.ts:11`, `apps/lab/src/puertos.ts:12-63` | S |
| m13 | Decisiones por texto humano: `startsWith('Se fue')`, `/\bred\b/`, «Sin falla», «Código », `/sin respuesta/` [leído] | `vivo.ts:69`, `alertas.ts:61,65`, `decodificar.ts:82-84`, `inversor.ts:8`, `volcado.ts:65,80` | M |
| m14 | Duplicados: umbral de 50 V y comprobación de rangos en dos sitios. Marca escrita en código para el dialecto Lux [leído] | `inversor.ts:97` y `vivo.ts:69`; `decodificar.ts:33` e `ingesta.ts:12`; `identificar.ts:83` | S |
| m15 | SSE, `/fotos/:id` y `/links/alta` no están en `RUTAS` ni en OpenAPI. Nadie usa `packages/contracts/generado/` [leído] | `apps/api/src/servidor.ts:122-166` | S |
| m16 | No hay ruta para editar sistema, equipo, contrato o tarifa, asignar técnicos ni cobrar una factura. La cobertura mira el primer equipo de ese tipo [leído] | `rutas/servicios.ts:30-36` | L |
| m17 | `.env.example` trae `MODO_DEMO=1`, y `pnpm base` lo copia: entrada de administrador sin clave [leído] | `.env.example:7` | S |

**Duda para el dueño, no es un hallazgo:** el técnico recibe la tarifa eléctrica y el ahorro estimado del cliente. No son precios de Electsun.

## Conexiones de la sección 12

| Desde → hacia | Estado | Qué falta |
| --- | --- | --- |
| Catálogo → perfil, compatibilidad, producción esperada, emulador | **Existe** | El perfil de registros no enlaza con el id de catálogo (I13) |
| Escaneo → perfil | **A medias** | Funciona en Huawei, Solis S6-GR1P5K, WeCo XT-6K, LXP-LB-US 12K y 6000XP. Falla en el resto probado (I13) |
| Lectura en vivo → frase, alertas, salud, formulario | **A medias** | Una sola lectura para todos, pero con I5, I7 e I8. La casa 3D queda fuera de alcance |
| Alerta → WhatsApp, visita, historial | **Existe** | La visita nace con el motivo. Cerrarla no afecta a la alerta (I12) |
| Visita → hallazgos, salud, historial, próxima visita | **Existe** | |
| Visita → equipos | **Falta** | Ni actualizar, ni reemplazar, ni marcar «averiado» (I12) |
| Hallazgo → cotización → factura | **A medias** | Se atasca al vencer (I11). Aceptarla crea la factura, pero no la visita de reparación |
| Garantía y contrato → alertas, solicitudes, cotización | **Existe** | El contrato solo entra por la siembra (m16) |
| Hora y lugar → tema, luz, gráficas, «hoy» | **A medias** | «Hoy» usa la zona del sistema en todo el servidor. La producción esperada usa irradiancia fija de Santo Domingo. El reloj solar es de la app, fuera de alcance |
| Perfil de registros → laboratorio, Link, emulador, escaneo | **Existe** | Una sola carga para los cuatro. Se escapan el ritmo (I5), la clase de alarma (I7) y el dialecto Lux (m14) |

## Pruebas

Todas pasan: API 237, Modbus 183, emulador 111, perfiles 49, laboratorio 32, Link 11, contratos 8.

**Prueba que no demuestra lo que dice:** «hay un único punto de escritura» (`packages/modbus/test/bloqueo.test.ts:94`). Busca el texto `.write(`. No detecta `puerto.end(trama)`, `writeSync(…)`, `flujo['write'](…)` ni `origen.pipe(puerto)`, y excluye cualquier variable llamada `b`. Arreglo (S): prohibir importar `serialport` y `node:net` fuera de `transporte.ts`, y comprobar las escrituras en el propio flujo.

**Riesgo sin prueba:** C1, C2, C3, caída de la base durante la ingesta (I17), reinicio del Link en pleno apagón (I6), reloj del inversor corrido (I2) y alta repetida (I14).

**Suite del laboratorio (82 s).** Todo está en `apps/lab/test/lab.test.ts`, en serie y con un solo inversor simulado:

| Prueba | Tiempo |
| --- | --- |
| Modo guiado | 38,0 s |
| Ctrl-C a mitad del volcado | 31,4 s |
| No contesta nadie | 8,5 s |
| Escuchar, leer, crudo y anonimizar | 6,2 s |

Propuesta (S): sacar «Ctrl-C» y «no contesta nadie» a archivos propios, cada uno con su puerto simulado. Vitest corre los archivos en paralelo, así que bajaría a unos 45 s, lo que tarda el archivo más largo. No se ha medido. Para bajar más, hacer ajustable en pruebas la escucha fija de 6 s (`apps/lab/src/guiado.ts:71`).

## Verificado y bien resuelto

No hace falta volver a revisarlo mientras no cambie ese código.

- **Bloqueo:** las 256 funciones, en los tres dialectos, solo dejan salir 03 y 04. La excepción es el cruce de C1.
- **Copia privada:** la trama se copia antes de comprobarse, así que no se puede cambiar después.
- **Escucha y reproducción:** la escucha no transmite nada, y la reproducción pasa por el mismo bloqueo.
- **Órdenes:** ni MQTT ni HTTP tienen una orden de escritura, y las inválidas se ignoran. Las plantas emuladas terminaron con 0 escrituras.
- **Datos:** potencias, signos, voltajes, carga de batería y energías coinciden entre emulador y API en 3 plantas y 5 momentos: noche, día, apagón de día, apagón de noche y regreso de la luz.
- **Permisos HTTP:** todas las rutas de `RUTAS` probadas como cliente, técnico y sin sesión, sin accesos indebidos. Fotos y vivo ajenos dan 404, la serie va enmascarada al cliente y el técnico no ve precios.
- **Aislamiento MQTT:** un Link no publica ni escucha fuera de su rama, tampoco con comodines ni con la última voluntad.
- **Recuperación del Link:** vuelve solo tras desconectar el USB o quedarse sin API, y reenvía la cola en orden.
