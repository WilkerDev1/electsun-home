import { metricaDe, type Perfil } from '@electsun/contratos'
import type { Vista } from '../datos'
import { esEstado, nombreEstado } from '../estado'
import { di, vatios } from '../palabras'

const SENTIDOS: Record<string, readonly [string, string]> = { 'bateria.potencia': ['dando', 'cargando'], 'red.potencia': ['comprando', 'mandando'] }

export interface Dato { clave: string; valor: number | string; ts: number; /** Hace rato que no se lee: ya no vale como «ahora». */ viejo: boolean; /** Comprobado contra un equipo de verdad, no solo sacado de un manual. */ verificado: boolean }
export interface Leido { de: (clave: string) => Dato | null; n: (clave: string) => number | null; todos: Dato[]; /** Hora del Link, no la del teléfono. */ ahora: number }

/** Lo que el Link sabe del inversor, con la edad de cada cosa. Lo que no está, no está. */
export function leer(v: Vista | null | undefined, perfil: Perfil | null, ahora: number): Leido {
  const registro = new Map(perfil?.registros.map((r) => [r.clave, r])), ritmo = v?.ritmoS ?? 5
  // Lo que se calcula sumando vale lo que valga lo peor de lo que lo forma.
  const derivado = new Map(perfil?.derivados.map((d) => [d.clave, d.terminos.map((t) => t.clave)]))
  const bueno = (k: string, hondo = 0): boolean => { const r = registro.get(k); return r ? r.confianza === 'equipo_real' : hondo < 4 && !!derivado.get(k)?.every((x) => bueno(x, hondo + 1)) }
  const lento = (k: string, hondo = 0): boolean => { const r = registro.get(k); return r ? r.ritmo !== 'rapida' : hondo < 4 && !!derivado.get(k)?.some((x) => lento(x, hondo + 1)) }
  const todos = Object.entries(v?.valores ?? {}).flatMap(([clave, x]): Dato[] => {
    if (typeof x.valor !== 'number' && typeof x.valor !== 'string') return []
    const ts = Date.parse(x.ts)
    return [{ clave, valor: x.valor, ts, viejo: ahora - ts > (lento(clave) ? 180_000 : Math.max(20_000, ritmo * 4000)), verificado: bueno(clave) }]
  })
  const m = new Map(todos.map((d) => [d.clave, d]))
  return { todos, ahora, de: (k) => m.get(k) ?? null, n: (k) => { const x = m.get(k)?.valor; return typeof x === 'number' ? x : null } }
}

/** Un valor como se lee, con los decimales que le tocan. `largo`: con el sentido en palabras. */
export function dicho(d: Dato, largo = false): string {
  const m = metricaDe(d.clave)
  if (typeof d.valor === 'number' && m?.unidad === 'W') { const s = SENTIDOS[d.clave], w = d.valor; return di(vatios(w)) + (largo && s && Math.abs(w) >= 20 ? ` ${s[w > 0 ? 0 : 1]}` : '') }
  if (typeof d.valor === 'string') return d.clave === 'inversor.estado' && esEstado(d.valor) ? nombreEstado(d.valor) : d.valor
  const n = d.valor.toLocaleString('en-US', { minimumFractionDigits: Math.min(1, m?.decimales ?? 0), maximumFractionDigits: m?.decimales ?? 2 }).replace('-', '−')
  return m?.unidad === '%' ? `${n}%` : m?.unidad ? `${n} ${m.unidad}` : n
}
export const nombreDe = (clave: string) => { const m = metricaDe(clave), k = /\.(\d+)\./.exec(clave)?.[1]; return m ? (k ? `${m.etiqueta.replace(/ por fase$/, '').replace(/ del string$/, '')} ${k}` : m.etiqueta) : clave }

/** Los paneles, por entrada. Se enseñan las que alguna vez dieron algo; un inversor con cuatro bocas puede tener dos vacías. */
export interface Entrada { k: number; w: number | null; dato: Dato | null }
export function entradas(l: Leido, conocidas: ReadonlySet<number>): Entrada[] {
  const r: Entrada[] = []
  for (let k = 1; k <= 8; k++) {
    const w = l.n(`pv.${k}.potencia`), t = l.n(`pv.${k}.tension`), a = l.n(`pv.${k}.corriente`), dato = l.de(`pv.${k}.potencia`) ?? l.de(`pv.${k}.tension`)
    if (dato && (conocidas.has(k) || usada(l, k))) r.push({ k, w: w ?? (t !== null && a !== null ? t * a : null), dato })
  }
  return r
}
export const usada = (l: Leido, k: number) => (l.n(`pv.${k}.potencia`) ?? 0) > 5 || (l.n(`pv.${k}.corriente`) ?? 0) > 0.1 || (l.n(`pv.${k}.tension`) ?? 0) > 60

/** Las velocidades que el Link ha probado desde que busca, y si alguien contestó. */
export interface Probada { baudios: number; veces: number; contesto: boolean; ahora: boolean }
export function probadas(lista: readonly { t: number; pide: { baudios: number }; responde: unknown }[], desde: number): Probada[] {
  const m = new Map<number, Probada>(), l = lista.filter((i) => i.t >= desde - 1000 && i.pide.baudios > 0)
  for (const i of [...l].reverse()) { const p = m.get(i.pide.baudios); m.set(i.pide.baudios, { baudios: i.pide.baudios, veces: (p?.veces ?? 0) + 1, contesto: (p?.contesto ?? false) || !!i.responde, ahora: false }) }
  const u = l[0] && m.get(l[0].pide.baudios)
  if (u) u.ahora = true
  return [...m.values()].sort((a, b) => a.baudios - b.baudios)
}
