/**
 * Las imágenes de la API dentro de la app de Android. Allí las pantallas viven en otro origen y la sesión va en `Authorization`, así que un `<img>`
 * no sirve: se piden con la cabecera y se enseñan desde memoria. En el navegador nada de esto se usa.
 *
 * - Solo direcciones de la API que están en la lista: ni de otro servidor ni otra ruta.
 * - La misma foto se pide una vez, y solo mientras alguien la quiera. Pocas a la vez.
 * - Lo que ya no se ve se guarda hasta un tope; pasado, se suelta.
 * - Al cambiar de cuenta se suelta todo, y lo que venía de camino no entra. Nada va al disco (`cache: 'no-store'`).
 */
import { olvidaFotografias } from './asoma.ts'
import { esApp } from './puente.ts'

/**
 * Lo único que se pide. Sin `.` ni `/` en el nombre: no hay forma de salirse.
 * `/api/problemas/:id/foto` es la captura que acompaña a un aviso de «algo está mal»; la API solo se la da a un administrador.
 */
const IMAGEN = /^\/api\/(?:fotos\/[\w-]{1,64}|documentos\/[\w-]{1,64}|problemas\/[\w-]{1,64}\/foto)(?:\?[\w=&%.~!*'()+-]{0,400})?$/
export const esImagenApi = (url: string) => IMAGEN.test(url)
/** El servidor no admite subidas de más de 15 MB. */
export const MAX_IMAGEN = 16 * 1024 * 1024
/** Lo guardado sin contar lo que se está viendo. */
export const TOPE_BYTES = 24 * 1024 * 1024, TOPE_FOTOS = 40, A_LA_VEZ = 4

export interface Vista { estado: 'espera' | 'lista' | 'mal'; /** La dirección en memoria, cuando está. */ blob?: string }
/** `olvidada`: se soltó todo por un cambio de sesión; quien la siga queriendo la tiene que pedir otra vez. */
type Oye = (olvidada?: boolean) => void
interface Entrada extends Vista { url: string; bytes: number; oyen: Set<Oye>; corta?: AbortController }

export function almacenDeFotos(o: { trae: (url: string, senal: AbortSignal) => Promise<Blob>; crea?: (b: Blob) => string; suelta?: (u: string) => void; tope?: number; cuantas?: number; aLaVez?: number }) {
  const crea = o.crea ?? ((b: Blob) => URL.createObjectURL(b)), revoca = o.suelta ?? ((u: string) => URL.revokeObjectURL(u))
  const tope = o.tope ?? TOPE_BYTES, cuantas = o.cuantas ?? TOPE_FOTOS, aLaVez = o.aLaVez ?? A_LA_VEZ
  /** En orden de uso: la primera es la que hace más que nadie mira. */
  const E = new Map<string, Entrada>(), cola: Entrada[] = []
  let van = 0, bytes = 0
  const avisa = (e: Entrada) => { for (const f of [...e.oyen]) f() }
  const quita = (e: Entrada) => { if (E.get(e.url) === e) E.delete(e.url); e.corta?.abort(); const i = cola.indexOf(e); if (i >= 0) cola.splice(i, 1); if (e.blob) { revoca(e.blob); bytes -= e.bytes; e.blob = undefined } }
  /** Fuera las que nadie mira, las más viejas primero, hasta quedar por debajo de los topes. */
  const recorta = () => { let n = 0; for (const e of E.values()) if (e.blob) n++; for (const e of [...E.values()]) { if (bytes <= tope && n <= cuantas) break; if (!e.blob || e.oyen.size) continue; quita(e); n-- } }
  const sigue = () => {
    while (van < aLaVez && cola.length) {
      const e = cola.shift()!, corta = (e.corta = new AbortController()); van++
      void o.trae(e.url, corta.signal).then(
        (b) => { if (E.get(e.url) !== e || corta.signal.aborted) return; e.blob = crea(b); e.bytes = b.size; bytes += b.size; e.estado = 'lista'; recorta(); avisa(e) },
        () => { if (E.get(e.url) !== e || corta.signal.aborted) return; e.estado = 'mal'; avisa(e) },
      ).finally(() => { van--; sigue() })
    }
  }
  const pide = (e: Entrada) => { e.estado = 'espera'; cola.push(e); sigue() }
  return {
    /** Alguien quiere ver `url`. `cambio` se llama cuando llega o falla. Devuelve cómo dejar de quererla. */
    quiere(url: string, cambio: Oye): () => void {
      let e = E.get(url)
      if (e) { E.delete(url); E.set(url, e) } else E.set(url, e = { url, estado: 'espera', bytes: 0, oyen: new Set() })
      const nueva = !e.oyen.size && !e.blob && !e.corta && !cola.includes(e), suya = e
      suya.oyen.add(cambio)
      if (nueva) pide(suya); else if (suya.estado !== 'espera') cambio()
      return () => {
        if (!suya.oyen.delete(cambio) || suya.oyen.size || E.get(url) !== suya) return
        // Sin nadie esperándola: la que no llegó ya no se pide; la que falló se volverá a intentar la próxima vez.
        if (suya.blob) { E.delete(url); E.set(url, suya); recorta() } else quita(suya)
      }
    },
    ver: (url: string): Vista => { const e = E.get(url); return e ? { estado: e.estado, blob: e.blob } : { estado: 'espera' } },
    reintenta(url: string) { const e = E.get(url); if (e?.estado !== 'mal') return; e.corta = undefined; pide(e); avisa(e) },
    /** Todo fuera, también lo que se está viendo: es de otra sesión. Quien siga mirando la vuelve a pedir. */
    olvida() {
      const quedan = [...E.values()]; for (const e of quedan) quita(e)
      cola.length = 0
      for (const e of quedan) for (const f of [...e.oyen]) f(true)
    },
    medida: () => ({ fotos: [...E.values()].filter((e) => e.blob).length, bytes, pidiendo: van, enCola: cola.length }),
  }
}

/** Lo que hace falta de la fuente de datos: a dónde pedir una ruta de la API y con qué cabeceras. */
export interface DaFotos { foto(url: string): { uri: string; headers?: Record<string, string> }; ponerToken(t: string | null): void; mirar(pedido: string, negar: () => void): void }
let da: DaFotos | null = null, dueno: string | null = null

async function trae(url: string, senal: AbortSignal): Promise<Blob> {
  const f = da && esImagenApi(url) ? da.foto(url) : null
  if (!f?.headers?.authorization) throw new Error('sin sesión o fuera de la lista')
  // Sin galletas y sin guardar en el disco del WebView: el siguiente que entre no puede recibir la copia de otro. Ni se sigue a otra dirección.
  const r = await fetch(f.uri, { headers: f.headers, cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.any([senal, AbortSignal.timeout(60_000)]) })
  if (!r.ok || !/^image\//.test(r.headers.get('content-type') ?? '') || Number(r.headers.get('content-length') ?? 0) > MAX_IMAGEN) throw new Error(`no es una imagen (${r.status})`)
  const b = await r.blob()
  if (b.size > MAX_IMAGEN) throw new Error('demasiado grande')
  return b
}

export const fotos = almacenDeFotos({ trae })
/** El tamaño de las que ya se vieron, para que su hueco sea el final la próxima vez. Son dos números por foto. */
export const medidas = new Map<string, [number, number]>()
const alCambiar = new Set<() => void>()
/** Entró o salió alguien: lo que hubiera en pantalla de antes se cierra. */
export const alCambiarSesion = (f: () => void) => { alCambiar.add(f); return () => { alCambiar.delete(f) } }
function cambia(quien: string | null) {
  if (quien === dueno) return
  dueno = quien; fotos.olvida(); medidas.clear(); olvidaFotografias(); for (const f of alCambiar) f()
}

/** Se engancha a la fuente de datos: de ella salen la dirección y la cabecera, y cada cambio de sesión suelta lo de la anterior. */
export function conArchivos<F extends DaFotos>(f: F): F {
  if (!esApp) return f
  da = f
  const poner = f.ponerToken.bind(f), mirar = f.mirar.bind(f)
  f.ponerToken = (t) => { poner(t); cambia(t) }
  f.mirar = (pedido, negar) => { mirar(pedido, negar); cambia(`como ${pedido}`) }
  return f
}
