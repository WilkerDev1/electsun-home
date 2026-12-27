/** Los equipos que Electsun pone, del catálogo de verdad (`packages/catalog`). La única puerta a él. */
import { CATALOGO, equipo, type EquipoCatalogo } from '../../../../../packages/catalog/src/index.ts'
import type { Tecnica } from '../../../../../packages/instalacion/src/index.ts'
import { FLOTA, sistemaDe } from './flota.ts'
import type { Tipo } from './modelo.ts'

export type QueEquipo = 'inversor' | 'panel' | 'bateria'
const TIPO: Record<QueEquipo, EquipoCatalogo['type']> = { inversor: 'inverter', panel: 'panel', bateria: 'battery' }
export interface Ficha { id: string; que: QueEquipo; marca: string; modelo: string; /** Lo que lo define: kW, W o kWh. */ v: number | null; u: string; tecnica: Tecnica; /** Cuántos sistemas de la flota lo llevan. */ puestos: number }
const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** «120-500V», «80 - 800 V», «90V-560V». */
export const rango = (t?: string): [number, number] | null => { const m = t?.match(/(\d+)\s*V?\s*-\s*(\d+)/); return m ? [+m[1]!, +m[2]!] : null }
function tecnicaDe(e: EquipoCatalogo): Tecnica {
  if (e.type === 'panel') return { tipo: 'panel', potenciaW: n(e.powerW), vocV: n(e.voc), iscA: n(e.isc), vmpV: n(e.vmp), impA: n(e.imp) }
  if (e.type === 'battery') return { tipo: 'bateria', capacidadKwh: n(e.capacityKWh), tensionV: n(e.voltageV), corrienteMaxA: n(e.maxChargeCurrentA) }
  const r = rango(e.voltageMPPT); return { tipo: 'inversor', potenciaKw: n(e.powerKW), mpptMinV: r?.[0] ?? null, mpptMaxV: r?.[1] ?? null, entradas: n(e.mpptCount), tensionMaxV: n(e.voc), corrientePorEntradaA: n(e.maxPvCurrentPerMpptA) ?? (Array.isArray(e.maxPvCurrentsA) ? Math.min(...e.maxPvCurrentsA) : null) }
}
let cuenta: Map<string, number> | null = null
const puestos = () => (cuenta ??= FLOTA.reduce((m, x) => { for (const e of sistemaDe(x).equipos) if (e.cat) m.set(e.cat, (m.get(e.cat) ?? 0) + 1); return m }, new Map<string, number>()))
const aFicha = (e: EquipoCatalogo): Ficha => ({ id: e.id, que: (Object.keys(TIPO) as QueEquipo[]).find((k) => TIPO[k] === e.type)!, marca: e.brand, modelo: e.modelSeries, v: n(e.powerKW) ?? n(e.powerW) ?? n(e.capacityKWh), u: e.type === 'panel' ? 'W' : e.type === 'battery' ? 'kWh' : 'kW', tecnica: tecnicaDe(e), puestos: puestos().get(e.id) ?? 0 })
export const fichaDe = (id: string | null | undefined): Ficha | null => { const e = id ? equipo(id) : undefined; return e ? aFicha(e) : null }
const plano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, ' ').trim()
/**
 * Los que sirven para ese sistema, los más puestos primero. Se busca por marca, modelo o tamaño, en cualquier orden: «lux 12», «590».
 * Un aislado usa los mismos inversores que un híbrido: todos trabajan sin calle.
 */
export function busca(que: QueEquipo, tipo: Tipo, texto = ''): Ficha[] {
  const P = plano(texto).split(' ').filter(Boolean)
  return CATALOGO.filter((e) => e.type === TIPO[que] && (que !== 'inversor' || (e.inverterType === 'inyeccion') === (tipo === 'inyeccion'))).map(aFicha)
    .filter((f) => { const t = plano(`${f.marca} ${f.modelo} ${f.v ?? ''}`); return P.every((p) => t.includes(p)) }).sort((a, b) => b.puestos - a.puestos || a.marca.localeCompare(b.marca, 'es') || (a.v ?? 0) - (b.v ?? 0))
}
