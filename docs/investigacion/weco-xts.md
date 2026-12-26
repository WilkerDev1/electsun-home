# WeCo XTS (8K, 10K, 12K): quién lo fabrica, qué habla y cómo leerlo

Consultado el 26-dic-2026 en documentos y código públicos, y contrastado ese día con un XTS-8K instalado, **leído por su Bluetooth**. Lo que dio cada registro está en la [bitácora](weco-xts-bitacora.md).

Certeza: **visto** (leído en ese XTS y cuadra) · **confirmado** (lo dice un documento del fabricante o varias fuentes independientes) · **probable** (encaja, pero nadie lo ha visto en un XTS) · **supuesto** (deducción nuestra).

## En corto

- **Lo fabrica Senergy** (Shenzhen Senergy Technology, del grupo APD). Confirmado por documentos; WeCo no lo declara.
- **Hay mapa Modbus público** de la familia Senergy, y **vale para el XTS**: paneles, calle, respaldo, energía de hoy y carga de la batería cuadran en el equipo real, y lo que enseña Noor coincide. Falta ver la batería trabajando. Está en `packages/profiles/perfiles/weco-xts.json`.
- **Dos vías:** el Bluetooth del propio inversor, sin abrir nada (**probada**), y el borne RS485 de dentro, cableado por un técnico: [cable-weco-xts.md](../cable-weco-xts.md). Las órdenes, en la [guía](../guia-prueba-inversor.md).
- **El puerto 502 del módulo Wi-Fi está cerrado** en el equipo visto.
- **COM1 no es un USB** aunque lo parezca: lleva 5 V. No enchufar ahí nada.

## 1. Quién lo fabrica

| Prueba | WeCo XTS | Senergy | Certeza |
|---|---|---|---|
| La app de WeCo | Noor tiene una familia de inversores llamada «Senergy» (`getSenergyHome`, códigos 109, 110 y 111) | | Confirmado que la familia existe [1]; que el XTS sea uno de esos códigos, probable |
| Paneles | 600 V, arranque 90 V, 70-540 V, 30/22/22 A, corto 40/30/30 A, 2 strings por MPPT | igual, cifra por cifra [2][3] | Confirmado |
| Batería | 210 A de carga y 180 A de descarga (8K); 210/210 (10K y 12K); 40-60 V | igual: 8KHB-**180**, 10KHB-**210**, 12KHB-**210** [2][3][4] | Confirmado |
| Salida | 8,8 / 11 / 12 kVA; 120/240, 120/208 y 127/220 V | 8,8 y 11 kVA en UL [3]; 12 kVA y las mismas tensiones en LA [2] | Confirmado |
| Peso y eficiencia | 44 kg, 98,0 % | 44 kg, 98,0 % [2] | Confirmado |
| Placa de bornes | PARAL ×2, 9 pines, RS485, RSD, BMS, CT/Meter, DRMS, interruptor, AFCI | el mismo dibujo, borne por borne ([4], p. 18, frente al manual de WeCo, p. 11) | Confirmado |
| Bornes | RS485: 1 = A, 2 = B, 3 = A, 4 = B. Medidor: 3 = A, 4 = B, DTSU666 | iguales ([4], p. 20 y 25) | Confirmado |
| Lista de fallas | «Unbalance Dc-link voltage», «Internal communication loss(E-M)», «BACKUP over dc-bias voltage»… | las mismas y con el mismo texto; Senergy sí trae el código ([4], p. 68-72) | Confirmado |

**Los modelos hermanos:** XTS-8K ≈ SE 8KHB-180-T2, XTS-10K ≈ SE 10KHB-210-T2, XTS-12K ≈ SE 12KHB-210-T2/LA. SunGoldPower vende otro gemelo de 48 V, el SGN11.4KHB-48 [5].

**Lo que no coincide:** la caja (450×846×280 mm frente a 420×790×255) y la pantalla (Senergy LA lleva una táctil; el XTS, luces y app, como la versión UL de Senergy). El módulo Wi-Fi también es distinto: ver el apartado 3.

**XTR** (trifásica): mismo COM1 y misma terminología; probable Senergy SE 6-20KHB 3P/LV. No se ha seguido. **XT** no es de esta familia: sigue pareciendo un Megarevo.

## 2. El mapa

| | | Certeza |
|---|---|---|
| Serie | 9600 baudios, 8N1, ID 1 | varias fuentes [6][7][8] |
| Función | 03 para todo. 06 y 10 existen para escribir: **prohibidas** | visto (la 03) |
| 32 bits | palabra **alta** primero | visto |
| Lecturas | 34 registros de una vez en el XTS, 64 en un gemelo [6]; usamos 40 | visto |
| Tope de conexiones por red | una a la vez [9] | una |

Fuentes públicas del mapa, todas de la familia Senergy y ninguna del XTS:

| Fuente | Equipo | Real |
|---|---|---|
| [6] HA-Skyline | CYG Skyline monofásico | sí, y otros usuarios lo confirman en Duracell Dura-i |
| [9] Mensaje de un usuario, 1-nov-2026 | Duracell Dura-i G3 de 5 kW, protocolo V4.19 | sí: comparó signos y totales |
| [7] evcc | Senergy KHB trifásico | no lo dice |
| [8] Polycab | de solo red, 3,6 kW | sí, solo la parte de red y paneles |
| [10] SolarAssistant | SGN11.4KHB-48, **fase partida y 48 V, el más parecido al XTS** | sí, pero no publica el mapa |

### Lo principal

| Dato | Dirección | Escala y signo | Fuentes | Certeza |
|---|---|---|---|---|
| Modelo y serie | 0x1A00, 0x1A10 (8 palabras, texto) | — | 6, 8, 9 | visto |
| Versión del protocolo | 0x1A18 | 0x0419 = V4.19 | 8, 9 | varias; el XTS da V4.19 |
| Nº de MPPT | 0x1A3B | — | 9 | visto: 3 |
| Paneles que admite | 0x1A3D | W | — | visto: 15.000, como la etiqueta |
| Potencia nominal y aparente | 0x1A46, 0x1A47 | W, VA | 8, 9 | visto: 8.000 y 8.800 |
| Paneles 1 y 2: V, A, W | 0x1010, 0x1011, 0x1012 · 0x1014… | 0,1 · 0,01 · 0,1 (32 bits) | 6, 8, 9 | visto |
| Panel 3: V, A, W | 0x1018, 0x1019, 0x101A | igual | 8, 19, 20 | varias; sin nada conectado da vatios sueltos: ver abajo |
| Paneles, total | 0x1048 (32 bits) | 0,1 W | 7 | visto; aquí se suman los tres |
| Batería: % | 0x2000 | 1 | 6, 7, 9 | visto |
| Batería: V | 0x2006 | 0,1 | 6, 9 | varias; el XTS da 53,2 |
| Batería: A | 0x2007 (32 bits) | 0,01, **+ descarga** | 6, 9 | varias; en el XTS, solo visto el 0 |
| Batería: W | 0x2009 (32 bits) | 0,1, **+ descarga** | 6, 7, 9 | varias; en el XTS, solo visto el 0 |
| Red L1 y L2: W | 0x1300, 0x1302 (32 bits) | 0,1, **+ compra** | L1: 6, 7, 9 · L2: 7, 8 | visto, signo incluido |
| Red: V de L1 y L2, Hz | 0x131A, 0x131B · 0x1338 | 0,1 · 0,01 | 6, 9 · un usuario por Bluetooth [11] | visto, de fase a neutro |
| Red: A de L1 y L2 | 0x131D, 0x131F (32 bits) | 0,01, mismo signo | 6, 7, 9 | visto |
| Lo que entrega el inversor a la calle, sin BACKUP | 0x1037 (32 bits) | 0,1, + entrega, − compra | 8 | visto, signo incluido |
| Cargas del lado de la calle: W | 0x130A (32 bits) | 0,1 | 6, 8, 9 | da 0 con la casa encendida: ver abajo |
| Salida de respaldo L1: V, A, W | 0x1350, 0x1351, 0x1353 | 0,1 · 0,01 · 0,1 | 6, 9 (solo W) | visto |
| Salida de respaldo L2: V, A, W | 0x1356, 0x1357, 0x1359 | igual | 6, 9 (solo W) | visto |
| Salida de respaldo: Hz | 0x1355 | 0,01 | — | visto |
| Energía de hoy: paneles | 0x1027 (32 bits) | **Wh** | 6, 8, 9 | visto; Noor enseña menos, ver abajo |
| Hoy: comprado, vendido | 0x1332, 0x1334 (32 bits) | 10 Wh | 6, 8, 9 | visto |
| Hoy: batería carga, descarga | 0x200B, 0x200F (32 bits) | 10 Wh | 6, 9 | visto la carga; de la descarga, solo el 0 |
| De siempre: paneles | 0x1021 (32 bits) + 0x104C | kWh enteros + Wh | 6, 7, 8, 9, 19, 20 | varias; los decimales, visto |
| Hoy: casa | 0x1336 (32 bits) | 10 Wh | 9 | da 0 con la casa encendida: ver abajo |
| Salud de la batería | 0x2016 | % | 11 | visto: 100 |
| Estado | 0x101D | ver abajo | 9, 19, 20 | varias; en el XTS, solo visto el 3 |
| Fallas | 0x101E, 0x101F, 0x1020, 0x2013 | un bit cada una: apartado siguiente | 19, 20 | varias; en el XTS, siempre 0 |
| Modo de trabajo | 0x2100 | 0 autoconsumo · 1 vender primero · 2 por horario · 3 batería primero · 4 descargar batería | 6, 9, 19, 20 | visto el 3, «Battery Priority» en Noor; los demás, documentados, y del 2 no dicen todos lo mismo |
| Energía de BACKUP: hoy, total | 0x1360, 0x1362 (32 bits) | 10 Wh | 19, 20 | visto el de hoy; el total no cuadra: ver abajo |
| Celda más alta y más baja | 0x2017, 0x2019 | mV | 9 | visto: 3.330 y 3.329, con 53,1 V en total |
| Temperaturas de la batería | 0x201B, 0x201C, 0x201E | °C | 9 | una; las tres daban 27. Se suponen batería, celda más caliente y celda más fría, por el orden |
| Tensión máxima y mínima que pide la batería | 0x2030, 0x2031 | 0,1 V | 9 | una; el XTS da 58,4 y 47,5 |
| Corriente máxima de carga y de descarga | 0x2033, 0x2035 | 0,01 A | 9 | una; el XTS da 0 y 200 con la batería al 98 % |
| Horas de trabajo | 0x1023 (32 bits) | h | 19, 20 | varias; el XTS da 2.679, sin nada con que contrastarlo. Viene en el bloque de los paneles: no cuesta otra pregunta |
| Tipo de equipo | 0x1A5A | 3 = híbrido con carga inteligente | 19, 20 | varias; el XTS da 3 |

### Fallas: qué bit es cada código

Dos documentos del fabricante, de clientes distintos, dan los mismos bits en las mismas direcciones [19][20]. Un tercer testigo coincide en uno: el dueño de un G3 anota que el bit 28 leído como 32 bits es la memoria interna, o sea el 12 de 0x101E [9]. La letra no viene en esos documentos: se une por el nombre con el manual del gemelo de 48 V [5]. El manual del XTS trae los mismos nombres, sin letra.

**Ninguna se ha visto encendida en un XTS.** La primera que se puede comprobar sin tocar nada es A2, en el próximo apagón.

| Registro | Bit, código y qué es (⛔ crítica en el perfil) |
|---|---|
| 0x101E | 0 **C2** corriente continua en la salida ⛔ · 1 **C3** relé del inversor anormal ⛔ · 2 **CN** apagado a distancia · 3 **C5** sobretemperatura del inversor · 4 **C6** protección de fuga a tierra (GFCI) anormal ⛔ · 5 **B7** string conectado al revés · 6 **C7** tipo de sistema equivocado ⛔ · 7 **C8** ventilador anormal · 8 **C9** bus de continua desequilibrado o bajo ⛔ · 9 **CA** bus de continua alto ⛔ · 10 **CB** error de comunicación interna ⛔ · 11 **CC** programas incompatibles ⛔ · 12 **CD** error de memoria interna ⛔ · 13 **CE** datos internos que no coinciden ⛔ · 14 **CF** inversor anormal ⛔ · 15 **CG** elevador (boost) anormal ⛔ |
| 0x101F | 0 **A0** tensión de red alta · 1 **A1** tensión de red baja · 2 **A2** sin red · 3 **A3** frecuencia de red alta · 4 **A4** frecuencia de red baja · 5 **B0** tensión de paneles alta ⛔ · 6 **B1** aislamiento de paneles bajo ⛔ · 7 **B2** corriente de fuga alta ⛔ · 8 **CL** potencia limitada · 9 **C0** fuente interna anormal ⛔ · 10 **B3** string anormal · 11 **B4** tensión de paneles baja · 12 **B5** poco sol · 13 **A6** red anormal · 14 arco eléctrico detectado ⛔ · 15 **A7** tensión media de red alta |
| 0x1020 | 1 error de memoria del módulo o la pantalla · 3 aviso de seguidor único o PID · 4 detector de arco (AFCI) sin respuesta · 5 **CH** módulo de comunicación sin respuesta · 6 **CJ** medidor sin respuesta · 7 inversor sin respuesta · 8 neutro de la red anormal · 9 protector de sobretensión (SPD) defectuoso · 10 **P1** paralelo: ID repetido o equivocado · 11 **P2** paralelo: sin sincronía · 12 **P3** paralelo: batería anormal · 13 **P4** paralelo: red anormal · 14 tensión del generador anormal |
| 0x2013 | 0 **D1** batería no conectada ⛔ · 1 **D2** sobretensión de batería · 2 **D3** baja tensión de batería · 3 **D4** sobrecorriente de batería al descargar · 4 **D5** batería demasiado caliente · 5 **D6** batería demasiado fría · 6 **A8** vivo y neutro cruzados · 7 **D7** tensión de la salida de respaldo anormal ⛔ · 8 **D8** sin comunicación con el BMS ⛔ · 9 **D9** comunicación interna perdida (E-M) ⛔ · 10 **DA** comunicación interna perdida (M-D) ⛔ · 11 **CU** convertidor DC-DC anormal ⛔ · 12 **CP** tensión continua en la salida de respaldo ⛔ · 13 **DB** cortocircuito en la salida de respaldo ⛔ · 14 **DC** sobrecarga en la salida de respaldo ⛔ |

- **Sin nombre:** el bit 2 de 0x1020 (un documento dice reservado y el otro arco eléctrico) y los reservados: 0 y 15 de 0x1020, 15 de 0x2013. Si se encienden salen como «Aviso sin documentar».
- **Sin letra:** el 14 de 0x101F y, en 0x1020, 1, 3, 4, 7, 8, 9 y 14. Tienen nombre, pero el manual no les da código.
- **La gravedad es nuestra.** Parte de las luces del gemelo ([5], p. 49-50): crítica si dice que el inversor se para. Se suman batería sin conectar o sin comunicación, salida de respaldo mal, paneles con tensión alta y arco.
- **B4, B5 y CL** solo informan: con poco sol, B4 y B5 saldrán probablemente cada amanecer y anochecer (supuesto).

### Dudas abiertas

- **Estado.** 0 inicio, 1 espera, 3 en red, 4 aislado, 5 falla, 9 apagado [9][19][20]. En el XTS solo se ha visto el 3. Los de solo red usan otros: 2 en red, 3 falla [8]. No hay número para bypass: el manual le da la misma luz que a la espera, azul fija, así que podría leer 1 (supuesto).
- **Luces del XTS** (manual): azul fija, espera o bypass · verde fija, en red · verde lenta, aislado · roja parpadeando, alarma · roja fija, falla · azul rápida, actualizando.
- **Signo de la batería: + al descargar.** Lo comprobó en marcha el dueño de un G3 [9] y lo usan igual [6] y [11]. Los documentos del fabricante no lo dicen, y en uno la potencia sale sin signo. En el XTS falta verlo: cargando, 0x2009 debería ser negativo.
- **Casa.** 0x130A y 0x1336 solo cuentan lo que cuelga del lado de la calle, y sin su pinza leen 0. En la instalación vista la casa va por BACKUP. El perfil enseña como consumo 0x130A + 0x1353 + 0x1359, y si suma 0 justo lo da por no medido: con la casa en bypass los tres leerían 0 (supuesto). 0x1310 es, según los documentos, el total de ese mismo lado [19][20]; tampoco cuadra (ver los totales).
- **Lo que convierte el inversor** no está en ningún registro: el perfil suma 0x1037 + 0x1353 + 0x1359. Con sol estable da el 98 % de los paneles. Un 0 justo se da por no medido. Al comprar 0x1037 baja de 0; de noche la suma debería quedar cerca de 0, falta verlo.
- **El consumo de hoy no lo da el equipo.** Noor lo saca por balance: paneles + comprado − vendido − cargado + usado. El perfil lo deja ausente y la API hace esa misma cuenta (`balance` en `apps/api/src/dominio/energia.ts`). Con las lecturas reales da 14,1 kWh, y entre dos de ellas sube a 485 W de media, con la casa a 481 y 434 W.
- **La energía de hoy cambia a saltos, cada 5 minutos.** Tres seguidos el 26-dic-2026, entre las 2:15 y las 2:26 pm, con lo vendido a la vez: 13,97, 14,098 y 14,276 kWh. Entre salto y salto no está parada.
- **Lo que sale por BACKUP no es todavía «lo que gastó la casa».** El de hoy, 0x1360, dio 15,84 kWh frente a 15,87 del balance, con toda la casa en BACKUP. Pero el total, 0x1362, da 2.264,87 kWh y el balance de siempre 2.967,7: le falta un 24 %. Sumarle 0x1310 (1.280,81) se pasa: 3.545,7. Probable que algo no se cuente, quizá las horas en bypass, y entonces un día con bypass quedaría corto sin avisar. El consumo del día sigue calculado; 0x1360 sirve para contrastarlo. Si cuadra varios días seguidos, con noche y con apagón, se puede dar por medido.
- **PV3 da vatios sin nada conectado.** En 45 minutos y 489 vueltas, 50 veces marcó entre 2 y 1.145 W con 0 V y 0 A. Sale cuando PV1 + PV2 suben (34 de 147 vueltas) y casi nunca cuando bajan (2 de 142): es lo que queda de restar medidas de distinto momento (probable), no potencia. PV1 y PV2 siempre dan V × A. De media inflaba los paneles un 0,7 %. El perfil no cuenta una entrada con 0 V. 0x1048 no sirve para comprobarlo: se lee en otra pregunta y con nubes ya ha cambiado; en el único momento estable dio 1.238 W, con 1.213 de PV1 + PV2 y 23 de PV3, así que quizá también lo lleve dentro.
- **Lo producido hoy** sale más bajo en Noor: 12 kWh frente a 12,93. Probable que reste 0x1021, que solo cuenta kWh enteros. Por eso su consumo también queda corto (13,1).
- **La calle.** En las dos lecturas con sol estable, 0x1300 + 0x1302 dio paneles menos respaldo, con 1 W de diferencia y sin pérdidas: probable que el equipo lo calcule en vez de medirlo. 0x1037 más BACKUP sí cuadra con un rendimiento del 98 %, y da unos 100 W menos vendiendo 4,7 kW. Se comprueba con el contador.
- **Celdas y límites del BMS, 0x2017-0x2035.** Ningún documento del fabricante lo trae; lo que se sabe es del dueño de un G3 [9] y de una lectura del XTS, el 26-dic-2026 a las 3:21 pm con la batería en reposo. Las celdas cuadran: 16 × 3,330 = 53,28 V frente a 53,1. El límite de carga daba 0 al 98 %, y la batería no cargaba con el sol sobrando. Los 200 A de descarga no salen ni de la ficha de la batería (320 A como mucho, 157 A normales) ni de la del inversor (180 A). 0x202D y 0x202E dan 13 parejas de bits iguales a «10»: sin aclarar.
- **Los bloques no son del mismo instante.** Con nubes, los paneles bajaron 540 W en 3 s dentro de una misma pasada: las potencias de una lectura pueden no cuadrar entre sí.
- **0x139B:** sin aclarar. En el Dura-i5 es la calle, positiva al comprar [11]; aquí da siempre positivo y cerca de lo que vende L1 sin ser igual: 2.497 W con L1 vendiendo 2.517 · 891 con 1.242 · 316 con 250 · 1.701 con 1.974. Se lee aparte y el sol cambia entre medias. No sale en los documentos del fabricante.
- **0x2002:** 192 en todas las lecturas. En binario son los dos bits altos, los mismos que en el protocolo CAN de Pylontech dicen «puede cargar» y «puede descargar» (supuesto: ninguna fuente de inversores lo nombra).
- **Descartado:** el Dura-i5 daba 0x1307 como bus de continua y 0x2010 como temperatura de batería [11]. En el XTS son la mitad baja de «comprado en total» y de «usado de batería hoy».

**No leer sin motivo:** 0x3060 y 0x3070 guardan el nombre y la **clave del Wi-Fi en texto claro** [9]. El laboratorio se niega a pedirlas, no las guarda si las oye y las tapa al compartir una grabación. Lo mismo con 0x30C0-0x310F, la red del módulo.

## 3. Otros caminos, sin abrirlo

Lo que se puede hacer con la tapa cerrada. La que funciona es el Bluetooth (C).

### El módulo Wi-Fi

Etiqueta del visto: «Sticklogger-Wifi», modelo `WIFI-K-485-LAN`, con un ESP32-S3-WROOM-1. Programa V7.2.0.5. **No aparece en ningún documento público**: no se sabe quién lo hace. «LAN» y una tuerca de cable vacía abajo apuntan a una toma de red (probable).

### A. Lo que ya enseña la app (sin riesgo)

Noor → menú → «Running Info» enseña inversor, red, casa, paneles, batería y generador por separado, y con el botón de descarga **exporta los datos del día en una hoja con la hora** (manual, p. 67). No da el mapa, pero son los números con los que comprobarlo.

### B. El módulo por la red de casa: probado, cerrado

En un XTS-8K, el 26-dic-2026: el aparato Espressif de la red rechaza al momento 502, 80, 443, 6607, 8000, 8080 y 8899. En los gemelos el 502 está abierto sin tocar nada [9][12] y no se ha encontrado ningún ajuste ni versión que lo abra. Con otro módulo podría ser distinto: `pnpm lab contacto --perfil weco-xts --puerto modbus-tcp://IP` hace una sola conexión, corta, y no insiste.

### C. Bluetooth

**El propio inversor tiene Bluetooth y se deja conectar sin emparejar.** Lo visto en el equipo, con sus servicios y tiempos, está en la [bitácora](weco-xts-bitacora.md). Aquí, lo que dicen los documentos:

| Qué | Certeza |
|---|---|
| En el Duracell Dura-i5, otro Senergy, por `FF10` se pregunta en `FF11` y contesta en `FF12` con tramas Modbus normales [11]. El XTS tiene los mismos tres | visto: contesta igual, en unos 80 ms |
| El módulo Wi-Fi tiene el suyo, aparte. Es el que usa Noor al configurar la red: «Pairing Bluetooth…» (manual, p. 59) | confirmado |
| WeCo tuvo una app para esto, Noor BT. La guía es de la serie ESX y pide una clave de instalador [15] | confirmado para ESX |

Cerca se oyen tres: `BLE` y 6 caracteres es el inversor; `WN…`, el módulo Wi-Fi; `WB…`, probablemente la batería. El laboratorio solo va al primero, si no se le pide otro por su nombre.

**Qué deja hacer el laboratorio por aquí:** lecturas con la función 03 en `FF11`, y nada más. Comprueba el UUID completo y que esté dentro de `FF10`: el inversor tiene otro servicio que también admite escritura (`02f00000-…-fe00`, supuesto: cambiar el firmware del chip) y ahí no se toca. Al conectar, el sistema operativo descubre los servicios por su cuenta y puede leer los datos generales del aparato; eso no es Modbus ni cambia nada.

### D. COM1

- Forma de USB-A con marco propio (manual, p. 11 y 28). Pines y tensiones sin publicar.
- **Probable RS485:** los manuales WeCo de las series ESY y XTE dicen «COM 1: RS485 WiFi» [16][17], y el módulo se llama `WIFI-K-485`. El módulo propio de Senergy, en cambio, es serie TTL a 5 V [13].
- Se podría escuchar con un alargador que deje pasar el módulo y un par derivado; SolarAssistant lo describe para otra marca [18]. Aquí es un supuesto y no hace falta teniendo el borne de dentro.

### Garantía

| Qué dice | Dónde | Certeza |
|---|---|---|
| 5 años, 10 opcionales | ficha del XTS | confirmado |
| Desmontar o modificar sin permiso la anula | manual, 1.2 y 8.1 | confirmado |
| «Mantenga siempre el inversor en línea» para recibir actualizaciones | manual, 7.2 | confirmado |
| La extensión a 10 años pide batería WeCo comprada a la vez, registro en seis meses y el inversor **siempre conectado** | condiciones en italiano para híbridos [14] | probable: el documento ya no se sirve, leído solo en el resumen de dos búsquedas |
| Batería: 10 años si está en línea, con hasta **60 días al año** sin conexión | manuales de baterías 5K3-EVO y A-KOOL | confirmado para esas baterías |

Leer por red o por Bluetooth no desmonta nada. Una tarde sin módulo cabe de sobra en 60 días al año, pero ese margen es de las baterías: para el inversor no consta.

## 4. El borne RS485, con un técnico

Está dentro, tras la tapa y la cubierta interior: 1 = A, 2 = B (el 3 y el 4 repiten). SolarAssistant usa justo esos dos en el gemelo de SunGoldPower y no pide tierra [10]. No quita el módulo ni la nube.

- El cable: [cable-weco-xts.md](../cable-weco-xts.md). Las órdenes: [guía](../guia-prueba-inversor.md).
- Primero se escucha. Si ya habla alguien, el laboratorio no deja preguntar: empareja cada pregunta con su respuesta y lo descifra con el mapa.
- Si está callado, la persona decide el primer contacto: 10 lecturas, una vez.

## 5. Qué queda sin saber

1. El signo de la batería al cargar y al descargar, su tensión y los totales de siempre.
2. Si la calle que dice el equipo es la del contador.
3. Si el borne RS485 contesta a lecturas, y si comparte línea con el módulo.
4. Ver encendida una falla y comprobar que su bit es el documentado.
5. A qué hora pone a cero el equipo los contadores del día. El reloj de Noor va una hora atrás; si el del inversor también, sería a la 1:00.
6. Quién hace el módulo.

## Fuentes

1. [ha-weco-noor](https://github.com/sanfy89/ha-weco-noor), análisis de la app oficial 1.3.0. Sin licencia: solo consultado.
2. [Ficha Senergy SE 6KHB-D2/LA y 7.5/12KHB-T2/LA](https://www.senergytec.com/wp-content/uploads/2026/03/Split-Phase-SE-6KHB-D2-LA-SE-7.5-12KHB-T2-LA.pdf)
3. [Certificado UL 9540 SGSNA/23/GZ/00338](https://www.senergytec.com/wp-content/uploads/2023/12/UL-9540.pdf), SE 8KHB-180-T2/UL y 10KHB-210-T2/UL
4. [Manual Senergy SE 6/7.5/12KHB-LA](https://www.senergytec.com/wp-content/uploads/2026/03/Split-Phase-SE-6-7.5-12KHB-LA-User-manual.pdf)
5. [Manual SunGoldPower SGN11.4KHB-48](https://cdn.shopify.com/s/files/1/0850/1801/8067/files/SGN11.4KHB-48-User_Manual_V4.0.0-20240919.pdf)
6. [iPeel/HA-Skyline](https://github.com/iPeel/HA-Skyline), CC BY-NC 4.0. También [ZaviiNet/HH-Modbus](https://github.com/ZaviiNet/HH-Modbus), MIT, que copia su mapa: no cuenta como fuente aparte
7. [evcc, plantilla senergy-hybrid](https://github.com/evcc-io/evcc/blob/master/templates/definition/meter/senergy-hybrid.yaml), MIT
8. [Polycab-Senergy](https://github.com/pankajsammal/Polycab-Senergy-Solar-Inverter-Modbus-TCP-Integration-for-Home-Assistant), MIT
9. [Duracell Dura-i G3, mensaje 7](https://community.home-assistant.io/t/duracell-dura-i-g3-dura-5-battery/988204/7)
10. [SolarAssistant, SGN-KHB](https://solar-assistant.io/help/inverters/sungoldpower/SGN11.4KHB-48/rs485)
11. [Dura-i5 por Bluetooth, mensajes 4 y 17](https://community.home-assistant.io/t/duracell-home-battery/945885)
12. [Senergy SE 3KTL](https://community.home-assistant.io/t/help-integrating-senergy-se-3ktl-photovoltaic-inverter-into-home-assistant/1001626): puerto abierto, pero su dueño no llegó a leer valores
13. [Accesorios de Senergy, SE WIFI-R](https://us.senergytec.com/wp-content/uploads/2024/02/Accessories.pdf)
14. `wecobatteries.com/wp-content/uploads/weco-docs/4143/68dab740e60ec.pdf`, hoy redirige a la portada
15. [WeCo, guía CEI 0-21 de la serie ESX](https://wecobatteries.com/wp-content/uploads/weco-docs/4303/ebc841331b70a65a55e001d6d7370f45.pdf)
16. [WeCo, manual ESY](https://wecobatteries.com/wp-content/uploads/weco-docs/4011/66e461a5494af.pdf), p. 39
17. [WeCo, manual XTE](https://wecobatteries.com/wp-content/uploads/weco-docs/4023/668677a2e5ac5.pdf), p. 12
18. [SolarAssistant, Livoltek Hyper por USB](https://solar-assistant.io/help/inverters/livoltek/HYPER/usb-serial)
19. [APD, Modbus Protocol V1.2](https://web.archive.org/web/20250514190102/https://sunvec.es/wp-content/uploads/2023/05/Modbus-Protocol-V1.2.pdf), 8-nov-2023, p. 28-30. Lo publicó un distribuidor; hoy solo está en la copia de archive.org. Va marcado «confidencial»
20. [Modbus Protocol V4.25 para híbridos](https://github.com/user-attachments/files/17295986/Hybrid.Modbus.Protocol.per.inverter.ibridi.pdf), p. 23-25: lo dio el soporte de CHINT a un usuario, que lo adjuntó en GitHub

Manual y ficha del XTS (10-jul-2026): fuera de git, en `~/Proyectos/electsun-home-material/weco-xts/`.
