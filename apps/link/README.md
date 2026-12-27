# @electsun/link

El dispositivo que lee el inversor y lo cuenta al servidor. Hoy vive en la Legion; mañana, en un ESP32 con los mismos perfiles. Solo lee: el bloqueo está en `packages/modbus/src/bloqueo.ts`.

```sh
pnpm run link --origen real                                             # el adaptador USB-RS485
pnpm run link --origen emulado --puerto datos-locales/puertos/casa-deye # emulador
pnpm run link --origen real --puerto ble                                # el Bluetooth de un WeCo XTS
```

Con `run`: `pnpm link` a secas es otra orden de pnpm. `--puerto` acepta también `modbus-tcp://ip` (los adaptadores RS485 por red, en su modo Modbus TCP). `--origen` es obligatorio: el Link no adivina si los datos son reales.

## Variables (`.env`)

| Variable | Para qué | Si falta |
| --- | --- | --- |
| `CLAVE_ALTA` | Presentarse a la API | No pide el alta |
| `API_URL` | API, con `/api` | `http://API_HOST:API_PUERTO/api` |
| `MQTT_URL` | Broker | `mqtt://MQTT_HOST:MQTT_PUERTO`. Si `API_URL` es `https://…`, `wss://…/mqtt` en esa misma dirección |
| `URL_APP` | Dirección del código QR | `http://API_HOST:API_PUERTO` |
| `DATOS_DIR` | Guarda todo en `DATOS_DIR/link` | `./datos-locales` |

Para que el QR sirva desde un teléfono, `URL_APP` tiene que ser la dirección de Tailscale.

## Alta y vinculación

1. La primera vez crea `identidad.json` (permisos 600): `linkId`, clave y código de 6 cifras. Bórralo solo si quieres un Link nuevo.
2. `POST {API_URL}/links/alta` con `x-clave-alta`. Insiste hasta lograrlo, salvo que la clave sea mala.
3. Entra al broker con usuario `linkId` y su clave.
4. El cliente escanea el QR `URL_APP/vincular?l=…#c=…` o escribe el código. El código va tras la almohadilla para que no llegue a los registros del servidor web; los Links ya puestos, con `&c=…`, siguen valiendo.

## Varios inversores en el mismo cable

```sh
pnpm run link --origen real --ids 1,2,3
```

Cada uno con su dirección Modbus, puesta antes en su pantalla. No las adivina. Los lee por turnos, todos a la misma velocidad y paridad; a uno que calla solo le pregunta cada 30 s, para no hacer esperar a los demás. Por Bluetooth, uno solo. La ventana local enseña el primero que contestó.

## Cómo se comporta

- Lee cada 5 s lo rápido y cada 60 s lo lento. Si el inversor exige más pausa, manda el inversor.
- Sin servidor guarda en disco hasta 50 000 mensajes (casi 3 días) y luego los entrega en orden. Si se llena, pierde lo más viejo. Nada se da por entregado sin la confirmación del broker (QoS 1), así que puede repetir alguno: el servidor descarta repetidos por hora.
- Sin adaptador o sin inversor, espera y vuelve solo. Avisa una vez al perderlo y otra al recuperarlo.
- Una alarma se cuenta al aparecer y al irse. Un fallo de lectura no la apaga. Las activas se repiten cada minuto, al reconectar y tras `identificar`; se guardan en `activos.json`, y al reiniciar se cierra lo que ya no esté.
- Un inversor de inyección que de noche deja de contestar no es una avería: publica `inversorDormido`.
- Una sola marcha por carpeta de datos: el segundo Link se detiene y lo dice.
- Sin `--puerto` elige el alias `/dev/electsun-rs485`; si no, un conversor serie conocido. Cualquier otro USB con puerto no lo toca.
- Con un inversor real oye el cable 5 s antes de preguntar. Si otro equipo ya pregunta (un dongle, otro Link), espera y lo dice. Si aparece después, descarta las lecturas mezcladas y a la tercera suelta el cable. `--compartido` pregunta igual, pero sigue descartando lo mezclado.
- Si el disco falla, lo avisa y sigue leyendo; se pierde lo que no llegue al servidor.
- Órdenes: `identificar`, `escaneo_profundo`, `ritmo`. No existe ninguna de escritura.
- El número de serie va en `equipo` y en el escaneo profundo, no en cada lectura.
- Si contesta un equipo sin perfil, no inventa valores: publica `perfil: null` y deja libre el puerto.

## Por Bluetooth

`--puerto ble` lee un WeCo XTS por su propio Bluetooth, sin cable ni emparejar. Si se oye más de uno, `--puerto ble:NOMBRE`.

- **A ratos:** cada 60 s como mínimo busca, conecta, hace 7 preguntas y suelta: unos 9 s ocupado, 2 de ellos soltando (BlueZ no lo hace antes). Conectar puede tardar otros 12, con el inversor todavía libre. Entre medias cualquiera puede conectarse. `--ritmo` y la orden `ritmo` no bajan de ahí, y `identificar` y `escaneo_profundo` no abren conexiones.
- **Solo lee:** función 03, escribiendo solo en `FF11` dentro de `FF10` (`packages/modbus/src/bluetooth.ts`).
- **Seguido (`--seguido`):** no suelta. Cada 5 s pregunta lo que se mueve (5 preguntas: paneles, inversor, casa, calle y batería) y cada 60 s también lo demás (8). Una pregunta a la vez y 0,3 s de aire después de cada respuesta. `--ritmo` y la orden `ritmo` no bajan de 5 s.
  - **Nadie más puede conectarse mientras tanto.** Suelta 15 s antes de cada media hora.
  - Si el inversor calla, deja esa vuelta y se espacia: 10, 30 y 60 s. También se espacia si tarda. Con 6 vueltas buenas seguidas vuelve a apretar un paso.
  - Con tres fallos seguidos, o tres cortes en 10 minutos, suelta y vuelve a la vuelta por minuto. Lo intenta otra vez cuando 10 de esas salen bien, o una si lo que pasaba es que no se le oía.
  - Al servidor va cada vuelta, como por cable: unos 23 MB al día, que se borran a los 3 días. Sin servidor, la cola guarda 2,9 días.
- **Si no lo oye** (lejos, apagado, o con un teléfono conectado) no publica nada y prueba al minuto, a los 2 y cada 5. A la tercera lo cuenta como falta de comunicación. El hueco se queda como hueco.
- **Si se corta a mitad**, tira la vuelta entera.
- **Los bloques no son del mismo instante:** paneles, inversor, casa y calle se preguntan seguidos, en unos 2 s (1,2 en seguido). Con nubes o al encenderse algo grande pueden no cuadrar.
- **Si otro programa de esta máquina ya está conectado**, ni lo usa ni lo corta.
- La serie se lee una vez para comprobar que es la del nombre. No se manda, no se guarda en el registro y sus tramas no salen en la ventana. Con `--grabar` sí queda en el archivo.
- Para pararlo, Ctrl-C una vez: tarda unos segundos en soltar. Con `kill -9` la conexión se queda abierta; `bluetoothctl disconnect` la cierra.

Pide un Linux con BlueZ, encendido y cerca. Sirve para ver el equipo en vivo, no como instalación fija.

## La ventana

Con `--origen real` abre `http://127.0.0.1:8092` (`--ventana` o `LINK_VENTANA` la cambian; `0` la cierra). Solo contesta GET y solo desde esta máquina: `/estado`, `/perfil` y `/vivo` (SSE con `estado` y `trafico`). Tipos en `src/ventana.ts`. Además de lo que lee, dice cómo va la conversación (`enlace`: cortes, señal, tiempos) y cómo está la máquina (`maquina`, cada 15 s), sin nada que la identifique; eso no va al servidor. La consola del emulador la usa para enseñar el inversor real como una planta más. No tiene ninguna ruta que cambie algo.

## Node

`devEngines.runtime` hace que pnpm descargue Node 24 solo para el laboratorio y el Link; después funciona sin internet. Con Node 26, `serialport` 13 retiene respuestas. El arreglo de `packages/modbus/src/transporte.ts` se queda como segunda defensa.

## Dejarlo siempre encendido

```sh
mkdir -p ~/.config/systemd/user && cp apps/link/electsun-link.service ~/.config/systemd/user/
systemctl --user daemon-reload && systemctl --user enable --now electsun-link
journalctl --user -fu electsun-link
```

Revisa antes `WorkingDirectory`. Para que siga sin sesión abierta: `loginctl enable-linger`. El laboratorio y el Link no pueden usar el puerto a la vez: para uno antes de abrir el otro.
