/**
 * De un enlace de Google Maps (el que llega por WhatsApp, casi siempre corto) a sus coordenadas.
 *
 * El servidor sale a internet con una dirección que le da otro, así que: solo https, solo los nombres de Google Maps de esta lista
 * y comprobados en cada salto, nunca a una dirección de dentro, con tope de saltos, de tiempo y de tamaño, y sin mandar nada nuestro.
 * El enlace no se guarda ni se registra.
 */
import { lookup, type LookupAddress, type LookupOptions } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import type { Api } from '@electsun/contratos'
import { ErrorHttp } from '../contexto.ts'

const NOMBRES = new Set(['maps.app.goo.gl', 'goo.gl', 'maps.google.com', 'www.google.com', 'google.com', 'maps.google.com.do', 'www.google.com.do', 'google.com.do'])
export const SALTOS = 5, TOPE_BYTES = 512 * 1024
const ESPERA_MS = 6000

/** Ni otro protocolo, ni otro puerto, ni usuario en la dirección, ni un nombre fuera de la lista. */
export const permitida = (u: URL): boolean =>
  u.protocol === 'https:' && !u.port && !u.username && !u.password && NOMBRES.has(u.hostname) && (u.hostname !== 'goo.gl' || u.pathname.startsWith('/maps/'))

const lista = (tipo: 'ipv4' | 'ipv6', redes: [string, number][]) => { const l = new BlockList(); for (const [red, bits] of redes) l.addSubnet(red, bits, tipo); return l }
const DE_DENTRO = lista('ipv4', [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]])
/** En IPv6 solo vale la red global, sin lo que por dentro lleva una IPv4 ni lo de ejemplo. */
const GLOBAL6 = lista('ipv6', [['2000::', 3]]), ESPECIAL6 = lista('ipv6', [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]])
export function esPublica(dir: string): boolean {
  const tipo = isIP(dir)
  return tipo === 4 ? !DE_DENTRO.check(dir, 'ipv4') : tipo === 6 && GLOBAL6.check(dir, 'ipv6') && !ESPECIAL6.check(dir, 'ipv6')
}

type Hecho = (e: NodeJS.ErrnoException | null, direccion: string | LookupAddress[], familia?: number) => void
/** La comprobación va al conectar, con lo mismo que se va a usar: un nombre que cambie de dirección entre medias no la salta. */
export const mirarCon = (resolver: typeof lookup) => (nombre: string, o: LookupOptions, hecho: Hecho): void => {
  resolver(nombre, { ...o, all: true }, (e, dirs) => {
    if (e || !dirs.length || !dirs.every((d) => esPublica(d.address))) return hecho(e ?? new Error('Dirección no permitida'), [])
    if (o.all) return hecho(null, dirs)
    hecho(null, dirs[0]!.address, dirs[0]!.family)
  })
}

export interface Respuesta { estado: number; destino: string | null; cuerpo: string }
/** Una sola petición: no sigue saltos, no manda cabeceras nuestras y no lee más del tope. `con`: el `request` de siempre, o el de una prueba. */
export function pedirUna(url: URL, senal: AbortSignal, con: typeof request = request): Promise<Respuesta> {
  return new Promise((ok, no) => {
    const p = con(url, { method: 'GET', agent: false, signal: senal, lookup: mirarCon(lookup) as never }, (r) => {
      const estado = r.statusCode ?? 0, destino = r.headers.location ?? null
      if (estado !== 200) { r.destroy(); return ok({ estado, destino, cuerpo: '' }) }
      const trozos: Buffer[] = []
      let largo = 0
      const listo = () => ok({ estado, destino, cuerpo: Buffer.concat(trozos).subarray(0, TOPE_BYTES).toString('utf8') })
      r.on('data', (t: Buffer) => { trozos.push(t); largo += t.length; if (largo >= TOPE_BYTES) { listo(); r.destroy() } })
      r.on('end', listo)
      r.on('error', no)
    })
    p.on('error', no)
    p.end()
  })
}
/** Por aquí sale. Las pruebas lo cambian: ninguna llama a Google. */
export const salida = { pedir: pedirUna as (url: URL, senal: AbortSignal) => Promise<Respuesta> }

const PAR = String.raw`(-?\d{1,3}\.\d+)\s*,\s*\+?(-?\d{1,3}\.\d+)`
/** El punto marcado antes que el centro de lo que se ve. */
const EN_LA_DIRECCION = [/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr|center)=(?:loc:)?${PAR}`), new RegExp(String.raw`/maps/(?:search|place|dir)/${PAR}`), new RegExp(`@${PAR}`)]
/** De la página solo lo que es del sitio: el centro de una vista cualquiera no vale. */
const EN_LA_PAGINA = [EN_LA_DIRECCION[0]!, new RegExp(String.raw`staticmap\?center=${PAR}`)]

const legible = (t: string) => t.replace(/%2C/gi, ',').replace(/%2B/gi, '+').replace(/%20/g, ' ').replace(/%21/g, '!').replace(/&amp;/g, '&')
function coordenadas(texto: string, patrones: RegExp[]): Api.Coordenadas | null {
  const t = legible(texto)
  for (const patron of patrones) {
    const m = patron.exec(t)
    if (!m) continue
    const lat = Number(m[1]), lon = Number(m[2])
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) return { lat, lon }
  }
  return null
}

const aURL = (texto: string, base?: URL) => { try { return new URL(texto, base) } catch { return null } }
/** La pantalla de consentimiento de Google lleva detrás adonde iba: se mira eso, con las mismas reglas. */
const sinConsentimiento = (u: URL) => (u.protocol === 'https:' && u.hostname === 'consent.google.com' ? aURL(u.searchParams.get('continue') ?? '') ?? u : u)

export async function ubicar(enlace: string): Promise<Api.Coordenadas> {
  // De WhatsApp suele venir con texto alrededor.
  let url = aURL(/https:\/\/\S+/.exec(enlace)?.[0] ?? '')
  if (!url || !permitida(url)) throw new ErrorHttp(400, 'enlace_no_valido', 'Pega un enlace de Google Maps.')
  const senal = AbortSignal.timeout(ESPERA_MS)
  for (let salto = 0; ; salto++) {
    const aqui = coordenadas(url.href, EN_LA_DIRECCION)
    if (aqui) return aqui
    if (salto === SALTOS) break
    // Cualquier fallo al salir es lo mismo para quien pregunta, y no se cuenta a qué dirección iba.
    const r = await salida.pedir(url, senal).catch(() => null)
    if (r && r.estado >= 300 && r.estado < 400 && r.destino) {
      const sigue = aURL(r.destino, url)
      url = sigue && sinConsentimiento(sigue)
      if (url && permitida(url)) continue
    } else if (r?.estado === 200) {
      const dentro = coordenadas(r.cuerpo, EN_LA_PAGINA)
      if (dentro) return dentro
    }
    break
  }
  throw new ErrorHttp(422, 'sin_ubicacion', 'No se pudo sacar la ubicación de ese enlace. Márcala en el mapa.')
}
