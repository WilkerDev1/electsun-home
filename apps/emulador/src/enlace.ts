import { get, type ClientRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { canal } from './canal.ts'
import type { Vista } from '../../link/src/ventana.ts'

/** Lo que un Link cuenta de sí mismo, sin las lecturas: de esas ya sabe más la planta. */
export type LinkResumen = Omit<Vista, 'valores' | 'avisos'> & { leidos: number }

/** Mira por la ventana local de un Electsun Link. Solo pregunta. */
export class LinkVisto {
  /** Nulo si no hay ningún Link en esa ventana. */
  vista: LinkResumen | null = null
  private preguntado = 0
  readonly url: string
  constructor(url: string) { this.url = url }

  /** Se llama tantas veces como se quiera: pregunta como mucho una vez por segundo. */
  refrescar(): void {
    if (Date.now() - this.preguntado < 950) return
    this.preguntado = Date.now()
    void fetch(`${this.url}/estado`, { signal: AbortSignal.timeout(2000) }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status))
      const { valores, avisos: _, ...v } = await r.json() as Vista
      this.vista = { ...v, leidos: Object.keys(valores).length }
    }).catch(() => { this.vista = null })
  }
}

/**
 * El router de la casa: el Link sale a internet por aquí y desde la consola se le puede cortar.
 * Es un paso TCP que no mira lo que pasa. Solo escucha en esta máquina.
 */
export class Salida {
  cortada = false
  desde: string | null = null
  /** Último envío del Link hacia el servidor. */
  ultimo: string | null = null
  readonly destino: { host: string; port: number }
  private readonly servidor: Server
  private readonly pares = new Set<Socket>()

  constructor(destino: { host: string; port: number }) {
    this.destino = destino
    this.servidor = createServer((ida) => {
      if (this.cortada) return ida.destroy()
      const vuelta = connect(destino)
      const cerrar = () => { ida.destroy(); vuelta.destroy(); this.pares.delete(ida); this.pares.delete(vuelta) }
      for (const s of [ida, vuelta]) { this.pares.add(s); s.setNoDelay(true).on('error', cerrar).on('close', cerrar) }
      ida.on('data', () => { this.ultimo = new Date().toISOString() })
      ida.pipe(vuelta).pipe(ida)
    })
  }
  get conectados() { return this.pares.size / 2 }

  abrir(puerto: number): Promise<number> {
    return new Promise((ok, no) => {
      this.servidor.once('error', no)
      this.servidor.listen(puerto, '127.0.0.1', () => { this.servidor.off('error', no); ok((this.servidor.address() as { port: number }).port) })
    })
  }
  cortar(si: boolean): void {
    if (si === this.cortada) return
    this.cortada = si
    this.desde = new Date().toISOString()
    if (si) for (const s of [...this.pares]) s.destroy()
  }
  cerrar(): Promise<void> {
    for (const s of [...this.pares]) s.destroy()
    return new Promise((ok) => { if (this.servidor.listening) this.servidor.close(() => ok()); else ok() })
  }
}

const REINTENTO = 2500
/** La ventana del Link que lee el inversor real, reenviada a la consola. De aquí no sale ninguna orden: solo GET a tres rutas fijas. */
export class Real {
  readonly url: string
  constructor(url: string) { this.url = url.replace(/\/+$/, '') }

  /** Nulo si el Link no está en marcha. */
  async pedir<T>(ruta: '/estado' | '/perfil'): Promise<T | null> {
    try { const r = await fetch(this.url + ruta, { signal: AbortSignal.timeout(2500) }); return r.ok ? await r.json() as T : null } catch { return null }
  }

  /** Lo que emite el Link, tal cual. Si el Link no está, se dice con un `estado` nulo y se sigue probando. */
  vivo(req: IncomingMessage, res: ServerResponse): void {
    const c = canal(req, res)
    let pide: ClientRequest | undefined, otra: NodeJS.Timeout | undefined, fin = false, dicho = false
    // Para que el teléfono distinga una espera de una conexión muerta.
    const latido = setInterval(() => c.manda('latido', 0), 10_000)
    const sinLink = () => {
      if (fin) return
      if (!dicho) { dicho = true; c.manda('estado', null) }
      clearTimeout(otra)
      otra = setTimeout(empezar, REINTENTO)
    }
    const empezar = () => {
      pide = get(`${this.url}/vivo`, (r: IncomingMessage) => {
        if (r.statusCode !== 200) { r.resume(); return sinLink() }
        dicho = false
        let resto = ''
        r.setEncoding('utf8')
        r.on('data', (d: string) => {
          resto += d
          const corte = resto.lastIndexOf('\n\n')
          if (corte < 0) { if (resto.length > 2_000_000) r.destroy(); return }
          if (!c.lleno()) c.crudo(resto.slice(0, corte + 2))
          resto = resto.slice(corte + 2)
        })
        r.on('close', sinLink)
      }).on('error', sinLink)
    }
    empezar()
    res.on('close', () => { fin = true; clearInterval(latido); clearTimeout(otra); pide?.destroy() })
  }
}
