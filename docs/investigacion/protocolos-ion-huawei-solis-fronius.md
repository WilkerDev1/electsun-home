# Protocolos de Ion, Huawei, Solis y Fronius (solo lectura)

Consultado el 26 de diciembre de 2026. **Nada está probado en un equipo real.** Mapas en `registros/{huawei-sun2000,solis-s6-gr1p,fronius-sunspec}.json`. Direcciones en decimal y base 0, como viajan en la trama. CRC calculados con un script propio y comprobados contra ejemplos de Solis y Fronius.

## Resumen

| Equipo | Puerto | Serie | ID | Función | Pausa | Máx. registros |
| --- | --- | --- | --- | --- | --- | --- |
| Ion 12K | como Luxpower | 19200 8N1; si no, 9600 | 1 | 04 / 03 | ver informe Luxpower | 40 |
| Huawei | COM: 485A1 / 485B1 | 9600 8N1 | 1 | **03** | 100 ms (elegida) | 125 (usar 64) |
| Solis | COM del dongle | 9600 8N1 | 1 | **04** (ajustes 03) | **> 300 ms** | 50 |
| Fronius Primo | Datamanager: D+ / D− | 9600 8N1 | nº de inversor | **03** | en serie, espera 10 s | 125 |

**Para el inversor de inyección del emulador: Huawei SUN2000-5KTL-L1** (ID de modelo 344). Tiene tres versiones del documento oficial, alarmas bit a bit y direcciones sin desfase. Solis depende de un solo documento y tiene desfase de 1.

## 1. Ion Energy ION-LV-12K-US

**Conclusión: es casi con seguridad el LuxpowerTek LXP-LB-US 12K con otra marca.** No hay declaración del fabricante, así que se confirma en el equipo. No hago JSON aparte: usar el mapa Luxpower (`registros/luxpower-lxp.json`).

A favor:

- La [ficha ION-LV-US-12KW](https://ionenergylatam.com/wp-content/uploads/2026/03/Ficha-Tecnica-ION-LV-US-12KW-4.pdf) y el [manual Luxpower 12K](https://luxpowertek.com/wp-content/uploads/2023/07/LXP-LB-US-12k-user-manual.pdf) coinciden en todo lo comparado: 18 kW FV, 3 MPPT (2:1:1), 25/15/15 A, cortocircuito 31/19/19 A, 100–600 V, MPPT 120–500 V, arranque 140 V, batería 250 A, paso de red 200 A, eficiencias 97,5 / 94 / 96,9 %, 520×870×285 mm, 55 kg, RS485/Wi-Fi/CAN, hasta 10 en paralelo.
- La marca la vende una distribuidora dominicana (Grupo Germán): el [certificado CNE](https://grupogerman.com.do/wp-content/uploads/2026/07/Certicacion-CNE-Ion-5TA-Gen-12kw.pdf) del ION-LV-12K-US lo pidió Santana Germán Supply Battery Solar.

En contra o pendiente:

- Ningún documento nombra a Luxpower.
- La ficha ION dice «America CEC List», pero la [lista CEC](https://solarequipment.energy.ca.gov/Home/DownloadtoExcel?filename=InvertersList) descargada hoy no tiene ION; sí el LXP-LB-US 12K.
- No se sabe qué app o dongle usa ni si el firmware cambia algo.
- El ION 13–16K no es idéntico a lo que cabría esperar (MPPT 120–440 V); no extender la conclusión a otros modelos ION sin compararlos.
- No confundir con «ION Energy» del grupo CMI (comercializadora eléctrica) ni con «Lion Energy» (marca de EE. UU. en la lista CEC).

**Puerto** (del manual Luxpower, no de ION):

- `INV485` (RJ45): pin 1 = 485B, pin 2 = 485A. Lo comparte con el dongle Wi-Fi: **desconectar el dongle**.
- Alternativa: bornes `Meter 485B/485A`, solo si no hay medidor conectado.
- **No usar** el puerto de batería (RJ45: 4 CAN H, 5 CAN L, 7 485A, 8 485B) ni los de paralelo.

**Cómo confirmarlo en sitio:** si responde al mapa Luxpower (tipo de equipo y letras de firmware en la función 03, ver su JSON), queda confirmado. Que no conteste al Modbus estándar no lo descarta: Luxpower tiene además una trama propia con número de serie (ver [informe Luxpower](protocolos-luxpower-weco-deye.md)).

## 2. Huawei SUN2000 (L1, LC0, M1, M3)

### Conexión

| Familia | 485A1 (A, +) | 485B1 (B, −) | No usar (medidor y batería) |
| --- | --- | --- | --- |
| L1 2–6K | pin 2 | pin 1 | pines 3 y 4 |
| LC0 8/10K | pin 2 | pin 1 | pines 3 y 4 |
| M1 3–10K | pines 1 o 2 | pines 3 o 4 | 7 (A2) y 9 (B2) |
| M3 20K | pines 1 o 2 | pines 3 o 4 | 7 (A2) y 9 (B2) |

**El orden A/B de L1 y LC0 es el contrario del de M1/M3.** Manuales: [L1](https://solar.huawei.com/-/media/Solar/attachment/pdf/au/service/residential/SUN2000-2-6KTL-L1-UserManual.pdf), [LC0](https://ske-solar.com/fileadmin/user_upload/UserManual_SUN2000-8_10-LC0_V13_2025-12-30_EN.pdf), [M1](https://ske-solar.com/productdata/SUN2000-M1/02_Manuals/User%20Manual_SUN2000-(3KTL-10KTL)-M1_V17_2024-01-12_EN.pdf), [M3](https://solar.huawei.com/-/media/Solar/attachment/pdf/au/service/commercial/SUN2000-20-40KTL-M3-UserManual.pdf) (M3 visto solo en el resultado del buscador).

- 9600 8N1 e ID 1 de fábrica. Admite negociar más velocidad en el bus 2.
- **Con un Smart Dongle (SDongleA) puesto, el 485A1/B1 no sirve**: usar Modbus TCP por el dongle ([wiki huawei_solar](https://github.com/wlcrs/huawei_solar/wiki/Connecting-to-the-inverter)).
- Leer no pide sesión. Si no contesta, el instalador debe revisar en FusionSolar *Communication configuration → RS485_1* (9600, Modbus). La sesión solo hace falta para escribir y para datos de optimizadores.
- Funciones: 03 para todo; 06 y 10 escriben (bloqueadas). `2B 0E` lee fabricante y producto.

### Identificación

| Qué | Dirección | Esperado |
| --- | --- | --- |
| Modelo (ASCII, 15) | 30000 | empieza por `SUN2000` |
| ID de modelo | 30070 | L1 343–349 · M1 424–429 y 463 · M3 436–438 y 457 · LC0 sin documentar |
| Strings, MPPT | 30071, 30072 | cuántos `pv.N` leer |

### Telemetría principal

| Dato | Dirección | Tipo y escala |
| --- | --- | --- |
| String N: V / A | 32016+2(N−1) / +1 | s16 ×0,1 / s16 ×0,01 |
| Potencia CC | 32064 | s32be, W |
| Red V (monofásico) / Hz | 32066 / 32085 | u16 ×0,1 / ×0,01 |
| Potencia CA | 32080 | s32be, W |
| Temperatura | 32087 | s16 ×0,1 |
| Estado / código de falla | 32089 / 32090 | u16 |
| Alarmas | 32008–32010 | bits (48 alarmas en el JSON) |
| Energía total / hoy | 32106 / 32114 | u32be ×0,01 kWh |
| Red W (medidor) | 37113 | s32be, **+ exporta** |
| Batería W / SOC | 37765 / 37760 | s32be, **+ carga** / u16 ×0,1 |

Estados (32089): `0x0000–0x0003` comprobando, `0x0100` arrancando, `0x02xx` en red (`0x0203` aislado), `0x03xx` parado, `0x0A00` cargando aislado, `0xA000` sin sol. Lista completa en el JSON.

### Trampas

- El signo de red y batería es el contrario del nuestro: los JSON ya lo invierten con escala −1. El signo de la corriente de batería no está documentado.
- 32 bits: palabra alta primero.
- «No disponible»: `0xFFFF`, `0x7FFF`, `0xFFFFFFFF`, `0x7FFFFFFF`.
- Las potencias figuran en kW con ganancia 1000: el crudo ya es W.
- En monofásico, 32069–32071 (tensiones de fase) no valen; usar 32066.

Ejemplos: potencia CA `01 03 7D 50 00 02 DC 76` · modelo `01 03 75 30 00 0F 1F CD`.

## 3. Solis S6-GR1P y S5-GC

### Conexión

El RS485 es **el puerto COM del dongle**: hay que quitar el dongle. Dos conectores según versión:

| Conector | +5 V | GND | A (+) | B (−) |
| --- | --- | --- | --- | --- |
| Redondo de 4 pines (Exceedconn EC04681) | 1 | 2 | 3 | 4 |
| Con forma de USB (serie S6) | 1 | 4 | 2 (D−) | 3 (D+) |

Fuentes: soporte de Solis [(4 pines)](https://solis-service.solisinverters.com/en/support/solutions/articles/44002383408-soluci%C3%B3n-de-problemas-de-comunicaci%C3%B3n-rs485-en-el-puerto-com-de-4-pines) y [(USB, con fotos)](https://solis-service.solisinverters.com/en/support/solutions/articles/44002632838-rs485-communication-port-testing); [hn/ginlong-solis](https://github.com/hn/ginlong-solis).

- **El puerto con forma de USB no es USB. No enchufarlo a la PC.** Cortar un cable USB-A: blanco (D−) → A, verde (D+) → B, negro → GND, **rojo (5 V) aislado**. Comprobar con multímetro antes: los colores pueden variar.
- **No usar** el RJ45 (DRM: abrirlo baja la potencia a cero), ni `CT`, ni `Meter`.
- El manual europeo de 2021 (no «-S») describe el COM como «RJ45 y bornera» sin pines para RS485: mirar el puerto real.
- S5-GC(50–60)K usa un COM de 16 pines; consultar su manual.
- 9600 8N1, ID 1 (se cambia en la pantalla, 1–99). Sin sesión.

### Protocolo

Documento [«RS485_MODBUS Communication Protocol» Ver18](https://www.haiercondizionatori.it/media/12153/d-1/t-file/RS485_MODBUS-PV-Grid-Connected-Inverter.pdf) (copia alojada por un tercero).

- **Trama = registro del documento − 1** (registro 3005 → dirección 3004). Excepción: 35000 va tal cual.
- 04 lee datos, 03 lee ajustes. 05, 06 y 10 quedan bloqueadas (los holding 3xxx encienden, apagan y limitan el equipo).
- Más de 300 ms entre tramas, 50 registros como máximo.

### Identificación

35000: byte alto `0x11`, byte bajo `0x10`/`0x11` monofásico o `0x2x` trifásico. 2999: código de modelo (sin tabla publicada). 3002: tipo de salida. 3060–3063: serie. **El modelo exacto (S6 o S5, potencia) lo elige el usuario.**

### Telemetría principal

| Dato | Dirección | Tipo y escala |
| --- | --- | --- |
| Potencia CA / CC | 3004 / 3006 | s32be / u32be, W |
| Energía total / hoy | 3008 / 3014 | u32be kWh / u16 ×0,1 |
| Entrada N: V / A | 3021+2(N−1) / +1 | u16 ×0,1 |
| Red V (monofásico) / A | 3035 / 3038 | u16 ×0,1 |
| Temperatura / Hz | 3041 / 3042 | s16 ×0,1 / u16 ×0,01 |
| Estado o falla | 3043 (subcódigo 3029) | u16, se lee en hex |
| Red W (medidor) | 3262 | s32be, **+ exporta** |

Estado: `0` en espera, `1` lazo abierto, `2` arranque, `3` generando; `0x10xx` fallas de red, CC y equipo; `0x20xx` comunicación; `0xF0xx` avisos. Tabla completa en el JSON. La familia S6-GR1P no lleva batería.

### Trampas

- El desfase de 1.
- El 0 es «Waiting» en el documento y «Normal» en Pho3niX.
- El número de serie viene en hex con nibbles invertidos.
- El documento no define valores «no disponible».
- Sin medidor no hay red W ni consumo. El signo del CT (3083) no está documentado.
- De noche el inversor se apaga y no contesta: eso es «sin dato», no cero.

Ejemplos: potencia CA `01 04 0B BC 00 02 B2 0B` · tipo `01 04 88 B8 00 01 9A 4F`.

## 4. Fronius Primo 3.0-1 a 8.2-1

### ¿Se puede leer con un USB-RS485?

**Solo si hay una tarjeta Datamanager 2.0.** El inversor por sí solo no habla Modbus.

| Situación | ¿Modbus RTU? |
| --- | --- |
| Primo con Datamanager 2.0 | Sí, en sus bornes **D+ / D−** |
| Primo «light» en un anillo Solar Net con un Datamanager 2.0 | Sí, en el equipo que lo tiene |
| Primo «light» solo | **No.** Falta comprar la tarjeta (o Datamanager Box 2.0) |
| Medidor Fronius configurado en el RS485 del Datamanager | **No** en ese bus: usar Modbus TCP o Solar API |

- El RJ45 «Solar Net» del inversor es RS422 propietario: **no conectar ahí el adaptador**.
- El protocolo «Interface» de la pantalla (sin Datamanager) no es Modbus; necesita hardware de interfaz de Fronius.
- RTU viene activado de fábrica. 9600 8N1. ID = número de inversor (00 = 100). Interruptor de terminación de 120 Ω en la tarjeta. Sin resistencias de polarización: el adaptador debe ponerlas si hay errores.
- Solo 03 para leer. Espera de 10 s y peticiones una a una.

Fuentes: [manual Modbus 42,0410,2049](https://www.fronius.com/en/~/downloads/Solar%20Energy/Operating%20Instructions/42,0410,2049.pdf), [manual Datamanager 42,0426,0191](https://www.fronius.com/en/~/downloads/Solar%20Energy/Operating%20Instructions/42,0426,0191,EA.pdf), [manual Primo 42,0410,2148](https://www.fronius.com/en/~/downloads/Solar%20Energy/Operating%20Instructions/42,0410,2148.pdf), [mapas oficiales](http://www.fronius.com/QR-link/0006).

### Identificación

40000–40001 = `SunS` · 40004 = `Fronius` · 40020 contiene `Primo` · 40069 = 111 (float, de fábrica) o 101 (entero con factor). **El JSON usa el mapa float**; en int+SF las direcciones cambian.

### Telemetría principal

| Dato | Dirección | Tipo |
| --- | --- | --- |
| Potencia CA / CC | 40091 / 40107 | f32be, W |
| Red V / Hz | 40085 / 40093 | f32be |
| Estado / código Fronius | 40117 / 213 | u16 |
| Eventos | 40119 y 40123–40127 | bits |
| Entrada 1: A, V, W | 40282–40284 | u16 × 10^factor (40265–40267) |
| Entrada 2: A, V, W | 40302–40304 | ídem |
| Energía total | 40196 | u64be, Wh |
| Energía de hoy (sitio) | 501 | u64be, Wh |

No hay temperatura, batería ni red W por RTU.

### Trampas

- «No disponible»: NaN en float, `0xFFFF`, `0x8000`, y **0 en acumuladores**.
- Registro del documento − 1 = dirección de trama.
- La energía float (40101) es imprecisa.
- El contrato de perfiles (`packages/contracts/src/perfil.ts`) no tiene `f32be`, `u64be` ni factor de escala leído de otro registro (`escalaRegistro`). Hay que añadirlos antes de convertir este mapa en perfil.

Ejemplos: `SunS` `01 03 9C 40 00 02 EB 8F` · potencia `01 03 9C 9B 00 02 9B B4`.

## 5. Otras vías de lectura (plan B con una PC con Linux)

«Pasiva» = solo escuchar (el adaptador nunca transmite). Varios protocolos de abajo también permiten escribir: el bloqueo de escritura vale igual.

### Ion (supuesto Luxpower)

| Vía | Qué hay | Modo | Material | Riesgo | ¿Plan B? |
| --- | --- | --- | --- | --- | --- |
| Dongle Wi-Fi, red local | Protocolo Luxpower por TCP 8000 ([lxp-bridge](https://github.com/celsworth/lxp-bridge), MIT) | Activa; lee y escribe | Red y las series del inversor y del dongle | Un solo cliente; algunos dongles no lo abren | **Sí, el mejor** |
| Puerto de batería (RJ45) | CAN (4, 5) o RS485 (7, 8), GND 2 | Pasiva | USB-CAN SocketCAN en «listen-only», cable en Y | Cortar la comunicación de la batería | Solo batería |
| RS485 de medidor | El inversor pregunta al medidor | Pasiva | USB-RS485 | Transmitir por error estorba | Solo red |
| Punto de acceso del dongle | Configuración del Wi-Fi | — | — | Cambiar ajustes | No para datos |
| USB, Ethernet, Bluetooth, RS232 | No documentados para datos | — | — | — | No |

### Huawei

| Vía | Qué hay | Modo | Material | Riesgo | ¿Plan B? |
| --- | --- | --- | --- | --- | --- |
| SDongle (Ethernet o Wi-Fi) | Modbus TCP 502 (a veces 6607), mismo mapa | Activa; lee y escribe | Red | El instalador debe habilitar «sin restricción» | **Sí** |
| Wi-Fi propio del inversor `SUN2000-…` | Modbus TCP en 192.168.200.1:6607 | Activa | Wi-Fi de la PC | Habilitar «Local O&M»; la PC pierde internet por ese Wi-Fi | **Sí** |
| RS485_2 (medidor y batería) | Modbus RTU entre inversor, medidor y LUNA2000 | Pasiva | USB-RS485 | Bus crítico; velocidad puede negociarse | Red y batería, hay que decodificar |
| Puerto del dongle (forma de USB) | Señales no documentadas | — | — | Daño si se conecta a una PC | **No tocar** |
| USB, CAN, Bluetooth, RS232 | No documentados en SUN2000 | — | — | — | No |

### Solis

| Vía | Qué hay | Modo | Material | Riesgo | ¿Plan B? |
| --- | --- | --- | --- | --- | --- |
| Dongle S2-WL-ST o S5 Wi-Fi | Modbus TCP 502 (comunidad) | Activa; lee y escribe | Red | Firmware nuevo puede cerrarlo; una conexión | Quizá |
| Dongle LSW-3 (Solarman) | TCP 8899, protocolo V5 ([ha-solarman](https://github.com/davidrapan/ha-solarman), MIT) | Activa | Red y serie del dongle | Depende del modelo de dongle | Quizá |
| Dongle S3-WiFi-ST | Sin puerto local conocido; solo página de estado | — | — | Regrabarlo modifica el equipo: no | No |
| RS485 de medidor | Tráfico inversor–medidor | Pasiva | USB-RS485 | Igual que arriba | Solo red |
| RJ45 DRM | Contactos de control, no datos | — | — | **Baja la potencia a cero** | No |

No compartir el COM entre dongle y adaptador: serían dos maestros en el mismo bus. El [puente local para S3](https://github.com/dsacristan/solis-s3-modbus-bridge) implica regrabarlo.

### Fronius

| Vía | Qué hay | Modo | Material | Riesgo | ¿Plan B? |
| --- | --- | --- | --- | --- | --- |
| Solar API (Datamanager) | HTTP JSON, `/solar_api/v1/GetPowerFlowRealtimeData.fcgi` e `GetInverterRealtimeData.cgi` | Activa, **solo lectura** (GET), sin clave | Cable de red o Wi-Fi | Mínimo; puede estar desactivada | **Sí, el mejor; mejor que RS485** |
| Modbus TCP (Datamanager) | SunSpec en 502; medidor con ID 240 | Activa; lee y escribe | Red | Hay que activarlo en su web | **Sí** |
| Acceso directo | Ethernet 169.254.0.180 o Wi-Fi `FRONIUS_240.…` en 192.168.250.181 (interruptor en A; clave en la pantalla) | — | Cable o Wi-Fi | Cambiar el interruptor de IP | Cómo llegar a las dos anteriores |
| USB-A del inversor | Memoria USB con registro CSV cada 5–30 min | **Pasiva** | Memoria USB | Activarlo en el menú y poner la hora | Sí, sin Datamanager; no en vivo |
| Solar Net RJ45 | RS422 propietario | — | — | Conectar mal | No |
| CAN, Bluetooth | No tiene | — | — | — | No |

## Fuentes y licencias

No se copió código. De los proyectos AGPL y GPL solo se tomaron datos (direcciones, escalas, pines). Las descargas quedaron en un directorio temporal.

| Fuente | Licencia | Último commit o versión | Uso |
| --- | --- | --- | --- |
| Huawei «Modbus Interface Definitions» [Issue 05](https://forum.iobroker.net/assets/uploads/files/1699119419919-solar-inverter-modbus-interface-definitions-v5.pdf), [V3.0](https://community.symcon.de/uploads/short-url/pqZXWOienoBK2AsEzGD2oH1bcPR.pdf), [MB Issue 02](https://community.jeedom.com/uploads/short-url/cEJpNRU5j3k0LvPW43eRU7nKzfr.pdf) | © Huawei (copias en foros) | 2023-02-16 · 2023-01-17 · 2024-02-01 | Registros |
| [wlcrs/huawei-solar-lib](https://github.com/wlcrs/huawei-solar-lib) | **AGPL-3.0** | 2c5162f, 2026-11-24 | Contraste |
| [wlcrs/huawei_solar](https://github.com/wlcrs/huawei_solar) y wiki | **AGPL-3.0** | 29dc9c8, 2026-12-21 | Conexión |
| Solis RS485_MODBUS Ver18 | © Ginlong | Ver18 | Registros |
| [Pho3niX90/solis_modbus](https://github.com/Pho3niX90/solis_modbus) | MIT | 053dccf, 2026-12-24 | Contraste |
| [hn/ginlong-solis](https://github.com/hn/ginlong-solis) | Sin licencia en el repo; el YAML dice **GPL-3.0** | dc86e5c, 2026-11-01 | Contraste |
| Manuales y mapas Fronius | © Fronius | mapas 1.1.7 | Registros |
| [sunspec/models](https://github.com/sunspec/models) | Apache-2.0 | 90b4a33, 2026-08-20 | Modelos SunSpec |
| [celsworth/lxp-bridge](https://github.com/celsworth/lxp-bridge) | MIT | 2025-03-20 | Vía TCP |
| [davidrapan/ha-solarman](https://github.com/davidrapan/ha-solarman) | MIT | 2026-12-21 | Vía TCP |
| Fichas y certificados ION, manual Luxpower, lista CEC | Del fabricante o públicos | 2025–2026 | Comparación |

## Confirmado por varias fuentes / Solo una fuente / Sin confirmar

### Confirmado por varias fuentes

- Ion y LXP-LB-US 12K tienen las mismas especificaciones.
- Huawei: registros de identificación, FV, red, potencia, estado, alarmas, energía, batería y medidor; 9600, ID 1, función 03.
- Solis: desfase de 1; FV, potencia, energía, temperatura, frecuencia, tensión monofásica; 9600; pines del COM.
- Fronius: necesidad del Datamanager 2.0, mapa SunSpec, 9600, función 03.

### Solo una fuente

- Ion: puertos y pines (manual Luxpower).
- Huawei: el SDongle anula el 485A1/B1; pines del M3 (resumen del buscador).
- Solis: medidor, potencia reactiva y aparente, tipo de máquina en 35000, pausa de 300 ms.
- Fronius: energía de hoy y del sitio, códigos y eventos del Primo (todo de Fronius).
- Vías TCP de los dongles Solis (informes de la comunidad).

### Sin confirmar

- Que el ION use el protocolo Luxpower (inferido).
- Huawei: ID de modelo y registros del LC0; signo de la corriente de batería.
- Solis: conector y pines del equipo concreto; corriente monofásica en 3038; signo del CT; sentido de los totales del medidor; códigos de modelo.
- Fronius: comportamiento de noche.
- **Todo, en equipo real.**
