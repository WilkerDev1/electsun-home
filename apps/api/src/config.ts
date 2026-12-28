import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const raiz = fileURLToPath(new URL('../../../', import.meta.url))

/** La base de `compose.yaml`: con `BD_CLAVE` basta. Sin ella, PGlite. */
const urlDeCompose = (env: NodeJS.ProcessEnv) =>
  env.BD_CLAVE ? `postgres://electsun:${encodeURIComponent(env.BD_CLAVE)}@127.0.0.1:${env.BD_PUERTO || 5432}/electsun` : undefined

/** Un número con su código de país, sin signos. Vacío = no hay. */
const cifras = (v: string | undefined) => v?.replace(/\D/g, '') || undefined

/** Las huellas SHA-256 de los certificados de la app, separadas por comas. La que no lo parezca se deja aparte y se dice. */
const huellas = (v: string | undefined) => (v ?? '').split(',').map((h) => h.trim()).filter(Boolean).flatMap((h) => {
  const x = h.replace(/:/g, '').toUpperCase()
  if (!/^[0-9A-F]{64}$/.test(x)) { console.error(`MOVIL_HUELLAS: esto no es una huella SHA-256: ${h.slice(0, 100)}`); return [] }
  return [x.match(/../g)!.join(':')]
})

/** Una fecha con su hora. La que no se entiende se deja aparte y se dice: por eso no se queda sin arrancar el servidor de respaldo. */
const instante = (nombre: string, v: string | undefined) => {
  if (!v?.trim()) return undefined
  const ms = Date.parse(v)
  if (Number.isNaN(ms)) { console.error(`${nombre} no es una fecha: ${v}`); return undefined }
  return new Date(ms).toISOString()
}

export function leerConfig(env: NodeJS.ProcessEnv = process.env) {
  const n = (v: string | undefined, d: number) => (v ? Number(v) : d)
  return {
    host: env.API_HOST || '127.0.0.1',
    puerto: n(env.API_PUERTO, 8090),
    /** MQTT solo escucha en local, sin opción. */
    mqttPuerto: n(env.MQTT_PUERTO, 1883),
    /** Donde se abre la app desde fuera: va en el enlace de acceso y en el QR del Link. */
    urlApp: (env.URL_APP || `http://${env.API_HOST || '127.0.0.1'}:${n(env.API_PUERTO, 8090)}`).replace(/\/+$/, ''),
    datos: resolve(raiz, env.DATOS_DIR || './datos-locales'),
    databaseUrl: env.DATABASE_URL || urlDeCompose(env),
    webDir: env.WEB_DIR ? resolve(raiz, env.WEB_DIR) : undefined,
    /** Las actualizaciones de la app de Android, tal como las deja `scripts/movil-publica.ts`. Vacío: no se sirve `/movil`. */
    movilDir: env.MOVIL_DIR ? resolve(raiz, env.MOVIL_DIR) : undefined,
    /** Con qué certificados va firmada la app de Android: con ellas sus enlaces la abren. Vacío: no hay `assetlinks.json`. */
    movilHuellas: huellas(env.MOVIL_HUELLAS),
    /** El mapa con calles (`docs/mapa.md`). Vacío: la pantalla se queda con la silueta del país. */
    mapaDir: env.MAPA_DIR ? resolve(raiz, env.MAPA_DIR) : undefined,
    /** Los datos de ejemplo están vivos: la flota inventada manda lecturas y el clima es el simulado. */
    modoDemo: env.MODO_DEMO === '1',
    /** Además, se entra con un toque y sin clave. En un servidor que ve todo internet, no: `DEMO_CON_CLAVE=1`. */
    demoAbierta: env.MODO_DEMO === '1' && env.DEMO_CON_CLAVE !== '1',
    /** Las funciones en prueba que vienen encendidas, mientras nadie las cambie en Ajustes: `todas` o una lista. De fábrica, ninguna. */
    funciones: (env.FUNCIONES ?? '').split(',').map((f) => f.trim()).filter(Boolean),
    /** El ajuste de la empresa: con qué nace la cuota de un contrato nuevo. No toca los que ya existen. */
    cuotaAutomatica: env.CUOTA_AUTOMATICA === '1',
    claveAlta: env.CLAVE_ALTA || undefined,
    whatsapp: cifras(env.WHATSAPP_SOPORTE),
    /** Para llamar. Sin uno propio, el de WhatsApp. */
    telefono: cifras(env.TELEFONO_SOPORTE) ?? cifras(env.WHATSAPP_SOPORTE),
    /** Es el servidor de respaldo, desde cuándo y con la copia de qué hora. */
    respaldo: env.RESPALDO_DESDE?.trim() ? { desde: instante('RESPALDO_DESDE', env.RESPALDO_DESDE) ?? new Date().toISOString(), copia: instante('RESPALDO_COPIA', env.RESPALDO_COPIA) ?? null } : undefined,
    /** La cuenta de servicio de Firebase, en un archivo fuera del repo. Sin ella no se manda nada: los avisos solo se pueden pedir. */
    fcmCuenta: env.FCM_CUENTA?.trim() ? resolve(raiz, env.FCM_CUENTA.trim()) : undefined,
    emuladorUrl: env.EMULADOR_URL || 'http://127.0.0.1:8091',
    retencionCrudoDias: n(env.RETENCION_CRUDO_DIAS, 3),
    retencionCubosDias: n(env.RETENCION_5MIN_DIAS, 400),
    /** El Link tarda hasta medio minuto en leer todo el mapa. */
    esperaEscaneoMs: n(env.ESPERA_ESCANEO_MS, 45_000),
    /** Por debajo, sin calle que la releve, se avisa antes de que se acabe. */
    socBajo: n(env.BATERIA_BAJA_PORCIENTO, 20),
    /** Lo que la batería guarda y no entrega: no cuenta para la autonomía. */
    socMinimo: n(env.BATERIA_MINIMO_PORCIENTO, 10),
    /** `met` o `emulador`. Sin decirlo: el emulador para lo emulado y la demostración, MET Norway para lo real. */
    climaFuente: env.CLIMA_FUENTE === 'met' || env.CLIMA_FUENTE === 'emulador' ? env.CLIMA_FUENTE : undefined,
    /** Cómo nos presentamos a MET Norway, con un contacto. Vacío: no se le pregunta nada. */
    climaAgente: env.CLIMA_AGENTE?.trim() || '',
    climaUrl: env.CLIMA_URL || 'https://api.met.no/weatherapi/locationforecast/2.0/complete',
    climaEsperaMs: n(env.CLIMA_ESPERA_MS, 8000),
    /** El sol de cada día pasado, de NASA POWER. `SOL_REAL=0` deja de pedirlo. */
    solTraer: env.SOL_REAL !== '0',
    solUrl: env.SOL_URL || 'https://power.larc.nasa.gov/api/temporal/daily/regional',
    solEsperaMs: n(env.SOL_ESPERA_MS, 20_000),
    /** Cuánto se guarda el detalle de cada cinco minutos de lo que no es potencia principal. */
    retencionDetalleDias: n(env.RETENCION_DETALLE_DIAS, 90),
  }
}
export type Config = ReturnType<typeof leerConfig>
