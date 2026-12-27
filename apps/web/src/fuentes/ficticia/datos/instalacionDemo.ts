/** La instalación de cada sistema de ejemplo. Todo inventado. Unas están anotadas enteras y otras, como casi siempre, a medias. */
import { azar } from './modelo.ts'
import { deInversor, mudosDe, nombresDe, PANEL, stringsDe, type Sistema } from './sistemas.ts'
import type { Circuito } from '../../../diagrama/circuito.ts'
import { aguantaCable, ESTANDAR, plantilla, type Equipo, type Id, type Instalacion, type Lecturas, type Pieza, type Tecnica } from '../../../instalacion/motor.ts'
import type { Nota, Perfil } from './instalacion.ts'
import { conInversor, suyosDe, unoAUno } from '../../../instalacion/planta.ts'

const CLASE = { paneles: 'panel', inversor: 'inversor', bateria: 'bateria', link: 'monitoreo' } as const
const CALIBRES = ['10 AWG', '8 AWG', '6 AWG', '4 AWG', '2 AWG', '1/0 AWG', '2/0 AWG', '3/0 AWG', '250 kcmil', '350 kcmil', '500 kcmil']
/** El más fino que aguanta ese breaker; si uno no llega, dos por polo. */
const cablePara = (a: number): Nota => { for (const porPolo of [1, 2, 3]) for (const calibre of CALIBRES) { const c = { id: '', de: '', a: '', calibre, material: 'cobre' as const, porPolo, va: 'tubo' as const }; if ((aguantaCable(c)?.valor ?? 0) >= a && !(calibre === '10 AWG' && a > 30)) return { calibre, material: 'cobre', porPolo, va: 'tubo' } } return { calibre: '500 kcmil', material: 'cobre', porPolo: 4, va: 'tubo' } }
const breaker = (a: number) => ESTANDAR.find((x) => x >= a) ?? 2000
export const HOY_MS = Date.UTC(2027, 0, 12, 15, 36), DIA_MS = 86_400_000
/** Los que todavía están a medias: de cuáles falta casi todo y de cuáles, algo. */
const A_MEDIAS: Record<string, 'casi' | 'algo'> = { s9: 'casi', s18: 'casi', s27: 'casi', s6: 'algo', s13: 'algo', s16: 'algo', s21: 'algo', s26: 'algo', s30: 'algo', s34: 'algo' }

export function perfilDemo(s: Sistema): Perfil {
  const r = (k: number) => azar(s.planta.semilla * 7.3 + k * 1.7), tri = s.tipo === 'inyeccion' && s.planta.kwp > 25, nInv = s.equipos.find((e) => e.id === 'inversor')!.cantidad, nBat = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0, falta = A_MEDIAS[s.id], quien = r(1) > 0.5 ? 'Rafael Peña' : 'Daniela Cruz', cuando = HOY_MS - Math.round(40 + r(2) * 500) * DIA_MS
  const tecnica = (id: string): Tecnica | null => (id === 'paneles' ? { tipo: 'panel', potenciaW: PANEL.w, vocV: PANEL.voc, iscA: PANEL.isc, vmpV: PANEL.vmp, impA: PANEL.imp } : id === 'inversor' ? { tipo: 'inversor', potenciaKw: s.planta.inversorKw / nInv, mpptMinV: 120, mpptMaxV: 500, entradas: 3, tensionMaxV: 600, corrientePorEntradaA: 26 } : id === 'bateria' ? { tipo: 'bateria', capacidadKwh: s.planta.bateriaKwh / nBat, tensionV: 51.2, corrienteMaxA: 200 } : null)
  const equipos: Equipo[] = unoAUno(s.equipos.flatMap((e) => { const tipo = CLASE[e.id as 'link']; return tipo ? [{ id: e.id, catalogoId: e.cat ?? null, tipo, modelo: tipo === 'monitoreo' && s.sinLink ? '' : e.modelo, cantidad: e.cantidad, tecnica: tecnica(e.id) }] : [] })), suyo = nInv > 1 ? deInversor(s) : null
  const strings = conInversor(stringsDe(s).map((n, i) => ({ id: `s${i}`, mppt: i + 1, nombre: nombresDe(s)[i]!, panelId: 'paneles', enSerie: n })), equipos, suyo && ((i) => suyo[i]!)), parte = s.tipo === 'hibrido' && ['s15', 's23'].includes(s.id)
  const como: Perfil['como'] = { tipo: s.tipo, casa: s.tipo === 'hibrido' ? (parte ? 'respaldo' : 'toda') : undefined, generador: s.tipo === 'aislado' ? 'inversor' : s.id === 's8' ? 'transferencia' : null, bypass: ['s7', 's13', 's28'].includes(s.id), pinza: falta === 'casi' ? null : s.tipo === 'aislado' ? 'no' : s.tipo === 'inyeccion' || parte ? 'entrada' : 'inversor', /* Sin Link, la pieza está a trazos: conectarlo es una más. */ monitoreo: true, pinzaDe: nInv > 1 ? 'inversor:1' : null }
  const servicio = s.tipo === 'aislado' || falta === 'casi' ? null : { voltaje: tri ? '277/480' as const : '120/240' as const, fases: tri ? 3 as const : 1 as const, amperios: breaker((s.planta.inversorKw * 1000) / (tri ? 831 : 240) * 1.6), medicionNeta: true }
  const base = plantilla({ ...como, servicio, equipos, strings }), notas: Record<Id, Nota> = {}, ya = (id: Id, n: Nota) => { notas[id] = { ...n, anotado: { quien, cuando } } }
  const ca = (s.planta.inversorKw * 1000) / (tri ? 831 : 240), de = (p: Pieza): number | null => ({ principal: servicio?.amperios ?? breaker(ca * 1.6), salida: breaker(ca * 1.25), 'breaker-bateria': breaker(((s.planta.inversorKw * 1000) / 51.2) * 1.25), 'breaker-generador': breaker(ca), seccionador: 32 } as Record<string, number>)[p.id.replace(/^seccionador:.*/, 'seccionador')] ?? (p.clase === 'fusible' ? 20 : p.id.startsWith('breaker-inversor') ? breaker((ca / nInv) * 1.25) : p.id === 'barra' || p.id === 'reparto' ? 600 : p.clase === 'tablero' ? breaker(ca * 1.6) : p.clase === 'transferencia' ? breaker(ca * 1.6) : null)
  for (const [k, p] of base.piezas.entries()) {
    const casa = p.clase === 'carga' || p.clase === 'calle'; if (casa || (falta === 'casi' && !['inversor', 'bateria', 'panel', 'monitoreo'].includes(p.clase)) || (falta === 'algo' && r(k + 20) < 0.45 && ['breaker', 'tablero', 'fusible', 'protector', 'tierra', 'medidor'].includes(p.clase))) continue
    if (p.clase === 'medidor') ya(p.id, { directo: true, registros: 'dos', amperios: breaker(ca * 1.6) })
    else if (p.clase === 'protector' || p.clase === 'tierra') ya(p.id, { visto: { estado: 'bien', fecha: new Date(HOY_MS - Math.round(30 + r(k) * 200) * DIA_MS).toISOString().slice(0, 10) } })
    else if (p.clase === 'bypass') ya(p.id, { puesto: false, amperios: breaker(ca * 1.6) })
    else if (p.clase === 'transferencia') ya(p.id, { amperios: de(p), posicion: 'principal' })
    else ya(p.id, { ...(de(p) !== null && { amperios: de(p), ...(p.clase === 'breaker' && { polos: p.id === 'breaker-bateria' ? 1 as const : tri ? 3 as const : 2 as const }) }) })
  }
  const P = new Map(base.piezas.map((p) => [p.id, { ...p, ...notas[p.id] }]))
  base.cables.forEach((c, k) => {
    if (c.de === 'calle' || c.puerto === 'datos' || falta === 'casi' || (falta === 'algo' && r(k + 80) < 0.4)) return
    const pv = c.puerto?.startsWith('pv') || c.de.startsWith('string'), bat = /bateria|barra|reparto/.test(c.de + c.a), [x, y] = [P.get(c.de)!, P.get(c.a)!], a = pv ? 30 : bat && c.de.startsWith('bateria:') ? 200 : ([x, y].map((p) => (p.clase === 'breaker' ? de(p) : null)).filter((q) => q !== null)[0] ?? servicio?.amperios ?? breaker(ca * 1.6))
    ya(c.id, /protector|tierra/.test(c.a) ? { calibre: '6 AWG', material: 'cobre', largoM: 2 } : { ...cablePara(a), ...(pv ? { calibre: '10 AWG', porPolo: 1, va: 'aire', tipo: 'Solar' } : {}), largoM: Math.round((pv ? 14 + r(k) * 22 : 2 + r(k) * 9) * 2) / 2 })
  })
  return { como, servicio, equipos, strings, notas, metidas: [], quitadas: [], lecturas: s.tipo === 'aislado' || falta ? [] : [{ hace: 34 + Math.round(r(9) * 40), kwh: Math.round(9000 + r(10) * 30000), entregado: Math.round(700 + r(11) * 4000), quien }], disp: { alta: {}, ancha: {}, montaje: {} } }
}

/** Lo que cada inversor estaría diciendo, con las claves de los contratos. Vacío: no hay lectura. En paralelo, cada uno dice lo suyo. */
export function lecturasDemo(s: Sistema, C: Circuito, m: { pv: number | null; casa: number | null; bateria: number | null; calle: number | null; sinLuz: boolean }, inst: Instalacion, h = 12): Lecturas {
  const I = inst.piezas.filter((p) => p.clase === 'inversor'), N = I.length || 1; if (C.sin || !I.length || !inst.piezas.some((p) => p.clase === 'monitoreo')) return {}
  const w = (kw: number | null) => (kw === null ? null : Math.round((kw * 1000) / N)), v: Record<string, number | null> = {}, pv: Record<string, number | null> = {}, parte = inst.piezas.some((p) => p.id === 'casa') && s.tipo === 'hibrido', t = (C.T.calle!.v ?? 0) / (C.tri ? 1.732 : 2)
  C.strings.forEach((x, i) => { pv[`pv.${i + 1}.potencia`] = x.kw === null ? null : Math.round(x.kw * 1000); pv[`pv.${i + 1}.tension`] = x.v; pv[`pv.${i + 1}.corriente`] = x.a })
  if (s.planta.bateriaKwh) Object.assign(v, { 'bateria.potencia': w(m.bateria), 'bateria.tension': C.T.bateria!.v, 'bateria.corriente': C.T.bateria!.a === null ? null : C.T.bateria!.a / N })
  if (s.tipo === 'aislado') Object.assign(v, { 'generador.potencia': 0, 'generador.tension': 0 }); else { v['red.potencia'] = m.sinLuz ? 0 : w(m.calle); for (const k of C.tri ? [1, 2, 3] : [1, 2]) v[`red.${k}.tension`] = t }
  Object.assign(v, { 'inversor.potencia': w(C.T.inversor!.kw), 'carga.potencia': w(m.casa), ...(s.tipo !== 'inyeccion' && { 'respaldo.potencia': w(m.casa === null ? null : m.casa * (parte ? 0.58 : 1)) }) })
  if (s.tipo === 'aislado' || m.sinLuz && s.tipo === 'hibrido') Object.assign(v, { 'respaldo.1.tension': 120, 'respaldo.2.tension': 120 })
  const S = I.length > 1 ? suyosDe(inst) : null
  // Cada uno dice lo de sus entradas, aunque nadie haya anotado qué string llega a cuál.
  if (!S && N > 1) return Object.fromEntries(I.map((p, k) => [p.id, { ...v, 'pv.potencia': w(m.pv), ...(s.tipo === 'inyeccion' && { 'red.potencia': k ? undefined : m.sinLuz ? 0 : m.calle === null ? null : Math.round(m.calle * 1000) }) }]))
  if (!S) return Object.fromEntries(I.map((p, k) => [p.id, k ? { ...v, ...(s.tipo === 'inyeccion' && { 'red.potencia': undefined }) } : { ...v, ...pv, ...(s.tipo === 'inyeccion' && N > 1 && { 'red.potencia': m.sinLuz ? 0 : m.calle === null ? null : Math.round(m.calle * 1000) }) }]))
  // Cada uno lee sus strings y entrega lo suyo. La calle la mide el que tiene la pinza, que es el primero. El que no se lee no está.
  const mudos = mudosDe(s, h), kwDe = (q: (typeof S)[number]) => q.strings.reduce((t, id) => t + (C.strings[+id.slice(8)]?.kw ?? 0), 0), todo = S.reduce((t, q) => t + kwDe(q), 0)
  return Object.fromEntries(S.filter((q) => !mudos.has(q.k)).map((q) => { const suyas = Object.fromEntries(q.strings.flatMap((id, j) => { const x = C.strings[+id.slice(8)]!; return [[`pv.${j + 1}.potencia`, x.kw === null ? null : Math.round(x.kw * 1000)], [`pv.${j + 1}.tension`, x.v], [`pv.${j + 1}.corriente`, x.a]] })), da = C.T.inversor!.kw ?? (todo * 0.97 || 0), parte = todo > 0.01 ? kwDe(q) / todo : 1 / N; return [q.inv, { ...v, ...suyas, ...(s.tipo === 'inyeccion' && { 'inversor.potencia': m.pv === null ? null : Math.round(da * parte * 1000), 'red.potencia': q.k ? undefined : m.sinLuz ? 0 : m.calle === null ? null : Math.round(m.calle * 1000) }) }] }))
}
