# Protocolos RS485: Luxpower, Deye y WeCo

Investigación del 2026-12-26 para la primera lectura de un inversor real. **Nada de esto está verificado en un equipo nuestro.** Los mapas completos están en [`registros/`](registros/). Las direcciones son decimales, base 0, tal como viajan en la trama.

## 0. Antes de conectar mañana

### Cuidado con el cable del laboratorio

La guía (`armado_lab_rs485_paso_a_paso.html`) une A→pin 2 y B→pin 1 del RJ45 del inversor, con GND opcional en el pin 7.

- Sirve tal cual donde el inversor usa **pin 1 = B, pin 2 = A** (Deye «Modbus», Luxpower LXP/GEN «INV485»).
- En el **Luxpower SNA (puerto CT) los datos van en 7 = B y 8 = A**: hay que rehacer los bornes.
- **No conectes el GND al pin 7 sin mirar el pinout del puerto.** En el SNA, el pin 7 es RS485-B. Empieza sin GND.
- El ID 0 es difusión en Modbus estándar: no contesta nadie. Solo tiene sentido en la trama propia de Luxpower (§1.3).

### Orden seguro

1. Foto de la placa del modelo y del panel de puertos.
2. Con el multímetro, medir en el puerto del inversor antes de enchufar: ningún pin de 5 V o 12 V puede llegar a A o B del adaptador.
3. **Escuchar sin transmitir** si el puerto elegido es el del dongle y se puede derivar A/B en paralelo. Se ven la velocidad, la trama y el ID sin enviar nada:
   `stty -F /dev/electsun-rs485 19200 raw -echo && timeout 60 cat /dev/electsun-rs485 | xxd` (repetir a 9600).
4. Desconectar el dongle y preguntar con **una sola trama de lectura**.
5. Sin respuesta: intercambiar A/B, cambiar velocidad, cambiar puerto. Solo funciones 03 y 04.

En CachyOS, `ModemManager` puede escribir en puertos serie nuevos. Páralo (`sudo systemctl stop ModemManager`) antes de enchufar.

### Sondas (CRC verificado)

| Si es | Serie | Enviar (hex) | Respuesta esperada |
|---|---|---|---|
| Deye | 9600 8N1 | `01 03 00 00 00 01 84 0A` | `01 03 02 00 03 …` (o `03 00`, `01 03`) |
| WeCo (mapa Megarevo) | 9600, luego 19200 | `01 03 31 45 00 01 9B 23` | `01 03 02 xx xx` = SOC × 10 |
| Luxpower, estándar | 19200, luego 9600 | `01 04 00 00 00 28 F0 14` | `01 04 50` + 80 bytes |
| Luxpower, trama propia | 19200, luego 9600 | `00 04 00 00 00 00 00 00 00 00 00 00 05 00 01 00 BB AF` | 19 bytes que empiezan por `01 04` |

Con `mbpoll` (**nunca pongas valores al final de la línea: eso escribe**):

```sh
mbpoll -m rtu -a 1 -b 9600  -P none -0 -1 -t 4 -r 0     -c 1  /dev/electsun-rs485   # Deye (holding)
mbpoll -m rtu -a 1 -b 9600  -P none -0 -1 -t 4 -r 12613 -c 1  /dev/electsun-rs485   # WeCo (holding)
mbpoll -m rtu -a 1 -b 19200 -P none -0 -1 -t 3 -r 0     -c 40 /dev/electsun-rs485   # Luxpower (input)
```

Una excepción Modbus (`01 83 02 …` o `01 84 02 …`) es buena noticia: el cableado y la velocidad están bien.

---

## 1. Luxpower

Fuente principal: «Modbus RTU Protocol» de Shenzhen Lux Power, V01 (2024-04-26). EG4 es el mismo fabricante.

### 1.1 Puerto físico

| Modelo | Usar | Pines | Fuente |
|---|---|---|---|
| SNA-US 6K | RJ45 «CT» (antes «MPP485») | **7 = B, 8 = A** | SolarAssistant, ESP32-luxpower. El manual no lo documenta |
| SNA 12K | Primero RJ45 «CT» | 7 = B2, 8 = A2 (el manual da además 1/3 = B y 2/4 = A; 5 y 6 son el CT) | Manual oficial |
| SNA 12K (si el CT no responde) | Conector del dongle (forma de HDMI) | **14 = B, 15 = A**, 18 = 5 V | openlux dice que en el 12K solo sale por aquí |
| LXP-LB-US 8/10/12K, GEN-LB-US 16K | Bornes «Meter 485A/485B» (si no hay medidor) | rotulados | Manual §3.10.5 |
| Ídem, alternativa | RJ45 «INV485», compartido con el Wi-Fi | **1 = B, 2 = A** | Manual §3.10.5 |

**No usar:** «BAT COM» / batería (ahí van CAN y RS485 del BMS), «Parallel», ni el medidor si hay uno conectado. Si el puerto CT tiene la pinza conectada, hace falta un breakout que la mantenga en sus pines.

**Antes:** quitar el dongle Wi-Fi (dos maestros en el bus se pisan; en una prueba de heliograph el sondeo tumbó el enlace del dongle y volvió al desconectar). No hay menú de Modbus que activar en la documentación revisada.

### 1.2 Comunicación

| | |
|---|---|
| Velocidad | **19200 8N1** (documento, pylxpweb, ESP32-luxpower). Soporte de Lux dijo 9600 en un foro: probar como segunda opción |
| ID | 1 por defecto, rango 0-150 (registro H15) |
| Funciones de lectura | 03 (configuración) y 04 (telemetría). **06 y 10 escriben: prohibidas** |
| Máximo por petición | 40 registros, alineados (0-39, 40-79, 80-119…); equipos nuevos, hasta 127 |
| Ritmo | mínimo 1 s entre consultas |

### 1.3 Tramas

Hay **tres formatos** y no hay que mezclarlos. Las series de los ejemplos son ficticias.

**A. Modbus RTU estándar por RS485.** Lo usan pylxpweb y ESPHome, probado en equipos EG4/LXP. Big-endian. Probar primero.

```
Petición (leer I5):   01 04 00 05 00 01 21 CB
Respuesta:            01 04 02 62 55 50 6F     → 0x6255: SOC = 0x55 = 85, SOH = 0x62 = 98
Excepción:            01 84 02 C2 C1
```

**B. Trama propia del fabricante por RS485** (documento oficial y openlux). Lleva 10 bytes de número de serie; dirección, cantidad y valores van **con el byte bajo primero**; CRC igual que Modbus.

```
Petición:  [dir][func][serie ×10][inicio LE][cantidad LE][CRC LE]        18 bytes
Respuesta: [01][func][serie ×10][inicio LE][n bytes][valores LE][CRC LE]  17 + n bytes

Leer I5 sin conocer la serie:     00 04 00 00 00 00 00 00 00 00 00 00 05 00 01 00 BB AF
Leer la serie (I115-119):         00 04 00 00 00 00 00 00 00 00 00 00 73 00 05 00 A3 27
Leer I5 con serie "XX00000000":   01 04 58 58 30 30 30 30 30 30 30 30 05 00 01 00 61 E2
Respuesta:                        01 04 58 58 30 30 30 30 30 30 30 30 05 00 02 55 62 6D 51
```

openlux pregunta con dirección 0 y serie a ceros; el equipo contesta con dirección 1.

**C. Dongle Wi-Fi por TCP (puerto 8000).** No aparece en el RS485. Envuelve la trama B:

```
A1 1A | protocolo LE | largo LE (= 14 + datos) | 01 | C2 | serie del dongle ×10 |
datos LE (= trama + 2) | trama: [00][func][serie inversor ×10][inicio LE][cantidad LE] | CRC LE de la trama

Leer I0-I39:
A1 1A 01 00 20 00 01 C2 42 41 30 30 30 30 30 30 30 30 12 00 00 04 58 58 30 30 30 30 30 30 30 30 00 00 28 00 BF 2E
```

Nadie ha mostrado los formatos A y B funcionando en el mismo equipo. Si ninguno responde, el problema es el puerto, el orden de los hilos o la velocidad.

### 1.4 Reconocer marca y modelo

| Leer | Qué es |
|---|---|
| H19 (FC03) | Tipo: 12 = LXP-EU/LB-EU; 20 = GEN-LB-EU; 38 = 6000XP (plataforma SNA-US 6K); 44 = LXP-LB (BR/US); 54 = SNA-US 12K/12000XP; 16390 = SNA PRO-EU; 2092 y 10284 = EG4 híbridos; 0 visto en LXP 3-6K |
| H7-H10 | Firmware: H7-H8 ASCII (byte bajo primero). CCAA = 6K, CEAA = 12K, CBAA = SNA 3-6K, CFAA = SNA-EU 12-14K, FAAB/EAAB = LXP-LB, ACAB = GEN-LB-EU |
| H2-H6 o I115-I119 | Número de serie, 10 caracteres, byte bajo primero |
| H0-H1 | Código de modelo (batería y potencia) |

No hay código publicado para GEN-LB-US 16K ni para SNA-US 6K propiamente dicho: anotar lo que devuelvan.

### 1.5 Telemetría (FC04)

| Dato | Registro | Escala |
|---|---|---|
| Estado | 0 | código (abajo) |
| PV V / W / A | 1-3 / 7-9 / 72-74 | 0,1 V / 1 W / 0,01 A (**A dudosa**) |
| Batería V; SOC y SOH | 4; 5 (bajo y alto) | 0,1 V; % |
| Batería carga / descarga W | 10 / 11 | positivas las dos. `bateria.potencia` = I11 − I10 |
| Batería A, °C, ciclos (BMS) | 98, 67, 106 | 0,1 A (dudosa), 1 °C, 1 |
| Celda máx / mín | 101 / 102 | 0,001 V |
| Red V, Hz | 12-14, 15 (193/194 L1/L2) | 0,1 V, 0,01 Hz |
| Red vertida / tomada W | 26 / 27 | `red.potencia` = I27 − I26 |
| Respaldo V, Hz, W | 20, 23, 24 | |
| Consumo W | 170 | |
| Generador V, Hz, W | 121, 122, 123 | 123 solo en híbridos |
| Temperaturas interna, radiador | 64, 65-66 | 1 °C |
| Hoy (0,1 kWh) | PV 28-30, inversor 31, carga AC 32, bat. carga 33, descarga 34, respaldo 35, vertido 36, tomado 37, consumo 171 | |
| Totales (u32, palabra baja primero, 0,1 kWh) | PV 40/42/44, inversor 46, carga AC 48, bat. 50/52, respaldo 54, vertido 56, tomado 58, consumo 172 | |
| Fallas / avisos | 60-61 / 62-63 | bits |
| Falla / aviso del BMS | 99 / 100 | código |

**Estados (I0):** 0 standby, 1 falla, 2 programando, 4 FV inyectando, 8 FV cargando, 12 cargando e inyectando, 16 batería a red, 20 FV y batería a red, 32 carga desde AC, 40 FV + AC, 64 aislado desde batería, 96 aislado y cargando, 128 aislado FV, 136 aislado FV cargando, 192 aislado FV y batería. Una fuente usa 17 como bypass.

**Fallas (I60-61, número de bit):** 0 comunicación interna 1 (E000); 1 modelo; 8 CAN paralelo; 9 falta maestro; 10 potencia inconsistente; 11 ajustes AC inconsistentes; 12 cortocircuito en respaldo; 13 corriente inversa; 14 bus en corto; 15 fases; 16 relé; 17, 18, 31 comunicación interna 2, 3, 4; 19 sobretensión de bus; 20 conexión de respaldo; 21 sobretensión FV; 22 sobrecorriente; 23 neutro; 24 corto FV; 25 temperatura/NTC; 26 fallo interno; 27 incoherencia; 28 generador inconsistente; 29 sincronismo en paralelo.

**Avisos (I62-63, bit):** 0 sin batería (comunicación); 1 AFCI sin comunicación; 2 AFCI alto / batería fría; 3 medidor; 4 batería no carga ni descarga; 5 autotest; 6 RSD; 7 pantalla; 8 versiones; 9 ventilador; 10 sobrecarga de red / dirección repetida; 11 demasiados secundarios; 12 MOS inverso / fase; 13 temperatura del radiador / sin primario; 14 varios primarios; 15 batería invertida; 16 sin red; 17 tensión de red; 18 frecuencia de red; 20 aislamiento FV; 21 fuga; 22 DC en red; 23 corto FV; 25 batería alta; 26 batería baja; 27 batería abierta; 28 sobrecarga de respaldo; 29 respaldo alto; 30 medidor invertido; 31 DC en tensión.

**Aviso BMS (I100):** 1/2 celda alta/baja; 3/4 pack alto/bajo; 5/6 temperatura de carga alta/baja; 7 descarga caliente; 8 temperatura baja; 9/10 sobrecorriente carga/descarga; 11 corto; 12 MOSFET caliente; 13 desbalance; 14 sobrecapacidad.

### 1.6 Configuración (FC03, solo leer)

H15 dirección Modbus · H21 funciones (bits: 0 respaldo, 7 carga AC, 9 encendido, 10 descarga forzada, 11 carga forzada, 15 vertido) · H64/H65 % carga/descarga · H66/H67 carga AC · H99/H100 tensiones plomo · H101/H102 A máx. · H105 SOC mínimo · H145 prioridad (0 batería, 1 FV, 2 AC) · H146 modo (0 APL, 1 UPS, 2 GEN) · I80 tipo de batería (0 CAN, 1 RS485).

### 1.7 Trampas

- **SNA y híbridos no comparten todo** (por eso hay dos JSON). En off-grid, I123-I126 y I131-I132 significan otra cosa, H20 cambia, y en el 12000XP el consumo I171-I173 **lee 0 sin error**. La evidencia es de EG4; en SNA hay que comprobarlo.
- I71-I75: el documento habla de autotest; pylxpweb lee corrientes. Comparar con la pantalla.
- Escala de corrientes del BMS (I81, I82, I98): documento 0,01 A, la práctica 0,1 A.
- El byte de SOC/SOH en A y el orden de la serie salen de implementaciones, no del documento.
- Sin BMS comunicando, los datos 80-112 no valen (mostrar ausentes).
- Un dongle antiguo puede responder con un bloque de retraso (visto por TCP).

---

## 2. Deye (SUN-xK SG03LP1, SG05LP1, SG05LP2)

Fuente principal: «Modbus RTU Protocol» Deye V118, más kellerza/sunsynk, ha-solarman y evcc.

### 2.1 Puerto físico

| Modelo | Usar | Pines | No tocar |
|---|---|---|---|
| SG05LP2-US | RJ45 **«Modbus»** | 1 = B, 2 = A, 3 y 6 = GND (7 = A, 8 = B) | **«Meter-485»: el pin 3 es 5 V**; BMS; Parallel A/B; DRM |
| SG05LP1-EU | RJ45 **«Modbus»** | 1 = B, 2 = A, 3 = GND | «RS485/METER» (el pin 3 puede llevar 5 V) |
| SG03LP1-EU / modelos sin «Modbus» | RJ45 RS485 o «BMS 485/CAN» combinado | 1 = B, 2 = A, 3 = GND (4-5 son CAN); guía Sunsynk y SolarAssistant | «RS485/METER» (4 = B, 5 = A, es del medidor) |
| SG03LP1, alternativa | DB9 «WIFI/RS232» del dongle | 2 = TX, 3 = RX, 5 = GND, **9 = 12 V** | Es **RS-232**, no RS485 |

En el puerto combinado, si la batería habla por CAN (pines 4-5), los pines 1-2 quedan libres para Modbus; si la batería usa RS485 en ese puerto, hace falta un splitter. **Los nombres y pines cambian entre revisiones: mirar la serigrafía y el manual del equipo.**

**Antes:** en «Advanced Settings» / «Multi-Inverter», **«Modbus SN» distinto de 0** (poner 1; una actualización de firmware puede devolverlo a 0). Cambiar ese menú lo hace el técnico.

### 2.2 Comunicación y trama

| | |
|---|---|
| Serie | 9600 8N1 |
| ID | 1 (rango 1-247) |
| Funciones | **solo 03** para leer. La 10 escribe: prohibida |
| Máximo | 125 según el protocolo; usar ≤ 40 (algunas pasarelas, ≤ 8) |
| Ritmo | sin cifra oficial; usar 200 ms de pausa y 3 s de espera |
| Trama | Modbus RTU estándar, big-endian; en 32 bits, palabra baja primero |

```
Leer H184 (SOC):   01 03 00 B8 00 01 04 2F
Respuesta:         01 03 02 00 55 78 7B        → 85 %
Leer H0 (tipo):    01 03 00 00 00 01 84 0A
Respuesta:         01 03 02 00 03 F8 45
```

### 2.3 Reconocer el equipo

- **H0**: 3, 0x0300 o 0x0103 = híbrido monofásico; 0x0200 = 16 kW según sunsynk. 5 / 0x0500 = trifásico de baja tensión, 6 / 0x0601 = alta tensión: **otro mapa**.
- **H3-H7**: serie ASCII. **H2**: versión de protocolo. **H11-H14**: firmware.
- **H16-H17**: potencia nominal (u32 × 0,1 W). **H18**: MPPT (byte alto) y fases (byte bajo).

### 2.4 Telemetría (todo FC03)

| Dato | Registro | Escala y signo |
|---|---|---|
| Estado | 59 | 0 standby, 1 autotest, 2 normal, 3 alarma, 4 falla, 5 activando |
| PV V, A | 109-116 (pares) | 0,1 |
| PV W | 186-189 | W |
| Batería °C, V, SOC | 182, 183, 184 | (crudo × 0,1) − 100; 0,01 V; % |
| Batería W, A | 190, 191 | con signo; **+ descarga**; 1 W, 0,01 A |
| BMS V, A, SOC, °C | 317, 318, 316, 319 | 0,01 V; A; %; (crudo × 0,1) − 100 |
| Red V L1, L2, L1-L2, Hz | 150, 151, 152, **79** | 0,1 V; 0,01 Hz |
| Red W L1, L2, total | 167, 168, 169 | con signo, **+ importa** |
| CT externos W | 170-172 | |
| Inversor W | 173-175 | |
| Carga V, W, Hz | 157-158, 176-178, 192 | |
| GEN/AUX W, V | 166, 181 | |
| Temperaturas | 90 (transformador DC), 91 (radiador) | (crudo × 0,1) − 100 |
| Relé de red | 194 | 0 abierto, 1 cerrado |
| Hoy (0,1 kWh) | PV 108, consumo 84, tomado 76, vertido 77, bat. carga 70, descarga 71 | |
| Totales (u32 bajo primero, 0,1 kWh) | PV 96-97, consumo 85-86, **tomado 78 y 80**, vertido 81-82, bat. 72-73 / 74-75 | |

No hay registro de SOH en el mapa.

**Avisos (101-102):** W02 ventilador, W03 fases de red, W04 medidor; ha-solarman añade W31 batería perdida y W32 paralelo.

**Fallas (103-106):** Fnn = bit (nn−1) contando desde el registro 103. F07 arranque DC/DC · F10 fuente auxiliar · F13 cambio de modo · F17 retención activa · F18 sobrecorriente AC · F20 sobrecorriente DC · F22 parada de emergencia · F23 fuga · F24 aislamiento FV · F25 batería activa AC · F26 bus desbalanceado · F29 CAN paralelo · F31 arranque suave · F35 sin red · F37/F39 sobrecorriente DC/LLC · F40 sobrecorriente batería · F41 paralelo detenido · F42 tensión AC baja · F46/F49 batería de respaldo · F47/F48 frecuencia AC alta/baja · F56 bus DC bajo · F58 BMS · F60 generador · F61 botón · F63 arco · F64 disipador caliente.

### 2.5 Configuración (solo leer)

H200 tipo (0 plomo, 1 litio) · H201-203 tensiones · H204 Ah · H210/211 A máx. · H213 modo (0 tensión, 1 capacidad, 2 sin batería) · H217-219 SOC apagado/reinicio/bajo · H220-222 tensiones · H230/232 carga desde red · H243 prioridad · H244 (0 vende, 1 esenciales, 2 cero inyección) · H245 vertido máx. · H248 horarios, H250-279 los seis programas · H312-325 BMS y protocolo (0 = Pylon CAN).

### 2.6 Sunsynk y Sol-Ark

- **Sunsynk:** mismo equipo y mismo mapa. En su documentación el puerto del dongle DB9 es RS-232 con Modbus, y algunos modelos juntan RS485 y BMS en un RJ45.
- **Sol-Ark:** ha-solarman lo lee con el mismo perfil Deye (fase partida: usar L1 y L2). **Los puertos y pines cambian según modelo** y no están verificados aquí; no se documentan diferencias de registros confirmadas.

### 2.7 Trampas

- Temperaturas con desplazamiento: 1000 = 0 °C; un 0 es «sin sensor», no −100 °C.
- El total importado no es contiguo: 78 (baja) y 80 (alta); la 79 es la frecuencia.
- En algunos modelos (16 kW, alta tensión) las potencias de red y carga vienen divididas por 10, y la corriente de batería usa otra escala. Comparar siempre con la pantalla.
- El signo de la corriente 191 no está verificado; el de la potencia 190 sí coincide en varias fuentes.

---

## 3. WeCo

### 3.1 Quién lo fabrica

**WeCo XT-6K/8K/10K parece ser el Megarevo R6KLNA/R8KLNA/R10KLNA con otra marca.** Es una deducción nuestra; WeCo no lo declara.

| Coincidencia | WeCo XT | Megarevo R-LNA |
|---|---|---|
| Carga/descarga de batería | 135/135, 190/190, 190/210 A | iguales |
| Corriente AC máxima | 27,5 / 36,7 / 45,8 A | iguales |
| MPPT | 4 × 14 A | 4 × 14 A |
| Caja y peso | 430×225×710, 41 kg | 430×220×710, 41 kg (ficha de un vendedor) |
| Puertos | CAN1, CAN2, RS485, BMS, CT L1/L2, Type-C | iguales |
| Códigos de error | misma lista, desplazada en uno | |

EG4 8kEXP y Vestwoods SK-8LNA-A también son de esa familia.

- **XT 12/14/16K:** se parece al Megarevo R12-R16KLNA-P6 (4 MPPT, ~260-280 A), pero las cifras no coinciden del todo. **Sin confirmar.**
- **XTS 8/10/12K:** otra plataforma, **de Senergy**, con otro mapa. Todo en [weco-xts.md](weco-xts.md): lo de esta sección no le vale.
- **XTE, ESY y H-ESY:** la misma lista de fallas que el XT, así que probablemente de la misma casa. Sin mapa confirmado.
- **XTR, ESX y STK** son de Senergy: ver [weco-xts.md](weco-xts.md), apartado 6.

### 3.2 Puerto físico (lo más incierto)

| Candidato | Qué se sabe | Pines |
|---|---|---|
| 1. «RS485» (nº 3 del panel XT) | «Lee los datos internos del inversor; uso de fábrica» | **El manual de WeCo no los da.** En el R8KLNA, megarevo-monitor indica «RS485_METER» 7 = A, 8 = B (sin probarlo como vía principal) |
| 2. Puerto Wi-Fi (quitando el módulo) | Es por donde lee el logger | Lleva 5 V. Relatos de foro: conector redondo 1 = 5 V, 2/3 = datos, 4 = GND (o 2 = GND, 3 = +, 4 = −). No coinciden |

**No usar:** BMS-485/CAN (la batería WeCo), CAN1/CAN2 (paralelo), CT, Type-C (mantenimiento).

**Cómo encontrar A/B sin dañar nada:** identificar GND y el pin de 5 V con multímetro; en reposo, el par RS485 suele marcar unas décimas de voltio entre A y B (A positivo). Si el inversor no contesta, probar el otro orden y la otra velocidad. No conectar nunca el adaptador al pin de 5 V.

### 3.3 Comunicación y trama

| | |
|---|---|
| Serie | 8N1, **9600** por defecto; el menú permite 19200 (Setup → 7 «Baud rate») |
| ID | 1 (menú «485 Address»; rango 1-99) |
| Funciones | 03. La hoja usa 06/10 para control: **prohibidas** (0x1400 apaga o reinicia el equipo) |
| Máximo | sin dato; usar ≤ 40. Un bloque con huecos puede fallar entero: partirlo |
| Trama | Modbus RTU estándar; 32 bits con la palabra baja primero |

```
Leer SOC (0x3145):       01 03 31 45 00 01 9B 23
Respuesta:               01 03 02 03 52 39 49      → 850 = 85,0 %
Bloque de batería:       01 03 31 3E 00 11 EA F6   (0x313E-0x314E)
```

### 3.4 Mapa y reconocimiento

El mapa es la hoja «Hybrid Inverter Modbus Protocol» de Megarevo (V01), cruzada con ha-solarman (R15KH3) y megarevo-monitor (R8KLNA real: confirmó SOC, tensión, corriente y potencia de batería).

- **Identificación:** 4636 (descripción, 10 reg.), 4660 (serie, 6 reg.), 4629-4633 (versiones). Nadie de la comunidad los ha probado. Lo práctico: que 12613 dé 0-1000 y 12569 dé ~6000 o ~5000.
- **Fase partida:** red y carga L1 = «fase A», L2 = «fase B».

| Dato | Dirección (hex) | Escala y signo |
|---|---|---|
| Estado | 12548 (3104), bits 0-4 | 0 inicio, 1 standby, 2 FV a red, 3 batería a red, 4 mixto, 5 carga red, 6 carga FV, 7 bypass, 8 falla, 9 autotest |
| PV1-4 V, A, W | 12592-12603 (3130-313B) | 0,1 / 0,1 / 1 |
| Batería V, A | 12608-12609 (3140-3141) | 0,1; crudo **+ carga** |
| Batería W | 12618 (314A) | crudo **− descarga** |
| SOC, °C | 12613-12614 | 0,1 |
| Celdas máx/mín V, °C | 12619-12622 | escala dudosa |
| Red L1/L2 V, A, W; Hz | 12560-12565; 12569 | signo de W sin comprobar |
| Carga L1/L2 | 12576-12583 (3120-3127) | |
| Temperaturas | 12570, 12571, 12626 | 1 °C |
| Energía hoy y total (u32) | 12627-12674 (3153-3182) | 0,001 kWh según la comunidad: comprobar |
| Avisos y fallas | 12544-12555 (3100-310B) | bits |

No hay SOH. **Códigos:** código = 16 × (dirección − 0x3100) + bit, para 0x3100-0x3102. 0 sobrecorriente de descarga, 1 sobrecarga, 2 sin batería, 3 batería baja, 4 poca capacidad, 5 batería alta, 6/7 red baja/alta, 8/9 frecuencia baja/alta, 10 fuga, 11 CAN paralelo, 12 CT invertido, 13/14 bus bajo/alto, 15 sobrecorriente inversor, 16 sobrecorriente de carga, 17 oscilación de bus, 18/19 inversor bajo/alto, 20 frecuencia inversor, 21 IGBT caliente, 22 BMS, 23/24 batería caliente/fría, 25 celdas, 26 batería invertida, 27 sin BMS, 28 ventilador, 29 sobrecarga de red, 30 fases, 31 arco, 32/33 arranque bus/inversor, 34/35 corto bus/salida, 36 ventilador, 37 aislamiento, 38/39/40 relés bus/red/respaldo, 41 GFCI, 42 sensor de corriente, 43 corto FV, 44 bypass, 45 sistema, 46/47 DC en corriente/tensión. **El manual del XT numera desde el 27 con uno más** (27 = comunicación de batería, 32 = arco, 33 = bus…).

Configuración (solo leer): 13312 (3400) modo (0 autoconsumo, 1 recorte, 2 batería), 13314 A de carga, 13323 CAN/485, 13327 tipo de batería, 13349 red (1 = 120/240), 13369 dirección, 13416 velocidad.

### 3.5 Si no responde al mapa

Con el enlace ya probado (hay respuesta o excepción), leer sin escribir, en este orden y anotando todo: 0x3000 (4), 0x121C (10), 0x1234 (6), 0x3100 (13), 0x3110 (10), 0x313E (17), 0x3400 (16), 0x1690 (16) y 0x2282 (10). En el R8KLNA, 0x1690-0x16A0 dio PV y red. Comparar cada valor con la pantalla en el mismo momento.

---

## 4. Otras vías para leer datos

«Con el adaptador» = sirve mañana con PC Linux y USB-RS485.

### Luxpower

| Vía | Qué lleva | Solo lectura / pasiva | Material | Riesgo | Plan B |
|---|---|---|---|---|---|
| Conector del dongle | RS485 + 5 V (14 = B, 15 = A, 18 = 5 V, según openlux); trama B | Lectura con FC03/04 | Breakout HDMI macho | Sin dongle no hay nube; el 5 V puede quemar el adaptador | **Sí, con el adaptador** |
| Escucha junto al dongle | lo que pregunta el dongle | **Pasiva** | Breakout HDMI con paso | Un corto o mala derivación corta al dongle | **Sí** |
| Wi-Fi local del dongle | TCP 8000, trama C; pide las dos series | Lectura (el protocolo también permite escribir) | Solo red | Un único cliente; algunas variantes (E-WiFi ENC) abren el puerto pero rechazan | Sí, sin adaptador |
| CAN de la batería | ver abajo | Pasiva | Adaptador CAN | Puede cortar el BMS | No con RS485 |
| Contactos secos | arranque de generador | on/off | multímetro | bajo | No |
| USB, RS232, Ethernet, Bluetooth | no documentados en los manuales revisados | — | — | — | No contar con ello |

### Deye / Sunsynk

| Vía | Qué lleva | Solo lectura / pasiva | Material | Riesgo | Plan B |
|---|---|---|---|---|---|
| DB9 del dongle (SG03LP1) | **RS-232**, Modbus RTU, 12 V en el pin 9 | Lectura con FC03 | **USB-RS232**, no RS485 | Quita la nube; el pin 9 daña lo que toque | Solo con adaptador RS232 |
| Logger Wi-Fi local | Solarman V5 en TCP 8899 (pide serie del logger); envuelve Modbus RTU | Lectura con FC03 | Solo red | Firmware nuevo puede cerrar 8899 (hay relatos de Modbus TCP en 502, o nada) | Sí si el puerto abre: `nc -zv IP 8899` |
| Wi-Fi integrado (SG05LP2) | el manual dice que va dentro del equipo | sin confirmar | Solo red | — | Probar 8899 y 502 |
| Bluetooth | «modo local» de la app, según un foro | sin confirmar | móvil | — | No |
| Contactos secos (G-start, G-valve) | on/off | — | multímetro | bajo | No |
| CAN/RS485 de batería | ver abajo | Pasiva | según batería | Puede cortar el BMS | Solo si la batería usa RS485 |

### WeCo

| Vía | Qué lleva | Solo lectura / pasiva | Material | Riesgo | Plan B |
|---|---|---|---|---|---|
| Puerto Wi-Fi (sin el módulo) | datos + 5 V; pinout dudoso (§3.2) | Lectura con FC03 | cable/conector según el puerto | Quita Noor; 5 V | **Sí, midiendo antes** |
| Módulo Wi-Fi (Noor) por red | protocolo desconocido. En Megarevo suele ser logger Solarman (TCP 8899) | sin confirmar | Solo red | bajo al sondear el puerto | Probar `nc -zv IP 8899` y `502`. En un XTS, los dos cerrados |
| Bluetooth del inversor (**solo XTS**) | Modbus RTU normal | Lectura con FC03 | nada | bajo | **Sí:** probado, [weco-xts.md](weco-xts.md) |
| CAN de la batería WeCo | ver abajo | Pasiva | Adaptador CAN | Puede cortar el BMS | No con RS485 |
| Type-C | actualización y mantenimiento | — | — | Puede alterar el firmware | **No usar** |
| Contactos secos (DO, GEN) | on/off | — | multímetro | bajo | No |

### Escuchar la batería sin transmitir

- **CAN tipo Pylontech** (el habitual): 500 kbit/s; `0x351` límites, `0x355` SOC y SOH (%), `0x356` tensión (0,01 V), corriente (0,1 A) y temperatura (0,1 °C), `0x359` protecciones, `0x35E` fabricante. No trae celdas. Que la WeCo lo use tal cual está **sin confirmar**.
- Obligatorio modo solo escucha, porque un nodo CAN normal envía ACK: `ip link set can0 type can bitrate 500000 listen-only on`.
- Si la batería va por RS485, el inversor pregunta y se puede escuchar con el adaptador (sin enviar); el formato es propio de cada marca, muchas veces no es Modbus.
- Riesgo: un empalme malo hace perder el BMS y el inversor puede dejar de cargar o parar.

---

## 5. Fuentes

Solo se recogieron datos (direcciones, escalas, pines); no se copió código.

| Fuente | Licencia | Último cambio | Uso |
|---|---|---|---|
| [Protocolo Modbus Luxpower V01](https://diysolarforum.com/attachments/updated-luxpower-modus-pdf.286362/) | documento del fabricante | 2024-04-26 | Lux |
| [Protocolo Deye V118](https://github.com/user-attachments/files/16597960/Deye.Modbus.protocol.V118.pdf) | documento del fabricante | 2021-04 | Deye |
| [Protocolo Megarevo](https://github.com/user-attachments/files/20112528/Hybrid.Inverter_Modbus.Protocol.xlsx) | documento del fabricante | V01 | WeCo |
| [joyfulhouse/pylxpweb](https://github.com/joyfulhouse/pylxpweb) | MIT | 2026-12-24 | Lux |
| [joyfulhouse/eg4_web_monitor](https://github.com/joyfulhouse/eg4_web_monitor) | MIT | 2026-12-24 | Lux |
| [celsworth/lxp-bridge](https://github.com/celsworth/lxp-bridge) | MIT | 2025-03-20 | Lux |
| [ant0nkr/luxpower-ha-integration](https://github.com/ant0nkr/luxpower-ha-integration) | MIT | 2026-12-11 | Lux |
| [nicolaERTT/ESP32-luxpower](https://github.com/nicolaERTT/ESP32-luxpower) | sin licencia | 2025-12-22 | Lux (pines) |
| [f-garofalo/openlux](https://github.com/f-garofalo/openlux) | **GPL-3.0** (solo hechos) | 2026-12-22 | Lux |
| [Timdebruijn/heliograph](https://github.com/Timdebruijn/heliograph) | MIT | 2026-12-22 | Lux, Deye |
| [kellerza/sunsynk](https://github.com/kellerza/sunsynk) | Apache-2.0 | 2026-12-22 | Deye |
| [davidrapan/ha-solarman](https://github.com/davidrapan/ha-solarman) | MIT | 2026-12-21 | Deye, WeCo |
| [evcc-io/evcc](https://github.com/evcc-io/evcc) | MIT | 2026-12-25 | Deye |
| [mjolnirgs/megarevo-monitor](https://github.com/mjolnirgs/megarevo-monitor) | MIT | 2026-12-18 | WeCo |
| [roshajudia/MegarevoSolarman](https://github.com/roshajudia/MegarevoSolarman) | Apache-2.0 | 2024-06-01 | WeCo |
| [emerzon/megarevo-docs](https://github.com/emerzon/megarevo-docs) | sin licencia | 2024-12-15 | OEM |
| [Benthegreat/dbus-megarevo-bridge](https://github.com/Benthegreat/dbus-megarevo-bridge) | MIT | 2026-09-02 | revisado, sin registros útiles |
| [StephanJoubert/home_assistant_solarman](https://github.com/StephanJoubert/home_assistant_solarman) | Apache-2.0 | 2026-10-20 | no usado (deriva de otra) |
| [wills106/homeassistant-solax-modbus](https://github.com/wills106/homeassistant-solax-modbus) | Apache-2.0 | 2026-12-25 | no usado |
| [SolarAssistant](https://solar-assistant.io/help/inverters/luxpower/SNA-US-6000/rs485) | web | — | puertos |
| [Guía de cableado Sunsynk](https://kellerza.github.io/sunsynk/guide/wiring) | Apache-2.0 | — | puertos |
| [Manual SG05LP2-US](https://focoenergia.ind.br/wp-content/uploads/2026/07/SUN-12K-SG05LP2-US-SM3_Manual.pdf), [SG03LP1-EU](https://www.deyeinverter.com/deyeinverter/2024/02/03/instructions_sun-3.6-6k-sg03lp1-eu_240203_en.pdf) | fabricante | 2026 / 2024 | puertos |
| [Manual XT WeCo](https://wecobatteries.com/wp-content/uploads/weco-docs/4024/6758661c93d82.pdf), [Manual Megarevo LNA](https://www.dth.net/solar/megarevo/manual/LNA%20series%20%20hybrid%20inverter%20user%20manual%20V1.3.pdf) | fabricante | — | puertos, OEM |

No se revisaron OpenInverterGateway ni los proyectos esphome de cada marca salvo ESP32-luxpower.

---

## 6. Grado de certeza

### Confirmado por varias fuentes

- Luxpower: 19200 8N1; mapa FC04 de PV (V, W), batería (V, SOC, carga/descarga W), red, respaldo, energías y fallas; SNA por RJ45 CT pines 7/8 (US 6K).
- Deye: 9600 8N1, solo FC03, Modbus estándar; mapa de PV, batería, red, carga, energías, fallas; potencia de batería + al descargar.
- WeCo/Megarevo: direcciones de SOC, tensión, corriente y potencia de batería (documento, ha-solarman y un R8KLNA real); corriente + al cargar.

### Solo una fuente

- Luxpower: H19 y códigos de modelo (pylxpweb); registros L1/L2; consumo I170/I171; pines del dongle (openlux); trama B en un equipo real (openlux).
- Deye: aviso W31/W32; BMS A y °C.
- WeCo/Megarevo: estado, alarmas, identificación y la mayoría de la configuración (solo la hoja del fabricante).

### Sin confirmar

- Que WeCo XT responda el mapa de Megarevo (deducción), y por qué puerto y con qué pines.
- XTS, XTE y XT 12-16K.
- Qué trama usa por RS485 cada modelo concreto de Luxpower.
- Signo de la corriente BMS de Lux, de la corriente 191 de Deye y de la potencia de red de Megarevo.
- Escalas: corrientes BMS de Lux, energías y celdas de Megarevo.
- Si el SNA y el SNA-US 6K tienen los mismos huecos que los EG4 off-grid.
