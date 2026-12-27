import { colorString } from '../../../../tokens.ts'
import { horaDe, N, type Dia } from './modelo.ts'
import { caidoDe, calleDe, lecturas, limitesDe, nombresDe, PANEL, stringsDe, type Estado, type Sistema } from './sistemas.ts'

type L = ReturnType<typeof lecturas>
/** Un parámetro que se puede poner en la gráfica. Los de la misma `pista` comparten eje; los demás van en otra, nunca en un segundo eje. */
export interface Param { id: string; nombre: string; grupo: 'Paneles' | 'Batería' | 'Consumo y red' | 'Inversor'; pista: string; u: string; dec: number; color: string; f: (l: L, d: Dia, h: number, i: number) => number | null; energia?: boolean; punteada?: boolean; fina?: boolean }
export interface Pista { u: string; dec: number; nombre: string; desde?: number; hasta?: number; banda?: [number, number]; limite?: { v: number; t: string }[] }
export function parametrosDe(s: Sistema, estado: Estado): Param[] {
  const S = stringsDe(s), N1 = nombresDe(s), malo = estado === 'falla' ? caidoDe(s) : -1, hay = s.planta.bateriaKwh > 0, red = s.tipo !== 'aislado', tri = s.tipo === 'inyeccion' && s.planta.kwp > 25
  const cs = (i: number) => (i === malo ? 'var(--fallaViva)' : colorString(i))
  return [
    { id: 'pv', nombre: 'Paneles', grupo: 'Paneles', pista: 'kW', u: 'kW', dec: 1, color: 'var(--solTrazo)', f: (_, d, _h, i) => d.pv[i] ?? null, energia: true },
    ...S.map((_, i): Param => ({ id: `a${i}`, nombre: `${N1[i]!}, corriente`, grupo: 'Paneles', pista: 'A strings', u: 'A', dec: 1, color: cs(i), fina: i !== malo, f: (l) => (l.strings[i]!.mudo ? null : l.strings[i]!.a) })),
    ...S.map((_, i): Param => ({ id: `v${i}`, nombre: `${N1[i]!}, tensión`, grupo: 'Paneles', pista: 'V strings', u: 'V', dec: 0, color: cs(i), fina: i !== malo, f: (l, d, _h, q) => l.strings[i]!.mudo ? null : l.strings[i]!.v || (i === malo && (d.pv[q] ?? 0) > 0.1 ? 0 : null) })),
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
      { id: 'vca', nombre: 'Tensión de red', grupo: 'Consumo y red', pista: 'V calle', u: 'V', dec: 0, color: 'var(--casa)', f: (_: L, d: Dia, h: number, i: number) => (d.sinLuz[i] ? 0 : calleDe(s, h, false, d.suelto?.[i]).tension * (tri ? 2 : 1)) },
      { id: 'hz', nombre: 'Frecuencia', grupo: 'Consumo y red', pista: 'Hz', u: 'Hz', dec: 2, color: 'var(--casa)', f: (_: L, d: Dia, h: number, i: number) => (d.sinLuz[i] ? null : calleDe(s, h, false, d.suelto?.[i]).frecuencia) }] as Param[] : []),
    { id: 'tinv', nombre: 'Temperatura', grupo: 'Inversor', pista: '°C', u: '°C', dec: 0, color: 'var(--solTrazo)', f: (l) => l.inversorTemp },
    { id: 'tdis', nombre: 'Disipador', grupo: 'Inversor', pista: '°C', u: '°C', dec: 0, color: 'var(--casa)', punteada: true, f: (l) => l.disipadorTemp },
    { id: 'uso', nombre: 'Uso de la capacidad', grupo: 'Inversor', pista: '%', u: '%', dec: 0, color: 'var(--solTrazo)', f: (l) => (l.inversorKw / s.planta.inversorKw) * 100 },
  ]
}
export function pistaDe(s: Sistema, k: string, curvas: string[] = []): Pista {
  const l = limitesDe(s), tri = s.tipo === 'inyeccion' && s.planta.kwp > 25, nom = stringsDe(s)[0]! * PANEL.vmp
  const limites = [...(curvas.includes('tbat') && s.planta.bateriaKwh ? [{ v: 45, t: 'Límite de la batería' }] : []), ...(curvas.includes('tinv') ? [{ v: 75, t: 'Límite del inversor' }] : [])]
  return ({
    kW: { nombre: 'Potencia', u: 'kW', dec: 1 }, 'A strings': { nombre: 'Corriente por string', u: 'A', dec: 1, desde: 0 }, 'V strings': { nombre: 'Tensión por string', u: 'V', dec: 0, desde: 0, hasta: Math.min(l.vMax, Math.ceil((nom * 1.35) / 100) * 100), banda: l.mppt },
    '%': { nombre: 'Carga y uso', u: '%', dec: 0, desde: 0, hasta: 100 }, 'V batería': { nombre: 'Tensión de la batería', u: 'V', dec: 1, desde: 46, hasta: 57, banda: [48, 56] }, 'A batería': { nombre: 'Corriente de la batería', u: 'A', dec: 0 }, '°C': { nombre: 'Temperatura', u: '°C', dec: 0, desde: 20, limite: limites.length ? limites : undefined },
    mV: { nombre: 'Diferencia entre celdas', u: 'mV', dec: 0, desde: 0, hasta: 60, banda: [0, 30] }, 'V calle': { nombre: 'Tensión de red', u: 'V', dec: 0, desde: tri ? 400 : 200, hasta: tri ? 520 : 270, banda: tri ? [432, 508] : [216, 254] }, Hz: { nombre: 'Frecuencia', u: 'Hz', dec: 2, desde: 59, hasta: 61, banda: [59.3, 60.5] },
  } as Record<string, Pista>)[k]!
}
/** Las lecturas de un día entero, una vez. De ahí sale cualquier parámetro. */
const dias = new Map<string, L[]>()
export function lecturasDia(s: Sistema, d: Dia, estado: Estado, clave: string) { const k = `${s.id}|${clave}|${estado}`; let r = dias.get(k); if (!r) { r = Array.from({ length: N }, (_, i) => lecturas(s, d, horaDe(i), estado)); if (dias.size > 24) dias.clear(); dias.set(k, r) } return r }
export const serie = (p: Param, l: L[], d: Dia) => l.map((q, i) => (d.pv[i] === null ? null : p.f(q, d, horaDe(i), i)))
