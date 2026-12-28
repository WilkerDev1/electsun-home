import { get, type ClientRequest, type IncomingMessage } from 'node:http'
import { Perfil, TramaLink, VistaLink } from '@electsun/contratos'
import { z } from 'zod'

/**
 * Por dónde se llega a un Link. Lo demás de la app no sabe cuál es: pide lo mismo a todos, con el contrato de `packages/contracts/src/link.ts`.
 * `hecho: false`: tiene su sitio y no existe todavía (`docs/banco-link.md`). La app lo dice y no deja elegirlo.
 */
export const CAMINOS = {
  emulado: { nombre: 'Emulado', hecho: true },
  ventana: { nombre: 'Este ordenador', hecho: true },
  usb: { nombre: 'Cable USB', hecho: false },
  bluetooth: { nombre: 'Bluetooth', hecho: false },
  servidor: { nombre: 'Ya instalado, por internet', hecho: false },
} as const
export type Camino = keyof typeof CAMINOS

/** Lo que se oye de un Link mientras se le mira. */
export interface Oidos {
  vista: (v: VistaLink) => void
  tramas: (t: TramaLink[]) => void
  /** Dejó de contestar, y por qué. Se sigue probando. */
  perdido: (por: Perdido) => void
}
export type Perdido = 'no_esta' | 'otro_idioma'

/** Una conversación con un Link. Solo mira: aquí no hay ningún método que mande bytes ni que cambie nada en él. */
export interface Conexion {
  perfil: () => Promise<Perfil | null>
  oir: (o: Oidos) => void
  cerrar: () => void
}

const REINTENTO = 2000
/** El Link cuenta algo al menos cada 15 s. Tres veces eso callado es que se quedó colgado. */
const CALLADO = 45_000
const MAXIMO = 4_000_000

/**
 * La ventana de un Link en esta misma máquina, por HTTP: la del emulado y la del de Linux. Solo hace GET a dos rutas fijas, y todo lo que llega
 * pasa por el contrato, que deja fuera lo que no conoce: si un Link mandara de más una clave, no saldría de aquí.
 */
export class PorVentana implements Conexion {
  readonly #puerto: number
  readonly #calladoMs: number
  #pide: ClientRequest | undefined
  #otra: NodeJS.Timeout | undefined
  #fin = false
  constructor(puerto: number, calladoMs = CALLADO) { this.#puerto = puerto; this.#calladoMs = calladoMs }

  async perfil() {
    try {
      const r = await fetch(`http://127.0.0.1:${this.#puerto}/perfil`, { signal: AbortSignal.timeout(3000), redirect: 'error' })
      return r.ok ? Perfil.parse(await r.json()) : null
    } catch { return null }
  }

  oir(o: Oidos) {
    const perder = (por: Perdido) => {
      if (this.#fin) return
      o.perdido(por)
      clearTimeout(this.#otra)
      this.#otra = setTimeout(empezar, REINTENTO)
    }
    const empezar = () => {
      let por: Perdido = 'no_esta', dicho = false
      const una = (que: Perdido = por) => { if (!dicho) { dicho = true; perder(que) } }
      const pide = this.#pide = get({ host: '127.0.0.1', port: this.#puerto, path: '/vivo' }, (r: IncomingMessage) => {
        if (r.statusCode !== 200 || !/event-stream/.test(r.headers['content-type'] ?? '')) { r.resume(); return una('otro_idioma') }
        let resto = ''
        r.setEncoding('utf8')
        r.on('data', (d: string) => {
          resto += d
          const partes = resto.split('\n\n')
          resto = partes.pop()!
          if (resto.length > MAXIMO) return void pide.destroy()
          for (const p of partes) if (!entender(p, o)) { por = 'otro_idioma'; return void pide.destroy() }
        })
        r.on('error', () => una())
        r.on('close', () => una())
      })
      pide.on('error', () => una())
      pide.setTimeout(this.#calladoMs, () => pide.destroy(new Error('El Link se quedó callado')))
    }
    empezar()
  }
  cerrar() { this.#fin = true; clearTimeout(this.#otra); this.#pide?.destroy() }
}

/** Falso si no habla nuestro contrato. Un evento que no se conoce se salta: puede ser de un Link más nuevo. */
export function entender(evento: string, o: Pick<Oidos, 'vista' | 'tramas'>): boolean {
  const que = /^event: (\w+)$/m.exec(evento)?.[1], dato = /^data: (.*)$/m.exec(evento)?.[1]
  if (dato === undefined || (que !== 'estado' && que !== 'trafico')) return true
  try {
    if (que === 'estado') o.vista(VistaLink.parse(JSON.parse(dato)))
    else o.tramas(z.array(TramaLink).parse(JSON.parse(dato)))
    return true
  } catch { return false }
}
