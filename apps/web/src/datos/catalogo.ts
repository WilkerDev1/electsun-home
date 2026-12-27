/** El catálogo de equipos con los datos de su ficha, sin precios, y dónde está puesto cada uno entre los sistemas de quien mira. */
import { falloDe, leer } from '../fuentes/real/tienda.ts'
import type { QueEquipo } from './alta.ts'
import { itemPor, type Item } from './flota.ts'
import { num } from './modelo.ts'

export interface Modelo { id: string; tipo: QueEquipo; marca: string; modelo: string; clase: string; /** Lo que lo distingue: W, kW o kWh. */ v: number | null; u: string; /** Nulo: no se sabe todavía. */ sistemas: number | null; unidades: number | null; ficha: string | null; datos: { t: string; v: string }[] }
const TIPO: Record<string, QueEquipo> = { inverter: 'inversor', panel: 'panel', battery: 'bateria' }, CIFRA: Record<QueEquipo, [string, string]> = { inversor: ['powerKW', 'kW'], panel: ['powerW', 'W'], bateria: ['capacityKWh', 'kWh'] }
type Dice = [string, string, string?, number?]
/** Qué se enseña de cada tipo, en este orden. Lo que la ficha no trae sale «—». */
const DATO: Record<QueEquipo, Dice[]> = {
  inversor: [['Salida', 'maxAcPowerKW', 'kW', 1], ['Paneles, máximo', 'maxPvPowerKW', 'kW', 1], ['Entradas MPPT', 'mpptCount', '', 0], ['Rango MPPT', 'voltageMPPT'], ['Tensión máxima', 'voc', 'V', 0], ['Corriente por MPPT', 'maxPvCurrentPerMpptA', 'A', 0], ['Cortocircuito por MPPT', 'maxPvShortCircuitCurrentPerMpptA', 'A', 0], ['Batería', 'voltageV', 'V', 0], ['Carga máxima', 'maxChargeCurrentA', 'A', 0], ['Eficiencia', 'maxEfficiencyPct', '%', 1], ['Medidas', 'dimensions'], ['Peso', 'weightKg', 'kg', 1]],
  panel: [['Vmp', 'vmp', 'V', 1], ['Imp', 'imp', 'A', 2], ['Voc', 'voc', 'V', 1], ['Isc', 'isc', 'A', 2], ['Eficiencia', 'efficiencyPct', '%', 1], ['Por temperatura', 'tempCoeff', '%/°C', 2], ['Pierde al año', 'annualDegradation', '%', 2], ['Bifacial', 'bifacialityPct', '%', 0], ['Medidas', 'dimensions'], ['Peso', 'weightKg', 'kg', 1]],
  bateria: [['Tensión', 'voltageV', 'V', 1], ['Capacidad', 'capacityAh', 'Ah', 0], ['Descarga útil', 'dodPct', '%', 0], ['Ciclos', 'cycles', '', 0], ['Carga máxima', 'maxChargeCurrentA', 'A', 0], ['Descarga máxima', 'maxDischargeCurrentA', 'A', 0], ['Química', 'chemistry'], ['Medidas', 'dimensions'], ['Peso', 'weightKg', 'kg', 1]],
}
const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null), cifra = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** Un coeficiente de cero es que nadie lo anotó. */
const dice = (c: Record<string, unknown>, [t, k, u, dec]: Dice) => { const n = cifra(c[k]), v = k === 'tempCoeff' && n === 0 ? null : n; return { t, v: v !== null ? `${num(v, Number.isInteger(v) ? 0 : dec ?? 1)}${u ? ` ${u}` : ''}` : texto(c[k])?.replace(/\s*[x×]\s*/g, ' × ') ?? '—' } }
const CUENTA = { consulta: { porPagina: 1 } }
/** Nulo mientras no llega; si no va a llegar, por qué. */
export function modelos(): Modelo[] | string | null {
  const C = leer('catalogo', {}, 864e5); if (!C) return falloDe('catalogo')?.message ?? null
  const E = leer('listaEquipos', CUENTA, 5 * 60_000), N = E && new Map(E.modelos.map((m) => [m.catalogoId, m]))
  return C.flatMap((c): Modelo[] => {
    const tipo = TIPO[c.type]; if (!tipo) return []
    const [k, u] = CIFRA[tipo], url = texto(c['datasheetUrl'])
    return [{ id: c.id, tipo, marca: c.brand, modelo: texto(c['modelSeries']) ?? c.displayName, clase: texto(c['category']) ?? '', v: cifra(c[k]), u, sistemas: N ? N.get(c.id)?.sistemas ?? 0 : null, unidades: N ? N.get(c.id)?.unidades ?? 0 : null, ficha: url?.startsWith('https://') ? url : null, datos: DATO[tipo].map((d) => dice(c, d)) }]
  }).sort((a, b) => a.marca.localeCompare(b.marca, 'es') || (a.v ?? 0) - (b.v ?? 0))
}
/** Los sistemas que lo tienen puesto, con cuántos. Nulo mientras no llega. */
export function dondeEsta(id: string): { x: Item | undefined; sistema: string; nombre: string; n: number }[] | null {
  const L: { sistemaId: string; sistema: string; cantidad: number }[] = []
  for (let pagina = 1; pagina <= 20; pagina++) { const p = leer('listaEquipos', { consulta: { catalogo: id, porPagina: 200, pagina } }, 5 * 60_000); if (!p) return pagina === 1 ? null : arma(L); L.push(...p.filas); if (pagina * 200 >= p.totalFilas) break }
  return arma(L)
}
const arma = (L: { sistemaId: string; sistema: string; cantidad: number }[]) => { const m = new Map<string, { x: Item | undefined; sistema: string; nombre: string; n: number }>(); for (const e of L) { const q = m.get(e.sistemaId); if (q) q.n += e.cantidad; else m.set(e.sistemaId, { x: itemPor(e.sistemaId), sistema: e.sistemaId, nombre: e.sistema, n: e.cantidad }) } return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) }
