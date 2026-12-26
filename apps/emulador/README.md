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
| `GET /estado` | Memoria y cuentas de cada puerto. **`escrituras` debe ser siempre 0** |

- `velocidad`, `pausado` y `hora` sacan a la planta de la hora real. `{"hora": null}` la devuelve, como si nada hubiera pasado, salvo los totales: nunca retroceden.
- `nubes` y `aparatos` (`{"bomba": true}`) mandan hasta la medianoche simulada y viajan con la hora si se mueve; `null` los devuelve a su costumbre. `redPresente: false` corta la luz hasta que se devuelva; `true` termina también un apagón natural.
- Una planta en otra hora no se guarda al parar: al arrancar vuelve a la hora real.

## Como un equipo real

- Los bytes salen al paso de la línea. Si el lector abre el puerto a otra velocidad, no hay respuesta. La paridad no se puede comprobar en una terminal virtual.
- Dirección que no existe: excepción 02. Demasiados registros: 03. Otro ID: silencio. Consultas más seguidas de lo que admite el perfil (`pausaMs`): silencio.
- Una función de escritura se rechaza con la excepción 01, se anuncia en rojo y se cuenta.
- `modbus.imperfecciones` en `plantas.json` añade ruido, respuestas perdidas, retrasos y eco.

## Simplificaciones

- Consumo, nubes y apagones son funciones de la semilla y la hora, ajustadas a mano a lo habitual en el país, no a mediciones.
- Las sombras restan luz al string entero; no se modelan los diodos de paso.
- El salto a respaldo es instantáneo y no hay arranques de motor que sobrecarguen el inversor.
- El consumo propio de los inversores es supuesto, y en Luxpower y Huawei también la corriente por MPPT y la tensión de arranque: está anotado en `plantas.json`.
- `panel_sucio` no tiene alarma en ningún perfil, y `string_caido` solo en Huawei: se notan en las medidas.
- El histórico y la puesta al día usan pasos de un minuto; en vivo son de un segundo, y de diez o más al acelerar.
