# Prueba con el inversor real

El programa **solo lee**: no puede cambiar nada en el inversor.

## ⚠️ Primero, el cable

1. **Foto** de la placa del modelo y de todos los puertos.
2. **Multímetro** en el puerto del inversor, antes de enchufar: ningún pin de 5 V o 12 V puede llegar a A o B.
3. **Empieza sin GND.** En el Luxpower SNA el pin 7 es RS485-B, no GND.
4. Los pines cambian entre revisiones: manda lo que diga el equipo, no esta tabla.

| Marca | Puerto | A | B | Prohibido |
| --- | --- | --- | --- | --- |
| Luxpower LXP / GEN, Ion 12K | RJ45 «INV485» (o bornes «Meter 485» si no hay medidor) | 2 | 1 | Batería, «Parallel» |
| Luxpower SNA | RJ45 «CT» | **8** | **7** | «BAT COM», «Parallel» |
| Deye | RJ45 «Modbus»; si no hay, «RS485» o «BMS» con 1 y 2 libres | 2 | 1 | «Meter-485» (**5 V en el 3**), DRM |
| WeCo XT | «RS485». **Su manual no da los pines: medir antes** | ¿7? | ¿8? | BMS, CAN, Type-C |
| WeCo XTS | Borne verde «RS485», dentro. [Lo cablea un técnico](cable-weco-xts.md) | 1 | 2 | BMS, PARAL, RSD, DRMS, COM1 |
| Huawei SUN2000 L1 / LC0 | COM | 2 | 1 | Pines 3 y 4, puerto del dongle |
| Solis | COM del dongle (**no es USB: no lo enchufes a la PC**) | ver manual | ver manual | RJ45 DRM (lo apaga), «CT» |

El cable de la guía de armado (A al 2, B al 1) sirve para LXP, Ion y Deye. Para SNA hay que cambiar los bornes.

**WeCo:** la garantía extendida puede exigir que siga conectado a internet. Pregunta a los jefes antes de quitarle el módulo.

## Qué llevar

Legion cargada y su cargador · adaptador USB-RS485 · los dos breakouts · cable de red corto y par trenzado · destornillador fino · multímetro · teléfono para fotos.

## En casa

Abre una terminal en la carpeta del proyecto y escribe `pnpm lab puertos` con el adaptador enchufado. Tiene que salir ✔. Si no, dice qué escribir. No hace falta reiniciar.

El adaptador tiene que tener bornes **A y B** (o D+ y D−). El FTDI FT232R del 26 de diciembre abre y transmite bien en la Legion; ese chip también va en adaptadores RS232 y TTL, que no sirven.

## Frente al inversor

1. Haz los pasos del cable.
2. Quita el dongle Wi-Fi (Luxpower, Deye, Solis). En Deye, mira que «Modbus SN» no sea 0.
3. Conecta el adaptador y escribe:

   ```sh
   systemd-inhibit --what=sleep:idle pnpm lab
   ```

4. Primero escucha y luego pregunta si puede seguir: escribe «sí». En menos de un minuto dice la marca y enseña los valores. **Compáralos con la pantalla y hazle una foto en ese momento.** Un «?» marca un dato dudoso.
5. Cuando diga «Vigilando cambios», enciende una carga grande.
6. Al terminar (unos 3 minutos; 6 si no conoce la marca), dice en qué carpeta quedó todo. Vuelve a poner el dongle y comprueba que conecta.

Ctrl-C para cuando quieras sin perder nada. Repetir no borra lo anterior: cada vez es una carpeta nueva.

## WeCo XTS

**El módulo Wi-Fi se queda puesto.** No uses `pnpm lab` a secas con este inversor.

### Por Bluetooth, sin abrir nada

Con el portátil a un par de metros y el Bluetooth encendido. Tarda medio minuto.

```sh
pnpm lab leer --puerto ble --perfil weco-xts
```

Enseña lo que va a leer y espera tu «sí». Pregunta primero una sola cosa, la tensión de la calle; si no la contesta bien, para ahí. Si contesta, lee lo demás una vez y suelta el inversor. Con `--todo` lee el mapa entero.

Para ver también lo que aún no tiene nombre, `pnpm lab recorrer --puerto ble --perfil weco-xts`: todo lo que se sabe que existe, en unos 15 segundos, sin la serie. Con una zona detrás (`recorrer 5000-511F`), esa; si no le da tiempo en un minuto, dice por dónde seguir. Para si cambia el estado del inversor o sale una falla. Dos pasadas se comparan con `pnpm lab comparar`.

Abre Noor a la vez y **haz una captura en ese momento**.

- **No se oye ningún inversor:** acércate y repite. Se llama `BLE` y seis caracteres más.
- **Se oyen varios:** elige con `--puerto ble:NOMBRE`.
- **Sin respuesta, o para a la primera:** no repitas a ciegas. Guarda la carpeta que dice al final.
- Para cortar, Ctrl-C y espera: tarda unos segundos en soltarlo. Si se apagó a medias, `bluetoothctl disconnect`.

**Verlo en vivo**, una vuelta por minuto, en la consola:

```sh
pnpm run link --origen real --puerto ble
```

Con `--seguido`, cada 5 s; pero entonces ningún teléfono puede conectarse. Mientras está en marcha no uses `leer`. Se para con Ctrl-C.

### Por el cable

El cable lo pone un técnico: [cable-weco-xts.md](cable-weco-xts.md). Aquí empieza lo que se hace desde fuera, con la tapa cerrada. Estas tres órdenes y en este orden.

**1. Escuchar.** No transmite nada. Tarda 5 minutos.

```sh
pnpm lab escuchar --perfil weco-xts
```

- **SILENCIO:** sigue con el paso 2.
- **HAY ALGUIEN HABLANDO:** no preguntes. Déjalo escuchando más rato (`--segundos 1800`): descifra solo lo que oye.
- **HAY SEÑAL, pero no se entiende:** intercambia A y B y vuelve a escuchar.

**2. Primer contacto.** Enseña las 10 lecturas que va a hacer y espera tu «sí». Las hace una vez, una por segundo, y para.

```sh
pnpm lab contacto --perfil weco-xts
```

Abre Noor a la vez y **haz una captura en ese momento**.

**3. Lectura completa**, solo si lo anterior cuadra con Noor. Una pasada y para.

```sh
pnpm lab leer
```

Todo queda con su hora, en crudo y descifrado, en `~/Proyectos/electsun-home-material/capturas-rs485`. Lleva el número de serie: no se comparte tal cual.

### Si no responde por el cable

Un cambio cada vez. Después de cada uno, repite el paso 1 (basta con `--segundos 60`) y el 2.

1. Intercambia A y B en el adaptador. No daña nada.
2. Mira que el cable esté en los bornes 1 y 2 del conector **RS485**, no en PARAL ni RSD. Para eso hay que abrir: con el técnico y el inversor apagado.
3. Para ahí y avísanos. No pruebes otras velocidades ni direcciones.

### Qué capturar de Noor, con la hora

Apunta la hora del teléfono: el reloj de Noor puede ir una hora atrás.

- «Inverter info» entera: modelo, versiones y potencias.
- «Running Info» entera: paneles, batería, red, casa por fase y «External Load Power».
- La pantalla principal, con las flechas.

## Qué anotar de la pantalla, con la hora

Modelo y versión · W de paneles · % , V y W de batería, y si **carga o descarga** · V y W de red, y si **compra o vende** · W de la casa · kWh de hoy · alarmas.

¿Un número no cuadra? `pnpm lab volcar` y enseguida `pnpm lab adivinar "53.2 V"`.

**WeCo XT:** si dice «responde como un Megarevo», es una deducción nuestra. No des por bueno ningún valor sin compararlo.

## Si no responde

El primer intento tarda medio minuto. Haz un cambio cada vez y pulsa Enter:

1. Intercambia A y B.
2. Revisa el puerto y los pines en la tabla.
3. Comprueba que el dongle está quitado.

Después, `l` prueba todas las velocidades e ID (2 minutos) y `e` escucha si ya habla otro equipo en ese cable.

### Si el RS485 no responde de ninguna forma

| Marca | Otra vía |
| --- | --- |
| Luxpower, Ion | Escuchar junto al dongle con `pnpm lab escuchar` (no transmite). Su Wi-Fi local usa otro protocolo, aún sin hacer |
| Deye | Dongle por red: `pnpm lab --puerto modbus-tcp://IP`. Si solo abre el 8899, aún sin hacer. El DB9 es RS-232 y lleva 12 V: **no conectar** |
| WeCo | El puerto del módulo Wi-Fi lleva 5 V: no enchufar nada ahí |
| Huawei | `pnpm lab --puerto modbus-tcp://IP:502`, o por su Wi-Fi `modbus-tcp://192.168.200.1:6607`; lo habilita el instalador |
| Solis | Algunos dongles: `pnpm lab --puerto modbus-tcp://IP` |
| Fronius | Sin perfil todavía; por red tiene datos de solo lectura |

---

**Legion.** ModemManager está parado; si se activa, el laboratorio avisa. Pendiente, sin aplicar: añadir `ENV{ID_MM_PORT_IGNORE}="1"` en `/etc/udev/rules.d/70-electsun-rs485.rules`.
