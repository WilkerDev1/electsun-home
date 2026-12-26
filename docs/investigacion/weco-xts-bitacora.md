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
| **Bluetooth del inversor** | Se anuncia siempre, también con el Wi-Fi conectado. Conecta sin emparejar y **contesta Modbus**: ID 1, función 03 | **visto** |
| Bluetooth del módulo Wi-Fi | Se anuncia aparte, como `WN` y su serie, servicio `00FF`. Es para darle el Wi-Fi: no se usa | visto |
| Borne RS485 interno | Hay que abrir: [cable-weco-xts.md](../cable-weco-xts.md) | sin probar |

## Bluetooth del inversor

Nombre: `BLE` y las 6 últimas de la serie del inversor. Dirección de tipo *random*. No anuncia sus servicios: hay que conectar para verlos. MTU 512.

| Servicio | Característica | Permite | Para qué |
|---|---|---|---|
| `FF10` | `FF11` | leer, escribir | Preguntar, con tramas Modbus RTU: **visto** |
| `FF10` | `FF12` | leer, avisar | La respuesta: **visto** |
| `02F00000-…-FE00` | `FF00` a `FF05` | varios | Actualizar el firmware: supuesto. **No se toca nunca** |

- A un metro, −61 dBm; en el teléfono del dueño, −74 cerca y −86 a unos 5 m. Desde otra parte de la casa no se ve.
- Conectar tarda 3 o 4 s y los servicios salen a los 5. Si se para el escáner antes de tener su señal, la conexión no llega a completarse.

### Primera lectura, 26-dic-2026, 1:42 pm

Pregunta y respuesta de la primera, la tensión de la calle:

```
→ 01 03 13 1a 00 01 a1 49
← 01 03 02 05 0a 3b 13        0x050A = 1290 → 129,0 V
```

Diez lecturas con 1 s de pausa, todas contestadas a la primera. Ninguna hizo falta repetirla. Hasta 14 registros por pregunta.

| Registro | Crudo | Valor | ¿Cuadra? |
|---|---|---|---|
| 0x1A00, modelo | texto | XTS-8K | con la etiqueta |
| 0x1A10, serie | texto | tapada | con la etiqueta |
| 0x1A18, protocolo | 0x0419 | V4.19 | |
| 0x1010, 0x1011 y 0x1012, string 1 | 2376 · 484 · 11520 | 237,6 V · 4,84 A · 1.152 W | V × A = 1.150 W |
| 0x1014, 0x1015 y 0x1016, string 2 | 2548 · 384 · 9790 | 254,8 V · 3,84 A · 979 W | V × A = 978 W |
| 0x1018, string 3 | 0 | sin nada conectado | |
| 0x101C, temperatura | 58 | 58 °C | |
| 0x101D, estado | 3 | en red | |
| 0x1027, producido hoy | 11965 | 11,965 kWh | con Noor, que quita los decimales |
| 0x1300 y 0x1302, calle por fase | −9570 · −8670 | −957 W · −867 W | |
| 0x1306, comprado en total | 212248 | 2.122,48 kWh | falta Noor |
| 0x1308, vendido en total | 183665 | 1.836,65 kWh | falta Noor |
| 0x130A, casa | 0 | 0 W | ver abajo |
| 0x131A y 0x1338, calle | 1290 · 5995 | 129,0 V · 59,95 Hz | |
| 0x1353 y 0x1359, respaldo por fase | 1480 · 1600 | 148 W · 160 W | |
| 0x2000, batería | 98 | 98 % | con Noor |
| 0x2006, batería | 532 | 53,2 V | falta Noor |
| 0x2007 y 0x2009, batería | 0 · 0 | 0 A · 0 W: llena y en reposo | |

**La cuenta cierra:** los paneles dan 2.131 W; la calle recibe 1.824 y el respaldo gasta 308, que suman 2.132.

Lo que enseña:

- **La casa cuelga de la salida BACKUP.** Su consumo es la suma de 0x1353 y 0x1359; 0x130A da cero. Quien enseñe 0x130A como «la casa» dirá 0 W. Visto en este equipo; en otros depende de cómo se conecte.
- **El signo de la calle:** negativo es vender. Lo confirma la cuenta de arriba.
- **La tensión de red es de fase a neutro** (129 V), no los 240 V entre fases.
- Hay **dos** strings conectados, no uno.
- **Registros nuevos, deducidos:** 0x1355 = 5997, la frecuencia del respaldo (59,97 Hz); 0x1356 = 1278 y 0x1358 = 125, la segunda fase del respaldo: 127,8 V × 1,25 A = 160 W, justo su potencia. La primera fase estaría en 0x1350 a 0x1354: probable.
- 0x2002 = 192: no se sabe qué es.
- 0x1307 es la mitad baja del total comprado, no el bus de continua que decía el usuario del Dura-i5.

### Lectura completa, 26-dic-2026, 1:46 pm

Catorce preguntas, catorce respuestas, hasta 34 registros en cada una. El sol había subido.

| | Valor | ¿Cuadra? |
|---|---|---|
| Paneles | 2.507 + 2.731 W | la suma del equipo da 5.257 W, leída segundos antes |
| Calle | −4.761 W, vendiendo | |
| Respaldo (la casa) | 147 + 334 W | calle + respaldo = 5.242 W; paneles, 5.241 |
| Producido hoy | 12,234 kWh | 0,27 más que a la 1:42: lo que tocaba con ese sol |
| Vendido en total | 1.836,90 kWh | 0,25 más que a la 1:42 |
| Comprado hoy · vendido hoy | 11,07 · 8,34 kWh | con Noor |
| Cargado hoy en la batería | 0,97 kWh | con Noor |
| Producido en total | 2.788 kWh | falta Noor |
| Batería en total: cargado · usado | 150,14 · 42,12 kWh | falta Noor |
| Modo de trabajo, 0x2100 = 3 | prioridad a la batería | con Noor, a las 2:09 pm |
| Versiones | `050400`, 10140-02 · `050200`, 10141-01 | **iguales a las de Noor** |

Registros que se aclaran:

| Registro | Qué es | Por qué |
|---|---|---|
| 0x1350, 0x1351-52, 0x1353-54 | Respaldo, fase 1: tensión ÷10, corriente ÷100, potencia ÷10 | 130,3 V × 1,12 A = 146 W; marca 147 |
| 0x1356, 0x1357-58, 0x1359-5A | Respaldo, fase 2 | 129,3 V × 2,58 A = 334 W; marca 334 |
| 0x131A y 0x131B | Tensión de la calle en cada fase | 130,6 y 129,9 V |
| 0x1A34 a 0x1A37 | Límites de paneles: 70 a 580 V, y 70 a 540 V para el MPPT | el segundo, igual que la etiqueta |
| 0x1A3D | Paneles, máximo: 15.000 W | igual que la etiqueta. **La ficha dice 16: manda la etiqueta** |
| 0x1A3E a 0x1A40 | Corriente máxima por entrada: 30, 22 y 22 A | igual que la etiqueta |
| 0x1A44 a 0x1A48 | 120 V, 60 Hz, 8.000 W, 8.800 VA, 2 fases | igual que la etiqueta |
| 0x2016 | Salud de la batería: 100 % | probable |
| 0x200F-0x2010 | Usado hoy de la batería: 0 | como temperatura serían 0 °C, imposible aquí |

**La cifra de la calle parece calculada, no medida** (probable). Paneles menos respaldo da la calle con 1 W de diferencia en las dos lecturas, como si el inversor no perdiera nada. Lo que entrega a la calle según 0x1037, 4.661 W, más los 481 de la casa, es un 98 % de lo que daban los paneles: eso sí es normal. Vendiendo 4,7 kW, 0x1300 + 0x1302 diría unos 100 W de más. Se comprueba con el contador de la calle.

El signo de la calle tiene mejor prueba que esa suma: entre las dos lecturas el total vendido subió 0,25 kWh y el comprado no se movió.

Lo que gastó la casa hoy, por balance: producido + comprado − vendido − cargado = **unos 14,0 kWh**, con las pérdidas dentro. Es un cálculo, no una lectura.

Ceros que engañan: 0x130A (casa ahora) y 0x1336 (casa hoy) dan **0 con la casa encendida**, porque su consumo sale por el respaldo. El total de casa, 0x1310 = 1.280,81 kWh, no cuadra con la cuenta de los demás totales (unos 2.965): sin explicar.

Sin saber: 0x2002 = 192, igual en las dos lecturas. 0x139B = 24970, que ÷10 se parece a lo vendido por la fase 1.

### Comparación con Noor, 26-dic-2026, 1:55 y 1:56 pm

Capturas del dueño junto a la lectura de la 1:55:11. Noor redondea a una décima.

| | Leído | Noor | |
|---|---|---|---|
| Comprado hoy, 0x1332 | 11,07 kWh | 11,1 | **igual** |
| Vendido hoy, 0x1334 | 8,96 kWh | 9 | **igual** |
| Cargado hoy en la batería, 0x200B | 0,97 kWh | 1 | **igual** |
| Usado hoy de la batería, 0x200F | 0 | 0 | igual, pero solo se ha visto el cero |
| Batería, 0x2000 | 98 % | 98 % | **igual** |
| Salud de la batería, 0x2016 | 100 % | 100 % | **igual** |
| Potencia de la batería, 0x2009 | 0 W | 0 kW | igual, pero solo se ha visto el cero: **falta el signo** |
| La casa, 0x1353 + 0x1359 | 434 W | 0,43 kW | **igual** |
| Corriente de la casa, 0x1351 y 0x1357 | 1,00 y 2,36 A | 1,0 y 2,3 A | **igual** |
| Producido hoy, 0x1027 | 12,929 kWh | 12 | ver abajo |
| Paneles, 0x1048 | 2.822 a 3.365 W | 4,50 kW | un minuto después y con nubes: no se compara |

- **Lo producido hoy: Noor quita los decimales.** Parece restar el total de los paneles, 0x1021, que solo cuenta kWh enteros: marcaba 2.788, y pasó a 2.789 cuando lo de hoy llegó a 13. El registro 0x1027 es más fino. Probable.
- **Por eso su consumo de hoy también queda corto.** Noor lo saca por balance: 12 + 11,1 − 9 − 1 = 13,1 kWh. Con 0x1027 salen **14,07**. Confirma que el equipo no da ese dato y que hay que calcularlo.
- **La calle también es una resta en Noor:** en los tres puntos de su gráfica, paneles menos casa da la calle (2,49 − 0,47 = 2,02 y marca 2,03).
- «Inverter Power» de Noor es lo que sale hacia la calle, 0x1037, no lo que convierte el inversor: con 4,50 kW de paneles y 0,43 de casa marca 3,91. Probable.
- **El reloj de Noor va una hora atrás:** a la 1:55 pm su gráfica acaba en las 12:55, y la subida de la 1:46 sale antes de la 1. Al comparar curvas hay que sumarle una hora.
- La descarga de «Energy» trae una sola fila con los totales del día, y salió casi vacía (0,3 kWh): no sirve. La que haría falta es la de «Power».
- El dibujo de reparto de Noor dice «a la calle: 0» mientras otra tarjeta dice 9 kWh. El reparto es de la app, no del equipo: no copiarlo.

### Tercera y cuarta lectura, 26-dic-2026, 1:55 y 2:00 pm

| | 1:55 pm | 2:00 pm |
|---|---|---|
| Paneles | 3.365 W | 1.909 W |
| Calle | −2.228 W | −420 W |
| La casa | 434 W | 1.569 W |
| Producido hoy | 12,929 kWh | 13,246 kWh |
| Vendido hoy | 8,96 kWh | 9,23 kWh |

A la 1:55 las potencias no suman: los paneles cayeron 540 W en 3 s, dentro de la misma lectura. **Los bloques no son del mismo instante**, así que con nubes una lectura suelta puede no cuadrar. No es una avería ni un fallo del mapa.

A las 2:00 la casa encendió algo grande y el respaldo lo marcó en las dos fases: 744 y 825 W. 0x130A siguió en 0.

0x139B dio 891 W con la fase 1 vendiendo 1.242: probable que sea lo vendido por esa fase, leído en otro instante.

### Más de Noor, 26-dic-2026, 2:09 pm

- **0x2100 = 3 es «Battery Priority».** Según el manual, la batería se carga con los paneles y la calle, y solo se usa cuando no hay otra fuente. Encaja: en seis días salieron de ella 0,6 kWh. No es el modo «reserva» que decía el mapa de los gemelos.
- **La hoja semanal confirma las dos restas.** Seis días: los paneles, siempre en kWh enteros y lo demás con décimas; y el consumo sale exacto como paneles + comprado − vendido − cargado + usado.
- A las 2:10 el inversor llevaba 13,757 kWh y Noor decía 13.
- La calle vuelve a ser paneles menos casa: 5,27 − 1,35 = 3,92 kW.
- La luz del frente es el logo: azul fijo en espera o bypass, verde con la calle, verde lento sin ella, rojo parpadeando con aviso y rojo fijo con falla (manual).

### Comprando, 26-dic-2026, 2:18 pm

Primera vez que se ve la calle en positivo: paneles 1.291 W, casa 1.844 W y calle **+553 W**. Confirma el signo por el otro lado: positivo es comprar. Con sol estable, la calle vuelve a ser la resta exacta.

### Los paneles y el Link seguido, 26-dic-2026, 2:40 pm

- **Son 12 paneles en dos entradas**, por sus etiquetas: 6 de 550 W (JA Solar JAM72S30-550/MR) y 6 de 595 W (Canadian Solar CS6W-595T). 6,87 kWp. PV3 da 0 porque está libre.
- PV1 a 235,1 V y PV2 a 255,3 V con el mismo sol. Los de 595 W trabajan a más tensión (43,7 V contra 41,96 V cada uno), así que **PV2 es probablemente la de 595 W**. Falta mirarlo en el cable.
- 0x1037 sale negativo mientras se compra: −356 W con +553 W en la calle, y −1.293 W con +1.097 W.
- Lo producido hoy (0x1027) no sube de forma continua: se pone al día cada 5 minutos.
- Seguido, sin soltar la conexión: 47 preguntas y 47 respuestas, unos 90 ms cada una y 1,7 s por vuelta, con −95 dBm. Conectar tarda entre 8,5 y 9,4 s. Mientras está conectado, nadie más puede entrar por Bluetooth.

### Los datos internos de la batería, 26-dic-2026, 3:21 pm

Lectura completa, 19 bloques de 19, con la batería en reposo al 98 % y sol fuerte (4.207 W, vendiendo 3.860 W). Primera vez que se leen estos registros:

| Registro | Valor | Qué es | Con qué cuadra |
|---|---|---|---|
| 0x2017 y 0x2019 | 3330 y 3329 | celda más alta y más baja, en mV | 16 × 3,330 = 53,28 V; la batería marca 53,1 V |
| 0x201B, 0x201C, 0x201E | 27 | temperaturas, en °C | falta saber cuál es cuál |
| 0x2030 | 584 | tope de carga, 58,4 V | 16 celdas a 3,65 V. La ficha de la batería dice 56,8 V como máximo: sin aclarar |
| 0x2031 | 475 | corte de descarga, 47,5 V | la ficha admite desde 46,5 V |
| 0x2035 | 20000 | ¿corriente máxima, 200 A? | supuesto |
| 0x1360, 32 bits | 1584 | **lo que gastó la casa hoy, 15,84 kWh** | la cuenta da 15,87: 15,806 + 11,37 − 10,34 − 0,97 |
| 0x1362, 32 bits | 226487 | lo mismo en total, 2.264,87 kWh | no cuadra con la cuenta, 2.966,9. Quizá solo lo que salió por BACKUP |
| 0x1023, 32 bits | 2679 | horas en marcha, unos 112 días | |
| 0x104C | 876 | milésimas de lo producido en total: 2.791,876 kWh | a las 2:40 pm eran 2.790, y desde entonces subió 1,248 |
| 0x139B | 17010 | ¿una fase, 1.701,0 W? | supuesto |
| 0x202D y 0x202E | 0xAAAA y 0x02AA | 13 parejas de bits iguales | ¿estados del BMS? |

Con esto, el inversor sí cuenta el consumo de la casa: ya no hace falta deducirlo.

### Dos recorridos por zonas, 26-dic-2026, 3:35 y 4:02 pm

En vez de los registros conocidos, zonas enteras, también lo que no tiene nombre. Las dos con la batería parada al 98 %, sol y vendiendo.

| | 3:35 pm | 4:02 pm |
|---|---|---|
| Registros que contestan | 658 | 1.009, en 108 preguntas |
| Producido · vendido hoy | 16,493 · 10,96 kWh | 17,652 · 12,02 kWh |
| Autoconsumo de hoy, 0x1368 | 5,51 kWh; la resta da 5,53 | 5,62 kWh; la resta da 5,63 |
| Autoconsumo, 0x2160 | 33 %; la cuenta, 33,4 | 31 %; la cuenta, 31,8: quita los decimales |
| Autosuficiencia, 0x2161 | 28 %; la cuenta, 28,5 | 29 %; la cuenta, 29,0 |
| Factor de potencia, 0x103D | 0,999; la cuenta, 0,9987 | 0,999; la cuenta, 0,9979 |
| Batería, medida fina, 0x209C a 0x20A0 | 53,2 V × −0,30 A = −16,0 W; marca −15,9 | 53,2 V × −0,60 A = −31,9 W; marca −31,9 |

Lo que se aclara:

- **Igual que la ficha o la etiqueta:** batería de 314 Ah (0x2036); carga máxima 10.000 W y 210 A, descarga 8.000 W y 180 A (0x2118, 0x2121, 0x211A, 0x2120); paneles hasta 600 V (0x1A30), MPPT de 70 a 540 V, 30/22/22 A y 60 Hz.
- **De siempre, autoconsumo 34 % y autosuficiencia 40 %** (0x2166 y 0x2167). Las de mes (0x2162 y 0x2163) dan 35 y 62 %, y las de año, 34 y 40 %: sin comprobar, ni siquiera que sean mes y año.
- **Repetidos:** 0x1323 y 0x1324 son las tensiones de la calle; 0x1339, su frecuencia; 0x100A, la del inversor. 0x100F es la línea 3, que aquí no existe: no se enseña.
- **Bajan, así que no son contadores:** 0x1364, de 25,40 a 25,20, y 0x1380, de 15,26 a 14,76.
- **Protecciones de la red, 0x5000 a 0x511F:** leídas por primera vez. Norma 18, IEEE 1547. Los valores, en [weco-xts.md](weco-xts.md).
- **No se interpretan** 0x5117 y 0x5118 (los dos a 0) ni 0x5002 y 0x5003 (7000 y 4000): lo que dirían según los documentos no encaja con la ficha. Falta un técnico.
- **0x214A = 90:** según el dueño, lo que puede descargarse la batería cuando se va la luz, o sea que queda un 10 %. Probable; falta verlo en Noor o en un apagón. 0x211B = 20 es otro límite, sin aclarar.
- **No contestan:** 0x1AA0 a 0x1AFF y 0x50A0 a 0x50FF.

### Qué hay publicado

**Nada oficial.** Ni WeCo ni Senergy publican cómo hablar con el inversor por Bluetooth. Lo mejor es de un usuario que lo lee en un Duracell Dura-i5, gemelo de Senergy ([mensajes 4 y 17](https://community.home-assistant.io/t/duracell-home-battery/945885)). No publicó tramas ni el código.

| Lo que cuenta | En el XTS |
|---|---|
| Se anuncia como `BLE` y 6 caracteres | igual: visto |
| Servicio `FF10`, pregunta en `FF11`, respuesta en `FF12` | igual: visto |
| Tramas Modbus con su CRC; funciones 03 y 04. La respuesta llega a trozos y hay que juntarla | la 03, visto; la 04 no se ha usado |
| Espera 2,5 s después de conectar, 0,5 s entre preguntas y hasta 3 s por respuesta | se usará igual |
| Pidió 57 registros seguidos sin problema | visto hasta 34 |
| 0x131A, voltaje de la calle ÷10 · 0x1338, frecuencia ÷100 | visto |
| 0x2008, corriente de batería ÷100 · 0x2010, su temperatura ÷10 · 0x2016, su salud en % · 0x139B, potencia de la calle | 0x2010 no es la temperatura; 0x2016, probable; 0x139B, sin aclarar |

WeCo tuvo una app para esto, Noor BT, que veía el sistema y cambiaba el modo de trabajo por Bluetooth. **Hoy no está en las tiendas** (lo comprobó el dueño en Android y iPhone el 26-dic-2026); queda una [ficha suelta](https://apps.apple.com/tw/app/noor-bt/id6471074791?l=en-GB) en la tienda de Apple de Taiwán. No hace falta para leer. Lo que importa es que **por esta vía también se puede escribir**: por eso el bloqueo es obligatorio. En otras marcas (Renogy) hay que «despertar» el Bluetooth antes de preguntar; si el XTS no contesta, puede ser eso.

El servicio `02F00000-…-FE00` no sale en ningún sitio público que hayamos encontrado.

## Bitácora

**26-dic-2026**
- 1:09 pm. Puertos del módulo Wi-Fi: todos cerrados.
- 1:27 pm. El dueño escanea con su teléfono y aparece el Bluetooth del inversor.
- 1:31 pm. Con su permiso, primera conexión: se listan los servicios y se desconecta. No se escribió nada.
- 1:33 pm. El dueño autoriza leer los datos por esa vía.
- 1:42 pm. **Primera lectura real:** diez preguntas, diez respuestas, 30 s conectado. Antes se revisó el bloqueo de escritura y se repitieron sus pruebas. Los datos en crudo, fuera de git.
- 1:46 pm. Lectura completa: 14 de 14. Las versiones coinciden con las de Noor.
- 1:55 pm. Tercera lectura completa, a la vez que el dueño captura Noor: energía, batería y consumo coinciden.
- 2:00 pm. Cuarta lectura completa.
- 2:05 pm. **El Link lo lee en vivo** por Bluetooth, una vuelta por minuto, y se ve en la consola como «Real». Está conectado unos 27 s de cada 60, con la máquina muy cargada.
- 2:18 pm. Primera lectura comprando de la calle: +553 W.
- 2:40 pm. **El Link pasa a seguido:** una conexión y una lectura cada 5 s.
- 3:21 pm. **Lectura completa, 19 de 19**, con la batería en reposo: celdas, temperaturas y límites de la batería, y el consumo de la casa contado por el inversor.
- 3:35 pm. **Primer recorrido por zonas:** 658 registros, con los ajustes. Solo lectura.
- 4:02 pm. **Segundo recorrido:** 1.009 registros, con las protecciones de la red y los límites del equipo.
