/**
 * Quien despierta el teléfono. Por fuera de Electsun solo pasa la ficha del aparato y un número: ni nombres, ni direcciones,
 * ni qué pasó. La app despierta y le pide el aviso a nuestro servidor con su sesión.
 */
import { createSign } from 'node:crypto'
import { readFile } from 'node:fs/promises'

/** `no_existe`: ese teléfono ya no está; `luego`: no se pudo y se vuelve a probar. */
export type Resultado = 'bien' | 'no_existe' | 'luego'
export interface Mensajero {
  /** `urgente`: que despierte ya. Falso, lo que puede esperar a que el teléfono se despierte solo. */
  enviar(ficha: string, numero: number, urgente: boolean): Promise<Resultado>
}

interface Cuenta { project_id: string; client_email: string; private_key: string; token_uri: string }
const PERMISO = 'https://www.googleapis.com/auth/firebase.messaging'
const ESPERA_MS = 10_000
const b64 = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url')

/**
 * Firebase Cloud Messaging por HTTP v1, con la cuenta de servicio de `archivo`. Sin archivo, o si no vale, apagado: se dice
 * una vez y no se manda nada.
 */
export async function fcm(archivo: string, ahora: () => Date = () => new Date(), pedir: typeof fetch = fetch): Promise<Mensajero | null> {
  let c: Cuenta
  try {
    c = JSON.parse(await readFile(archivo, 'utf8')) as Cuenta
    if (![c.project_id, c.client_email, c.private_key, c.token_uri].every((x) => typeof x === 'string' && x)) throw new Error('incompleta')
  } catch {
    // Sin el error: el de un JSON roto cita lo que lee, y lo que lee es una clave.
    console.error(`avisos: no se pudo leer la cuenta de Firebase (FCM_CUENTA); no se manda nada`)
    return null
  }

  let pase: { token: string; hasta: number } | null = null, pidiendo: Promise<string> | null = null
  async function pedirPase(): Promise<string> {
    const seg = Math.floor(ahora().getTime() / 1000)
    const sinFirmar = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: c.client_email, scope: PERMISO, aud: c.token_uri, iat: seg, exp: seg + 3600 })}`
    const firma = createSign('RSA-SHA256').update(sinFirmar).sign(c.private_key, 'base64url')
    const r = await pedir(c.token_uri, {
      method: 'POST', signal: AbortSignal.timeout(ESPERA_MS),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${sinFirmar}.${firma}` }),
    })
    if (!r.ok) throw new Error(`Google no da el pase (${r.status})`)
    const x = (await r.json()) as { access_token: string; expires_in: number }
    pase = { token: x.access_token, hasta: ahora().getTime() + (x.expires_in - 60) * 1000 }
    return x.access_token
  }
  // Muchos envíos a la vez piden un solo pase.
  const conPase = () => (pase && pase.hasta > ahora().getTime() ? Promise.resolve(pase.token) : (pidiendo ??= pedirPase().finally(() => { pidiendo = null })))

  return {
    async enviar(ficha, numero, urgente) {
      try {
        const r = await pedir(`https://fcm.googleapis.com/v1/projects/${c.project_id}/messages:send`, {
          method: 'POST', signal: AbortSignal.timeout(ESPERA_MS),
          headers: { authorization: `Bearer ${await conPase()}`, 'content-type': 'application/json' },
          // Sin `notification`: lo que se ve lo escribe la app.
          body: JSON.stringify({ message: { token: ficha, data: { n: String(numero) }, android: { priority: urgente ? 'HIGH' : 'NORMAL' } } }),
        })
        if (r.ok) return 'bien'
        const error = ((await r.json().catch(() => null)) as { error?: { details?: { errorCode?: string }[] } } | null)?.error
        const codigo = error?.details?.find((d) => d.errorCode)?.errorCode
        if (r.status === 404 || codigo === 'UNREGISTERED' || codigo === 'SENDER_ID_MISMATCH') return 'no_existe'
        if (r.status === 401) pase = null
        console.error(`avisos: Firebase contestó ${r.status}${codigo ? ` ${codigo}` : ''}`)
        return 'luego'
      } catch (e) {
        console.error('avisos: no se llegó a Firebase:', (e as Error).name)
        return 'luego'
      }
    },
  }
}

/** El de las pruebas: apunta lo que habría salido y contesta lo que se le diga. */
export function mensajeroDeMentira() {
  const enviados: { ficha: string; numero: number; urgente: boolean }[] = []
  const de: Record<string, Resultado> = {}
  return {
    enviados,
    /** Qué contestar a cada ficha. Sin decirlo, `bien`. */
    de,
    async enviar(ficha: string, numero: number, urgente: boolean): Promise<Resultado> {
      const r = de[ficha] ?? 'bien'
      enviados.push({ ficha, numero, urgente })
      return r
    },
  }
}
