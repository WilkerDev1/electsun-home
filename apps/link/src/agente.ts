import { existsSync, readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import type { MsgOrden, MsgTelemetria, Perfil } from '@electsun/contratos'
import type { Direccion, Grabador, Vuelta } from '@electsun/modbus'
import { Cola } from './cola.ts'
import { guardarPrivado, type Identidad } from './identidad.ts'
import { Alarmas, type Evento, Inversor, puertoUsb, seCerro, VigiaRed } from './inversor.ts'
import { Servidor } from './servidor.ts'

export const VERSION = '0.1.0'
export interface OpcionesAgente {
  identidad: Identidad
  origen: MsgTelemetria['origen']
  /** Vacío = el primer adaptador USB que aparezca. */
  destino?: string
  perfiles: readonly Perfil[]
  mqtt: string
  datos: string
  ritmoS?: number
  lentaS?: number
  reintentoMs?: number
  grabador?: Grabador
  aviso?: (t: string) => void
}

const sobre = () => ({ v: 1 as const, ts: new Date().toISOString() })
const ipLocal = () => Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address
const leer = <T>(f: string): T | null => { try { return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : null } catch { return null } }
/** La identidad del equipo va en `equipo`; repetir el número de serie en cada lectura no aporta nada. */
const sinIdentidad = (v: Vuelta['valores']) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('identidad.')))

/** Lee el inversor y lo cuenta. Aguanta que falte cualquiera de los dos extremos, en cualquier orden. */
export class Agente {
  readonly #o: OpcionesAgente
  readonly #fin = new AbortController()
  readonly #servidor: Servidor
  readonly #cola: Cola
  readonly #alarmas: Alarmas
  readonly #red = new VigiaRed()
  readonly #archivo: (n: string) => string
  #inversor: Inversor | null = null
  #ritmoS: number
  #seq = 0
  #sinComunicacion = false
  #reidentificar = false
  #despertar = new AbortController()
  #bucle: Promise<void> | null = null

  constructor(o: OpcionesAgente) {
    this.#o = o
    this.#ritmoS = o.ritmoS ?? 5
    this.#archivo = (n) => join(o.datos, n)
    this.#cola = new Cola(this.#archivo('cola'))
    this.#alarmas = new Alarmas(leer(this.#archivo('alarmas.json')) ?? [])
    this.#servidor = new Servidor({
      url: o.mqtt, identidad: o.identidad, cola: this.#cola, aviso: (t) => this.#di(t), alOrdenar: (x) => void this.#orden(x),
      estado: () => { const ip = ipLocal(); return { ...sobre(), enLinea: true, firmware: VERSION, plataforma: 'linux', ...(ip && { ip }), enCola: this.#cola.largo } },
      alConectar: () => { this.#di('Conectado al servidor.'); this.#anunciarEquipo() },
    })
  }
  #di(t: string) { this.#o.aviso?.(t) }

  arrancar() { this.#bucle ??= this.#correr() }
  async parar() {
    this.#fin.abort()
    this.#despertar.abort()
    await this.#bucle
    await this.#inversor?.cerrar().catch(() => {})
    await this.#servidor.cerrar()
  }

  #anunciarEquipo() { if (this.#inversor) this.#servidor.anunciarEquipo({ ...sobre(), origen: this.#o.origen, ...this.#inversor.equipo }) }
  async #evento(e: Evento) { this.#di(`${e.activo ? 'Empieza' : 'Termina'}: ${e.texto}`); await this.#servidor.importante('evento', { ...sobre(), ...e }) }
  async #comunicacion(bien: boolean, texto = 'Sin comunicación con el inversor') {
    if (this.#sinComunicacion === !bien) return
    this.#sinComunicacion = !bien
    await this.#evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: bien ? 'Sin comunicación con el inversor' : texto, gravedad: 'aviso', activo: !bien })
  }
  async #pausa(ms: number) {
    this.#despertar = new AbortController()
    if (!this.#fin.signal.aborted) await dormir(ms, undefined, { signal: AbortSignal.any([this.#despertar.signal, this.#fin.signal]) }).catch(() => {})
  }

  async #correr() {
    let espera = this.#o.reintentoMs ?? 3000
    while (!this.#fin.signal.aborted) {
      try {
        if (!(await this.#conectar())) { await this.#pausa(espera); espera = Math.min(espera * 1.5, 30_000); continue }
        espera = this.#o.reintentoMs ?? 3000
        await this.#leerSinParar()
      } catch (e) {
        if (this.#fin.signal.aborted) break
        this.#di(seCerro(e) ? 'El adaptador se desconectó. Espero a que vuelva.' : `Algo falló: ${(e as Error).message}`)
        await this.#comunicacion(false, 'Adaptador RS485 desconectado')
      }
      await this.#inversor?.cerrar().catch(() => {})
      this.#inversor = null
      if (!this.#reidentificar) await this.#pausa(espera)
      this.#reidentificar = false
    }
  }

  async #conectar(): Promise<boolean> {
    const destino = this.#o.destino || puertoUsb()
    if (!destino) { this.#di('No hay adaptador USB-RS485 enchufado. Espero.'); await this.#comunicacion(false, 'Adaptador RS485 desconectado'); return false }
    this.#di(`Buscando el inversor en ${destino}…`)
    const conocida = leer<Direccion>(this.#archivo('ultimo-puerto.json'))
    this.#inversor = await Inversor.conectar(destino, this.#o.perfiles, conocida, this.#fin.signal, { ...(this.#o.grabador && { grabador: this.#o.grabador }) })
    if (!this.#inversor) { this.#di('No contesta ningún inversor. Sigo probando.'); await this.#comunicacion(false); return false }
    const e = this.#inversor.equipo
    guardarPrivado(this.#archivo('ultimo-puerto.json'), this.#inversor.direccion)
    this.#di(e.perfil ? `Reconocido: ${e.marca} (${e.perfil})` : 'Contesta un equipo que no conozco. No invento valores: usa el laboratorio.')
    this.#anunciarEquipo()
    if (e.perfil) return true
    // Sin perfil no hay nada que leer; se suelta el puerto para que el laboratorio pueda usarlo.
    await this.#inversor.cerrar()
    this.#inversor = null
    await this.#pausa(60_000)
    return false
  }

  async #leerSinParar() {
    const inversor = this.#inversor!
    let lenta = 0, mudas = 0
    while (!this.#fin.signal.aborted && !this.#reidentificar) {
      const t0 = Date.now()
      const tocaLenta = t0 - lenta >= (this.#o.lentaS ?? 60) * 1000
      const v = await inversor.leer('rapida', ...(tocaLenta ? ['lenta' as const] : []))
      if (v.huboRespuesta) {
        mudas = 0
        if (tocaLenta) lenta = t0
        await this.#comunicacion(true)
        await this.#contar(v, inversor.perfil!)
      } else if (++mudas === 3) await this.#comunicacion(false)
      // Mucho rato mudo: quizá cambiaron el equipo o sus ajustes. Se vuelve a empezar.
      else if (mudas >= 20) return
      await this.#pausa(Math.max(100, this.#ritmoS * 1000 - (Date.now() - t0)))
    }
  }

  async #contar(v: Vuelta, perfil: Perfil) {
    const ts = new Date().toISOString()
    await this.#servidor.telemetria({ v: 1, ts, seq: this.#seq++, origen: this.#o.origen, valores: sinIdentidad(v.valores), fallidas: v.fallidas })
    const eventos = this.#alarmas.revisar(v, perfil)
    if (eventos.length) guardarPrivado(this.#archivo('alarmas.json'), this.#alarmas.lista)
    const red = this.#red.revisar(v.valores['red.tension'])
    for (const e of red ? [...eventos, red] : eventos) await this.#evento(e)
  }

  async #orden(o: MsgOrden) {
    const t0 = Date.now()
    const responder = (r: { ok: boolean; error?: string; valores?: Vuelta['valores']; fallidas?: string[] }) =>
      this.#servidor.importante('respuesta', { ...sobre(), id: o.id, ...r, duracionMs: Date.now() - t0 })
    this.#di(`Orden: ${o.orden}`)
    try {
      if (o.orden === 'ritmo') {
        this.#ritmoS = o.segundos
        this.#despertar.abort()
        return await responder({ ok: true })
      }
      if (o.orden === 'identificar') {
        this.#reidentificar = true
        this.#despertar.abort()
        for (let i = 0; i < 1200 && !this.#fin.signal.aborted && (this.#reidentificar || !this.#inversor); i++) await dormir(100)
        const e = this.#inversor?.equipo
        return await responder(e ? { ok: true } : { ok: false, error: 'No contesta ningún inversor conocido' })
      }
      if (!this.#inversor) return await responder({ ok: false, error: 'No hay inversor conectado' })
      const v = await this.#inversor.leer('rapida', 'lenta', 'unica', 'profunda')
      await responder(v.huboRespuesta ? { ok: true, valores: v.valores, fallidas: v.fallidas } : { ok: false, error: 'El inversor no contesta' })
    } catch (e) { await responder({ ok: false, error: (e as Error).message }) }
  }
}
