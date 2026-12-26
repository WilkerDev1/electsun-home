import { azar, balance, claridad, dia, en, N, num, pos, suma, type EscenaId, type Planta, type Tipo } from './modelo.ts'
import { HOY, SISTEMAS, type Estado, type Sistema } from './sistemas.ts'

export type EstadoFlota = 'bien' | 'aviso' | 'falla' | 'sinluz' | 'sindatos'
export interface Item {
  id: string; nombre: string; sector: string; provincia: string; lat: number; lon: number; escena: EscenaId; tipo: Tipo; kwp: number; cliente: string
  estado: EstadoFlota; asunto?: string; planta: Planta; inversor: string; salud: number; garantia: number; proxima: number
}
const F: [string, string, string, number, number, EscenaId, Tipo, number, string, string?][] = [
  ['Villa Naco', 'Naco', 'Distrito Nacional', 18.478, -69.932, 'villa', 'hibrido', 11.8, 'Laura Méndez'],
  ['Colmado La Fe', 'Villa Mella', 'Santo Domingo', 18.56, -69.905, 'comercio', 'hibrido', 17.7, 'Laura Méndez', 'sinluz'],
  ['Finca Jamao', 'Jamao al Norte', 'Espaillat', 19.64, -70.44, 'finca', 'aislado', 7.1, 'Laura Méndez'],
  ['Casa Gazcue', 'Gazcue', 'Distrito Nacional', 18.468, -69.897, 'casa', 'inyeccion', 6.5, 'Luis Abreu', 'sindatos'],
  ['Nave Haina', 'Haina', 'San Cristóbal', 18.42, -70.03, 'fabrica', 'inyeccion', 82.6, 'Plásticos del Sur', 'falla'],
  ['Torre Bella Vista', 'Bella Vista', 'Distrito Nacional', 18.452, -69.944, 'edificio', 'inyeccion', 41.3, 'Condominio BV'],
  ['Casa Los Prados', 'Los Prados', 'Distrito Nacional', 18.476, -69.956, 'casa', 'hibrido', 8.3, 'Iván Cruz'],
  ['Villa Cabarete', 'Cabarete', 'Puerto Plata', 19.75, -70.41, 'villa', 'hibrido', 14.2, 'Nadia Weber'],
  ['Hotel Samaná', 'Las Terrenas', 'Samaná', 19.31, -69.54, 'edificio', 'hibrido', 54.3, 'Bahía Norte'],
  ['Casa Jarabacoa', 'Jarabacoa', 'La Vega', 19.12, -70.64, 'casa', 'hibrido', 7.7, 'Elena Durán'],
  ['Finca Constanza', 'Constanza', 'La Vega', 18.91, -70.74, 'finca', 'aislado', 9.4, 'Agro Valle', 'aviso'],
  ['Súper Los Jardines', 'Los Jardines', 'Santiago', 19.46, -70.69, 'comercio', 'inyeccion', 35.4, 'Grupo Jardines'],
  ['Fábrica Gurabo', 'Gurabo', 'Santiago', 19.49, -70.67, 'fabrica', 'inyeccion', 118, 'Empaques Cibao'],
  ['Casa Cerros', 'Cerros de Gurabo', 'Santiago', 19.476, -70.65, 'casa', 'hibrido', 9.4, 'Pablo Núñez'],
  ['Villa Punta Cana', 'Punta Cana', 'La Altagracia', 18.58, -68.4, 'villa', 'hibrido', 18.9, 'Costa Este'],
  ['Villa Bávaro', 'Bávaro', 'La Altagracia', 18.69, -68.45, 'villa', 'hibrido', 15.3, 'Marta Ureña'],
  ['Farmacia Higüey', 'Higüey', 'La Altagracia', 18.615, -68.71, 'comercio', 'hibrido', 21.2, 'Farmacia Central'],
  ['Villa La Romana', 'La Romana', 'La Romana', 18.43, -68.97, 'villa', 'hibrido', 16.5, 'Henri Castel'],
  ['Colmado Quisqueya', 'San Pedro', 'San Pedro de Macorís', 18.46, -69.3, 'comercio', 'hibrido', 11.8, 'Ana Pimentel'],
  ['Casa Boca Chica', 'Boca Chica', 'Santo Domingo', 18.45, -69.61, 'casa', 'hibrido', 7.1, 'José Tejada'],
  ['Finca Bayaguana', 'Bayaguana', 'Monte Plata', 18.75, -69.64, 'finca', 'aislado', 5.9, 'Rosa Báez'],
  ['Casa Baní', 'Baní', 'Peravia', 18.28, -70.33, 'casa', 'hibrido', 8.3, 'Félix Soto'],
  ['Finca Azua', 'Azua', 'Azua', 18.45, -70.73, 'finca', 'aislado', 12.4, 'Plátanos Azua'],
  ['Hostal Barahona', 'Barahona', 'Barahona', 18.21, -71.1, 'edificio', 'hibrido', 23.6, 'Hostal Azul'],
  ['Casa San Juan', 'San Juan', 'San Juan', 18.81, -71.23, 'casa', 'inyeccion', 6.5, 'Carlos Mota'],
  ['Finca Montecristi', 'Guayubín', 'Monte Cristi', 19.62, -71.33, 'finca', 'aislado', 14.2, 'Banano Noroeste'],
  ['Colmado Mao', 'Mao', 'Valverde', 19.55, -71.08, 'comercio', 'hibrido', 10.6, 'Yanet Polanco'],
  ['Casa Moca', 'Moca', 'Espaillat', 19.39, -70.52, 'casa', 'hibrido', 7.7, 'Inés Taveras'],
  ['Clínica Duarte', 'San Francisco', 'Duarte', 19.3, -70.25, 'edificio', 'hibrido', 47.2, 'Clínica Duarte'],
  ['Villa Cabrera', 'Cabrera', 'María Trinidad Sánchez', 19.64, -69.9, 'villa', 'hibrido', 13, 'Olga Prince'],
  ['Casa Alma Rosa', 'Alma Rosa', 'Santo Domingo', 18.49, -69.85, 'casa', 'hibrido', 9.4, 'Kelvin Ramos', 'aviso'],
  ['Taller Herrera', 'Herrera', 'Santo Domingo', 18.485, -69.98, 'fabrica', 'inyeccion', 29.5, 'Metales Herrera'],
  ['Casa Bonao', 'Bonao', 'Monseñor Nouel', 18.94, -70.41, 'casa', 'hibrido', 8.3, 'Raúl Germán'],
  ['Finca Cotuí', 'Cotuí', 'Sánchez Ramírez', 19.05, -70.15, 'finca', 'aislado', 7.7, 'Hacienda Yuna'],
  ['Colmado Sabana', 'Sabana de la Mar', 'Hato Mayor', 19.06, -69.39, 'comercio', 'hibrido', 9.4, 'Wendy Rosario'],
  ['Casa Piantini', 'Piantini', 'Distrito Nacional', 18.471, -69.941, 'casa', 'hibrido', 10.6, 'Sofía Lantigua'],
]
const ASUNTO: Record<string, string> = { 'Colmado La Fe': 'Se fue la luz', 'Casa Gazcue': 'Sin conexión', 'Nave Haina': 'String 3 sin corriente', 'Finca Constanza': 'Batería a 44 °C', 'Casa Alma Rosa': 'Produce 18 % menos' }
const INV = { hibrido: ['LXP-LB-US 12K', 'SUN-8K-SG05LP1', 'XTS 10K'], inyeccion: ['SUN2000-20KTL-M3', 'S6-GR1P6K', 'Primo 6.0-1'], aislado: ['SNA-US-6K', 'XT 6K', 'SNA-US-6K'] }
export const FLOTA: Item[] = F.map((f, i) => {
  const [nombre, sector, provincia, lat, lon, escena, tipo, kwp, cliente, e] = f, grande = kwp > 25
  return {
    id: `s${i}`, nombre, sector, provincia, lat, lon, escena, tipo, kwp, cliente, estado: (e ?? 'bien') as EstadoFlota, asunto: ASUNTO[nombre], inversor: INV[tipo][i % 3]!,
    salud: e === 'falla' ? 58 : e === 'aviso' ? 74 : e === 'sindatos' ? 81 : 86 + Math.round(azar(i * 5) * 13), garantia: Math.round(20 + azar(i * 9) * 900), proxima: Math.round(1 + azar(i * 3 + 2) * 88),
    planta: SISTEMAS.find((s) => s.nombre === nombre)?.planta ?? { kwp, inversorKw: kwp * 0.95, bateriaKwh: tipo === 'inyeccion' ? 0 : Math.round(kwp * 2.1), tipo, consumo: kwp * (0.085 + 0.05 * azar(i)), semilla: i * 3 + 4, nubes: 0.12 + 0.42 * azar(i * 7 + 1), negocio: grande || escena === 'comercio' },
  }
})
const memoria = new Map<string, ReturnType<typeof dia>>()
export function diaFlota(x: Item, ahora: number) {
  const k = x.id + (x.estado === 'sinluz' ? ahora.toFixed(1) : ''); let d = memoria.get(k)
  if (!d) {
    d = dia(x.planta, HOY, { socInicial: x.nombre === 'Finca Jamao' ? 0.55 : 0.36, sinSeries: x.estado === 'falla' ? 0.125 : x.nombre === 'Casa Alma Rosa' ? 0.18 : 0, apagones: x.estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 1.2, hasta: 24 }] : [] })
    if (memoria.size > 90) memoria.clear()
    memoria.set(k, d)
  }
  return d
}
export interface Vivo { pv: number | null; soc: number | null; casa: number | null; hoy: number | null; rinde: number | null; serie: (number | null)[]; esperado: number[]; kwhKwp: number | null }
export function vivoDe(x: Item, ahora: number): Vivo {
  const d = diaFlota(x, ahora), corte = x.estado === 'sindatos' ? Math.min(ahora, 10.87) : ahora, i = Math.round(corte * 6), hoy = suma(d.pv, i), esp = suma(d.esperado, i), sin = x.estado === 'sindatos'
  return { pv: sin ? null : en(d.pv, ahora), soc: sin ? null : en(d.soc, ahora), casa: sin ? null : en(d.casa, ahora), hoy, rinde: esp > 0.5 ? hoy / esp : null, serie: d.pv.map((v, k) => (k <= i ? v : null)), esperado: d.esperado, kwhKwp: hoy / x.kwp }
}
export function totalFlota(ahora: number) {
  const pv = Array(N).fill(0) as number[], esperado = Array(N).fill(0) as number[], casa = Array(N).fill(0) as number[]
  for (const x of FLOTA) { const d = diaFlota(x, ahora), tope = x.estado === 'sindatos' ? Math.min(ahora, 10.87) * 6 : N; for (let i = 0; i < N; i++) { esperado[i]! += d.esperado[i]!; if (i <= tope) { pv[i]! += d.pv[i] ?? 0; casa[i]! += d.casa[i] ?? 0 } } }
  const i = Math.round(ahora * 6)
  return { pv, esperado, casa, ahora: FLOTA.reduce((a, x) => a + (vivoDe(x, ahora).pv ?? 0), 0), hoy: suma(pv, i), gasta: en(casa, ahora) ?? 0, kwp: FLOTA.reduce((a, x) => a + x.kwp, 0), almacen: FLOTA.reduce((a, x) => a + (x.planta.bateriaKwh * ((x.estado === 'sindatos' ? 0 : en(diaFlota(x, ahora).soc, ahora)) ?? 0)) / 100, 0), capacidad: FLOTA.reduce((a, x) => a + x.planta.bateriaKwh, 0) }
}
export const NOMBRE_ESTADO: Record<EstadoFlota, string> = { bien: 'Bien', aviso: 'Aviso', falla: 'Falla', sinluz: 'Sin luz', sindatos: 'Sin datos' }

// ── Jornada del técnico ──
export interface Parada { item: Item; hora: number; dura: number; tipo: 'Preventiva' | 'Correctiva' | 'Puesta en marcha'; km: number; min: number; lleva: { id: string; nombre: string; n: number }[] }
export const JORNADA: Parada[] = [
  { item: FLOTA[1]!, hora: 9.5, dura: 1.25, tipo: 'Correctiva', km: 11, min: 24, lleva: [{ id: 'protector', nombre: 'Protector', n: 1 }, { id: 'link', nombre: 'Electsun Link', n: 1 }, { id: 'multimetro', nombre: 'Pinza', n: 1 }] },
  { item: FLOTA[4]!, hora: 13, dura: 2, tipo: 'Correctiva', km: 23, min: 41, lleva: [{ id: 'mc4', nombre: 'MC4', n: 6 }, { id: 'multimetro', nombre: 'Pinza', n: 1 }, { id: 'panel', nombre: 'Panel', n: 1 }] },
  { item: FLOTA[3]!, hora: 16, dura: 1, tipo: 'Preventiva', km: 14, min: 32, lleva: [{ id: 'link', nombre: 'Electsun Link', n: 1 }, { id: 'cepillo', nombre: 'Lavado', n: 1 }] },
]
export const MANANA: Parada[] = [
  { item: FLOTA[30]!, hora: 8.5, dura: 1.5, tipo: 'Correctiva', km: 9, min: 22, lleva: [{ id: 'cepillo', nombre: 'Lavado', n: 1 }, { id: 'multimetro', nombre: 'Pinza', n: 1 }, { id: 'mc4', nombre: 'MC4', n: 4 }] },
  { item: FLOTA[5]!, hora: 11, dura: 2, tipo: 'Preventiva', km: 8, min: 19, lleva: [{ id: 'cepillo', nombre: 'Lavado', n: 1 }, { id: 'multimetro', nombre: 'Pinza', n: 1 }] },
  { item: FLOTA[31]!, hora: 14.5, dura: 1.5, tipo: 'Preventiva', km: 7, min: 21, lleva: [{ id: 'multimetro', nombre: 'Pinza', n: 1 }] },
]
/** La visita que toca: la que está en curso, la siguiente de hoy o la primera de mañana. */
export function agendaDe(ahora: number) {
  const i = JORNADA.findIndex((p) => ahora < p.hora + p.dura), manana = i < 0, lista = manana ? MANANA : JORNADA, k = manana ? 0 : i, p = lista[k]!
  return { lista, k, p, manana, enCurso: !manana && ahora >= p.hora, faltan: p.hora + (manana ? 24 : 0) - ahora }
}
/** Con qué corre la casa en este momento: lo que más pone entre sol, batería y calle. */
export type Fuente = 'sol' | 'bateria' | 'calle'
export function fuenteDe(x: Item, h: number): Fuente | null {
  if (x.estado === 'sindatos') return null
  const d = diaFlota(x, h), s = en(d.pv, h) ?? 0, b = Math.max(0, en(d.bateria, h) ?? 0), c = Math.max(0, en(d.calle, h) ?? 0)
  return s >= b && s >= c && s > 0.05 ? 'sol' : b > c ? 'bateria' : 'calle'
}
/** El Electsun Link de cada sistema. */
export interface LinkItem { enLinea: boolean; via: 'Wi-Fi' | 'Ethernet' | 'LTE'; dbm: number | null; llegan: number; hace: string }
export function linkDeItem(x: Item): LinkItem {
  const i = +x.id.slice(1), via = x.kwp > 25 ? 'Ethernet' : x.tipo === 'aislado' || i % 9 === 4 ? 'LTE' : 'Wi-Fi', enLinea = x.estado !== 'sindatos'
  const dbm = !enLinea ? null : via === 'Ethernet' ? null : Math.round(via === 'LTE' ? -74 - azar(i * 4 + 1) * 24 : -46 - Math.pow(azar(i * 6 + 2), 1.6) * 38)
  return { enLinea, via, dbm, llegan: !enLinea ? 95.9 : 100 - (dbm !== null && dbm < -80 ? 1.2 + azar(i) * 2.4 : azar(i) * 0.4), hace: enLinea ? `${2 + Math.round(azar(i * 2) * 7)} s` : '44 min' }
}
/** Un sistema de la flota con la misma forma que los del cliente: así la casa viva y las gráficas sirven igual. */
export const estadoDe = (x: Item): Estado => (x.estado === 'falla' || x.estado === 'sinluz' || x.estado === 'sindatos' ? x.estado : 'normal')
const hechos = new Map<string, Sistema>()
export function sistemaDe(x: Item): Sistema {
  let s = hechos.get(x.id)
  if (!s) {
    const propio = SISTEMAS.find((q) => q.nombre === x.nombre), base = SISTEMAS.find((q) => q.tipo === x.tipo) ?? SISTEMAS[0]!
    s = propio ?? { ...base, id: x.id, nombre: x.nombre, sector: x.sector, escena: x.escena, tipo: x.tipo, planta: x.planta, soh: 91 + Math.round(azar(+x.id.slice(1) * 8) * 8), ciclos: 80 + Math.round(azar(+x.id.slice(1) * 11) * 700), apagones: [], salud: { ...base.salud, total: x.salud },
      equipos: base.equipos.filter((e) => e.id !== 'bateria' || x.tipo !== 'inyeccion').map((e) => (e.id === 'paneles' ? { ...e, cantidad: Math.round(x.kwp / 0.59) } : e.id === 'inversor' ? { ...e, modelo: x.inversor, marca: x.inversor.startsWith('SUN2') ? 'Huawei' : x.inversor.startsWith('SUN') ? 'Deye' : x.inversor.startsWith('S6') ? 'Solis' : x.inversor.startsWith('Primo') ? 'Fronius' : x.inversor.startsWith('XT') ? 'WECO' : 'LuxpowerTek' } : e)) }
    hechos.set(x.id, s)
  }
  return s
}
/** Lo último que pasó. Las horas son del día; el apagón va con la hora de la demo, igual que en su sistema. */
export const actividadDe = (ahora: number) => [
  { h: ahora - 1.2, que: 'sinluz', quien: 'Colmado La Fe', texto: 'Se fue la luz' }, { h: 10.87, que: 'sindatos', quien: 'Casa Gazcue', texto: 'El Link dejó de responder' }, { h: 9.67, que: 'falla', quien: 'Nave Haina', texto: 'String 3 sin corriente' },
  { h: 9.1, que: 'vinculo', quien: 'Villa Cabrera', texto: 'Link vinculado' }, { h: 8.6, que: 'cotizacion', quien: 'Clínica Duarte', texto: 'Cotización aceptada' }, { h: 8.2, que: 'visita', quien: 'Casa Moca', texto: 'Informe validado' },
].map((a) => ({ ...a, ayer: a.h < 0 || a.h > ahora, h: (a.h + 24) % 24 })).sort((x, y) => +x.ayer - +y.ayer || y.h - x.h)
/** Cuánto lleva callado un Link, en horas. */
export const calladoHace = (ahora: number) => Math.max(0.73, ahora - 10.87)
export { claridad, num, pos, balance }
