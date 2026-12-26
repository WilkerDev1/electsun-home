import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const raiz = fileURLToPath(new URL('../../../', import.meta.url))

/** La base de `compose.yaml`: con `BD_CLAVE` basta. Sin ella, PGlite. */
const urlDeCompose = (env: NodeJS.ProcessEnv) =>
  env.BD_CLAVE ? `postgres://electsun:${encodeURIComponent(env.BD_CLAVE)}@127.0.0.1:${env.BD_PUERTO || 5432}/electsun` : undefined

export function leerConfig(env: NodeJS.ProcessEnv = process.env) {
  const n = (v: string | undefined, d: number) => (v ? Number(v) : d)
  return {
    host: env.API_HOST || '127.0.0.1',
    puerto: n(env.API_PUERTO, 8090),
    /** MQTT solo escucha en local, sin opción. */
    mqttPuerto: n(env.MQTT_PUERTO, 1883),
    datos: resolve(raiz, env.DATOS_DIR || './datos-locales'),
    databaseUrl: env.DATABASE_URL || urlDeCompose(env),
    webDir: env.WEB_DIR ? resolve(raiz, env.WEB_DIR) : undefined,
    modoDemo: env.MODO_DEMO === '1',
    claveAlta: env.CLAVE_ALTA || undefined,
    whatsapp: env.WHATSAPP_SOPORTE?.replace(/\D/g, '') || undefined,
    emuladorUrl: env.EMULADOR_URL || 'http://127.0.0.1:8091',
    retencionCrudoDias: n(env.RETENCION_CRUDO_DIAS, 3),
    retencionCubosDias: n(env.RETENCION_5MIN_DIAS, 400),
    esperaEscaneoMs: n(env.ESPERA_ESCANEO_MS, 25_000),
  }
}
export type Config = ReturnType<typeof leerConfig>
