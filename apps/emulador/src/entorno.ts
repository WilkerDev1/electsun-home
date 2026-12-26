import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = fileURLToPath(new URL('../../../', import.meta.url))
if (existsSync(`${raiz}.env`)) process.loadEnvFile(`${raiz}.env`)
/** Las rutas relativas del .env cuentan desde la raíz del repo, se arranque desde donde se arranque. */
export const DATOS = resolve(raiz, process.env.DATOS_DIR ?? './datos-locales')
export const PUERTO = Number(process.env.EMULADOR_PUERTO ?? 8091)
