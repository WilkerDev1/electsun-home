import type { Api } from '@electsun/contratos'
import { corta, deTs, diaDe, fechaDe, nombreMes, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer } from '../fuentes/real/tienda.ts'
import { nombreDe } from './periodos.ts'
import { sinEllo, type Falta } from './secciones.ts'
import type { Sistema } from './sistemas.ts'

/** La energía de un sistema por meses, por años y desde siempre, y lo que evitó. */
export type QueHistorial = 'semana' | 'mes' | 'anio' | 'total'
/** En kWh. Nulo: no se leyó. `calculada`: lo consumido sale de los demás totales y lleva «≈»; `solAprox` y `bateriaAprox`, lo mismo cuando varios inversores no dejan saber cuánto es de cada uno. `faltan`: días a los que les falta algún inversor. */
export interface Sumas { sol: number | null; casa: number | null; calculada: boolean; solAprox: boolean; bateriaAprox: boolean; comprado: number | null; vendido: number | null; carga: number | null; descarga: number | null; faltan: number }
export interface BarraH extends Sumas {
  id: string; corto: string; medio: string; largo: string
  /** Aún no llega: no es que falte. */ futuro: boolean
  /** Al abrirla, qué se ve. */ abre: { que: 'mes' | 'anio'; paso: number } | null
}
export interface HistorialE {
  titulo: string; d: BarraH[]; total: Sumas
  /** Hay algo leído antes de este periodo. */ antes: boolean
  /** Lo que cuenta el inversor desde que se encendió. Solo en `total`. */ contador: Omit<Sumas, 'calculada' | 'solAprox' | 'bateriaAprox' | 'faltan' | 'casa'> | null
}
export interface HuellaV { kwh: number; co2Kg: number; carbonKg: number; arboles: number }

const RATO = 30 * 60_000, MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const mesesAtras = (dia: number) => { const a = partes(hora.dia), b = partes(dia); return (a.anio - b.anio) * 12 + a.mes - b.mes }
const primero = (k: number) => { const p = partes(hora.dia); return Math.round(Date.UTC(p.anio, p.mes - k, 1) / 864e5) }
type Junto = Pick<Api.Punto, 'pv' | 'carga' | 'cargaCalculada' | 'importada' | 'exportada' | 'cargaBateria' | 'descargaBateria' | 'van' | 'diasIncompletos' | 'pvEstimado' | 'bateriaEstimada'>
const sumas = (p: Junto): Sumas => ({ sol: p.pv ?? p.van?.pv?.valor ?? null, casa: p.carga, calculada: p.cargaCalculada !== false, solAprox: !!p.pvEstimado, bateriaAprox: !!p.bateriaEstimada, comprado: p.importada ?? null, vendido: p.exportada ?? null, carga: p.cargaBateria ?? null, descarga: p.descargaBateria ?? null, faltan: p.diasIncompletos ?? (p.pv === null && p.van?.pv ? 1 : 0) })
const VACIA: Sumas = { sol: null, casa: null, calculada: false, solAprox: false, bateriaAprox: false, comprado: null, vendido: null, carga: null, descarga: null, faltan: 0 }
const mas = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : a + b)
const juntas = (L: Sumas[]): Sumas => L.reduce((a, b) => ({ sol: mas(a.sol, b.sol), casa: mas(a.casa, b.casa), calculada: a.calculada || (b.casa !== null && b.calculada), solAprox: a.solAprox || b.solAprox, bateriaAprox: a.bateriaAprox || b.bateriaAprox, comprado: mas(a.comprado, b.comprado), vendido: mas(a.vendido, b.vendido), carga: mas(a.carga, b.carga), descarga: mas(a.descarga, b.descarga), faltan: a.faltan + b.faltan }), VACIA)
const hayAlgo = (s: Sumas) => s.sol !== null || s.casa !== null || s.comprado !== null || s.vendido !== null

const totalDe = (id: string) => leer('energiaTotal', { id }, RATO)
/** `paso`: cuántas semanas, meses o años hacia atrás. La semana son los 7 días que acaban hoy, como en las demás pantallas. */
export function historialDe(s: Sistema, que: QueHistorial, paso: number): HistorialE | Exclude<Falta, null> {
  if (!s.id) return 'nada'
  const E = totalDe(s.id), desde = E?.desde ? diaDe(E.desde) : null
  if (que === 'total') {
    if (!E) return sinEllo(falloDe('energiaTotal', { id: s.id })) ?? 'cargando'; if (!E.puntos.length) return 'nada'
    const d = E.puntos.map((p): BarraH => { const dia = deTs(p.ts, hora.zona).dia, { anio, mes } = partes(dia), k = mesesAtras(dia), v = sumas(p), anios = E.cada === 'anio'; return { ...v, id: p.ts, futuro: false, ...(anios ? { corto: String(anio), medio: String(anio), largo: String(anio) } : { corto: MESES[mes]![0]!, medio: `${nombreMes(mes)} ${String(anio).slice(2)}`, largo: `${MESES[mes]} ${anio}` }), abre: hayAlgo(v) ? (anios ? { que: 'anio', paso: partes(hora.dia).anio - anio } : { que: 'mes', paso: k }) : null } }), c = E.contador
    return { titulo: `Desde el ${corta(desde!)}`, d, total: juntas(d), antes: false, contador: c && { sol: c.pv, comprado: c.importada, vendido: c.exportada, carga: c.cargaBateria, descarga: c.descargaBateria } }
  }
  const anio = partes(hora.dia).anio - paso, sem = que === 'semana', ini = sem ? hora.dia - 7 * paso - 6 : que === 'mes' ? primero(paso) : Math.round(Date.UTC(anio, 0, 1) / 864e5)
  const p = { id: s.id, consulta: { periodo: que, ...(sem && { corridos: 'true' as const }), ...(paso ? { fecha: fechaDe(sem ? ini + 6 : ini) } : {}) } }, h = leer('historia', p, paso ? 2 * RATO : 5 * 60_000)
  if (!h) return sinEllo(falloDe('historia', p)) ?? 'cargando'
  const d = h.puntos.map((q): BarraH => { const dia = deTs(q.ts, hora.zona).dia, k = que === 'anio' ? mesesAtras(dia) : hora.dia - dia, v = sumas(q); return { ...v, id: q.ts, ...nombreDe(que === 'anio' ? 'mes' : 'dia', k), futuro: k < 0, abre: que === 'anio' && hayAlgo(v) ? { que: 'mes', paso: k } : null } })
  return { titulo: sem ? (paso ? `${corta(ini, false)} a ${corta(ini + 6, false)}` : 'Últimos 7 días') : que === 'mes' ? `${MESES[partes(ini).mes]} ${partes(ini).anio}` : String(anio), d, total: sumas(h.totales), antes: desde !== null && desde < ini, contador: null }
}
/** Lo que evitó desde siempre. Nulo: no se sabe, o no ha llegado. */
export const huellaDe = (s: Sistema): HuellaV | null => (s.id ? totalDe(s.id)?.huella ?? null : null)

// ── La empresa ──
export interface Hitos { huella: HuellaV; sistemas: number; de: number; porDia: number | null }
export function hitosDe(): Hitos | Exclude<Falta, null> {
  const h = leer('hitosEmpresa', {}, RATO); if (!h) return sinEllo(falloDe('hitosEmpresa', {})) ?? 'cargando'
  return h.huella ? { huella: h.huella, sistemas: h.sistemas, de: h.sistemas + h.sinDato, porDia: h.porDiaKwh } : 'nada'
}
/** Cómo se llama el día que cae dentro de `n`: «el 14 ene», «hacia abr 2027». */
export const dentroDe = (n: number): string => { const dia = hora.dia + Math.ceil(n), p = partes(dia); return n < 45 ? `el ${corta(dia, false)}` : `hacia ${nombreMes(p.mes)} ${p.anio}` }
