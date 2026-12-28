# La app de los Electsun Link

Una app de escritorio para emparejar, depurar, probar y configurar los Link, emulados o reales. Hoy es un esqueleto que abre y sirve (`apps/banco`, cómo se usa en su README). Este es el plan de lo que falta.

## Lo que ya hay

| Camino | Hoy |
| --- | --- |
| Emulado | Funciona: es el Link de verdad leyendo una planta simulada |
| Linux, en este ordenador | Funciona, solo mirar: se añade por el puerto de su ventana |
| Cable USB, Bluetooth, por internet | Declarados y marcados «Todavía no» |

La app habla con un contrato (`packages/contracts/src/link.ts`), no con un programa. Cada Link dice en `sabe` qué se le puede pedir, y lo que no dice no sale en pantalla.

## Reglas que no cambian

- El inversor solo se lee: funciones 03 y 04. El bloqueo va en el Link, en el contrato de los perfiles y en la app, con prueba en los tres. No hay consola libre que mande bytes a un equipo real.
- Lo que se configura es el Link (su Wi-Fi, su ritmo, su perfil), nunca el inversor.
- Las claves entran y no vuelven a salir: ni en pantalla, ni en registros, ni en lo exportado.
- En git está la verdad. Lo editado en la app es un borrador en su carpeta de datos hasta que alguien lo revisa.

## Fases

Las fases 1 y 2 no necesitan comprar nada. De la 3 a la 7 hace falta una placa.

| Fase | Deja usable | Se comprueba |
| --- | --- | --- |
| 1. Instalable | Un solo archivo para Linux y otro para Windows, sin el repo ni Node aparte | Se abre en una máquina limpia. En Windows no hay puertos virtuales: el emulador se lee por Modbus TCP |
| 2. Protocolos | Crear, editar, importar, probar y exportar un perfil. El formato compacto y su firma | Un borrador se lee en una planta emulada. Las tramas de ejemplo dan lo mismo en TypeScript y en el lector compacto |
| 3. USB | Un ESP32 enchufado sale en «Links» con su estado, tramas y registro | Desenchufar 100 veces y mezclar texto del chip: ni una trama mal leída |
| 4. Grabar | Poner el programa a una placa y recuperarla si queda mal | Cortar el cable a mitad y volver a grabar |
| 5. Emparejar y Bluetooth | Poner el Wi-Fi y el código delante del equipo, sin cable | Sin el código de la etiqueta no entra. Repetir una sesión grabada no sirve |
| 6. A distancia | Programa y perfiles nuevos por internet, con vuelta atrás | Cortar la luz en cada paso, y un programa que arranca pero no conecta: vuelve solo al anterior |
| 7. Fábrica | Cada unidad sale probada, con identidad, clave, etiqueta y papel | Una placa con cada fallo provocado: la prueba dice cuál es |
| 8. Tableta | Lo mismo que necesita el técnico, en la app de Android | Emparejar en una casa sin señal |

## 1. El idioma de servicio

El mismo por cable, Bluetooth e internet, como hace Meshtastic. No es el de MQTT con el servidor (`mensajes.ts`), que sigue igual.

**Mensajes**

| Pide | Contesta | Necesita sesión |
| --- | --- | --- |
| `hola` | Contrato, versión, placa, qué sabe | No |
| `estado`, `perfil`, `vivo` | Lo de hoy | Por cable, no. Por radio o internet, sí |
| `registro` | Las últimas líneas, sin claves ni series | Sí |
| `red.buscar`, `red.poner` | Redes a la vista; conectado o por qué no | Sí |
| `ritmo`, `identificar`, `reiniciar` | Hecho o por qué no | Sí |
| `perfil.poner`, `programa.poner` | Trozo a trozo, y al final si vale | Sí, y además firmado |
| `prueba` | El resultado de cada pieza | Solo con el programa de fábrica |

**Tamaños.** Medido hoy: el estado completo de un Link que lee un inversor ocupa unos 9 KB en JSON. Es demasiado para mandarlo entero en cada cambio por Bluetooth.

- Trama: 2 bytes de comienzo, 2 de largo, tipo, número de petición, contenido y CRC. Hasta 512 bytes; lo mayor va en trozos numerados. Meshtastic usa ese mismo tope, y lo que no es trama lo trata como texto del chip: conviene igual por el mismo cable.
- Contenido en CBOR (RFC 8949), con números en vez de nombres. La tabla sale del contrato de Zod, y una prueba impide que se separen.
- `vivo` manda solo lo que cambió, y el estado entero cuando se pide.
- Como mucho dos mirando a la vez. El tercero recibe «ocupado».
- Una petición pendiente por conexión; lo que no cabe se rechaza, no se corta.

**Versión.** `CONTRATO_LINK` sube solo si algo deja de entenderse. Un campo nuevo no la cambia. La app entiende la actual y la anterior; con un Link más nuevo lo dice y solo ofrece mirar.

**Hora.** Un Link que arranca sin red marca sus lecturas «sin hora» (`reloj.enHora`, ya en el contrato). Al ponerse en hora corrige las que tenga desde ese arranque. Las de un arranque anterior se quedan sin hora: no se adivina.

**Cola.** Hoy el Link de Linux guarda hasta 50.000 mensajes en un archivo. En el ESP32, un anillo de tamaño fijo en su propia partición: primero el detalle reciente, después resúmenes de 5 minutos. Al llenarse se pierde lo más viejo, y se cuenta cuánto. El formato se decide en la fase 3, midiendo el desgaste con la placa.

**MQTT cifrado.** TLS con el certificado del servidor comprobado, y la identidad propia de cada unidad. Cuánta memoria deja libre se mide en la fase 3, antes de elegir el módulo definitivo.

## 2. Protocolos

**El camino de uno nuevo.** Cada paso lo dan las pruebas, no un botón:

| Paso | Lo que lo demuestra |
| --- | --- |
| Borrador | Cumple el contrato y cada registro tiene fuente |
| Probado con el emulador | El Link lo identifica, sin confundirlo con otro, y lee todos sus bloques |
| Probado con capturas | Tramas grabadas de un equipo dan los valores apuntados |
| Visto en un equipo real | El laboratorio guarda modelo, fecha y qué registros se confirmaron |
| Publicado | Revisado en un PR, con su versión y firmado |

- Se parte de uno parecido con `hereda`: el perfil del XTS ocupa 8 KB porque hereda de Senergy, que ocupa 137.
- **Editar** guarda un borrador en la carpeta de datos. «Exportar» saca el archivo para el PR.
- **Importar** pide fuente y licencia. Sin licencia o con GPL no pasa a publicado sin consultarlo. CC BY-NC tampoco: no permite uso comercial.
- **Lo confidencial** se señala, como hoy, y no sale al exportar: ni el documento ni los registros que solo consten en él.

**Lo que le falta al perfil** (contrato nuevo, compatible con el de hoy):

| Campo | Para qué |
| --- | --- |
| Transporte | RS485, red o Bluetooth, con sus servicios. Hoy lo de WeCo está en `packages/modbus/src/bluetooth.ts` |
| Tipo de trama | RTU, TCP o la propia de Luxpower |
| Zonas vedadas | Hoy están en código, en `packages/modbus/src/vedados.ts`. El perfil podrá añadir, nunca quitar |
| Versión mínima del Link | Uno viejo lo rechaza en vez de leer mal |
| Tramas de ejemplo | Pregunta, respuesta y valores. Se prueban igual en TypeScript y en el ESP32 |

**Formato compacto.** El JSON sigue siendo el original; de él se genera un binario sin textos, fuentes ni notas y con la herencia resuelta. Comprimidos, los ocho de hoy ocupan de 2 a 12 KB con los textos puestos. La identificación pasa de expresiones regulares a prefijo, largo y rango.

**Mandarlo a un Link.** Firmado con Ed25519, con número de versión que solo sube. El Link comprueba firma, tamaño, versión mínima y zonas vedadas; guarda el anterior y prueba el nuevo. Si en tres vueltas no lee, vuelve al que tenía y lo dice. La clave de firmar no es la de la app de Android.

## 3. USB y grabar

- El puerto lo abre la parte de Rust, no la página. Solo se ofrecen placas conocidas por su identificador USB, y nunca se escribe en un puerto sin que alguien lo elija: un adaptador RS485 con un inversor detrás se parece mucho a una placa.
- Antes de grabar, la app enseña chip, memoria y programa que tiene.
- Una placa en blanco se graba entera; una con programa, solo el programa, sin tocar su identidad.

## 4. Emparejar y Bluetooth

- Cada unidad lleva un secreto propio en un QR en la etiqueta, distinto de su nombre y de su clave de MQTT. Nada de un código común: en Victron el PIN por defecto, y el que queda al restablecer, es 000000.
- La base es el aprovisionamiento de ESP-IDF con seguridad 2: SRP6a y AES-256-GCM. En el chip va el verificador, no el secreto.
- La sesión dura 10 minutos y termina al soltarse. Tras cinco fallos espera, cada vez más.
- Bluetooth se enciende con el botón durante unos minutos, o si el Link no tiene red. No está siempre a la vista.
- El código de la etiqueta se escribe a mano si no se puede leer: sin letras y números que se confundan. En Victron ese es un problema conocido.
- **Improv Wi-Fi no se usa para emparejar**: pone el Wi-Fi, pero no trae un secreto por unidad ni nuestras demás órdenes.

## 5. Actualizar a distancia

- Dos particiones de programa. El nuevo se escribe en la que no se usa, se comprueba la firma y se arranca a prueba.
- ESP-IDF confirma el programa al arrancar si no se dice otra cosa. Aquí lo confirma el nuestro, y solo cuando lee del cable y llega al servidor; en una casa sin internet, basta con el cable.
- Si se reinicia antes de confirmar, el arranque vuelve al anterior.
- De pocos en pocos: primero los de Electsun, después 1 de cada 10, después todos. Se para solo si alguno vuelve atrás.
- Nunca se obliga con la batería sosteniendo la casa ni durante un apagón.

## 6. Fábrica

Un programa de prueba, distinto del normal, y una base con conectores. La app guía y apunta:

| Pieza | Prueba |
| --- | --- |
| RS485 | Lee un inversor emulado por un adaptador, a 9600 y 19200, 200 preguntas sin fallo |
| Wi-Fi | Ve la red del banco con señal suficiente y se conecta |
| LTE | Reconoce la tarjeta, se registra y manda un mensaje |
| Luz | Rojo, verde y azul: lo confirma la persona |
| Botón | Pulsar y soltar, a tiempo |
| Memoria y reloj | Escribe, reinicia y vuelve a leer |

**Identidad.** El nombre (`EL-XXXX-XXXX`), el secreto de emparejar y la clave de MQTT se crean al azar para cada unidad. Van a la partición de fábrica, cifrada. El servidor guarda solo lo que necesita para reconocerla; la app no guarda ninguna copia después de imprimir.

**Papel.** Nombre, fecha, quién probó, versión, y cada prueba con su medida. Se guarda y se imprime con la etiqueta. Una unidad que no pasa no recibe identidad.

**Arranque seguro y cifrado de la memoria.** Son fusibles: no se deshacen, y una clave perdida deja todas las unidades sin poder actualizarse. Orden: primero en una placa que se pueda perder, después en la primera serie, y siempre después de haber probado la vuelta atrás. En las de desarrollo, no.

## Con qué se hace

Licencias miradas en sus repositorios el 27 de diciembre de 2026.

| Pieza | Licencia | Decisión |
| --- | --- | --- |
| [espflash](https://github.com/esp-rs/espflash) 4.7 | MIT o Apache-2.0 | **Sí**, para grabar: es Rust y va dentro de la app. Falta probarlo con arranque seguro |
| [esptool](https://github.com/espressif/esptool) | GPL-2.0 | No va en la app. Vale como herramienta suelta del taller |
| [serialport-rs](https://github.com/serialport/serialport-rs) | MPL-2.0 | **Sí**, para hablar por USB. Sin modificar, solo obliga a decir que está |
| [tauri-plugin-serialplugin](https://github.com/s00d/tauri-plugin-serialplugin) | Apache-2.0 | Para la tableta: trae USB en Android. En escritorio no, porque da los puertos a la página |
| [btleplug](https://github.com/deviceplug/btleplug) | MIT, Apache-2.0 y BSD-3 | **Sí**, para el Bluetooth de escritorio |
| [ESP Web Tools](https://github.com/esphome/esp-web-tools) | Apache-2.0 | No: graba desde un navegador con Web Serial, y la ventana de Linux no lo trae |
| [Improv Wi-Fi](https://www.improv-wifi.com) | Apache-2.0 en sus bibliotecas de C++ y JavaScript | No, por lo de arriba |
| [ESP-IDF](https://github.com/espressif/esp-idf) | Apache-2.0 | **Sí**: base del programa, con su [vuelta atrás](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-reference/system/ota.html) y su [seguridad](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/security/security.html) |
| [Aprovisionamiento](https://docs.espressif.com/projects/esp-idf/en/v5.4.2/esp32c6/api-reference/provisioning/provisioning.html) (`network_provisioning` 1.5) | Apache-2.0 | **Sí**, el canal cifrado y la prueba del código |
| [Utilidad de fabricación](https://docs.espressif.com/projects/esp-idf/en/latest/esp32s3/api-reference/storage/mass_mfg.html) | Apache-2.0, con ESP-IDF | **Sí**: crea la partición de cada unidad desde una tabla. No graba: de eso se ocupa espflash |

## Cómo lo hacen otros

| Quién | Qué copiamos de la idea | Licencia |
| --- | --- | --- |
| [ESPHome](https://github.com/esphome/esphome) | Primero por cable, después siempre por red | Python en MIT, C++ en GPL-3.0: solo mirar |
| [OpenDTU](https://github.com/tbnobody/OpenDTU) | El propio aparato enseña su estado sin servidor | GPL-2.0: solo mirar |
| [Meshtastic](https://meshtastic.org/docs/development/device/client-api/) | Un idioma por serie, Bluetooth y red; tramas de 512 bytes | GPL-3.0, también sus definiciones: solo mirar |
| [Betaflight](https://github.com/betaflight/betaflight-app) | Un equipo virtual para practicar | GPL-3.0: solo mirar |
| [VictronConnect](https://www.victronenergy.com/media/pg/VictronConnect_Manual/en/firmware-updates.html) | Una biblioteca de programas en la app, que también admite un archivo, y solo ofrece los del equipo conectado | Cerrada |

## Deuda del esqueleto

- La app usa el repo y el Node del sistema (fase 1).
- El Bluetooth simulado y el lector del emulador (`radio.ts`, `lector.ts`) repiten parte del agente del Link. Unificarlos con la fase 2.
- Senergy no tiene planta que lo emule; se prueba a través del XTS.
- En Wayland la ventana sale con el icono genérico: falta instalar su `.desktop` (fase 1).
- Un Link de otra máquina no se puede añadir. Es a propósito: su ventana no pide sesión. Llega con la fase 5 o por el servidor.

## Con el dueño

**Comprar, para la fase 3**

- Dos placas de desarrollo ESP32-S3 con 16 MB de memoria y PSRAM. Dos, para poder perder una con los fusibles.
- Dos adaptadores USB a RS485 aislados: uno hace de inversor y otro de repuesto.
- Un transceptor RS485 aislado de 3,3 V para la placa.

**Comprar, más adelante**

- Fase 7: un módulo LTE con su tarjeta de datos, una impresora de etiquetas, y la base de pruebas.

**Decidir**

| Qué | Mientras tanto |
| --- | --- |
| ¿El Link lleva LTE siempre o es un modelo aparte? Cambia el precio, la caja y los permisos de radio | Siempre, como dice `docs/PLAN.md` |
| ¿Dónde se guardan las claves de firmar y quién tiene la copia? Perderlas deja los Link sin actualizar | Nadie firma nada todavía |
| ¿Cuántas unidades en la primera serie? De eso depende si la base se compra o se hace | Unas 10 |
| ¿Quién prueba y firma el papel de cada unidad? | Quien la monta |
| El mapa del WeCo XTS y el de Senergy usan un documento marcado confidencial. ¿Se puede pedir permiso al fabricante? | Señalado, y no saldrá al exportar |
| ¿El certificado para firmar la app de Windows se paga? Sin él, Windows avisa al instalar | Sin él: es solo para el equipo |
