import { Api } from '@electsun/contratos'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { reservaDe } from './enlace.ts'

const raiz = fileURLToPath(new URL('../../../', import.meta.url))
if (existsSync(`${raiz}.env`)) process.loadEnvFile(`${raiz}.env`)
/** Las rutas relativas del .env cuentan desde la raíz del repo, se arranque desde donde se arranque. */
export const DATOS = resolve(raiz, process.env.DATOS_DIR ?? './datos-locales')
export const PUERTO = Number(process.env.EMULADOR_PUERTO ?? 8091)
/** Primer puerto de las ventanas de los Link (`--ventana`), uno seguido de otro en el orden de las plantas. 0: no se miran. */
export const VENTANAS = Number(process.env.EMULADOR_VENTANAS || 0)
/** Primer puerto de las salidas a internet, igual de seguidos. Cada Link pone el suyo en `MQTT_URL`. 0: no hay nada que cortar. */
export const SALIDAS = Number(process.env.EMULADOR_SALIDAS || 0)
const broker = URL.parse(process.env.MQTT_URL || `mqtt://${process.env.MQTT_HOST || '127.0.0.1'}:${process.env.MQTT_PUERTO || 1883}`)
export const DESTINO_MQTT = { host: broker?.hostname || '127.0.0.1', port: Number(broker?.port || 1883) }
/** Ventana del Link que lee un inversor real. Sin ella, o con `0`, la consola no ofrece la planta «Real» y a nadie se le pide nada. */
export const REAL = process.env.LINK_REAL_URL && process.env.LINK_REAL_URL !== '0' ? process.env.LINK_REAL_URL : null
/** Cómo se llama en la consola y qué edificio la dibuja. El nombre solo vive en el `.env`. */
export const REAL_NOMBRE = process.env.LINK_REAL_NOMBRE?.trim() || null
/** Lo que le cabe a su batería, en kWh. No se lee del inversor: sin este dato la consola no dice cuánto queda guardado ni cuánto dura. */
export const REAL_BATERIA_KWH = Number(process.env.LINK_REAL_BATERIA_KWH) || null
/** Hasta qué % baja su batería en un apagón. Tampoco se lee: sin este dato, vacío, no se dice cuánto dura. Un 0 es que la gasta entera. */
export const REAL_BATERIA_RESERVA = reservaDe(process.env.LINK_REAL_BATERIA_RESERVA)
export const REAL_ESCENA = Api.Escena.catch('casa').parse(process.env.LINK_REAL_ESCENA)
