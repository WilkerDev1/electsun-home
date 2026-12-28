import { metricaDe, type Perfil } from '@electsun/contratos'
import { diaLocal } from '@/sol'
import type { DiaReal, PuntoReal, Vista } from '../datos'
import { esEstado, nombreEstado } from '../estado'
import { di, vatios } from '../palabras'

const SENTIDOS: Record<string, readonly [string, string]> = { 'bateria.potencia': ['entregando', 'cargando'], 'red.potencia': ['importando', 'exportando'] }

export interface Dato { clave: string; valor: number | string; ts: number; /** Hace rato que no se lee: ya no vale como «ahora». */ viejo: boolean; /** Comprobado contra un equipo de verdad, no solo sacado de un manual. */ verificado: boolean; /** No lo dice el equipo: sale de juntar otras cosas, y lleva «≈». */ deducido: boolean }
export interface Leido { de: (clave: string) => Dato | null; n: (clave: string) => number | null; todos: Dato[]; /** Hora del Link, no la del teléfono. */ ahora: number }

/** Lo que se espera a la siguiente vuelta antes de dar lo leído por viejo, en ms: dos vueltas y media, y nunca menos de veinte segundos. */
export const paciencia = (ritmoS: number) => Math.max(20_000, ritmoS * 2500)

/** Lo que el Link sabe del inversor, con la edad de cada cosa. Lo que no está, no está. */
export function leer(v: Vista | null | undefined, perfil: Perfil | null, ahora: number): Leido {
  const registro = new Map(perfil?.registros.map((r) => [r.clave, r])), ritmo = v?.ritmoS ?? 5
  // Lo que se calcula sumando vale lo que valga lo peor de lo que lo forma.
  const derivado = new Map(perfil?.derivados.map((d) => [d.clave, d.terminos.map((t) => t.clave)]))
  const bueno = (k: string, hondo = 0): boolean => { const r = registro.get(k); return r ? r.confianza === 'equipo_real' : hondo < 4 && !!derivado.get(k)?.every((x) => bueno(x, hondo + 1)) }
  const lento = (k: string, hondo = 0): boolean => { const r = registro.get(k); return r ? r.ritmo !== 'rapida' : hondo < 4 && !!derivado.get(k)?.some((x) => lento(x, hondo + 1)) }
  // Sumar las fases o las entradas de lo mismo sigue siendo leerlo; sacar el consumo del inversor y la red, no. Lo que sale por el respaldo se mide y es de los dos.
  const de = (k: string) => k.replace(/^crudo\./, '').split('.')[0]!
  const deducido = (k: string) => { const r = registro.get(k); return r ? !!r.calculada : !!derivado.get(k)?.some((x) => de(x) !== de(k) && de(x) !== 'respaldo') }
  const todos = Object.entries(v?.valores ?? {}).flatMap(([clave, x]): Dato[] => {
    if (typeof x.valor !== 'number' && typeof x.valor !== 'string') return []
    const ts = Date.parse(x.ts)
    return [{ clave, valor: x.valor, ts, viejo: ahora - ts > Math.max(lento(clave) ? 180_000 : 0, paciencia(ritmo)), verificado: bueno(clave), deducido: deducido(clave) }]
  })
  const m = new Map(todos.map((d) => [d.clave, d]))
  return { todos, ahora, de: (k) => m.get(k) ?? null, n: (k) => { const x = m.get(k)?.valor; return typeof x === 'number' ? x : null } }
}

/** Un valor como se lee, con los decimales que le tocan, y «≈» si se deduce. `largo`: con el sentido en palabras. */
export const dicho = (d: Dato, largo = false): string => (d.deducido ? '≈ ' : '') + tal(d, largo)
function tal(d: Dato, largo: boolean): string {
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
/** Manda la tensión: un XTS dice de vez en cuando vatios sueltos en una boca vacía, con 0 V y 0 A. */
export function usada(l: Leido, k: number): boolean { const t = l.n(`pv.${k}.tension`), a = l.n(`pv.${k}.corriente`) ?? 0; return t === null ? a > 0.1 || (l.n(`pv.${k}.potencia`) ?? 0) > 5 : t > 60 || (t > 5 && a > 0.1) }

/** Una línea de 120 V de la calle o de la casa: lo que se haya leído de ella. */
export interface Linea { k: number; v: Dato | null; a: Dato | null; w: Dato | null }
/** Cada inversor guarda sus líneas en un sitio: con nombre propio, o en crudo si aún no son una métrica. La casa, por donde diga el perfil que cuelga. */
export function lineas(l: Leido, perfil: Perfil | null, donde: 'calle' | 'casa'): Linea[] {
  const cuelga = perfil?.derivados.find((d) => d.clave === 'carga.potencia')?.terminos.some((t) => t.clave.includes('respaldo.')), g = donde === 'calle' ? 'red' : cuelga ? 'respaldo' : 'carga'
  const de = (k: number, x: string) => l.de(`${g}.${k}.${x}`) ?? l.de(`crudo.${g}.${k}.${x}`)
  return [1, 2, 3].flatMap((k) => { const x = { k, v: de(k, 'tension') ?? (k === 1 ? l.de(`${g}.tension`) : null), a: de(k, 'corriente'), w: de(k, 'potencia') }; return (x.v && Number(x.v.valor) > 5) || (x.a && Number(x.a.valor) !== 0) ? [x] : [] })
}

/** Lo de hoy, en kWh. Lo que no se leyó hoy es nulo. */
export interface Hoy { producido: Dato | null; comprado: Dato | null; vendido: Dato | null; cargado: Dato | null; usado: Dato | null; gastado: Dato | null; /** El gasto sale de una cuenta, no de un contador: lleva «≈». */ deducido: boolean }
export function hoyDe(l: Leido, zona: string, hayBateria: boolean): Hoy {
  const dia = diaLocal(l.ahora, zona), de = (k: string) => { const d = l.de(`energia.hoy.${k}`); return d && typeof d.valor === 'number' && diaLocal(d.ts, zona) === dia ? d : null }
  const producido = de('pv'), comprado = de('importada'), vendido = de('exportada'), cargado = de('cargaBateria'), usado = de('descargaBateria'), leido = de('carga')
  const partes: [Dato | null, 1 | -1][] = [[producido, 1], [comprado, 1], [vendido, -1], ...(hayBateria ? [[cargado, -1], [usado, 1]] as [Dato | null, 1 | -1][] : [])]
  // Si falta una parte, no hay cuenta: sin ella el gasto saldría mal sin que se notara.
  const hay = partes.every(([d]) => d), suma = partes.reduce((s, [d, signo]) => s + signo * Number(d?.valor ?? 0), 0)
  const cuenta: Dato | null = hay && suma > -0.05 ? { clave: 'energia.hoy.carga', valor: Math.max(0, suma), ts: Math.min(...partes.map(([d]) => d!.ts)), viejo: partes.some(([d]) => d!.viejo), verificado: true, deducido: true } : null
  return { producido, comprado, vendido, cargado, usado, gastado: leido ?? cuenta, deducido: !leido }
}

export const SERIES = ['pv', 'carga', 'red'] as const
export type Serie = (typeof SERIES)[number]
export type Rato = Pick<PuntoReal, Serie | 'soc'> & { /** Segundos. */ t: number; /** La lectura de ahora, no una media. */ punta?: true }
/** Las medias guardadas, en la mitad de su tramo, y al final lo que se acaba de leer. */
export function ratos(dia: DiaReal | null, l: Leido, jornada: { dia: string }): Rato[] {
  const p: Rato[] = dia?.fecha === jornada.dia ? dia.puntos.map((q) => ({ t: q.t + dia.tramoSegundos / 2, pv: q.pv, carga: q.carga, red: q.red, soc: q.soc })) : []
  const de = (k: string) => { const d = l.de(k); return d && !d.viejo && typeof d.valor === 'number' ? d : null }, x = [de('pv.potencia'), de('carga.potencia'), de('red.potencia'), de('bateria.soc')], ts = Math.max(0, ...x.map((d) => d?.ts ?? 0)) / 1000
  if (!ts) return p
  const n = (i: number) => (x[i] ? Number(x[i]!.valor) : null)
  return [...p.filter((q) => q.t < ts), { t: ts, pv: n(0), carga: n(1), red: n(2), soc: n(3), punta: true }]
}
/** Trozos seguidos de una curva. Un tramo sin leer la parte: ahí queda un hueco. */
export function trozos(p: readonly Rato[], k: Serie, hueco = 660): { t: number; w: number }[][] {
  const r: { t: number; w: number }[][] = []
  let antes = -Infinity
  for (const q of p) { const w = q[k]; if (w === null) { antes = -Infinity; continue } if (q.t - antes > hueco) r.push([]); r.at(-1)!.push({ t: q.t, w }); antes = q.t }
  return r
}

/** Las velocidades que el Link ha probado desde que busca, y si alguien contestó. */
export interface Probada { baudios: number; veces: number; contesto: boolean; ahora: boolean }
export function probadas(lista: readonly { t: number; pide: { baudios: number }; responde: unknown }[], desde: number): Probada[] {
  const m = new Map<number, Probada>(), l = lista.filter((i) => i.t >= desde - 1000 && i.pide.baudios > 0)
  for (const i of [...l].reverse()) { const p = m.get(i.pide.baudios); m.set(i.pide.baudios, { baudios: i.pide.baudios, veces: (p?.veces ?? 0) + 1, contesto: (p?.contesto ?? false) || !!i.responde, ahora: false }) }
  const u = l[0] && m.get(l[0].pide.baudios)
  if (u) u.ahora = true
  return [...m.values()].sort((a, b) => a.baudios - b.baudios)
}
