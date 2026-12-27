# WeCo XTS (8K, 10K, 12K): quién lo fabrica, qué habla y cómo leerlo

Consultado el 26-dic-2026 en documentos y código públicos, y contrastado ese día con un XTS-8K instalado, **leído por su Bluetooth**. Lo que dio cada registro está en la [bitácora](weco-xts-bitacora.md).

Certeza: **visto** (leído en ese XTS y cuadra) · **confirmado** (lo dice un documento del fabricante o varias fuentes independientes) · **probable** (encaja, pero nadie lo ha visto en un XTS) · **supuesto** (deducción nuestra).

## En corto

- **Lo fabrica Senergy** (Shenzhen Senergy Technology, del grupo APD). Confirmado por documentos; WeCo no lo declara.
- **Hay mapa Modbus público** de la familia Senergy, y **vale para el XTS**: paneles, calle, respaldo, energía de hoy y carga de la batería cuadran en el equipo real, y lo que enseña Noor coincide. La batería se ha visto cargar y descargar. Lo común de la familia está en `packages/profiles/perfiles/senergy.json`, y lo del XTS en `weco-xts.json`, que lo hereda.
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

Los demás WeCo, uno por uno, en el [apartado 6](#6-la-familia-qué-otros-weco-son-de-senergy).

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
| Batería: A | 0x2007 (32 bits) | 0,01, **+ descarga** | 6, 9 | visto en los dos sentidos: −2,25 y +2,65 A |
| Batería: W | 0x2009 (32 bits) | 0,1, **+ descarga** | 6, 7, 9 | visto en los dos sentidos: −120 y +141 W |
| Red L1 y L2: W | 0x1300, 0x1302 (32 bits) | 0,1, **+ compra** | L1: 6, 7, 9 · L2: 7, 8 | visto, signo incluido |
| Red: V de L1 y L2, Hz | 0x131A, 0x131B · 0x1338 | 0,1 · 0,01 | 6, 9 · un usuario por Bluetooth [11] | visto, de fase a neutro |
| Red: A de L1 y L2 | 0x131D, 0x131F (32 bits) | 0,01, mismo signo | 6, 7, 9 | visto; son W ÷ V, no los del cable: ver abajo |
| Lo que entrega el inversor a la calle, sin BACKUP | 0x1037 (32 bits) | 0,1, + entrega, − compra | 8 | visto, signo incluido |
| Cargas del lado de la calle: W | 0x130A (32 bits) | 0,1 | 6, 8, 9 | da 0 con la casa encendida: ver abajo |
| Salida de respaldo L1: V, A, W | 0x1350, 0x1351, 0x1353 | 0,1 · 0,01 · 0,1 | 6, 9 (solo W) | visto; los A son W ÷ V |
| Salida de respaldo L2: V, A, W | 0x1356, 0x1357, 0x1359 | igual | 6, 9 (solo W) | visto; los A son W ÷ V |
| Salida de respaldo: VA, las dos líneas · L1 · L2 | 0x134E · 0x1380 · 0x1382 (32 bits) | 0,1 | — | probable: ver abajo |
| Salida de respaldo: Hz | 0x1355 | 0,01 | — | visto |
| Energía de hoy: paneles | 0x1027 (32 bits) | **Wh** | 6, 8, 9 | visto; Noor enseña menos, ver abajo |
| Hoy: comprado, vendido | 0x1332, 0x1334 (32 bits) | 10 Wh | 6, 8, 9 | visto |
| Hoy: batería carga, descarga | 0x200B, 0x200F (32 bits) | 10 Wh | 6, 9 | visto la carga; de la descarga, solo el 0 |
| De siempre: paneles | 0x1021 (32 bits) + 0x104C | kWh enteros + Wh | 6, 7, 8, 9, 19, 20 | varias; los decimales, visto |
| Hoy: casa | 0x1336 (32 bits) | 10 Wh | 9 | da 0 con la casa encendida: ver abajo |
| Salud de la batería | 0x2016 | % | 11 | visto: 100 |
| Estado | 0x101D | ver abajo | 9, 19, 20 | varias; en el XTS, vistos el 3 y el 4 |
| Fallas | 0x101E, 0x101F, 0x1020, 0x2013 | un bit cada una: apartado siguiente | 19, 20 | varias; en el XTS solo se ha visto A6 |
| Modo de trabajo | 0x2100 | 0 autoconsumo · 1 vender primero · 2 por horario · 3 batería primero · 4 descargar batería | 6, 9, 19, 20 | visto el 3, «Battery Priority» en Noor. En esa casa, el técnico confirma que así la batería solo descarga sin calle: es un caso, no la regla de la marca. Los demás, documentados, y del 2 no dicen todos lo mismo |
| Energía de BACKUP: hoy, total | 0x1360, 0x1362 (32 bits) | 10 Wh | 19, 20 | visto el de hoy; el total no cuadra: ver abajo |
| Celda más alta y más baja | 0x2017, 0x2019 | mV | 9 | visto: 3.330 y 3.329, con 53,1 V en total |
| Temperaturas de la batería | 0x201B, 0x201C, 0x201E | °C | 9 | una; las tres daban 27. Se suponen batería, celda más caliente y celda más fría, por el orden |
| Tensión máxima y mínima que pide la batería | 0x2030, 0x2031 | 0,1 V | 9 | una; el XTS da 58,4 y 47,5 |
| Corriente máxima que admite la batería, carga y descarga | 0x2033, 0x2035 | 0,01 A | 9 | una; el XTS da 0 y 200 con la batería al 98 % |
| Capacidad de la batería | 0x2036 | Ah | — | visto: 314, como la ficha de la batería |
| Reactiva, pico de hoy y factor de potencia | 0x1039, 0x103B (32 bits), 0x103D | 0,1 var · 0,1 W · 0,001 | 19, 20 | varias. El factor solo cuadra vendiendo mucho: ver abajo |
| Autoconsumo y autosuficiencia: hoy, mes, año, total | 0x2160 … 0x2167, por parejas | % | 9 | visto hoy (33 y 28) y total (34 y 40): salen de los contadores; mes y año, una |
| De los paneles a la casa, ahora | 0x1364 (32 bits) | 0,1 W | — | visto en cinco pasadas, también de noche |
| Autoconsumo: hoy, total | 0x1368, 0x1366 (32 bits) | 10 Wh | — | supuesto: puede ser lo producido que no se vendió, con lo cargado en la batería, o solo lo que va directo a la casa. Suben a la par, pero la cifra total no cuadra con las demás |
| Producido hoy, en kWh enteros | 0x1025 (32 bits) | 1 | — | visto: 16, 17, 18, 19 y 19 con 0x1027 en 16,493 · 17,652 · 18,902 · 19,039 · 19,148. Es lo que enseña Noor |
| Tensión de las cargas del lado de la calle, L1 y L2 | 0x1323, 0x1324 | 0,1 V | 19, 20 | visto: siguen a las de la red |
| Frecuencia del inversor, L2 · de la red, repetida | 0x100A · 0x1339 | 0,01 Hz | 19, 20 · — | visto |
| Límites: paneles, MPPT, corriente de cada entrada, Hz | 0x1A30 · 0x1A36, 0x1A37 · 0x1A3E … 0x1A40 · 0x1A45 | 0,1 V · 0,1 V · 0,01 A · 0,01 Hz | 19, 20 (los Hz) | visto: 600 V, 70-540 V, 30/22/22 A y 60 Hz, como la etiqueta |
| Horas de trabajo | 0x1023 (32 bits) | h | 19, 20 | varias; el XTS da 2.679, sin nada con que contrastarlo. Viene en el bloque de los paneles: no cuesta otra pregunta |
| Tipo de equipo | 0x1A5A | 3 = híbrido con carga inteligente | 19, 20 | varias; el XTS da 3 |

### Ajustes: solo para verlos

Leídos en el XTS el 26-dic-2026 a las 3:35 pm. **Se leen con la 03 y no se cambian nunca desde aquí.** Son del escaneo del técnico: el Link no los pide en sus vueltas. «Visto» = coincide con la ficha del XTS-8K; lo demás lo documenta el fabricante [19][20] y da valores con sentido, pero **falta compararlo con Noor**.

| Ajuste | Dirección | Certeza |
|---|---|---|
| Modo de trabajo | 0x2100 | visto el 3 |
| Potencia máxima de carga y de descarga, W | 0x2118, 0x211A | visto: 10.000 y 8.000, como la ficha |
| Corriente máxima de descarga y de carga, 0,01 A | 0x2120, 0x2121 | visto: 180 y 210, como la ficha |
| Cargar hasta, % | 0x2119 | varias |
| Dos límites de descarga | 0x211B, 0x214A | **sin aclarar cuál es cuál**: ver abajo |
| Carga desde la red: permitida, W, hasta %, hasta V | 0x2115, 0x2116, 0x2117, 0x2148 | varias |
| Carga forzada: empieza %, termina %, empieza V, termina V, W | 0x2144 … 0x2147, 0x2150 | varias |
| Respaldo: activo, V, Hz, % para arrancar, V para arrancar | 0x211C … 0x211F, 0x212F | varias; la última, una |
| Respaldo: salida mínima y máxima, V de fase a neutro | 0x2132, 0x2133 | una |
| Red: máximo que toma, W · vender | 0x2125 · 0x2149 | varias |
| Horarios 1 a 3: se repite, carga desde y hasta, descarga desde y hasta | 0x2101, 0x2106, 0x210B y las cuatro siguientes | varias. Hora en el byte alto, minutos en el bajo |
| Horarios: potencia (32 bits), % y V de cada tramo | 0x2168 … 0x217F, de cuatro en cuatro | varias |
| Gobernar la batería por % o por tensión | 0x2124 | una |
| Puerto GEN: uso, generador, carga inteligente, microinversor | 0x2122, 0x2126 … 0x212E, 0x2130, 0x2131, 0x2134 … 0x213C | una o varias |
| Tipo de batería | 0x2110 | varias, pero la lista llega al 7: el XTS da 52 y un G3 da 51 |
| Batería de plomo: Ah, V mínima y máxima | 0x2112 … 0x2114 | varias; con litio no cuentan |

**0x211B = 20 y 0x214A = 90: se guardan sin frase.** Uno es para cuando hay red y otro para cuando no, y no está claro cuál.

| Quién | Qué dice |
|---|---|
| El dueño del equipo leído | 0x214A = 90 es lo que puede descargarse la batería **cuando se va la luz**: queda un 10 %. **Probable**: lo dice él, falta verlo en Noor o en un apagón |
| Manual del XTS | Hay dos ajustes, «OnGrid DOD» y «OffGrid DOD». Son lo que se saca, no lo que se queda, y el de sin red tiene que ser al menos 5 puntos mayor |
| Documentos del fabricante [19][20] | 0x211B es «fin de descarga, %». No dicen si con red o sin ella. 0x214A no está |
| Dueño de un G3 [9] | 0x214A = 15, «fin de descarga con red»; también tiene 0x211B a 15. Ahí un 15 solo tiene sentido como lo que se queda |

Lo que mejor encaja con el dueño y el manual: 0x214A sería OffGrid DOD, 90, y 0x211B la reserva con red, 20 %, o sea OnGrid DOD 80 (supuesto). El G3 lo contradice. **Se resuelve mirando en Noor los dos DOD:** si dicen 80 y 90, es eso.

### Protecciones de la red, 0x5000-0x511F

Leídas una vez, el 26-dic-2026 a las 4:02 pm. **Solo se miran.** Nada con qué compararlas todavía: valen lo que digan los documentos, «varias» si coinciden los dos [19][20] y «una» si solo lo trae el V1.2 [19]. Las tensiones son de fase a neutro.

| Qué | Leído | Dirección | Certeza |
|---|---|---|---|
| Norma de red | 18, IEEE 1547 | 0x5101 | varias; uno lo pone en Estados Unidos y el otro en México |
| Antiisla | sí | 0x510E | varias |
| Espera para conectar y para reconectar | 300 s y 300 s | 0x5000, 0x5001 | varias |
| Subida de potencia al reconectar · al conectar | 20 %/min · 20 % | 0x5019 · 0x5029 | varias · una |
| Tensión alta | 140,4 V, 13 s · 144,0 V, 0,16 s | 0x5004, 0x5008 · 0x500C, 0x5010 | varias |
| Tensión baja | 75,6 V, 21 s · 60,0 V, 2 s | 0x5005, 0x5009 · 0x500D, 0x5011 | varias |
| Mitad alta de los tiempos del primer nivel | 0 y 0 | 0x5025, 0x5026 | varias |
| Con frecuencia alta baja potencia | de 60,20 a 62,70 Hz | 0x5021, 0x5022 | una |
| Con frecuencia baja la sube | de 59,80 a 57,30 Hz | 0x5081, 0x5082 | una |
| Con tensión alta baja potencia | **no**; si se activara, desde 130,8 V | 0x511D, 0x501E | varias |
| Hueco y subida de tensión: dónde empiezan, qué hace | 105,6 y 132,0 V, deja de entregar corriente | 0x5063 … 0x5065 | una |
| Reactiva | modo 1, factor de potencia fijo a 1,000; responde en 5 s | 0x5030, 0x5031, 0x5033 | varias |
| Límite de potencia | 110 % | 0x5104 | varias |
| Umbral de aislamiento de los paneles | 100 kΩ | 0x501B | varias |
| Búsqueda con sombras | no; cada 1.800 s | 0x5106, 0x5107 | una |

**Guardados en crudo y sin frase, hasta que lo confirme un técnico:**

| Dirección | Leído | Por qué no se dice |
|---|---|---|
| 0x5117, 0x5118 | 0 y 0 | Los documentos los llaman detección de aislamiento y de corriente a tierra, y 0 es «desactivada». La ficha del XTS dice que tiene las dos. Puede ser que el equipo no use estos registros |
| 0x5002, 0x5003 y sus tiempos 0x5006, 0x5007 | 7000, 4000, 160, 160 | Serían 70 y 40 Hz como primer nivel de frecuencia. El V1.2 solo admite de 60,01 a 65 y de 55 a 59,99, y la ficha da de 55 a 65 Hz. IEEE 1547-2018 trae de fábrica 61,2 y 58,5 Hz, y 62,0 y 56,5 en 0,16 s [28] |

**Fuera del perfil:**

- Segundo nivel de frecuencia, 0x500A y 0x500B: 99,90 Hz y 0, con los tiempos al máximo. En la práctica, sin usar (probable).
- Media de 10 minutos, 0x5018: 999,9 V, igual (probable).
- 0x501A = 50 y 0x5083 = 50. El primero sería 5 %/Hz, pero así no se llega a cero de 60,20 a 62,70 Hz. Parecen los dos el estatismo del 5 % de IEEE 1547 (supuesto).
- 0x5112 = 1 y 0x5115 = 0: el V1.2 dice que solo valen en trifásicos.
- 0x5110 = 300 mA, fuga máxima: solo lo trae el V4.25, y el V1.2 lo quitó.
- Curvas de reactiva, 0x503C-0x5061: cargadas, pero en modo 1 no se usan.
- 0x5012-0x5015, 0x5027, 0x5028, 0x507A, 0x507B: 70 · 40 · 60,20 · 59,80 Hz y 140,4 · 75,6 V. Serían los márgenes para conectar; solo lo dice [23].
- Sin nombre: 0x5016, 0x501C, 0x501D, 0x5023, 0x502C-0x502E, 0x506A, 0x506B, 0x5070-0x5079, 0x5090-0x509F, 0x5109, 0x510F, 0x511E.

### Lo que existe y aún no se entiende

Contestan en el XTS, pero no entran en el perfil o entran como dudosos.

| Dirección | Qué da | Qué se cree |
|---|---|---|
| 0x209C · 0x209D · 0x209F (los dos últimos, 32 bits) | 53,2 V · −0,6 A · −31,9 W en reposo; 53,1 · −0,3 · −15,9; 54,0 · −0,5 · −27,0 | **La batería según ella misma** (probable), negativa al salir. El tercero es siempre el producto de los otros dos. En reposo salen unos 30 W que 0x2009 da por 0, y la carga baja a ese paso: de 98 a 95 % en 18 horas. Suelto de la calle subió a −69 W. No se movió al cargar a 120 W: puede ir con retraso |
| 0x202D-202E y 0x2048-2049 | 0xAAAA 0x02AA | **Alarmas del BMS** (probable): cada dos bits una, 10 = bien, 01 = encendida. Es la primera mitad de la trama CAN 0x35A [21], con sus 13 parejas justas |
| 0x204A-204B | 0xAAAA 0x06AA | **Avisos del BMS** (probable): la segunda mitad de la misma trama. La pareja de más vale 01: «en línea» (supuesto) |
| 0x2002 y 0x2046 | 192 | **Permisos** (probable): puede cargar (128) y puede descargar (64), como la trama 0x35C [22] |
| 0x2080 · 0x2088 | «WECO3507» · «LI» | **Cómo se presenta la batería** (probable): 0x35E, fabricante en 8 letras, y 0x35F, que empieza por el tipo [21] |
| 0x2091 | 0x88BF | Sin saber. En la 0x35F siguen la versión y los Ah |
| 0x139A · 0x139C (32 bits) | 1.405 y 1.312 · 1.206 y 1.113 · 193 y 115 · 0 y 0 · −106 y −363 · −926 y −773 W | **La calle de L1 y L2, repetida, positiva al entregar** (visto): 0x1300 y 0x1302 dan lo mismo con el signo al revés, con 20 W de diferencia como mucho por los segundos entre preguntas. No aportan nada: no van en el perfil |
| 0x104A | 299 con sol · 283 cargando a 120 W · 44 suelto · 363 de noche | Un estado por bits (probable): 0, 1 y 8 solo con la calle, 2 solo suelto, 6 solo de noche. Va también en el bloque 0x1600 |
| 0x1036 | 0 de día y 512 de noche, en las nueve pasadas | El bit 9 se enciende sin sol (visto). Nombre, sin saber |
| 0x1248-124F · 0x1400-145F | 1 y ceros · ceros, y 30, 10, 500 y 100 en 0x1433, 0x1436, 0x1437 y 0x1438 | Parecen ajustes sin usar. No hay nada de los paneles, como en el Dura-i5 |
| 0x2180 · 0x2181 · 0x2183 · 0x2186 | 565 · 560 · 120 · 30 | ¿Curva de plomo: absorción 56,5 V, flotación 56,0 V, igualación 120 min cada 30 días? (supuesto) |
| 0x21B4 · 0x21BD | 100 · 3 | Rendimiento de carga y mV/°C de la batería de plomo [23] (probable) |
| 0x20B0-0x20BB | 7040, 800, 7040, −800, 2, 3, 1404, 756, 5280, 5280, 2047, −1 | **No son de la batería** (probable): 7.040 W y 5.280 var son los 8.800 VA con factor de potencia 0,8; 1404 y 756, copia de los límites de tensión 0x5004 y 0x5005. Lo demás, sin saber |
| 0x214B-0x214F, 0x2152-0x215B | 400, 1, 5, 1… | Sin saber; un G3 da los mismos [9]. No son tensiones de conexión |
| 0x100F | 59,96 | Frecuencia de la línea 3 [19][20]. Repite la de L1 y L2 en las seis lecturas, y aquí no hay línea 3: no se enseña |
| 0x1A34 · 0x1A35 | 70,0 · 580,0 V | Margen de los paneles (probable). La etiqueta solo da 70-540, que es 0x1A36-0x1A37 |
| 0x1A3C · 0x1A4D | 33 · 980 | Corriente nominal, 33 A, y rendimiento, 98,0 %, como la ficha (probable) |
| 0x1A23 · 0x1A2D · 0x1A67 | «260611» · «260611» · «260613» | Fecha de cada programa, año-mes-día [20] (probable). Los códigos, en 0x1A1F, 0x1A29 y 0x1A63, son los de Noor |
| 0x1A19 | «051001» | Otra versión, sin nombre |


### Todo de una vez: el bloque 0x1600

Visto el 27-dic-2026 en el XTS. Preguntar por 0x1600 devuelve **126 registros del mismo instante**, se pida uno, 32 o 125. Con nueve preguntas intercaladas, todo lo que tiene nombre coincide con los registros de siempre.

| Puesto en el bloque | Qué es | El de siempre |
|---|---|---|
| 5 · 6 | Estado · estado por bits | 0x101D · 0x104A |
| 8-9 | Paneles, en total (0,1 W) | 0x1048 |
| 10, 11 (y 12) | Tensión de la calle, L1 y L2 | 0x131A, 0x131B |
| 13-16 (y 17-18) | Corriente de la calle, con signo | 0x131D, 0x131F |
| 19-22 (y 23-24) | Potencia de la calle, positiva al comprar | 0x1300, 0x1302 |
| 25 · 26 | Carga · tensión de la batería | 0x2000 · 0x2006 |
| 27-30 | Corriente y potencia de la batería (supuesto: en reposo, 0) | 0x2007, 0x2009 |
| 37, 38 | Tensión del lado de la calle | 0x131A, 0x131B |
| 52, 53 | Tensión de BACKUP | 0x1350, 0x1356 |
| 55-58 · 61-64 | Corriente y potencia de BACKUP, L1 y L2 | 0x1351, 0x1357 · 0x1353, 0x1359 |
| 97-98 | La mayor potencia de hoy | 0x103B |
| 99 | Frecuencia | 0x1355 |
| 102 | Permisos de la batería | 0x2002 |

- **Para qué sirve:** hoy cada vuelta son varias preguntas y, con nubes, sol, casa y calle no cuadran entre sí. Con esta, una pregunta de una décima de segundo da el dibujo entero.
- **Qué no trae:** cada string, temperaturas, energía del día ni fallas. Eso seguiría yendo aparte.
- **Ojo:** contesta 252 bytes, más de los 250 que permite Modbus, y no los que se piden. Nuestro lector la rechaza, y hace bien: habría que admitirla solo en este perfil y comprobando que trae justo 126.
- **Falta:** verla con la batería cargando, con otro inversor de la familia y por el cable RS485.

### Fallas: qué bit es cada código

Dos documentos del fabricante, de clientes distintos, dan los mismos bits en las mismas direcciones [19][20]. Un tercer testigo coincide en uno: el dueño de un G3 anota que el bit 28 leído como 32 bits es la memoria interna, o sea el 12 de 0x101E [9]. La letra no viene en esos documentos: se une por el nombre con el manual del gemelo de 48 V [5]. El manual del XTS trae los mismos nombres, sin letra.

**En un XTS solo se ha visto encendida A6** (bit 13 de 0x101F), el 26-dic-2026, a la vez que pasaba a respaldo. Falta ver con qué nombre sale en Noor. A2 se podrá comprobar en el próximo apagón.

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

- **Estado.** 0 inicio, 1 espera, 3 en red, 4 aislado, 5 falla, 9 apagado [9][19][20]. En el XTS se han visto el 3 y el 4. Los de solo red usan otros: 2 en red, 3 falla [8]. No hay número para bypass: el manual le da la misma luz que a la espera, azul fija, así que podría leer 1 (supuesto).
- **Luces del XTS** (manual): azul fija, espera o bypass · verde fija, en red · verde lenta, aislado · roja parpadeando, alarma · roja fija, falla · azul rápida, actualizando.
- **Signo de la batería: + al descargar. Visto en los dos sentidos** el 26-dic-2026. Cargando (4:52 pm), −120 W: los paneles daban 643 y salían 217 a la calle (0x1037) y 243 por BACKUP; sobran 183, que son la carga y unos 63 de pérdidas. Descargando (5:17 pm), +141 W: con 82 de los paneles son 223, y la casa gastaba 219.
- **«Respaldo» no es «sin luz».** A las 5:16 pm el XTS se soltó de la calle con 129,5 V y 60 Hz: estado 4 y A6, «Red anormal». La luz se mira en 0x131A y 0x131B, nunca en el estado. Que va por su cuenta se ve en tres sitios a la vez: 0x101D = 4, la calle a 0 en 0x1300-0x1303, y BACKUP a 120 V (0x1350, 0x1356) en vez de seguir a la calle. Lo mismo pasará unos minutos después de cada apagón: espera 300 s para volver (0x5001).
- **Por qué se soltó: no se sabe.** Volvió solo a los 11 minutos. Está en la [bitácora](weco-xts-bitacora.md).
- **Con poca potencia, las cifras de la calle no son medidas (probable).** En los 12 minutos antes de soltarse, 0x1300 + 0x1302 dio 0 casi siempre y los paneles, justo lo de la casa, mientras 0x1037 decía que entraban hasta 210 W de la calle. Lo comprado hoy no se movió. Se comprueba con el contador.
- **Casa.** 0x130A (L1), 0x130C (L2) y 0x1336 solo cuentan lo que cuelga del lado de la calle, y sin su pinza leen 0. En la instalación vista la casa va por BACKUP. El perfil enseña como consumo 0x130A + 0x130C + 0x1353 + 0x1359, y si suma 0 justo lo da por no medido: con la casa en bypass todos leerían 0 (supuesto). 0x1310 es, según los documentos, el total de ese mismo lado [19][20]; tampoco cuadra (ver los totales).
- **Lo que convierte el inversor** no está en ningún registro: el perfil suma 0x1037 + 0x1353 + 0x1359. Con sol estable da el 98 % de los paneles. Un 0 justo se da por no medido. Al comprar 0x1037 baja de 0; de noche la suma debería quedar cerca de 0, falta verlo.
- **El consumo de hoy no lo da el equipo.** Noor lo saca por balance: paneles + comprado − vendido − cargado + usado. El perfil lo deja ausente y la API hace esa misma cuenta (`balance` en `apps/api/src/dominio/energia.ts`). Con las lecturas reales da 14,1 kWh, y entre dos de ellas sube a 485 W de media, con la casa a 481 y 434 W.
- **La energía de hoy cambia a saltos, cada 5 minutos.** Tres seguidos el 26-dic-2026, entre las 2:15 y las 2:26 pm, con lo vendido a la vez: 13,97, 14,098 y 14,276 kWh. Entre salto y salto no está parada.
- **Lo que sale por BACKUP no es todavía «lo que gastó la casa».** El de hoy, 0x1360, dio 15,84 kWh frente a 15,87 del balance, con toda la casa en BACKUP. Pero el total, 0x1362, da 2.264,87 kWh y el balance de siempre 2.967,7: le falta un 24 %. Sumarle 0x1310 (1.280,81) se pasa: 3.545,7. Probable que algo no se cuente, quizá las horas en bypass, y entonces un día con bypass quedaría corto sin avisar. El consumo del día sigue calculado; 0x1360 sirve para contrastarlo. Si cuadra varios días seguidos, con noche y con apagón, se puede dar por medido. **Pista nueva:** el equipo calcula su autosuficiencia con 0x1360 + 0x1336 hoy y con 0x1362 + 0x1310 en total: 1 − 2.122,78 ÷ 3.545,75 = 40 %, lo que dice 0x2167. Es lo que él llama consumo, aunque de siempre dé un 19 % más que el balance.
- **PV3 da vatios sin nada conectado.** En 45 minutos y 489 vueltas, 50 veces marcó entre 2 y 1.145 W con 0 V y 0 A. Sale cuando PV1 + PV2 suben (34 de 147 vueltas) y casi nunca cuando bajan (2 de 142): es lo que queda de restar medidas de distinto momento (probable), no potencia. PV1 y PV2 siempre dan V × A. De media inflaba los paneles un 0,7 %. El perfil no cuenta una entrada con 0 V. 0x1048 no sirve para comprobarlo: se lee en otra pregunta y con nubes ya ha cambiado; en el único momento estable dio 1.238 W, con 1.213 de PV1 + PV2 y 23 de PV3, así que quizá también lo lleve dentro.
- **Lo producido hoy** sale más bajo en Noor: 12 kWh frente a 12,93. Quita los decimales, igual que 0x1025. Por eso su consumo también queda corto (13,1).
- **La calle.** En las dos lecturas con sol estable, 0x1300 + 0x1302 dio paneles menos respaldo, con 1 W de diferencia y sin pérdidas: probable que el equipo lo calcule en vez de medirlo. 0x1037 más BACKUP sí cuadra con un rendimiento del 98 %, y da unos 100 W menos vendiendo 4,7 kW. Se comprueba con el contador.
- **Celdas y límites del BMS, 0x2017-0x2036.** Ningún documento del fabricante lo trae; lo que se sabe es del dueño de un G3 [9] y del XTS, con la batería en reposo. Las celdas cuadran: 16 × 3,330 = 53,28 V frente a 53,1. El límite de carga (0x2033) da 0 al 98 % **también mientras carga a 2,25 A**, así que no es un tope que se respete sin más. En reposo, la batería no cargaba con el sol sobrando. Los 200 A de descarga no salen ni de la ficha de la batería (320 A como mucho, 157 A normales) ni de la del inversor (180 A).
- **Los bloques no son del mismo instante.** Con nubes, los paneles bajaron 540 W en 3 s dentro de una misma pasada: las potencias de una lectura pueden no cuadrar entre sí.
- **0x139B** es la mitad baja de 0x139A, 32 bits: ver la tabla de arriba. En el Dura-i5 es positivo al comprar [11]; aquí, al vender.
- **Los VA de la casa, 0x134E, 0x1380 y 0x1382** (probable). 0x134E es la suma de los otros dos en seis lecturas, con 0,3 VA de diferencia como mucho, y ninguna línea baja de sus W. La reactiva de L1 no es fija: de 89 a 101 var sin aires y 702 con ellos. Ningún documento los trae: falta compararlos con un medidor. Si un pariente los tiene, no se sabe; por eso están solo en el perfil del XTS.
- **Los amperios de la calle y de BACKUP son W ÷ V** (visto): en 4.788 vueltas, 0,06 A de diferencia como mucho. Con motores, por el cable pasa más: con los aires, L1 marcaba 6,50 A y sus VA entre sus V dan 8,53. En el perfil llevan `calculada: "W/V"`.
- **El factor de potencia, 0x103D, no sirve todavía.** Con 0x1037 y 0x1039 cuadra vendiendo más de 2 kW (0,999, dos veces). Vendiendo 217 W daba 1,000 y la cuenta, 0,868. Comprando no cuadra (−0,820 y −0,821; la cuenta, 0,938 y 0,980), y con la potencia quieta cambia de signo una de cada dos veces. Tampoco es W ÷ VA de la casa. Fórmula sin saber.
- **Descartado:** 0x134F como bus de continua: es la mitad baja de 0x134E. El Dura-i5 daba 0x1307 como bus de continua y 0x2010 como temperatura de batería [11]. En el XTS son la mitad baja de «comprado en total» y de «usado de batería hoy».

**Zonas ya recorridas:** 0x1000-10FF, 0x1300-13FF, 0x1A00-1AFF sin la serie, 0x2000-21FF y 0x5000-511F. Existen 0x1001-105F, 0x1300-133F, 0x134C-13FF, 0x1A00-1A9F, 0x2000-203F, 0x2046-205F, 0x2080-20BF, 0x2100-219F, 0x21B4-21BF, 0x5000-509F y 0x5100-511F. `pnpm lab recorrer --puerto ble --perfil weco-xts` las lee todas de una pasada.

**Ya no queda zona por recorrer** de las que se habían pensado. Vacías: 0x1100-1247, 0x1250-12FF, 0x1460-14FF y 0x2200-22FF. **Nunca:** 0x3000-0x31FF y 0x6000-0x60FF, donde se enciende y se apaga.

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

1. La tensión de la batería y los totales de siempre.
2. Si la calle que dice el equipo es la del contador.
3. Si el borne RS485 contesta a lecturas, y si comparte línea con el módulo.
4. Ver encendida una falla y comprobar que su bit es el documentado.
5. A qué hora pone a cero el equipo los contadores del día. El reloj de Noor va una hora atrás; si el del inversor también, sería a la 1:00.
6. Quién hace el módulo.
7. Por qué se soltó de la calle el 26-dic-2026 a las 5:16 pm, y si se repite.
8. Cuál de los dos límites de descarga vale con red y cuál sin ella (0x211B y 0x214A). Se ve en Noor: «OnGrid DOD» y «OffGrid DOD».
9. **Para un técnico de Electsun:** ¿el XTS tiene en marcha la detección de aislamiento y la de fuga a tierra?, ¿dónde se ve? ¿A qué frecuencias se desconecta de la calle? Mientras, 0x5117, 0x5118, 0x5002 y 0x5003 no se interpretan.

## 6. La familia: qué otros WeCo son de Senergy

WeCo no lo declara de ninguno. Se comparan la ficha y la lista de fallas de cada manual con el catálogo de Senergy [24].

| WeCo | Senergy | En qué se ve | Certeza |
|---|---|---|---|
| **XTS** 8/10/12K, fase partida | SE 8/10/12KHB-T2 | apartado 1, y leído en un XTS-8K | visto |
| **XTR-3 LV** 6/8/10/12/15/20K, trifásico de 48 V | SE 6/8KHB-D3/LV y 10/12/15/20KHB-T3/LV | 460×742×266 mm, 380 A, 4.300 y 8.500 W por fase, paso de 45 A, 20 A por MPPT; mismas fallas [25] | confirmado que coinciden; que hable igual, probable |
| **ESX** 3/3.6/4.6/5/6K, monofásico de 48 V | SE 3-6KHB-D1/LV | 377×452×206 mm, 20 kg, 75/110/135 A, 18 A por MPPT; mismas fallas, incluidas las de paralelo [26] | confirmado que coinciden; que hable igual, probable |
| **STK** 10/15/20 y 30/40/50, trifásico **sin batería** | SE 10/15/20KTL-D3/G2 y 30/40/50KTL-T3/Q3/G2 | 398×460×190 mm con 18,7 y 20,1 kg; 635×530×224 mm; corrientes iguales [27] | confirmado que coinciden; su mapa es el de solo red, no este |
| **XT** 6-16K, **XTE** 6-10K, **ESY** 3-10K, **H-ESY** 6-15K | ninguno | otra lista de fallas y otras medidas. La lista empieza igual en los cuatro (0, descarga excesiva; 1, sobrecarga; 2, batería desconectada), y «PV Isolate low» es la 38 en XT, ESY y H-ESY | confirmado que no son de esta familia; XT, probable Megarevo; los demás, probable |
| **TK** 4-50K | ninguno | una tercera lista de fallas | confirmado que no comparte lista; quién lo hace, sin saber |
| **EK** 75-125K | ninguno en el catálogo | solo se ha mirado la ficha | sin saber |
| **HYBO** | | sin mirar | sin saber |

De otras marcas, con el mapa leído por sus dueños: Duracell Dura-i y Dura-i G3 [6][9], SunGoldPower SGN-KHB [10], CYG Skyline [6].

**Preguntas para WeCo o su distribuidor:** quién fabrica TK, EK y HYBO · qué nombre da por Modbus un XTS-10K, un XTS-12K, un XTR y un ESX (0x1A00) · si XTR y ESX tienen Bluetooth propio como el XTS.

### Cómo están los perfiles

- `senergy.json`: lo común, tres fases y tres entradas. Sirve para leer uno que no se conoce.
- `weco-xts.json`: hereda, quita la tercera fase y dice en qué se reconoce cada tamaño. **Lo visto en un equipo real va en la variante XTS-8K** (`vistos`), con su bitácora: ni el 10K, ni el 12K, ni los gemelos lo heredan, y hay prueba.
- El modelo sale de lo que el equipo dice al conectar: nombre, potencia, fases y entradas. Si algo se contradice o no consta, se lee con lo común y se dice «WeCo, modelo sin confirmar». Sin su nombre no se sabe ni la marca: «familia Senergy, modelo sin confirmar».
- Uno de solo red (0x1A5A = 0) se rechaza: con este mapa daría una batería al 0 %.
- XTR y ESX no tienen perfil propio: no se ha leído ninguno. Entrarían por la base.
- Al cambiar `senergy.json`, sube también la versión de los que lo heredan.

## 7. Leer otro inversor de esta familia

**Solo equipos cuyo dueño lo haya autorizado, y siempre solo lectura.**

1. **Antes:** permiso del dueño y foto de la etiqueta. La serie no va al repo ni a los mensajes.
2. **Buscarlo:** `pnpm lab mirar`. Tiene que salir `BLE` y 6 caracteres; `WN…` es el módulo Wi-Fi y `WB…` la batería. Nadie más conectado por Bluetooth.
3. **Una pasada y nada más:** `pnpm lab leer --puerto ble --perfil weco-xts --todo`, o `--perfil senergy` si no es un XTS. Por cable, la [guía](../guia-prueba-inversor.md).
4. **A la vez, capturas de su app.** Sin ellas no se puede dar nada por visto.

**Comprobar la primera vez**

| Qué | Dónde | Bien si |
|---|---|---|
| Quién es | 0x1A00, 0x1A46, 0x1A48, 0x1A3B | nombre, potencia, fases (1, 2 o 3) y entradas son los de la etiqueta |
| Que es híbrido | 0x1A5A | 2 o 3 |
| Calle | 0x131A y 0x1338 | tensión de fase a neutro y 60 Hz |
| Paneles | V × A de cada entrada | da sus W |
| Batería | 0x2006 y 0x2000 | tensión y carga de su app; en los de alta tensión, cientos de voltios |
| Signos | 0x1300 y 0x2009 | calle + al comprar, batería + al descargar |
| Consumo | suma de respaldo y lado de la calle | se parece al de su app |

**Anotar** en una bitácora nueva, `docs/investigacion/<modelo>-bitacora.md`: modelo y versiones de programa, fecha y hora, qué daba la app en ese momento, qué cuadró y qué no, y qué no contestó. Sin serie, nombre ni dirección.

**Después:** una variante (o un perfil que herede de `senergy`) con su nombre, potencia, fases y entradas, `sin` para lo que no tenga y `vistos` solo con lo que cuadró en ese modelo.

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
21. [dfch/BydCanProtocol](https://github.com/dfch/BydCanProtocol), MIT: las tramas CAN de una batería BYD, byte a byte. Su 0x35A en reposo también es todo 0xAA
22. [Low Voltage Battery System CANBUS Protocol V1.3](https://akkudoktor.net/uploads/short-url/dwFYBPwjnfia9tSuhUopj9uGX2u.pdf), tabla 5, el que usan Pylontech y compatibles
23. [Solor_Energy_Backend](https://github.com/Saif-Ul-llah/Solor_Energy_Backend), ISC: servidor para equipos Senergy que da nombre a algunos ajustes. Sin comprobar en un equipo; solo para contrastar
24. [Catálogo Senergy 2026](https://www.senergytec.com/wp-content/uploads/2026/09/2026-Senergy-Catalogue-EN-V2%EF%BC%88%E6%B8%85%E6%99%B0%E7%89%88%EF%BC%89.pdf), versión inglesa V2, p. 10-30
25. [WeCo XTR-3 LV](https://wecobatteries.com/product/xtr-3-lv/): ficha y manual V1.2, apartado de alarmas
26. [WeCo ESX](https://wecobatteries.com/product/esx/): manual
27. [STK 10-20 kW](https://wecobatteries.com/product/stk-series-10-15-kw/) y [STK 30-50 kW](https://wecobatteries.com/product/stk-series-30-50-kw/): fichas. Lo demás de WeCo, en su [página de productos](https://wecobatteries.com/products/): manuales de XT, XTE, ESY, H-ESY y TK, y ficha de EK
28. [Ajustes acordados para IEEE 1547-2018 en Massachusetts](https://www.mass.gov/doc/tsrg-special-meeting-attachment-agreed-upon-settings-capabilities-operational-modes/download): los de frecuencia de fábrica

Manual y ficha del XTS (10-jul-2026): fuera de git, en `~/Proyectos/electsun-home-material/weco-xts/`.
