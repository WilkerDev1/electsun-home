import { colorString } from '../../tokens.ts'
import { tensionMayor } from '../fuentes/real/adaptar/sistema.ts'
import { bandaCalle } from './ficha.ts'
import { ponerViva, vivaDe, type Curva, type Dia } from './modelo.ts'
import { caidoDe, calleDe, diaDeSistema, entradasDeSistema, lecturasDe, limiteDe, limitesDe, nombresDe, type Estado, type L, type Sistema } from './sistemas.ts'

/** Un parámetro que se puede poner en la gráfica. Los de la misma `pista` comparten eje; los demás van en otra, nunca en un segundo eje. */
export interface Param { id: string; nombre: string; grupo: 'Paneles' | 'Batería' | 'Consumo y red' | 'Inversor'; pista: string; u: string; dec: number; color: string; f: (l: L, d: Dia, h: number, i: number) => number | null; energia?: boolean; punteada?: boolean; fina?: boolean }
export interface Pista { u: string; dec: number; nombre: string; desde?: number; hasta?: number; banda?: [number, number]; limite?: { v: number; t: string }[] }
export function parametrosDe(s: Sistema, estado: Estado): Param[] {
  // Con varios inversores se sabe lo de cada string ahora, pero no se guarda hora a hora: ofrecerlo sería una gráfica vacía.
  const S = s.entradas?.some((e) => e.inversorId) ? [] : nombresDe(s), malo = estado === 'falla' ? caidoDe(s) : -1, hay = s.planta.bateriaKwh > 0, red = s.tipo !== 'aislado'
  const cs = (i: number) => (i === malo ? 'var(--fallaViva)' : colorString(i))
  return [
    { id: 'pv', nombre: 'Paneles', grupo: 'Paneles', pista: 'kW', u: 'kW', dec: 1, color: 'var(--solTrazo)', f: (_, d, _h, i) => d.pv[i] ?? null, energia: true },
    ...S.map((n, i): Param => ({ id: `a${i}`, nombre: `${n}, corriente`, grupo: 'Paneles', pista: 'A strings', u: 'A', dec: 1, color: cs(i), fina: i !== malo, f: (l) => l.strings[i]?.a ?? null })),
    // De noche los strings marcan 0 V: es que no hay sol, no una lectura que comparar.
    ...S.map((n, i): Param => ({ id: `v${i}`, nombre: `${n}, tensión`, grupo: 'Paneles', pista: 'V strings', u: 'V', dec: 0, color: cs(i), fina: i !== malo, f: (l, d, _h, q) => l.strings[i]?.v || (i === malo && (d.pv[q] ?? 0) > 0.1 ? 0 : null) })),
    ...(hay ? [
      { id: 'bat', nombre: 'Batería, potencia', grupo: 'Batería', pista: 'kW', u: 'kW', dec: 1, color: 'var(--bateria)', f: (_: L, d: Dia, _h: number, i: number) => d.bateria[i] ?? null },
      { id: 'soc', nombre: 'Carga', grupo: 'Batería', pista: '%', u: '%', dec: 0, color: 'var(--bateria)', f: (_: L, d: Dia, _h: number, i: number) => d.soc[i] ?? null },
      { id: 'vbat', nombre: 'Tensión', grupo: 'Batería', pista: 'V batería', u: 'V', dec: 1, color: 'var(--bateria)', f: (l: L) => l.bateriaV },
      { id: 'abat', nombre: 'Corriente', grupo: 'Batería', pista: 'A batería', u: 'A', dec: 0, color: 'var(--bateria)', f: (l: L) => l.bateriaA },
      { id: 'tbat', nombre: 'Temperatura', grupo: 'Batería', pista: '°C', u: '°C', dec: 0, color: 'var(--bateria)', f: (l: L) => l.bateriaTemp },
      { id: 'dif', nombre: 'Diferencia entre celdas', grupo: 'Batería', pista: 'mV', u: 'mV', dec: 0, color: 'var(--bateria)', f: (l: L) => (l.celdaMax && l.celdaMin ? (l.celdaMax - l.celdaMin) * 1000 : null) }] as Param[] : []),
    { id: 'casa', nombre: 'Consumo', grupo: 'Consumo y red', pista: 'kW', u: 'kW', dec: 1, color: 'var(--casa)', f: (_, d, _h, i) => d.casa[i] ?? null, energia: true },
    ...(red ? [
      { id: 'calle', nombre: 'Red', grupo: 'Consumo y red', pista: 'kW', u: 'kW', dec: 1, color: 'var(--calle)', punteada: true, f: (_: L, d: Dia, _h: number, i: number) => d.calle[i] ?? null },
      { id: 'vca', nombre: 'Tensión de red', grupo: 'Consumo y red', pista: 'V calle', u: 'V', dec: 0, color: 'var(--casa)', f: (l: L, d: Dia, _h: number, i: number) => (d.sinLuz[i] ? 0 : l.calleV ?? null) },
      { id: 'hz', nombre: 'Frecuencia', grupo: 'Consumo y red', pista: 'Hz', u: 'Hz', dec: 2, color: 'var(--casa)', f: (l: L, d: Dia, _h: number, i: number) => (d.sinLuz[i] || !l.calleHz ? null : l.calleHz) }] as Param[] : []),
    { id: 'tinv', nombre: 'Temperatura', grupo: 'Inversor', pista: '°C', u: '°C', dec: 0, color: 'var(--solTrazo)', f: (l) => l.inversorTemp },
    { id: 'tdis', nombre: 'Disipador', grupo: 'Inversor', pista: '°C', u: '°C', dec: 0, color: 'var(--casa)', punteada: true, f: (l) => l.disipadorTemp },
    { id: 'uso', nombre: 'Uso de la capacidad', grupo: 'Inversor', pista: '%', u: '%', dec: 0, color: 'var(--solTrazo)', f: (l) => (l.inversorKw === null || !Number.isFinite(s.planta.inversorKw) ? null : (l.inversorKw / s.planta.inversorKw) * 100) },
  ]
}
/** La métrica del servidor detrás de cada parámetro, y por cuánto se multiplica. Nula si se calcula de varias. */
export function claveDe(s: Sistema, id: string): { clave: string; k: number } | null {
  const q = /^([av])(\d+)$/.exec(id); if (q) { const m = entradasDeSistema(s)[+q[2]!]?.mppt; return m == null ? null : { clave: `pv.${m}.${q[1] === 'a' ? 'corriente' : 'tension'}`, k: 1 } }
  const c = ({ soc: 'bateria.soc', vbat: 'bateria.tension', abat: 'bateria.corriente', tbat: 'bateria.temperatura', vca: 'red.tension', hz: 'red.frecuencia', tinv: 'inversor.temperatura', tdis: 'inversor.disipador.temperatura' } as Record<string, string>)[id]
  return c ? { clave: c, k: 1 } : id === 'uso' && Number.isFinite(s.planta.inversorKw) ? { clave: 'inversor.potencia', k: 1 / (s.planta.inversorKw * 10) } : null
}
/** `curvas`: las que están marcadas. Cada raya de límite sale solo con la suya. */
export function pistaDe(s: Sistema, k: string, curvas: string[] = []): Pista {
  const l = limitesDe(s), nom = tensionMayor(entradasDeSistema(s), 'vmp'), deCalle = calleDe(s, 24, false), calle = deCalle.mezcla ? null : bandaCalle(deCalle.nominal), tb = limiteDe(s.id, 'bateria.temperatura')?.max, ti = limiteDe(s.id, 'inversor.temperatura')?.max
  const limites = [...(curvas.includes('tbat') && s.planta.bateriaKwh && tb ? [{ v: tb, t: 'Límite de la batería' }] : []), ...(curvas.includes('tinv') && ti ? [{ v: ti, t: 'Límite del inversor' }] : [])]
  return ({
    kW: { nombre: 'Potencia', u: 'kW', dec: 1 }, 'A strings': { nombre: 'Corriente por string', u: 'A', dec: 1, desde: 0 }, 'V strings': { nombre: 'Tensión por string', u: 'V', dec: 0, desde: 0, hasta: nom === null ? undefined : Math.min(l.vMax ?? Infinity, Math.ceil((nom * 1.35) / 100) * 100), banda: l.mppt ?? undefined },
    '%': { nombre: 'Carga y uso', u: '%', dec: 0, desde: 0, hasta: 100 }, 'V batería': { nombre: 'Tensión de la batería', u: 'V', dec: 1, ...bateriaV(s) }, 'A batería': { nombre: 'Corriente de la batería', u: 'A', dec: 0 }, '°C': { nombre: 'Temperatura', u: '°C', dec: 0, desde: 20, limite: limites.length ? limites : undefined },
    mV: { nombre: 'Diferencia entre celdas', u: 'mV', dec: 0, desde: 0, hasta: 60, banda: [0, 30] }, 'V calle': { nombre: 'Tensión de red', u: 'V', dec: 0, ...(calle ? { desde: calle.a, hasta: calle.b, banda: calle.ok } : {}) }, Hz: { nombre: 'Frecuencia', u: 'Hz', dec: 2, desde: 59, hasta: 61, banda: [59.3, 60.5] },
  } as Record<string, Pista>)[k]!
}
/** La ventana de una batería de 48 V; en las demás, la que dé su curva. */
export const bateriaV = (s: Sistema): Pick<Pista, 'desde' | 'hasta' | 'banda'> => { const v = lecturasDe(s, diaDeSistema(s.id)).map((l) => l.bateriaV).filter((q): q is number => q !== null); const m = v.length ? Math.max(...v) : null; return m === null || (m > 40 && m < 62) ? { desde: 46, hasta: 57, banda: [48, 56] } : {} }
export const lecturasDia = (s: Sistema, d: Dia, _estado: Estado, _clave: string): L[] => lecturasDe(s, d)
/** Hoy, el último punto es la lectura de ahora mismo, no la media de su tramo. */
export const serie = (p: Param, l: L[], d: Dia): Curva => { const c = l.map((q, i) => p.f(q, d, i / 6, i)), v = vivaDe(d.pv); if (v) ponerViva(c, v.h, c[Math.min(c.length - 1, Math.ceil(v.h * 6))] ?? null); return c }
