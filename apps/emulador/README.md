# Emulador de planta

Tres casas ficticias de Santo Domingo que responden por un puerto serie virtual como lo haría su inversor. Todo lo que sale de aquí es «emulado».

```
pnpm emulador                                   # desde la raíz; Ctrl+C para parar
pnpm --filter @electsun/emulador historico --meses 6
```

Necesita `socat`. La primera vez simula cada planta desde su instalación (unos segundos); después retoma lo guardado en `DATOS_DIR/emulador`.

| Planta | Inversor | Puerto (`DATOS_DIR/puertos/…`) | Particularidad |
| --- | --- | --- | --- |
| `casa-hibrida` | Luxpower LXP-LB-US 12K | 19200 8N1, ID 1 | 11,8 kWp, 16 kWh. Admite la trama estándar y la propia con número de serie |
| `casa-inyeccion` | Huawei SUN2000-5KTL-L1 | 9600 8N1, ID 1 | 6 kWp, sin batería. De noche se apaga y no contesta, como el real |
| `casa-deye` | Deye SUN-8K-SG05LP1 | 9600 8N1, ID 1 | 7 kWp, 10 kWh, apagones casi a diario |

Esos son los equipos de fábrica. Cada edificio trae además otras marcas, con los datos de su ficha técnica (el enlace está en las `notas` de `plantas.json`; lo que no dice la ficha va como supuesto):

| | Luxpower | Deye | Otras |
| --- | --- | --- | --- |
| Villa | LXP-LB-US 12K y 2 × Li 15 kWh | SUN-12K-SG05LP2-US y SE-F16 | WeCo XTS-12K y 16K0-LV |
| Casa | SNA-US 6K y 2 × Li 5 kWh | SUN-6K-SG03LP1-EU y 2 × SE-G5.1 Pro-B | Solis S6-GR1P5K, sin batería |
| Finca | LXP-LB-US 8K (ID 2) y Li 11,8 kWh | SUN-8K-SG05LP1 y 3 × SE-G5.1 Pro-B | WeCo XT-6K y 16K0-LV |

Se cambian desde la consola o con `{"combinacion": "deye"}`. El puerto y el edificio son los mismos: cambia quien contesta, con su perfil, su velocidad y sus totales. `node herramientas/reconocer.mjs` pone el Link de verdad a reconocerlas todas.

Las plantas se describen en `plantas.json` (o el archivo de `EMULADOR_PLANTAS`); `escena` es el edificio con que se dibujan. Los registros salen de `packages/profiles`: si se corrige un perfil, el emulador contesta con la corrección.

## Consola

Abre `http://127.0.0.1:8091` con el emulador en marcha: la planta con su cielo, la energía por dentro y el cable con cada trama. El sol se arrastra para mover la hora. Vive en `apps/consola`; se monta sola la primera vez y cuando cambia su código.

Si ningún Electsun Link lee la planta, «Preguntar» arranca un lector con el mismo paquete `modbus`: abre el puerto, pregunta y solo lee. Calla solo cuando nadie mira.

## Control

En `http://127.0.0.1:8091` (`EMULADOR_PUERTO`), solo desde esta máquina y, si es una página, solo desde la propia consola.

| Ruta | Qué da |
| --- | --- |
| `GET /plantas`, `GET /plantas/:nombre` | Estado (`EstadoEmulador`) |
| `POST /plantas/:nombre` | Cambios (`EntradaEmulador`) |
| `GET /plantas/:nombre/detalle` | Todo lo que sabe el modelo. Tipos en `src/detalle.ts` |
| `GET /plantas/:nombre/vivo` | SSE: `detalle` dos veces por segundo y tras cada cambio, y `trafico` (tramas Modbus) según pasan |
| `GET /plantas/:nombre/dia` | Curva del día simulado, cada cinco minutos |
| `GET /plantas/:nombre/perfil` | El perfil con que contesta |
| `POST /plantas/:nombre/lector` | `{"activo": true}` pone a alguien a preguntar. 409 si ya lee un Link |
| `GET /lugares` | Edificios y combinaciones, para elegir |
| `GET /plantas/real` y sus `/vivo` y `/perfil` | La ventana del Link que lee el inversor real. Solo `GET`: lo demás da 405 |
| `GET /plantas/real/dia` | Lo leído hoy, en medias de cinco minutos. Lo que no se leyó no está. Se guarda en `DATOS_DIR/inversor-real.json`, para que recargar o reiniciar no lo borre |
| `GET /estado` | Memoria y cuentas de cada puerto. **`escrituras` debe ser siempre 0** |

- `velocidad`, `pausado` y `hora` sacan a la planta de la hora real. `{"hora": null}` la devuelve, como si nada hubiera pasado, salvo los totales: nunca retroceden.
- `nubes` y `aparatos` (`{"bomba": true}`) mandan hasta la medianoche simulada y viajan con la hora si se mueve; `null` los devuelve a su costumbre. `redPresente: false` corta la luz hasta que se devuelva; `true` termina también un apagón natural.
- Una planta en otra hora no se guarda al parar: al arrancar vuelve a la hora real.

- `bateria: ["celda_floja", "caliente", "corte"]` es la lista entera de lo que le pasa a la batería: una celda que se separa, que se calienta, o que está en el corte de descarga.
- Solo en el WeCo XTS: `codigos` enciende y apaga avisos por su código (`{"C8": true, "A2": false}`), `modo` cambia el modo de trabajo (`auto`, `horario`, `bateria`; `null`, el de fábrica) y `radio` maneja el Bluetooth simulado (`{"activa": true, "senal": -91}`, `{"cortar": true}`). En otro inversor dan 400.
- `cable` toca la línea: `baudios`, `id`, `ruido`, `perdidas` y `suelto`. `{"internet": false}` corta la salida del Link; hace falta `EMULADOR_SALIDAS`.

## Con el Electsun Link

| Variable | Para qué |
| --- | --- |
| `EMULADOR_VENTANAS` | Primer puerto de las `--ventana` de los Link, uno por planta en su orden. Así la consola enseña qué hace cada uno |
| `EMULADOR_SALIDAS` | Primer puerto de un paso TCP hacia el broker, uno por planta. El Link lo usa en `MQTT_URL` y desde la consola se le puede cortar |
| `LINK_REAL_URL` | Ventana del Link que lee un inversor real (`http://127.0.0.1:8092`). Solo se le pide lo que ya leyó. Sin ella no hay planta «Real»: una demo de prueba no copia los datos de una casa sin que se le diga |
| `LINK_REAL_NOMBRE` | Cómo se llama en la consola. Sin él, «Inversor real». Va en `.env`, nunca en el código |
| `LINK_REAL_BATERIA_KWH` | Lo que le cabe a su batería. El inversor no lo dice: sin este dato la consola no enseña lo guardado en kWh, cuánto dura ni los ciclos |
| `LINK_REAL_BATERIA_RESERVA` | Hasta qué % baja su batería en un apagón: `10`. Se descuenta de cuánto dura. Vacío es que no se sabe, y entonces no se dice cuánto dura |
| `LINK_REAL_ESCENA` | El edificio con que se dibuja: `casa` si no se dice |

La app de los Link (`apps/banco`) lleva el emulador dentro: `arrancar({ rutas })` le deja contestar antes que él a sus propias direcciones, con el mismo control de quién pregunta. Las páginas solo se dejan meter en un marco del mismo origen.

**El emulador no abre nunca el puerto del adaptador real.** El único que habla con ese inversor es el Link; aquí solo se mira por su ventana.

## Como un equipo real

- Los bytes salen al paso de la línea. Si el lector abre el puerto a otra velocidad, no hay respuesta. La paridad no se puede comprobar en una terminal virtual.
- Dirección que no existe: excepción 02. Demasiados registros: 03. Otro ID: silencio. Consultas más seguidas de lo que admite el perfil (`pausaMs`): silencio.
- Una función de escritura se rechaza con la excepción 01, se anuncia en rojo y se cuenta.
- `modbus.imperfecciones` en `plantas.json` añade ruido, respuestas perdidas, retrasos y eco.
- `modbus.otros: [2, 3]` cuelga del mismo cable más inversores iguales, en esas direcciones y cada uno con su serie. Con `--ids 1,2,3` el Link los lee por turnos; una dirección que no esté hace de inversor callado.

## El WeCo XTS

El de la Villa se comporta como uno de verdad leído en vivo. Lo medido está en `docs/investigacion/weco-xts-bitacora.md`; lo que allí no está, en `src/xts.ts` y `src/averias.ts` como supuesto.

- Los valores no son del mismo instante: con nubes, paneles, casa y calle no suman. Los contadores de energía suben a saltos de cinco minutos.
- Calle, casa y salida van por fase, a unos 130 V. La tercera entrada está libre y a ratos deja restos de vatios.
- Sale con «Prioridad a la batería»: carga con el sol y con la calle, y solo la usa si no hay otra cosa. El horario del modo por horario es supuesto (carga de 12 a 6 am y descarga de 6 a 10 pm). Los otros dos modos del registro no salen en el manual y no se ofrecen.
- Responde lo que cuenta su BMS (0x2017 a 0x2035): celdas, temperaturas, límites y estado.
- Autoconsumo y autosuficiencia (0x2160 a 0x2167, y 0x1368 en kWh) salen de sus contadores, sin decimales. Las protecciones de la calle, 0x5000 a 0x511F, son las que tenía el real: se leen, pero la planta no se gobierna con ellas.
- 0x211B, 0x214A, 0x5002, 0x5003, 0x5006, 0x5007, 0x5117 y 0x5118 contestan las mismas palabras que el real. Van sin interpretar: no se saca nada de ellas.
- `{"codigos": {"A6": true}}` lo suelta de la calle con luz, como se vio el 26-dic-2026: estado 4, calle a 0 W con sus 130 V, BACKUP a 120 V y la batería dando lo que falte. Al quitarlo espera sus 300 s, con el aviso puesto (supuesto), y vuelve solo.
- Cada aviso enciende su bit en 0x101E, 0x101F, 0x1020 o 0x2013. Lo que le hace a la planta es supuesto, por su clase y su gravedad: una falla del equipo lo para.
- Por Bluetooth lo lee un Link simulado dentro de este proceso (`src/radio.ts`), con sus tiempos: unos 9 s en conectar y 90 ms por pregunta. A menos de −95 dBm empieza a fallar y a −98 se corta. No toca el Bluetooth de la máquina ni se anuncia a nadie.

## Simplificaciones

- Consumo, nubes y apagones son funciones de la semilla y la hora, ajustadas a mano a lo habitual en el país, no a mediciones.
- Las sombras restan luz al string entero; no se modelan los diodos de paso.
- El salto a respaldo es instantáneo y no hay arranques de motor que sobrecarguen el inversor.
- El consumo propio de los inversores es supuesto, y en Luxpower y Huawei también la corriente por MPPT y la tensión de arranque: está anotado en `plantas.json`.
- `panel_sucio` no tiene alarma en ningún perfil, y `string_caido` solo en Huawei y en el WeCo XTS: se notan en las medidas.
- El histórico y la puesta al día usan pasos de un minuto; en vivo son de un segundo, y de diez o más al acelerar.
