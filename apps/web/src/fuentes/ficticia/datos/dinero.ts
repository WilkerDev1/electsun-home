import { mirando, negar } from '../../../ui/mirar.ts'
import type * as Real from '../../../datos/dinero.ts'
import { CASO } from './casos.ts'
import { ahorroDe, energiaDe } from './cliente.ts'
import { huellaDe } from './historial.ts'
import { edadDe } from './secciones.ts'
import type { Dia } from './modelo.ts'
import { balance } from './modelo.ts'
import type { Sistema } from './sistemas.ts'

/**
 * Lo que enseña Ahorro, en un solo objeto. Junto a cada dato, de dónde sale: `/sistemas/:id/ahorro` (`docs/api-cambios-15.md`).
 * Nada de dinero sin una tarifa que alguien haya dicho, y nada de recuperar la inversión sin el costo.
 */
export interface Tarifa { v: number; /** `dinero.fuenteTarifa`. */ quien: 'cliente' | 'oficina'; nota: string | null; /** Fecha en corto. */ anotada: string }
export interface MesD { k: number; t: string; largo: string; /** `dinero.porMes[].ahorro` y `.acumulado`. */ ahorro: number | null; acumulado: number | null; /** kWh que la casa sacó de sus paneles y su batería. */ propio: number; calle: number }
export interface VistaDinero {
  tarifa: Tarifa | null; /** `Sistema.tarifaKwh` sin fuente: se ofrece, no se usa. */ antigua: number | null
  /** `dinero.costo`. */ costo: number | null; dias: number; haycalle: boolean
  /** Este mes: `actual.ahorro`, `actual.costoCalle`. `propio` y `comprado` en kWh, que se saben sin tarifa. */
  mes: { nombre: string; ahorro: number | null; calle: number | null; propio: number; comprado: number }
  /** `dinero.ahorroAcumulado` y `.desde`; `kwh`, lo que lo produce. */ total: { v: number | null; kwh: number; desde: string }
  /** `dinero.ahorroAnual`. Nulo con poca historia. */ anual: number | null
  meses: MesD[]
  /** Con menos de dos meses, los días: `/energia?periodo=mes`. */ porDia: { t: string; largo: string; propio: number; calle: number }[] | null
  /** `dinero.retorno` y `.recuperacion`. */ recupera: { parte: number; fecha: string; ya: boolean; faltan: number } | { parte: number | null; falta: 'costo' | 'historia' } | null
}
/** Con menos de un mes no se dice cuánto sale al año ni cuándo se recupera. */
export const HISTORIA = 30

// ── Lo que se anota (`PUT /sistemas/:id/dinero`) ──
export interface Anotado { tarifa: Tarifa | null; costo: number | null }
const DE_LA_OFICINA = 'Factura de diciembre'
const deFabrica = new Map<string, Anotado>()
const inicial = (s: Sistema): Anotado => { let q = deFabrica.get(s.id); if (!q) { q = deEntrada(s); deFabrica.set(s.id, q) } return q }
/** Un técnico mirando como cliente no tiene ni tarifa ni costo, como con la API de verdad. */
const deEntrada = (s: Sistema): Anotado => (mirando?.sinDinero || CASO === 'nuevo' || CASO === 'sintarifa' ? { tarifa: null, costo: null } : { tarifa: { v: s.tarifa, quien: 'oficina', nota: DE_LA_OFICINA, anotada: '4 ene' }, costo: s.costo })
let A: Record<string, Anotado> = {}; const oyen = new Set<() => void>()
export const oyeDinero = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const todoAnotado = () => A
export const anotadoDe = (s: Sistema, L = A): Anotado => L[s.id] ?? inicial(s)
/** Guarda lo que se cambió y devuelve cómo deshacerlo. */
function anotaD(s: Sistema, c: { tarifa?: { v: number; nota: string | null } | null; costo?: number | null }) {
  if (mirando) { negar(); return () => {} }
  const antes = A, q = anotadoDe(s), era = { tarifa: s.tarifa, ahorrado: s.ahorrado, costo: s.costo }; A = { ...A, [s.id]: { tarifa: c.tarifa === undefined ? q.tarifa : c.tarifa && { ...c.tarifa, quien: 'cliente', anotada: 'hoy' }, costo: c.costo === undefined ? q.costo : c.costo } }; 
  // El inicio lee del sistema: que diga lo mismo.
  if (c.tarifa) { s.ahorrado *= c.tarifa.v / s.tarifa; s.tarifa = c.tarifa.v } if (c.costo) s.costo = c.costo; oyen.forEach((f) => f())
  return () => { Object.assign(s, era); A = antes; oyen.forEach((f) => f()) }
}
/** Los topes del servidor (`editarDinero`). */
export const TOPE_TARIFA = 1000
/** «11.50», «11,50», «RD$ 11.5» o «1,250,000». Con una sola coma y dos cifras detrás, la coma es decimal. */
export function leePesos(t: string): number | null {
  let q = t.replace(/[^\d.,]/g, ''); if (!q) return null
  if (/^\d+,\d{1,2}$/.test(q)) q = q.replace(',', '.'); q = q.replace(/,/g, '')
  const v = Number(q); return Number.isFinite(v) && v > 0 ? v : null
}
const NOMBRES: Record<Real.Distribuidora, string> = { EDESUR: 'Edesur', EDENORTE: 'Edenorte', EDEESTE: 'Edeeste', CEPM: 'CEPM' }
export const DISTRIBUIDORAS = Object.keys(NOMBRES) as Real.Distribuidora[]
export const nombreD = (d: Real.Distribuidora) => NOMBRES[d]
export const codigoD = (c: string) => c.replace(/^([A-Z]+)(\d)$/, '$1-$2')
export const mesLargo = (mes: string) => { const t = MES[+mes.slice(5) - 1]!; return t[0]!.toUpperCase() + t.slice(1) }
export const mesCorto = (dia: string) => `${MES[+dia.slice(5, 7) - 1]} ${dia.slice(0, 4)}`
export const esEsteMes = (mes: string) => mes === '2027-01'

export function vistaDineroD(s: Sistema, hoy: Dia, ahora: number, a: Anotado): VistaDinero {
  const edad = edadDe(s), t = a.tarifa?.v ?? null, q = ahorroDe(s, Math.max(1, edad), t, a.costo), b = balance(hoy, Math.round(ahora * 6)), hoyKwh = b.solCasa + b.bateriaCasa, poca = edad < HISTORIA
  // El mes en curso lleva también lo de hoy.
  const M = q.meses.map((m) => (m.k ? m : { ...m, propio: m.propio + hoyKwh, calle: m.calle + b.calleCasa })), kwh = edad > 344 ? s.ahorrado / s.tarifa : M.reduce((x, m) => x + m.propio, 0)
  let va = kwh - M.reduce((x, m) => x + m.propio, 0); const meses = M.map((m): MesD => { va += m.propio; return { k: m.k, t: m.t, largo: m.largo, propio: m.propio, calle: m.calle, ahorro: t === null ? null : m.propio * t, acumulado: t === null ? null : va * t } }), este = meses.at(-1)!
  const anual = t === null || poca ? null : q.anual, total = t === null ? null : kwh * t, parte = total === null || !a.costo ? null : total / a.costo
  return {
    tarifa: a.tarifa, antigua: CASO === 'sintarifa' && s.id === 'colmado' ? s.tarifa : null, costo: a.costo, dias: edad, haycalle: s.tipo !== 'aislado',
    mes: { nombre: este.largo, ahorro: este.ahorro, calle: t === null ? null : este.calle * t, propio: este.propio, comprado: este.calle }, total: { v: total, kwh, desde: q.desde }, anual, meses,
    porDia: meses.length > 1 ? null : energiaDe(s, hoy, ahora, 'mes', 0, edad).tramos.map((x) => ({ t: x.t, largo: x.largo, propio: x.b.solCasa + x.b.bateriaCasa, calle: x.b.calleCasa })),
    recupera: t === null ? null : a.costo === null ? { parte: null, falta: 'costo' } : anual === null || !q.recupera ? { parte, falta: 'historia' } : { parte: parte!, fecha: q.recupera.fecha, ya: q.recupera.ya, faltan: Math.max(0, (a.costo - total!) / anual) },
  }
}
/** El camino hasta recuperar la inversión, en años desde que se encendió: lo ya ahorrado, mes a mes, y desde hoy, al paso del último año. */
export function caminoDe(d: VistaDinero): { medido: { a: number; v: number }[]; hoy: number; fin: number; costo: number } | null {
  if (!d.costo || d.anual === null || d.total.v === null || !d.recupera || !('fecha' in d.recupera)) return null
  const hoy = d.dias / 365, M = d.meses.filter((m) => m.k).map((m) => ({ a: hoy - m.k / 12 + 0.04, v: m.acumulado! })).filter((q) => q.a > 0)
  return { medido: [{ a: 0, v: 0 }, ...M, { a: hoy, v: d.total.v }], hoy, fin: d.recupera.ya ? hoy * (d.costo / d.total.v) : hoy + d.recupera.faltan, costo: d.costo }
}

// ── La forma que piden las vistas, la misma que da la real. No llega por parche: es nuestra. ──
export function verDinero(s: Sistema, hoy: Dia, ahora: number): ReturnType<typeof Real.verDinero> {
  const d = vistaDineroD(s, hoy, Math.floor(ahora * 6) / 6, anotadoDe(s)), M = d.meses, m0 = d.dias / 365
  const t = d.tarifa?.v ?? null, rd = (k: number) => (t === null ? null : k * t), q = d.recupera
  // El modo ficticio va con el precio escrito: los tramos los pone el servidor.
  return { falta: null, d: { ...d, luz: null, porDia: d.porDia?.map((x) => ({ ...x, ahorro: rd(x.propio), pago: rd(x.calle) })) ?? null, recupera: q && 'fecha' in q ? { ...q, entre: null } : q, mes: { ...d.mes, enBateria: null, sinSaber: null }, meses: M.map((m) => ({ ...m, cuenta: null, pago: rd(m.calle), t: MES[(12 - m.k) % 12]! })), total: { v: d.total.v, kwh: d.total.kwh, t: `Desde el ${d.total.desde}` }, huella: huellaDe(s as unknown as Parameters<typeof huellaDe>[0]), medido: M.flatMap((m) => (m.k && m.acumulado !== null ? [{ a: m0 - m.k / 12 + 0.04, v: m.acumulado }] : [])) } }
}
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
export const origenDe = (_s: Sistema): Real.Origen | null => null
export const fechaEn = (d: { dias: number }, a: number) => { const f = new Date(Date.UTC(2027, 0, 12) + (a - d.dias / 365) * 365.25 * 864e5); return `${MES[f.getUTCMonth()]} ${f.getUTCFullYear()}` }
export async function anota(s: Sistema, c: Parameters<typeof Real.anota>[1]): ReturnType<typeof Real.anota> { if ('luz' in c || 'neta' in c) return { mal: 'En el modo ficticio solo se anota el precio.' }; const atras = anotaD(s, c); return { deshace: async () => { atras(); return null } } }
