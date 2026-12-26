# WeCo XTS-8K: lo visto en el equipo real

Todo lo comprobado en un inversor de verdad, por fecha. Lo que dicen los documentos y los equipos gemelos está en [weco-xts.md](weco-xts.md). Aquí no van series, nombres, direcciones ni la clave de ninguna red: el equipo se llama `BLE000000`.

Certeza: **visto** (en el equipo) · **probable** (encaja, sin comprobar) · **supuesto** (deducción nuestra).

## El equipo

| Qué | Valor | |
|---|---|---|
| Modelo | XTS-8K, híbrido de fase partida 120/240 V | visto, etiqueta |
| Versiones | MDSP 101400.02.050400 · SDSP 101401.01.050200 · CSB 101404.02.050402 · DataLogger V7.2.0.5 | visto, app Noor |
| Módulo Wi-Fi | «Sticklogger-Wifi» `WIFI-K-485-LAN`, ESP32-S3 | visto |
| Paneles | 15 kW, 600 V máx., MPPT 70-540 V, 30/22/22 A, Isc 40/30/30 A | visto, etiqueta |
| Salida | 8 kW, 8,8 kVA, 33,3 A, máx. 36,6 A | visto, etiqueta |
| Entrada de red | máx. 52,5 A | visto, etiqueta |
| Batería | 40-60 V, carga 210 A, descarga 180 A | visto, etiqueta |
| Espera antes de abrir | 5 min en la etiqueta, 15 en el manual: vale 15 | visto |
| La casa | Pasa por el inversor y tiene bypass a la calle | dicho por el dueño |

## Por dónde se puede hablar con él

| Vía | Resultado | |
|---|---|---|
| Red de la casa | El módulo Wi-Fi rechaza 502, 80, 443, 6607, 8000, 8080 y 8899 | visto: cerrada |
| **Bluetooth del inversor** | Se anuncia siempre, también con el Wi-Fi conectado. Conecta sin emparejar | **visto** |
| Bluetooth del módulo Wi-Fi | Se anuncia aparte, como `WN` y su serie, servicio `00FF`. Es para darle el Wi-Fi: no se usa | visto |
| Borne RS485 interno | Hay que abrir: [cable-weco-xts.md](../cable-weco-xts.md) | sin probar |

## Bluetooth del inversor

Nombre: `BLE` y las 6 últimas de la serie del inversor. Dirección de tipo *random*. No anuncia sus servicios: hay que conectar para verlos. MTU 512.

| Servicio | Característica | Permite | Para qué |
|---|---|---|---|
| `FF10` | `FF11` | leer, escribir | Preguntar, con tramas Modbus: probable |
| `FF10` | `FF12` | leer, avisar | La respuesta: probable |
| `02F00000-…-FE00` | `FF00` a `FF05` | varios | Actualizar el firmware: supuesto. **No se toca nunca** |

- A un metro, −61 dBm; en el teléfono del dueño, −74 cerca y −86 a unos 5 m. Desde otra parte de la casa no se ve.
- Conectar tarda 3 o 4 s y los servicios salen a los 5. Si se para el escáner antes de tener su señal, la conexión no llega a completarse.

### Qué hay publicado

**Nada oficial.** Ni WeCo ni Senergy publican cómo hablar con el inversor por Bluetooth. Lo mejor es de un usuario que lo lee en un Duracell Dura-i5, gemelo de Senergy ([mensajes 4 y 17](https://community.home-assistant.io/t/duracell-home-battery/945885)). No publicó tramas ni el código.

| Lo que cuenta | En el XTS |
|---|---|
| Se anuncia como `BLE` y 6 caracteres | igual: visto |
| Servicio `FF10`, pregunta en `FF11`, respuesta en `FF12` | igual: visto |
| Tramas Modbus con su CRC; funciones 03 y 04. La respuesta llega a trozos y hay que juntarla | por probar |
| Espera 2,5 s después de conectar, 0,5 s entre preguntas y hasta 3 s por respuesta | se usará igual |
| Pidió 57 registros seguidos sin problema | por probar, empezando por pocos |
| 0x131A, voltaje de la calle ÷10 · 0x1338, frecuencia ÷100 | primera pregunta |
| 0x2008, corriente de batería ÷100 · 0x2010, su temperatura ÷10 · 0x2016, su salud en % · 0x139B, potencia de la calle | por probar |

WeCo tuvo una app para esto, Noor BT, que veía el sistema y cambiaba el modo de trabajo por Bluetooth. **Hoy no está en las tiendas** (lo comprobó el dueño en Android y iPhone el 26-dic-2026); queda una [ficha suelta](https://apps.apple.com/tw/app/noor-bt/id6471074791?l=en-GB) en la tienda de Apple de Taiwán. No hace falta para leer. Lo que importa es que **por esta vía también se puede escribir**: por eso el bloqueo es obligatorio. En otras marcas (Renogy) hay que «despertar» el Bluetooth antes de preguntar; si el XTS no contesta, puede ser eso.

El servicio `02F00000-…-FE00` no sale en ningún sitio público que hayamos encontrado.

## Bitácora

**26-dic-2026**
- 1:09 pm. Puertos del módulo Wi-Fi: todos cerrados.
- 1:27 pm. El dueño escanea con su teléfono y aparece el Bluetooth del inversor.
- 1:31 pm. Con su permiso, primera conexión: se listan los servicios y se desconecta. No se escribió nada.
- 1:33 pm. El dueño autoriza leer los datos por esa vía.
