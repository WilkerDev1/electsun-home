/** Equipos y casas inventados. Nada de aquí es de un cliente. */
import { equipo } from '@electsun/catalogo'
import { ahora, insertar, plantilla, type Cable, type Equipo, type Instalacion, type Modelo, type Pieza, type Servicio, type StringPV, type Valor, type Valores } from '../src/index.ts'

export const servicio = (x: Partial<Servicio> = {}): Servicio => ({ voltaje: '120/240', fases: 1, amperios: null, medicionNeta: true, ...x })

/** Del catálogo, con la misma forma en que lo da la API. */
export function delCatalogo(id: string, catalogoId: string, cantidad = 1): Equipo {
  const f = equipo(catalogoId)!, n = (x: unknown) => (typeof x === 'number' ? x : null)
  const base = { id, catalogoId, modelo: f.modelSeries, cantidad }
  if (f.type === 'panel') return { ...base, tipo: 'panel', tecnica: { tipo: 'panel', potenciaW: n(f.powerW), vocV: n(f.voc), iscA: n(f.isc), vmpV: n(f.vmp), impA: n(f.imp) } }
  if (f.type === 'battery') return { ...base, tipo: 'bateria', tecnica: { tipo: 'bateria', capacidadKwh: n(f.capacityKWh), tensionV: n(f.voltageV), corrienteMaxA: n(f['maxDischargeCurrentA']) ?? n(f.maxChargeCurrentA) } }
  return { ...base, tipo: 'inversor', tecnica: { tipo: 'inversor', potenciaKw: n(f.powerKW), mpptMinV: null, mpptMaxV: null, entradas: n(f.mpptCount), tensionMaxV: null, corrientePorEntradaA: n(f['maxPvCurrentPerMpptA']) } }
}
export const cadena = (n: number, mppt: number, enSerie = 10): StringPV => ({ id: `s${n}`, mppt, nombre: `String ${n}`, panelId: 'pan', enSerie })

export const PANEL = 'eq-mod-cs-590', XTS = 'eq-inv-weco-xts-12k', LXP = 'eq-inv-luxpowertek-lxp-lb-us-12k', DEYE = 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2', SOLIS = 'eq-inv-solis-s6-gr1p6k', HI5 = 'eq-bat-hinaess-hi-5'
export const equipos = (inversor: string, baterias = 0, inversores = 1): Equipo[] => [
  delCatalogo('inv', inversor, inversores), delCatalogo('pan', PANEL, 20), ...(baterias ? [delCatalogo('bat', HI5, baterias)] : []),
]
/** Lo normal en Electsun: híbrido, toda la casa por el inversor y la pinza a su lado, dos strings y dos baterías. */
export const casa = (x: Partial<Modelo> = {}): Instalacion =>
  plantilla({ tipo: 'hibrido', monitoreo: true, pinza: !x.tipo || x.tipo === 'hibrido' ? 'inversor' : null, servicio: servicio(), equipos: equipos(DEYE, x.tipo === 'inyeccion' ? 0 : 2), strings: [cadena(1, 1), cadena(2, 2)], ...x })

export const con = (i: Instalacion, id: string, x: Partial<Pieza>): Instalacion => {
  if (!i.piezas.some((p) => p.id === id)) throw new Error(`No hay pieza ${id}: ${i.piezas.map((p) => p.id)}`)
  return { ...i, piezas: i.piezas.map((p) => (p.id === id ? { ...p, ...x } : p)) }
}
export const cable = (i: Instalacion, id: string, x: Partial<Cable>): Instalacion => {
  if (!i.cables.some((c) => c.id === id)) throw new Error(`No hay cable ${id}: ${i.cables.map((c) => c.id)}`)
  return { ...i, cables: i.cables.map((c) => (c.id === id ? { ...c, ...x } : c)) }
}
export { insertar }

/** Un valor en corto: `4300` medido, `=4300` calculado, `≈4300` estimado, y el porqué si falta. */
export const corto = (v: Valor): string => (v.valor === null ? v.porque : `${{ medido: '', calculado: '=', estimado: '≈' }[v.tipo]}${v.valor}`)
/** `W · V · A · %` de una pieza o de un cable. */
export function ver(i: Instalacion, lecturas: Valores | Record<string, Valores>, id: string): string {
  const L = Object.values(lecturas).some((x) => typeof x === 'object' && x) ? (lecturas as Record<string, Valores>) : { 'inversor:inv': lecturas as Valores }
  const a = ahora(i, L), x = id === 'casa' ? a.casa : a.piezas[id] ?? a.cables[id]
  if (!x) throw new Error(`No hay ${id}: ${[...Object.keys(a.piezas), ...Object.keys(a.cables)]}`)
  return 'potencia' in x ? [x.potencia, x.tension, x.corriente, x.uso].map(corto).join(' · ') : corto(x)
}
export const supone = (v: Valor): string[] => (v.valor === null ? [] : v.supone ?? [])

/** Una tarde de sol: 3500 + 1400 W de paneles, 600 a la batería, la casa gasta 4800 y se compran 500. Todo a 240 V. */
export const TARDE = {
  'pv.1.tension': 350, 'pv.1.corriente': 10, 'pv.1.potencia': 3500, 'pv.2.tension': 280, 'pv.2.corriente': 5, 'pv.2.potencia': 1400,
  'bateria.tension': 50, 'bateria.corriente': -12, 'bateria.potencia': -600, 'inversor.potencia': 4300,
  'red.tension': 240, 'red.potencia': 500, 'carga.potencia': 4800, 'respaldo.tension': 240,
}
