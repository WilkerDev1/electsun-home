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
| 0x209C, 0x209D, 0x209F: sin aclarar | 532, −30, −159 | 532, −60, −319 |

Lo que se aclara:

- **Igual que la ficha o la etiqueta:** batería de 314 Ah (0x2036); carga máxima 10.000 W y 210 A, descarga 8.000 W y 180 A (0x2118, 0x2121, 0x211A, 0x2120); paneles hasta 600 V (0x1A30), MPPT de 70 a 540 V, 30/22/22 A y 60 Hz.
- **De siempre, autoconsumo 34 % y autosuficiencia 40 %** (0x2166 y 0x2167). Las de mes (0x2162 y 0x2163) dan 35 y 62 %, y las de año, 34 y 40 %: sin comprobar, ni siquiera que sean mes y año.
- **Repetidos:** 0x1323 y 0x1324 son las tensiones de la calle; 0x1339, su frecuencia; 0x100A, la del inversor. 0x100F es la línea 3, que aquí no existe: no se enseña.
- **Bajan, así que no son contadores:** 0x1364, de 25,40 a 25,20, y 0x1380, de 15,26 a 14,76.
- **Protecciones de la red, 0x5000 a 0x511F:** leídas por primera vez. Norma 18, IEEE 1547. Los valores, en [weco-xts.md](weco-xts.md).
- **No se interpretan** 0x5117 y 0x5118 (los dos a 0) ni 0x5002 y 0x5003 (7000 y 4000): lo que dirían según los documentos no encaja con la ficha. Falta un técnico.
- **0x214A = 90:** según el dueño, lo que puede descargarse la batería cuando se va la luz, o sea que queda un 10 %. Probable; falta verlo en Noor o en un apagón. 0x211B = 20 es otro límite, sin aclarar.
- **No contestan:** 0x1AA0 a 0x1AFF y 0x50A0 a 0x50FF.

### La batería cargando, 26-dic-2026, 4:52 pm

Primera vez que se la ve trabajar. 1.009 registros en 40 preguntas, con poco sol y vendiendo poco.

| | En reposo, 4:02 pm | Cargando, 4:52 pm |
|---|---|---|
| Batería, 0x2007 y 0x2009 | 0 A · 0 W | **−2,25 A · −120 W**; 53,1 V × 2,25 A = 119,5 |
| Paneles 1 y 2 | 1.301 + 1.279 W | 297 + 346 W |
| A la calle, 0x1037 | 2.206 W | 217 W |
| BACKUP | 252 W | 243 W |
| Lo que falta | 122 W, pérdidas | 183 W: 120 de carga y 63 de pérdidas |

- **Negativo es cargar.** Con el signo al revés se perderían 303 W con el inversor casi parado. Descargando se vio a las 5:17 pm.
- La cuenta con 0x1300 y 0x1302 deja solo 88 W para la batería, menos de los 120. Esos dos parecen calculados: añadiendo el resto de PV3 (36 W) salen 124.
- **0x209C a 0x20A0 no se movió**: 532, −60 y −319, igual que en reposo. No es la batería en vivo.
- Tampoco cambiaron los permisos y alarmas (0x2002, 0x202D, 0x202E, 0x2046 a 0x204B), las tres temperaturas ni el límite de carga 0x2033, que sigue en 0 mientras carga.
- «Cargado hoy» (0x200B) seguía en 0,97 kWh; a las 5:17 pm había subido a 0,99, que confirma la carga por otro camino.
- Autoconsumo de hoy (0x1368): 5,82 kWh; la resta da 5,84.
- 0x134F bajó de 4274 a 4075 con el sol. Es la mitad baja de los VA de la casa: ver las 10:11 pm.

### Se suelta de la calle con luz, 26-dic-2026, 5:16 pm

Entre las 5:16:41 y las 5:16:46 pm pasó de «en red» a «respaldo» (0x101D, de 3 a 4) y encendió **A6, «Red anormal»** (0x101F = 0x2000, bit 13). La calle seguía ahí.

| | 5:16:41 pm | 5:17:26 pm |
|---|---|---|
| Calle, 0x131A y 0x131B | 129,5 · 128,9 V | 129,8 · 129,5 V, 60,04 Hz |
| Salida BACKUP, 0x1350 y 0x1356 | 129,1 V en L1: sigue a la calle | **120,3 · 120,1 V**: la hace el inversor |
| Batería, 0x2007 y 0x2009 | 0 | **+2,65 A · +141 W** |
| Paneles | 218 W | 82 W |
| La casa | 222 W | 219 W; paneles + batería, 223 |

**Positivo es descargar.** **Volvió solo a las 5:27:30**, casi 11 minutos después, con la calle en 129,7 y 129,1 V y 60 Hz. En todo ese rato no se midió nada raro en ella. Desde las 5:25:08 la batería ya no daba nada: la casa había bajado a unos 125 W y le bastaba el sol.

**¿Por qué? No se sabe.** Lo que hay:

| Idea | A favor | En contra |
|---|---|---|
| Algo de la calle que el inversor no aceptó | Él mismo lo dice: A6 | No dice qué. En lo leído, cada 5 s, tensión y frecuencia eran normales |
| Tensión alta | A las 5:13:21 subió a 131,8 V y la reactiva pasó de 125 a 505 var unos 15 s | Al soltarse había 129,5 V. El límite leído es 140,4 V. A0 y A7, que son las de tensión alta, apagadas |
| El modo: con poco sol, primero la batería | Pasó al atardecer, con los paneles justos para la casa | A las 7:00 pm, sin sol, la casa iba con la calle y la batería quieta. El manual dice que en «Battery Priority» la casa va con la calle si falta sol. Noor da 0,6 kWh sacados de la batería en seis días, con 13 a 20 comprados cada día entero: de noche no trabaja. Y un modo no encendería A6 |
| La protección antiisla, engañada | Casi nada entraba ni salía por la calle, que es cuando más se confunde | Nadie lo dice: supuesto |

El 22 y el 23 de diciembre Noor da 0,5 y 0,1 kWh sacados de la batería, y 0 los demás días. Pudieron ser apagones o esto mismo.

- Tres segundos de tensión rara entre dos lecturas no se verían.

### De noche con la calle, 26-dic-2026, 7:00 pm

857 registros. Sin sol, la batería quieta al 98 % y sin avisos. Con esta hay tres estados para comparar:

| | Cargando, 4:52 pm | Suelto, 5:17 pm | De noche, 7:00 pm |
|---|---|---|---|
| Estado y avisos, 0x101D y 0x101F | 3 · 0 | 4 · A6 | 3 · 0 |
| Paneles | 643 W | 82 W | 0 |
| Batería, 0x2009 | −120 W | +141 W | 0 |
| La casa, 0x1353 + 0x1359 | 243 W | 219 W | 127 + 343 = 470 W |
| La calle, 0x1300 + 0x1302 | −312 W | 0 | 105 + 360 = **+465 W** |
| Lo que entra por la calle, 0x1037 | −217 (entrega) | 83 W | 439 W |
| 0x139A + 0x139C | 308 | 4 | −469 |
| Paneles + batería − casa | 310, con 0x1048 | 1 | −470 |
| De los paneles a la casa, 0x1364 | 243,0 W | 86,0 W | 0 |
| BACKUP frente a la calle, L1 | 128,4 · 128,6 V | 120,3 · 129,8 V | 128,6 · 128,9 V |

- **0x1364 es lo que va de los paneles a la casa.** Con sol de sobra da lo que gasta la casa: 254, 252 y 243 W, con la casa en 253, 252 y 243. Con poco, lo que dan los paneles; de noche, 0.
- **0x1366 y 0x1368 suben a la par**, sin saber aún qué cuentan. Lo de hoy va siempre a 0,01-0,03 kWh de producido menos vendido. O es todo lo que no se vendió, con lo de la batería, o solo lo que fue directo a la casa. Los 0,97 kWh cargados antes de la primera lectura no lo aclaran: no se sabe si vinieron del sol o de la calle. Entre lecturas: 0,10 y 0,11 · 0,21 y 0,20 · 0,10 y 0,10 · 0,10 y 0,11 kWh. Entre las 5:17 y las 7:00 pm la casa gastó 0,54 y ellos solo subieron lo que dio el sol. El total, 1.262,04 kWh, no cuadra con producido menos vendido, 953,58.
- **0x1025 es lo producido hoy en kWh enteros.** Eran los «16, 17, 18, 19» de 0x1026. Es lo que enseña Noor.
- **0x139A y 0x139C son una resta, no un medidor** (probable): paneles más batería menos casa. Corregido a las 10:11 pm: son la calle, repetida.
- **Los totales avanzan lo que deben.** De 3:35 a 7:00 pm: producido 2,655 y 2,655 kWh hoy; comprado 0,43 y 0,42; vendido 2,12 y 2,13; BACKUP 0,96 y 0,95.
- La batería descargó 0,01 kWh en total y hoy (0x200F y 0x2011): lo de las 5:16 pm.
- La casa por balance desde las 5:17: 0,109 de paneles + 0,42 comprado + 0,01 de batería = 0,54 kWh. 0x1360 subió 0,54.

### Con los aires encendidos, 10:11 pm

Recorrido de noche, comprando. Con él son seis, y salen los VA de la casa.

| Hora | 0x134E | 0x1380 + 0x1382 | L1: W · VA · var | L2: W · VA · var |
|---|---|---|---|---|
| 3:35 pm | 428,7 | 428,6 | 120 · 152,6 · 94 | 133 · 276,0 · 242 |
| 4:02 pm | 427,4 | 427,3 | 118 · 147,6 · 89 | 134 · 279,7 · 246 |
| 4:52 pm | 407,5 | 407,6 | 120 · 149,9 · 90 | 123 · 257,7 · 226 |
| 5:17 pm | 408,2 | 408,2 | 65 · 116,9 · 97 | 154 · 291,3 · 247 |
| 7:00 pm | 559,3 | 559,2 | 127 · 162,5 · 101 | 343 · 396,7 · 199 |
| 10:11 pm | 1.972,8 | 1.972,5 | 829 · 1.086,6 · 702 | 860 · 885,9 · 213 |

Los var son una cuenta: la raíz de VA² − W².

- **0x134E son los VA de las dos líneas**, no el bus de continua.
- **La reactiva de L1 no es fija:** los aires la llevan de unos 95 a 702 var.
- **Los amperios son W ÷ V:** 829 W entre 127,4 V son 6,51 A, y marca 6,50. Los VA darían 8,53.
- 0x103D marca −0,821, y 0x1037 con 0x1039 dan 0,980: comprando no cuadra.
- **0x139A y 0x139C son la calle de L1 y L2, repetida con el signo al revés.** Cuadran línea a línea en las seis pasadas; la resta de paneles, batería y casa que se decía antes sale de lo mismo, y cuadra peor. 0x100F repite la frecuencia.

**La cuenta al día.** De los 857 registros de esta pasada, contados por palabras (uno de 32 bits son dos):

| | Por debajo de 0x5000 | De 0x5000 en adelante | Total |
|---|---|---|---|
| Leídos | 665 | 192 | 857 |
| Distintos de 0 | 180 | 107 | 287 |
| Con nombre | 139 | 27 | 166 |
| Sin nombre | 41 | 80 | 121 |

Los de 0x5000 en adelante parecen protecciones y ajustes de la red. Con nombre: los del perfil, más los cinco que solo repiten (0x100F y 0x139A-139D). Sin nombre: también los 11 que el perfil lleva «sin interpretar», y los que en `weco-xts.md` solo tienen una sospecha.

### El segundo día, 27-dic-2026

Cuatro recorridos más: dos de madrugada, uno a las 11:00 am y uno a las 3:26 pm, este con 1.009 registros.

- **Los contadores de «hoy» vuelven a 0 a medianoche** (visto): 0x1025, 0x1027, 0x103B, 0x1332, 0x1334, 0x1360, 0x1368, 0x200B y 0x200F. Los totales siguen.
- **0x1368 es lo directo de los paneles a la casa**, y no todo lo que no se vendió. A las 3:26 pm: 21,49 kWh producidos son 15,59 vendidos, 5,18 directos y 0,72 a la batería. Y los 13,16 de la casa son esos 5,18 más 8,16 comprados, menos 0,18 que la batería tomó de la calle. 0,72 y 0,18 son los 0,90 cargados; el equipo dice 0,88.
- **Los porcentajes, comprobados** en siete pasadas con sol: 0x2160 = 1 − vendido ÷ producido (27 %, y la cuenta da 27,5) y 0x2161 = 1 − comprado ÷ consumido (38 %, y da 38,0). Los totales, 0x2164 y 0x2165, dan 34 y 40 %; la cuenta, 34,0 y 40,1.
- **La batería se gasta sola.** De 98 a 95 % en 18 horas con 0 W según 0x2009. Son unos 30 W, lo que dicen 0x209D y 0x209F. El 27-dic, tras casi tres horas en 95 %, se recargó de golpe: unos 4 kW durante cuatro minutos, al principio en parte de la calle. Visto una vez.
- **El bloque 0x1600** da el dibujo entero en una respuesta: está en `weco-xts.md`.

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
- 4:52 pm. **La batería, cargando:** negativo es cargar. 1.009 registros.
- 5:16 pm. **Se suelta de la calle, con luz:** estado 4, A6 y la batería dando 141 W. Positivo es descargar.
- 5:17 pm. Recorrido de 857 registros en ese estado.
- 5:27 pm. Vuelve solo a la calle.
- 7:00 pm. Recorrido de noche: la casa con la calle y la batería quieta.
- 10:11 pm. Recorrido con los aires encendidos: los VA de la casa.

**27-dic-2026**
- 12:50 y 1:10 am. Dos recorridos de madrugada: los contadores de hoy, a cero.
- 11:00 am. Recorrido con sol. A las 11:08, otro sin conexión.
- 3:14 a 3:29 pm. Zonas nuevas (0x1100-12FF, 0x1400-14FF, 0x1600 y 0x2200-22FF), una serie corta del bloque 0x1600 y un recorrido completo. Todo con la función 03.
