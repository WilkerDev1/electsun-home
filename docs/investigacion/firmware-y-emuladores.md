# Firmware, emuladores, modelos y puerto serie

Comprobado el 26 de diciembre de 2026. Las fechas son del último commit de la rama principal. **Probado** = lo ejecuté en la Legion (todo en carpetas temporales, sin sudo). **Leído** = código, documentación o búsqueda, sin ejecutar.

Cambio del dueño a media investigación: lo que corre en PC, servidor y app es **TypeScript sobre Node 26**. `docs/PLAN.md` (secciones 3 y 4) todavía dice Rust y Python.

## Decisión

1. **Emulador propio en TypeScript** (`apps/emulador`, ya empezado). Ningún firmware abierto ni emulador hecho sirve entero.
2. **No ejecutar firmware de inversor.** Es control de potencia a microsegundos y no habla el Modbus de Luxpower, Deye ni WeCo.
3. **Física reescrita en TypeScript**, con pvlib solo como oráculo. Probado: frente a pvlib el error es de 1,4 W/m² en GHI y 5 en DNI; el cálculo del diodo coincide en centésimas con los mismos parámetros.
4. **`serialport` 13 está roto con Node 26** (34 a 36 respuestas atascadas de cada 100). El arreglo que ya tiene `packages/modbus/src/transporte.ts` funciona, pero la prueba actual lo puede ocultar (ver pregunta 4).
5. **Puertos virtuales con `socat`**. Para el emulador basta `socat pty,raw,echo=0,link=… -` hablando por stdin/stdout: no necesita `serialport`.
6. **Broker: `aedes`** (MIT) dentro de la API.
7. **ESP32, más adelante:** ESP32-S3 con ESP-IDF en C++. Lo compartido son los perfiles (datos) y tramas de prueba, no el código.

## 1. Firmware abierto de inversores y cargadores

| Proyecto | Licencia | Commit | Se aprovecha | No | Comprobación |
| --- | --- | --- | --- | --- | --- |
| [Libre Solar BMS](https://github.com/LibreSolar/bms-firmware) | Apache-2.0 | 2026-12-18 | Curva OCV del LFP (21 puntos); idea de estados y protecciones | No es inversor; habla ThingSet, no Modbus | **Probado** (abajo) |
| [Libre Solar cargador MPPT](https://github.com/LibreSolar/charge-controller-firmware) | Apache-2.0 | 2026-07-20 | Lógica de carga CC/CV como referencia | La app solo trae placa real; `native_sim` es para sus pruebas | Leído |
| [OwnTech Core](https://github.com/owntech-foundation/Core) | **LGPL-2.1** | 2026-12-08 | Nada | Control de convertidores en STM32G4; sin simulación en PC | Leído |
| [stm32-sine](https://github.com/jsphuebner/stm32-sine) / [libopeninv](https://github.com/jsphuebner/libopeninv) | **GPL-3.0 / LGPL-3.0** | 2026-05-10 / 2026-11-26 | Nada | Inversor de tracción de coche eléctrico | Leído |
| [TI TIDM-SOLAR-DCDC](https://www.ti.com/tool/TIDM-SOLAR-DCDC), [TIDM-SOLARUINV](https://www.ti.com/tool/TIDM-SOLARUINV), [C2000Ware](https://github.com/TexasInstruments/c2000ware-core-sdk) | Propia de TI, no revisada | 2026-10-01 | Nada | Lazos a 100 kHz sobre silicio C2000 | Leído |
| [ST STEVAL-ISV003V1](https://www.st.com/en/evaluation-tools/steval-isv003v1.html) | Sin licencia publicada que encontrara | — | Nada | Obsoleto; no encontré descarga del firmware | Leído |
| [Microchip microinversor](https://www.microchip.com/en-us/tools-resources/reference-designs/grid-connected-solar-microinverter) | Licencia de diseño de referencia propia | — | Nada | Atada a sus chips | Leído |
| [Fugu MPPT](https://github.com/fl4p/fugu-mppt-firmware) | Apache-2.0 | 2026-12-25 | Nada ahora | Cargador en ESP32, no inversor | Leído |
| [abedegno/forgiv](https://github.com/abedegno/forgiv) | **Descompilado de firmware ajeno** | 2026-12-25 | **No tocar** | Propiedad del fabricante | Leído (descripción) |
| Open Source Ecology | — | — | — | No encontré repositorio de firmware de inversor | Búsqueda |

**Libre Solar BMS en Linux, probado:**

```
west init -l bms-firmware && west update --narrow -o=--depth=1     # 2,2 GB de Zephyr
west build -b native_sim bms-firmware/app                          # ZEPHYR_TOOLCHAIN_VARIANT=host
./zephyr/zephyr.exe        # y en su consola: select thingset · ?Meas
```

Compila (con `native_sim/native/64` falla) y arranca. Responde por su consola ThingSet, pero el chip BQ76952 emulado está vacío: tensiones 0,00, 0 celdas, −273,1 °C. Para darle vida habría que alimentar su emulador I2C desde nuestra planta, y aun así solo saldría un BMS con otro protocolo.

Renode y QEMU emulan el microcontrolador, no la etapa de potencia: habría que simular el circuito a microsegundos (no probado). No merece la pena. La telemetría realista sale de un balance de energía a 1 s.

## 2. Emuladores ya hechos

| Proyecto | Licencia | Commit | Se aprovecha | No | Comprobación |
| --- | --- | --- | --- | --- | --- |
| [srcfl/device-simulator](https://github.com/srcfl/device-simulator) (Go) | MIT | 2026-12-19 | Ideas: tiempo acelerado, línea de sucesos (`offline`, `silence`, nube), registro JSONL | Solo Modbus TCP; sin Luxpower ni WeCo; física de juguete; su Deye está mal | **Probado** |
| [ha-solis-emulator](https://github.com/onsmam/ha-solis-emulator) | MIT | 2026-12-22 | Referencia de Solis S6 | Modbus TCP, dentro de Home Assistant | Leído |
| [sunspec-sim](https://github.com/cB-Sigma/sunspec-sim) (Go) | Apache-2.0 | 2026-10-11 | Referencia de SunSpec (Fronius) | Solo TCP | Leído |
| [SunSpec models](https://github.com/sunspec/models) / [pysunspec2](https://github.com/sunspec/pysunspec2) | Apache-2.0 | 2026-08-20 / 12-17 | Las definiciones JSON, para el perfil Fronius | La librería es Python | Leído |
| [invforge](https://github.com/miklosbagi/invforge) | MIT | 2026-08-15 | Idea: escenarios por firmware y datos capturados | Solo Sigenergy | Leído |
| [OpenEMS](https://github.com/OpenEMS/openems), simuladores | **EPL-2.0 y AGPL-3.0** | 2026-12-25 | Nada | Java; simula componentes internos, no registros de un fabricante | Leído |
| [evcc](https://github.com/evcc-io/evcc), modo demo | MIT | 2026-12-25 | Sus plantillas de equipos como segunda fuente | El demo no es un servidor Modbus | Leído |
| [pymodbus](https://github.com/pymodbus-dev/pymodbus) | BSD-3 | 2026-12-25 | **Cliente independiente para probar nuestro esclavo** | Python: no entra en el producto | **Probado** |
| [ANENJI emulator](https://github.com/evgen-dev/anenji-11kw-modbus-emulator) | **GPL-3.0** | 2026-10-14 | Nada | Otra marca | Leído |

**srcfl, probado:** compilé `./cmd/simulator` con Go 1.27.5 y lo corrí con `unshare -rn` (sin red): `devsim run -spec house.json -port-base 18700`, con `driver: "deye"`. Responde FC03 y el balance cuadra sin pérdidas (PV 3000 = casa 1500 + batería 1500). Pero su mapa «deye» mezcla el monofásico (108–112, 79) con el trifásico (587–590, 672), lee 672 como 32 bits, fija la batería en 48,00 V y devuelve 0 en 183/184 (V y SoC del monofásico). No usarlo como referencia de Deye.

**Para los mapas** (no son emuladores):

| Fuente | Licencia | Commit | Nota |
| --- | --- | --- | --- |
| [kellerza/sunsynk](https://github.com/kellerza/sunsynk) | Apache-2.0 | 2026-12-22 | Deye: separa monofásico y trifásico |
| [heliograph](https://github.com/Timdebruijn/heliograph) | MIT | 2026-12-22 | Perfil `profiles/luxpower/sna.toml` con fuentes y dudas anotadas |
| [pylxpweb](https://github.com/joyfulhouse/pylxpweb), [eg4_web_monitor](https://github.com/joyfulhouse/eg4_web_monitor) | MIT | 2026-12-25 | Registros Luxpower/EG4 |
| [lxp-bridge](https://github.com/celsworth/lxp-bridge), [luxmodbus](https://github.com/totaldebug/luxmodbus) | MIT | 2025-03-20 / 2026-12-09 | Trama del dongle. No copiar sus capturas |
| [solax-modbus](https://github.com/wills106/homeassistant-solax-modbus) | Apache-2.0 | 2026-12-25 | Solis y otros |
| [huawei-solar-lib](https://github.com/wlcrs/huawei-solar-lib) | **AGPL-3.0** | 2026-11-24 | Solo estudiar |

Aviso de heliograph (leído): el documento del fabricante de Luxpower describe una trama con número de serie de 10 bytes y valores en bajo-primero; otros proyectos leen el puerto con Modbus RTU estándar. Los 32 bits van palabra baja primero. **El emulador debe ofrecer las dos tramas** hasta probar un equipo real.

## 3. Modelos físicos

| Modelo | Fuente (licencia, commit) | Qué hacer |
| --- | --- | --- |
| Posición solar | Ecuaciones NOAA/Meeus | Reescribir. [SunCalc](https://github.com/mourner/suncalc) (BSD-2, 2026-11-10) se desvía hasta 0,48° en elevación |
| Cielo claro | Ineichen-Perez, de [pvlib](https://github.com/pvlib/pvlib-python) (BSD-3, 2026-12-24) | Reescribir, con 12 turbideces Linke como constantes |
| Plano del panel | Hay-Davies o isotrópico | Reescribir |
| Temperatura de celda | Faiman o NOCT | Reescribir (una línea) |
| Módulo | Un diodo (Villalva) ajustado desde la ficha | Reescribir |
| Sombras entre celdas | [PVMismatch](https://github.com/SunPower/PVMismatch) (BSD-3, 2022-04-14) | No usar: factor de sombra por string |
| Batería LFP | OCV de Libre Solar (Apache-2.0) + resistencia + coulombios | Reescribir. [PyBaMM](https://github.com/pybamm-team/PyBaMM) es excesivo; [BLAST-Lite](https://github.com/NatLabRockies/BLAST-Lite) (BSD-3) solo si la salud importa |
| Consumo de la casa | Propio | Escribir. [RAMP](https://github.com/RAMP-project/RAMP) es **EUPL** (copyleft); [LoadProfileGenerator](https://github.com/FZJ-IEK3-VSA/LoadProfileGenerator) (MIT) y [OCHRE](https://github.com/NatLabRockies/OCHRE) (BSD-3) modelan hábitos de Europa y EE. UU. |
| Nubes | Propio | Cadena de Markov (despejado, parcial, cubierto) sobre el índice de cielo claro, con ruido correlado y semilla |
| SAM / pvfactors | [PySAM](https://github.com/NatLabRockies/pysam) (BSD-3) | No hace falta |

Probado: `pvlib.ivtools.sdm.fit_desoto` no convergió con el módulo de 590 W (tres arranques) y la base CEC que trae pvlib no tiene módulos de 550 a 590 W. El ajuste de Villalva en TypeScript sí.

### Valores de referencia (pvlib 0.16.2) para las pruebas

Sitio 18,47 N, 69,89 O, 15 m, UTC−4. Elevación aparente a 27 °C. Linke de enero a diciembre: `3.85, 3.6, 4.2, 4.3, 4.75, 4.6, 4.65, 5.15, 4.65, 4.4, 4.0, 3.65` (`interp_turbidity=False`). POA: isotrópico, 18° al sur, albedo 0,2.

| Instante local | Elev. ° | Azim. ° | GHI | DNI | DHI | Haurwitz | POA |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 03-21 07:00 | 3,458 | 90,737 | 7,6 | 21,6 | 6,3 | 24,9 | 7,5 |
| 03-21 12:00 | 68,625 | 146,323 | 934,3 | 835,2 | 156,5 | 959,7 | 975,2 |
| 03-21 16:00 | 39,289 | 254,831 | 585,0 | 722,1 | 127,8 | 633,4 | 607,6 |
| 06-21 07:00 | 11,416 | 68,856 | 93,9 | 220,6 | 50,3 | 161,3 | 66,9 |
| 06-21 12:00 | 79,138 | 61,020 | 939,8 | 786,0 | 167,9 | 1015,5 | 880,3 |
| 06-21 16:00 | 43,613 | 285,129 | 611,1 | 683,7 | 139,6 | 695,3 | 547,7 |
| 12-21 07:00 | −2,358 | 113,951 | 0 | 0 | 0 | 0 | 0 |
| 12-21 12:00 | 47,107 | 167,248 | 739,7 | 841,1 | 123,4 | 742,2 | 882,6 |
| 12-21 16:00 | 25,303 | 231,580 | 375,7 | 666,2 | 91,0 | 408,8 | 477,1 |

Salida y puesta: 21-06, 06:04 y 19:19; 21-12, 07:07 y 18:08.

Tolerancias razonables: elevación 0,2°, GHI y DHI 3 W/m², DNI 10 W/m².

**Módulo** (ficha del catálogo, CS6.1-72TB-590: Voc 51,4; Isc 14,42; Vmp 43,6; Imp 13,54; 72 celdas en serie). Supuestos, no de ficha: n = 1,05; α Isc +0,046 %/K; β Voc −0,25 %/K. Parámetros ajustados: IL 14,42 A, I0 4,6385e-11 A, Rs 0,1745 Ω, Rsh 18269 Ω, a 1,9424 V.

| G, T celda | Pmp W | Vmp V | Voc V | Isc A |
| --- | --- | --- | --- | --- |
| 1000, 25 | 591,7 | 43,0 | 51,40 | 14,42 |
| 800, 45 | 444,9 | 40,28 | 48,37 | 11,64 |
| 200, 30 | 113,1 | 41,04 | 47,58 | 2,89 |
| 1000, 65 | 519,7 | 37,61 | 46,26 | 14,69 |

`pvlib.pvsystem.singlediode` con esos parámetros difiere menos de 0,005. Coeficiente de Pmp resultante −0,304 %/K (ficha −0,29). Faiman(800, 30, 1 m/s) = 55,1 °C.

**LFP**, V por celda de 100 % a 0 % en pasos de 5 % ([`bms_common.c`](https://github.com/LibreSolar/bms-firmware/blob/main/app/src/bms_common.c), Apache-2.0, anotar la atribución si se copia): `3.392, 3.314, 3.309, 3.308, 3.304, 3.296, 3.283, 3.275, 3.271, 3.268, 3.265, 3.264, 3.262, 3.252, 3.240, 3.226, 3.213, 3.190, 3.177, 3.132, 2.833`.

**Sobre `apps/emulador` (ya en el árbol, solo lectura):**

- `sol.ts` frente a pvlib con la misma Linke: elevación 0,01°, azimut 0,02°, GHI 1,1, DNI 4,5 W/m². Bien.
- Su tabla `LINKE` no es la que me dio pvlib 0.16.2 (difiere hasta 0,31). Efecto pequeño; corregir la tabla o su comentario.
- `bateria.ts` usa otra curva OCV (3,298 V a 50 % frente a 3,265). Anotar de dónde sale.

## 4. Puerto serie virtual y adaptador real

### `serialport` con Node 26: probado

[`serialport`](https://github.com/serialport/node-serialport) 13.0.0 (MIT, 2026-01-02) abre los pty de `socat` y acepta 9600, 19200, 38400, 115200 y 250000. Pero la respuesta puede quedar retenida hasta que otra cosa despierte a Node. `socat -x` la reenvía al instante y pyserial la recibe: el fallo está en Node. Es conocido ([#3148](https://github.com/serialport/node-serialport/issues/3148), [#3151](https://github.com/serialport/node-serialport/issues/3151)); el arreglo ([bindings-cpp #243](https://github.com/serialport/bindings-cpp/pull/243)) sigue sin fusionar.

100 preguntas y respuestas por un par de `socat`; atasco = más de 50 ms:

| Variante | Node 26.15.0 | Mediana | Node 24.24.0 |
| --- | --- | --- | --- |
| `serialport` tal cual | **34–36 atascos**, hasta 2 s (el límite de la prueba) | 0,2–0,4 ms | 0 |
| + temporizador de 4 ms | 0 | 6,6 ms | 0 |
| + temporizador de 20 ms | 0 | 38 ms | — |
| + `setImmediate` al avisar el *poller* | **0** | **0,5 ms** | — |
| `tty.ReadStream` + `stty`, sin librería | 0 | 0,2 ms | 0 |
| [`serialport-rs`](https://github.com/DragonWork/node-serialport-rs) 1.4.0 (Apache-2.0, 2026-12-25, 3★, nació en septiembre) | 0 | 0,3 ms | 0 |

Recomendación:

- **Dejar el arreglo de `transporte.ts`** (`setImmediate` en `poller.on('readable')` más latido). Depende de un campo interno: fijar la versión exacta de `serialport`.
- **Prueba de regresión** con 100 idas y vueltas < 50 ms y **el esclavo en otro proceso**. `packages/modbus/test/esclavo.ts` pone un `setInterval` de 5 ms en el mismo proceso, que despierta a Node y puede esconder el fallo.
- Si vuelve a fallar: `tty.ReadStream` sobre el descriptor (`O_NOCTTY | O_NONBLOCK`), `stty` para velocidad y paridad, `fs.write` para enviar. Solo Linux; sin probar con adaptador real.

### Puertos virtuales sin sudo

```
socat pty,raw,echo=0,link=/tmp/ttyLink pty,raw,echo=0,link=/tmp/ttyEmu   # dos puertos
socat pty,raw,echo=0,link=/tmp/ttyEmu -                                  # un puerto; el emulador usa stdin/stdout
```

[tty0tty](https://github.com/freemed/tty0tty) es un módulo del núcleo (GPL, necesita root): descartado.

Probado sobre pty:

| Qué | Resultado |
| --- | --- |
| Velocidad | **No frena nada**: 256 bytes a 9600 en 0,1–0,6 ms (un cable tarda 267 ms) |
| Paridad y velocidad distintas en cada punta | Los datos llegan igual. `stty parenb` falla sobre un pty; `serialport` lo acepta sin avisar |
| Silencios entre bytes | Se conservan con ±1 ms (huecos de 1, 2, 4 y 10 ms) |
| `TIOCSRS485` | `ENOTTY` |
| `SerialPort.list()` | No muestra los pty (sí 32 `ttyS*`) |
| Temporizadores de Node | 1,04 ms → 1,09; 47 ms → 47,3 (p99 < 48,4) |
| Esclavo RTU en TypeScript contra pymodbus | FC04 de 40 registros en 102 ms con el retraso del cable simulado; FC06 → excepción 01; abrir y cerrar 3 veces sin caídas |

Consecuencia: **la detección de velocidad y paridad no se puede probar con pty**; hace falta un transporte de mentira que solo conteste con los ajustes correctos (el `Esclavo` de pruebas ya tiene esa opción).

### Adaptador USB-RS485 real (leído, sin hardware)

| Efecto | Dato | Emular |
| --- | --- | --- |
| Chip | [Waveshare USB TO RS485](https://www.waveshare.com/wiki/USB_TO_RS485): FT232RNL; el [modelo (B)](https://www.waveshare.com/wiki/USB_TO_RS485_(B)): CH343G. Dirección automática | — |
| Latencia FTDI | 16 ms por defecto ([AN232B-04](https://www.ftdichip.com/Support/Knowledgebase/settingacustomdefaultlaten.htm)); se baja en `/sys/bus/usb-serial/devices/ttyUSB0/latency_timer` | Entregar en trozos cada 16 ms |
| Latencia CH343 | No encontré cifra | Medir mañana |
| Eco | No documentado | Opción `eco`; el maestro debe tolerarlo |
| Silencio de 3,5 caracteres | 3,65 ms a 9600 (8N1); fijo 1,75 ms por encima de 19200 | El USB trocea y junta: cortar tramas por longitud y CRC, no por silencio |
| Tiempo de cable | bytes × 10 / baudios | Retrasar la respuesta ese tiempo |
| Averías | Byte perdido, ruido, silencio, respuesta tardía | Inyectables con semilla |

## 5. Electsun Link en ESP32 (más adelante)

**ESP32-S3**: USB host, Wi-Fi, BLE y UART de sobra para RS485 y un módem LTE; Ethernet por SPI (W5500). El C6 no tiene USB host; el P4 trae Ethernet y USB rápido pero ni Wi-Fi ni BLE (datos de Espressif, no comprobados aquí).

**ESP-IDF en C++** con [esp-modbus](https://github.com/espressif/esp-modbus) (Apache-2.0, 2026-12-16), usando solo lecturas y con el bloqueo de escritura probado. Sin código común con el Link de Linux, comparten los perfiles y un juego de tramas entrada/salida generado por las pruebas de TypeScript.

| Alternativa | Por qué no |
| --- | --- |
| Rust | [esp-hal](https://github.com/esp-rs/esp-hal) 1.3.0 (2026-12-08) va bien, `esp-radio` 0.18.0 aún cambia y [esp-idf-svc](https://github.com/esp-rs/esp-idf-svc) se archivó en septiembre (pasó a `esp-rs/esp-idf`). Un tercer lenguaje sin ventaja ahora |
| [ESPHome](https://github.com/esphome/esphome) | El C++ es **GPL-3.0** |
| [Moddable](https://github.com/Moddable-OpenSource/moddable) (TypeScript en el chip) | Ejecución **LGPL-3.0**, herramientas GPL-3.0, o licencia comercial. Consultar antes |

[QEMU de Espressif](https://github.com/espressif/qemu) `esp-develop-9.2.2-20261109` **arranca aquí** (`--version`, `-machine help`: ESP32, S3, C3, C6, P4 y otros) tras extraer `libslirp` junto al binario y usar `LD_LIBRARY_PATH`, sin sudo. No arranqué ningún firmware; no contar con radio emulada.

## 6. Broker MQTT

| Opción | Licencia | Commit | Veredicto |
| --- | --- | --- | --- |
| [aedes](https://github.com/moscajs/aedes) 2.2.1 | MIT | 2026-12-24 | **Usar**: dentro de Node, pide ≥ 22.19 |
| [MQTT.js](https://github.com/mqttjs/MQTT.js) 5.18.1 (cliente) | MIT | 2026-12-23 | **Usar** |
| [NanoMQ](https://github.com/nanomq/nanomq) | MIT | 2026-12-23 | Si en pve01 se quiere proceso aparte |
| [Mosquitto](https://github.com/eclipse-mosquitto/mosquitto) | EPL-2.0 / EDL-1.0 | 2026-12-10 | No instalado; sirve en `compose.yaml` |
| [mochi-mqtt](https://github.com/mochi-mqtt/server) | MIT | 2025-03-01 | Go: no aporta |

Probado: aedes en `127.0.0.1` con Node 26.15, un publicador y un suscriptor en el mismo proceso: mensaje retenido y 10 000 de 10 000 en QoS 1 en 544 ms, 189 MB de RSS. Por defecto guarda en memoria: la persistencia y la autenticación hay que configurarlas (no probado).

## Plan de construcción del emulador

1. **Base** (`config`, `tiempo`, `azar`): planta en JSON validada con `zod`, equipos del catálogo, semilla. Misma semilla, mismo día.
2. **Paso** de 1 s simulado; el factor de velocidad hace más pasos por tic, nunca pasos más largos. Estado en JSON, se guarda y retoma.
3. **Sol** (`sol`): NOAA/Meeus, Ineichen, Hay-Davies, propio. Probar contra la tabla de arriba.
4. **Clima** (`clima`): Markov + ruido correlado, lluvia y temperatura diaria. Comprobar la irradiación mensual contra PVGIS antes de darla por realista.
5. **Paneles** (`panel`): un diodo por string, MPPT con ventana y corriente máxima, recorte, sombra, suciedad. Probar contra la tabla del módulo.
6. **Batería** (`bateria`): OCV + resistencia, límites de corriente y por temperatura, BMS, ciclos. La corriente sale de la potencia pedida y la tensión en bornes.
7. **Casa y red** (`consumo`, `red`): aires, nevera, bomba, noche; 120/240 V y 60 Hz; apagones, baja tensión, deriva de frecuencia.
8. **Inversor y despacho** (`planta`): inyección, autoconsumo, respaldo, aislado, prioridad de batería; rendimiento según carga y consumo propio; fallas a pedido. Todo lo que no entra en un flujo va a `perdidas`.
9. **Registros**: planta → perfil de `packages/profiles` (escala, signo, orden de palabras). Lo que el modelo no tiene responde como el equipo real (excepción, cero o silencio, según el perfil), nunca inventado.
10. **Esclavo**: trama y CRC de `packages/modbus`, RTU estándar y variante Luxpower, TCP para Huawei/Fronius. Las escrituras se rechazan.
11. **Cable**: `socat` por stdin/stdout, sin `serialport`; retraso de cable, trozos, eco, pérdidas. Comprobar con un cliente ajeno (`modbus-serial` o pymodbus).
12. **Control**: velocidad, saltar de hora, apagón y fallas por una API local; registro JSONL con la verdad para comparar con lo que lee el Link.
13. **Energía, en cada paso:** `PV + descarga + importación = casa + carga + exportación + pérdidas`, residuo < 1 W, ninguna pérdida negativa, sin importar y exportar a la vez, red = 0 en apagón, SoC entre 0 y 1.
14. **Energía, por día y modo:** residuo < 0,1 % de lo movido; `Δ energía guardada = carga − descarga − pérdidas de batería`; contadores de los registros = integral de las potencias (± 1 unidad del registro); contadores que no retroceden salvo el diario a medianoche.
15. **Prueba final:** el Link lee por el puerto virtual y lo leído coincide con el JSONL dentro de la resolución de cada registro; repetir un año con semilla fija sin NaN, sin salirse del rango del registro y con un corte y una falla de cada tipo.
