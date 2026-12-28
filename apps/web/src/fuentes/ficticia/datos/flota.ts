import { azar, balance, claridad, dia, en, N, num, pos, suma, type EscenaId, type Planta, type Tipo } from './modelo.ts'
import '../mirar.ts'
import { mirando } from '../../../ui/mirar.ts'
import { DESDE_MUDO, ESPECIALES, type Especial } from './plantas.ts'
import { equipos, HOY, parteLeida, SISTEMAS, stringsDe, sueltoHoy, type Estado, type Sistema } from './sistemas.ts'
import { CASO } from './casos.ts'
import type { Tramo } from './dicho.ts'

export type EstadoFlota = 'bien' | 'aviso' | 'falla' | 'sinluz' | 'sindatos'
export interface Item {
  id: string; nombre: string; sector: string; provincia: string; lat: number; lon: number; escena: EscenaId; tipo: Tipo; kwp: number; cliente: string
  estado: EstadoFlota; asunto?: string; planta: Planta; inversor: string
  /** Nula mientras no haya días suficientes para calcularla. */
  salud: number | null
  /** Recién instalado: hora de hoy desde la que hay lecturas. */
  desde?: number
  garantia: number; proxima: number
  /** Tiene foto de su instalación. En el prototipo la hace una toma cercana de la escena; en la app, `portada` de la última visita. */
  foto: boolean
  /** Lo que falla, cuando no es un string: el inversor no convierte nada. */
  averia?: 'inversor'
  /** No tiene Electsun Link: no hay lecturas ni las va a haber hasta que se le ponga uno. */
  sinLink?: boolean
  /** Una planta de varios inversores, armada a mano. */
  especial?: Especial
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
const ASUNTO: Record<string, string> = { 'Colmado La Fe': 'Sin red eléctrica', 'Casa Gazcue': 'Sin conexión', 'Nave Haina': 'String 3 sin corriente', 'Finca Constanza': 'Batería a 44 °C', 'Casa Alma Rosa': 'Produce 18 % menos' }
type Bat = [marca: string, modelo: string, kwh: number, cat: string]
interface Modelo { marca: string; m: string; kw: number; cat: string; bat?: Bat }
/** Lo que se instala, con su ficha del catálogo: de ahí sale la foto de cada equipo. */
const PG: Bat = ['HinaESS', 'PowerGem Plus 14.3', 14.3, 'eq-bat-hinaess-powergem-plus-14-3-kwh'], F16: Bat = ['Deye', 'SE-F16', 16, 'eq-bat-deye-se-f16'], W16: Bat = ['WeCo', '16K0-LV', 16, 'eq-bat-weco-16k0-lv']
const MODELOS: Record<Tipo, Modelo[]> = {
  hibrido: [{ marca: 'LuxpowerTek', m: 'LXP-LB-US 12K', kw: 12, cat: 'eq-inv-luxpowertek-lxp-lb-us-12k', bat: PG }, { marca: 'Deye', m: 'SUN-8K-SG05LP1', kw: 8, cat: 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2', bat: F16 }, { marca: 'WeCo', m: 'XTS 10K', kw: 10, cat: 'eq-inv-weco-xts-10k', bat: W16 }],
  inyeccion: [{ marca: 'Huawei', m: 'SUN2000-6KTL-L1', kw: 6, cat: 'eq-inv-huawei-sun2000-6ktl-l1' }, { marca: 'Solis', m: 'S6-GR1P6K', kw: 6, cat: 'eq-inv-solis-s6-gr1p6k' }, { marca: 'Fronius', m: 'Primo 6.0-1', kw: 6, cat: 'eq-inv-fronius-primo-6-0-1' }],
  aislado: [{ marca: 'LuxpowerTek', m: 'SNA-US-6K', kw: 6, cat: 'eq-inv-luxpower-sna-us-6k', bat: PG }, { marca: 'WeCo', m: 'XT 6K', kw: 6, cat: 'eq-inv-weco-xt-6k', bat: W16 }],
}
/** En los techos grandes, trifásico. */
const GRANDES: Modelo[] = [{ marca: 'Huawei', m: 'SUN2000-20KTL-M3', kw: 20, cat: 'eq-inv-huawei-sun2000-20ktl-m3' }, { marca: 'Huawei', m: 'SUN2000-80K-MGL0', kw: 80, cat: 'eq-inv-huawei-sun2000-80k-mgl0' }]
const modeloDe = (i: number, tipo: Tipo, kwp: number) => { const M = tipo === 'inyeccion' && kwp > 25 ? GRANDES[kwp > 60 ? 1 : 0]! : MODELOS[tipo][i % MODELOS[tipo].length]!; return { M, n: Math.max(1, Math.ceil(kwp / (M.kw * 1.5))), b: M.bat ? Math.max(1, Math.round((kwp * 2.1) / M.bat[2])) : 0 } }
/** Los casos de la demo cambian el estado de un sistema; lo demás sale solo. */
const delCaso = (n: string, _e?: string): Partial<Item> => (CASO === 'inversor' && n === 'Taller Herrera' ? { averia: 'inversor' } : CASO === 'sinlink' && n === 'Casa Piantini' ? { sinLink: true, salud: null } : {})
const estadoCaso = (n: string, e?: string) => (CASO === 'inversor' && n === 'Taller Herrera' ? 'falla' : CASO === 'sinlink' && n === 'Casa Piantini' ? 'sindatos' : CASO === 'suelto' && n === 'Villa Naco' ? 'aviso' : CASO === 'poco' && e && n !== 'Nave Haina' && n !== 'Casa Gazcue' ? undefined : e)
export const FLOTA: Item[] = F.map((f, i) => {
  const [nombre, sector, provincia, lat, lon, escena, tipo, kwp, cliente, e0] = f, e = estadoCaso(nombre, e0), grande = kwp > 25, propio = SISTEMAS.find((s) => s.nombre === nombre), { M, n, b } = modeloDe(i, tipo, kwp), nuevo = nombre === 'Villa Cabrera'
  return {
    id: `s${i}`, nombre, sector, provincia, lat, lon, escena, tipo, kwp, cliente, estado: (e ?? 'bien') as EstadoFlota, asunto: !e ? undefined : CASO === 'inversor' && nombre === 'Taller Herrera' ? 'Inversor parado' : CASO === 'sinlink' && nombre === 'Casa Piantini' ? 'Sin Electsun Link' : CASO === 'suelto' && nombre === 'Villa Naco' ? 'Desconectado de la red' : ASUNTO[nombre], inversor: propio?.equipos.find((q) => q.id === 'inversor')!.modelo ?? M.m, desde: nuevo ? 9.17 : undefined,
    salud: nuevo ? null : e === 'falla' ? 58 : e === 'aviso' && !propio ? 74 : e === 'sindatos' ? 81 : 86 + Math.round(azar(i * 5) * 13), garantia: nuevo ? 730 : Math.round(20 + azar(i * 9) * 900), proxima: ((d) => (d % 7 === 5 ? d + 1 : d))(Math.round(13 + azar(i * 3 + 2) * 75)), foto: i % 5 === 1 || i % 7 === 4,
    planta: propio?.planta ?? { kwp, inversorKw: M.kw * n, bateriaKwh: +(b * (M.bat?.[2] ?? 0)).toFixed(1), reserva: M.bat && i % 5 ? [10, 15, 20][i % 3] : undefined, tipo, consumo: kwp * (0.085 + 0.05 * azar(i)), semilla: i * 3 + 4, nubes: 0.12 + 0.42 * azar(i * 7 + 1), negocio: grande || escena === 'comercio' },
    ...delCaso(nombre),
  }
})
/** Las plantas grandes de ejemplo. Solo entran en la flota con `?caso=grandes`: no mueven las cuentas de la demo de siempre. */
const M50: Modelo = { ...GRANDES[1]!, m: 'SUN2000-50KTL-M3', kw: 50 }, grandeDe = (kw: number) => (kw < 80 ? M50 : GRANDES[1]!)
export const PLANTAS: Item[] = ESPECIALES.map(({ e, kw, ...q }, i) => { const n = e.strings.flat().reduce((a, v) => a + v, 0), kwp = +(n * 0.59).toFixed(1), mal = !!e.bajos || !!e.sinLeer; return { ...q, tipo: 'inyeccion', kwp, estado: mal ? 'aviso' : 'bien', asunto: mal ? (e.sinLeer ? 'Un inversor sin leer' : 'Un string no da') : undefined, inversor: grandeDe(kw).m, salud: mal ? 78 : 96, garantia: 700, proxima: 20 + i * 5, foto: false, especial: e, planta: { kwp, inversorKw: kw * e.strings.length, bateriaKwh: 0, tipo: 'inyeccion', consumo: kwp * 0.11, semilla: 211 + i * 7, nubes: 0.16, negocio: true } } })
if (CASO === 'grandes') FLOTA.push(...PLANTAS)
const memoria = new Map<string, ReturnType<typeof dia>>()
export function diaFlota(x: Item, ahora: number) {
  const k = x.id + ahora.toFixed(2), previsto = ahora + 0.09; let d = memoria.get(k)
  if (!d) {
    const socInicial = x.nombre === 'Finca Jamao' ? 0.55 : 0.36, con = (sinSeries: number) => dia(x.planta, HOY, { previsto, socInicial, sinSeries, apagones: x.estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 1.2, hasta: 24 }] : sueltoHoy(sistemaDe(x), ahora) })
    d = con(sistemaDe(x).flojo ?? 0)
    // La falla es de hoy a las 9:40: antes, el sistema daba lo suyo.
    if (x.estado === 'falla') { const m = con(x.averia ? 1 : 1 / stringsDe(sistemaDe(x)).length), c = Math.round(9.67 * 6), k = (a: (number | null)[], b: (number | null)[]) => a.map((v, i) => (i < c ? v : b[i]!)); d = { ...d, pv: k(d.pv, m.pv), casa: k(d.casa, m.casa), bateria: k(d.bateria, m.bateria), calle: k(d.calle, m.calle), soc: k(d.soc, m.soc) } }
    // Lo que da una planta es lo que se lee de ella. Con un inversor callado, lo que gasta el sitio no se puede sacar.
    if (x.especial) { const s = sistemaDe(x), c = Math.ceil(DESDE_MUDO * 6), falta = !!x.especial.sinLeer; d = { ...d, pv: d.pv.map((v, i) => (v === null ? null : v * parteLeida(s, i / 6))), casa: d.casa.map((v, i) => (falta && i >= c ? null : v)), /* Lo esperado es de los mismos que se leen: si no, el que falta parecería una caída. */ esperado: d.esperado.map((v, i) => v * parteLeida(s, i / 6, false)) } }
    // Sin Electsun Link nadie ha leído nada: ni hoy ni ayer.
    if (x.sinLink) { const nada = d.pv.map(() => null); d = { ...d, pv: nada, casa: nada, bateria: nada, calle: nada, soc: nada } }
    if (x.desde) { const c = Math.ceil(x.desde * 6), k = (a: (number | null)[]) => a.map((v, i) => (i < c ? null : v)); d = { ...d, pv: k(d.pv), casa: k(d.casa), bateria: k(d.bateria), calle: k(d.calle), soc: k(d.soc) } }
    if (memoria.size > 130) memoria.clear()
    memoria.set(k, d)
  }
  return d
}
type Van = { v: number | null; leidos: number; de: number }
export interface Vivo { pv: number | null; soc: number | null; casa: number | null; hoy: number | null; rinde: number | null; serie: (number | null)[]; esperado: number[]; kwhKwp: number | null; van?: Van | null; vanHoy?: Van | null; vanCasa?: Van | null; fuente: Fuente | null; dura: number | null }
/** Producción contra lo esperado hasta el paso `i`. Sin calle, el tramo con la batería llena no cuenta: ahí sobra sol, no falta. */
export function rindeHasta(x: Item, d: ReturnType<typeof dia>, i = N) { let a = 0, b = 0; for (let k = 0; k < i; k++) { const v = d.pv[k]; if (v === null || v === undefined || (x.tipo === 'aislado' && (d.soc[k] ?? 0) > 95)) continue; a += v; b += d.esperado[k]! } return b > 3 ? a / b : null }
export function vivoDe(x: Item, ahora: number): Vivo {
  const d = diaFlota(x, ahora), corte = x.estado === 'sindatos' ? Math.min(ahora, 10.87) : ahora, i = Math.round(corte * 6), hoy = suma(d.pv, i), sin = x.estado === 'sindatos'
  return { pv: sin ? null : en(d.pv, ahora), soc: sin ? null : en(d.soc, ahora), casa: sin ? null : en(d.casa, ahora), hoy: x.sinLink ? null : hoy, rinde: rindeHasta(x, d, i), serie: d.pv.map((v, k) => (k <= i ? v : null)), esperado: d.esperado, kwhKwp: x.sinLink ? null : hoy / x.kwp, fuente: fuenteDe(x, ahora), dura: sin || !x.planta.bateriaKwh || !(x.estado === 'sinluz' || x.tipo === 'aislado') ? null : (((en(d.soc, ahora) ?? 0) / 100) * x.planta.bateriaKwh) / Math.max(0.1, en(d.casa, ahora) ?? 0.5) }
}
export function totalFlota(ahora: number) {
  const pv = Array(N).fill(0) as number[], esperado = Array(N).fill(0) as number[], casa = Array(N).fill(0) as number[]
  for (const x of FLOTA) { const d = diaFlota(x, ahora), tope = x.estado === 'sindatos' ? Math.min(ahora, 10.87) * 6 : N; for (let i = 0; i < N; i++) { esperado[i]! += d.esperado[i]!; if (i <= tope) { pv[i]! += d.pv[i] ?? 0; casa[i]! += d.casa[i] ?? 0 } } }
  const i = Math.round(ahora * 6)
  return { pv, esperado, casa, ahora: FLOTA.reduce((a, x) => a + (vivoDe(x, ahora).pv ?? 0), 0), hoy: suma(pv, i), gasta: en(casa, ahora) ?? 0, kwp: FLOTA.reduce((a, x) => a + x.kwp, 0), almacen: FLOTA.reduce((a, x) => a + (x.planta.bateriaKwh * ((x.estado === 'sindatos' ? 0 : en(diaFlota(x, ahora).soc, ahora)) ?? 0)) / 100, 0), capacidad: FLOTA.reduce((a, x) => a + x.planta.bateriaKwh, 0) }
}
export const NOMBRE_ESTADO: Record<EstadoFlota, string> = { bien: 'Bien', aviso: 'Aviso', falla: 'Falla', sinluz: 'Sin red eléctrica', sindatos: 'Sin datos' }
/** Como se dice en una etiqueta corta: quien no tiene Link no está callado, está sin monitoreo. */
export const nombreEstado = (x: Item) => (x.sinLink ? 'Sin monitoreo' : NOMBRE_ESTADO[x.estado])

// ── Jornada del técnico ──
export interface Parada { item: Item; hora: number; dura: number; tipo: 'Preventiva' | 'Correctiva' | 'Puesta en marcha'; km: number; lleva: { id: string; nombre: string; n: number }[]; /** Del día calculado (`jornada.ts`): cuál visita es, si la hora está marcada o estimada y cómo va. */ id?: string; real?: boolean; estado?: 'hecha' | 'camino' | 'sitio' | 'falta' | 'no'; tarde?: number; dicho?: Tramo | null }
export const JORNADA: Parada[] = [
  { item: FLOTA[1]!, hora: 9.5, dura: 1.25, tipo: 'Correctiva', km: 0, lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'candado', nombre: 'Candado', n: 1 }, { id: 'guantes', nombre: 'Guantes', n: 1 }, { id: 'protector', nombre: 'Protector', n: 1 }] },
  { item: FLOTA[4]!, hora: 13, dura: 2, tipo: 'Correctiva', km: 0, lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }, { id: 'pinza', nombre: 'Pinza', n: 1 }, { id: 'candado', nombre: 'Candado', n: 1 }, { id: 'guantes', nombre: 'Guantes', n: 1 }, { id: 'mc4', nombre: 'MC4', n: 6 }, { id: 'panel', nombre: 'Panel', n: 1 }, { id: 'crimpadora', nombre: 'Crimpadora', n: 1 }, { id: 'escalera', nombre: 'Escalera', n: 1 }, { id: 'arnes', nombre: 'Arnés', n: 1 }, { id: 'aislamiento', nombre: 'Medidor de aislamiento', n: 1 }] },
  { item: FLOTA[3]!, hora: 16, dura: 1, tipo: 'Correctiva', km: 0, lleva: [{ id: 'link', nombre: 'Electsun Link', n: 1 }, { id: 'cepillo', nombre: 'Lavado', n: 1 }] },
]
export const MANANA: Parada[] = [
  { item: FLOTA[30]!, hora: 8.5, dura: 1.5, tipo: 'Correctiva', km: 0, lleva: [{ id: 'cepillo', nombre: 'Lavado', n: 1 }, { id: 'multimetro', nombre: 'Multímetro', n: 1 }] },
  { item: FLOTA[5]!, hora: 11, dura: 2, tipo: 'Preventiva', km: 0, lleva: [{ id: 'cepillo', nombre: 'Lavado', n: 1 }, { id: 'multimetro', nombre: 'Multímetro', n: 1 }] },
  { item: FLOTA[31]!, hora: 14.5, dura: 1.5, tipo: 'Preventiva', km: 0, lleva: [{ id: 'multimetro', nombre: 'Multímetro', n: 1 }] },
]
/** Sin servicio de rutas: línea recta por 1,3, siempre con «≈» y sin minutos. Se cuenta desde la parada anterior; la primera, desde el taller. */
const TALLER = { lat: 18.486, lon: -69.931 }, FACTOR = 1.3
export const kmEntre = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => { const g = Math.PI / 180, x = (b.lon - a.lon) * g * Math.cos(((a.lat + b.lat) / 2) * g), y = (b.lat - a.lat) * g; return Math.max(1, Math.round(Math.hypot(x, y) * 6371 * FACTOR)) }
for (const L of [JORNADA, MANANA]) L.forEach((p, i) => { p.km = kmEntre(i ? L[i - 1]!.item : TALLER, p.item) })
/** Abre el mapa del teléfono; en escritorio, el de la web. En nativo: `geo:` en Android y `maps:` en iOS. */
export const comoLlegar = (x: Item) => `https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lon}`
/** La visita que toca: la que está en curso, la siguiente de hoy o la primera de mañana. */
export function agendaDe(ahora: number): { lista: Parada[]; k: number; p: Parada; manana: boolean; enCurso: boolean; faltan: number; /** Qué día es, si no es hoy: «mañana», «viernes 15». */ cuando?: string; /** No hay ninguna puesta: `p` no vale. */ nada?: boolean } {
  const D = enlace.jornada?.(ahora); if (D) return D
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
  const i = +x.id.slice(1), via = x.kwp > 25 ? 'Ethernet' : x.tipo === 'aislado' || i % 9 === 4 ? 'LTE' : 'Wi-Fi', enLinea = x.estado !== 'sindatos' && !x.sinLink
  const dbm = !enLinea ? null : via === 'Ethernet' ? null : Math.round(via === 'LTE' ? -74 - azar(i * 4 + 1) * 24 : -46 - Math.pow(azar(i * 6 + 2), 1.6) * 38)
  return { enLinea, via, dbm, llegan: !enLinea ? 95.9 : 100 - (dbm !== null && dbm < -80 ? 1.2 + azar(i) * 2.4 : azar(i) * 0.4), hace: enLinea ? `${2 + Math.round(azar(i * 2) * 7)} s` : '44 min' }
}
/** Un sistema de la flota con la misma forma que los del cliente: así la casa viva y las gráficas sirven igual. */
export const estadoDe = (x: Item): Estado => (x.estado === 'falla' || x.estado === 'sinluz' || x.estado === 'sindatos' ? x.estado : 'normal')
const hechos = new Map<string, Sistema>()
/** Apagones de los últimos días en su sector. */
const apagonesDe = (i: number, tipo: Tipo) => (tipo === 'aislado' ? [] : Array.from({ length: 2 + Math.floor(azar(i * 17) * 4) }, (_, k) => { const desde = 6 + azar(i * 19 + k * 5) * 15; return { dia: HOY - 1 - Math.floor(azar(i * 23 + k * 7) * 12), desde, hasta: Math.min(23.8, desde + 0.4 + azar(i * 29 + k) * 3.2) } }).sort((a, b) => a.dia - b.dia))
export function sistemaDe(x: Item): Sistema {
  let s = hechos.get(x.id)
  if (!s) {
    const propio = SISTEMAS.find((q) => q.nombre === x.nombre), base = SISTEMAS.find((q) => q.tipo === x.tipo) ?? SISTEMAS[0]!
    s = propio
    if (!s) {
      const i = +x.id.slice(1), { M, n, b } = x.especial ? { M: grandeDe(x.planta.inversorKw / x.especial.strings.length), n: x.especial.strings.length, b: 0 } : modeloDe(i, x.tipo, x.kwp)
      s = { ...base, especial: x.especial, reparto: x.especial?.strings.flat(), id: x.id, nombre: x.nombre, sector: x.sector, escena: x.escena, tipo: x.tipo, planta: x.planta, desde: x.desde, averia: x.averia, sinLink: x.sinLink, calor: x.nombre === 'Finca Constanza' ? 14.8 : undefined, flojo: x.nombre === 'Casa Alma Rosa' ? 0.18 : x.nombre === 'Finca Montecristi' ? 0.15 : undefined, soh: x.desde ? 100 : 91 + Math.round(azar(i * 8) * 8), ciclos: x.desde ? 0 : 80 + Math.round(azar(i * 11) * 700), apagones: x.desde ? [] : apagonesDe(i, x.tipo), salud: { ...base.salud, total: x.salud ?? 0 },
        equipos: equipos(Math.round(x.kwp / 0.59), 'CS6.1-72TB-590', [M.marca, M.m, M.cat, n], M.bat ? [M.bat[0], M.bat[1], b, M.bat[3]] : null).filter((e) => e.id !== 'medidor' || x.tipo !== 'aislado').map((e) => (e.id === 'medidor' && x.tipo === 'inyeccion' && x.kwp > 25 ? { ...e, modelo: 'Trifásico 277/480 V' } : e.id === 'link' ? { ...e, modelo: x.kwp > 25 ? 'RS485 y cable de red' : x.tipo === 'aislado' ? 'RS485 y LTE' : 'RS485 y wifi' } : e)) }
    }
    hechos.set(x.id, s)
  }
  return s
}
/** Un sistema creado o corregido en la oficina: sus equipos son los que se anotaron, y lo calculado con lo de antes se tira. */
export function ponSistema(x: Item, equiposSuyos: Sistema['equipos'], reparto?: number[]) {
  const base = SISTEMAS.find((q) => q.tipo === x.tipo) ?? SISTEMAS[0]!
  hechos.set(x.id, { ...base, id: x.id, nombre: x.nombre, sector: x.sector, escena: x.escena, tipo: x.tipo, planta: x.planta, desde: x.desde, sinLink: x.sinLink, averia: undefined, suelto: undefined, calor: undefined, flojo: undefined, soh: 100, ciclos: 0, apagones: [], salud: { ...base.salud, total: x.salud ?? 0 }, equipos: equiposSuyos, reparto })
  for (const k of memoria.keys()) if (k.startsWith(x.id) && /^\d/.test(k.slice(x.id.length))) memoria.delete(k)
}
/** Lo último que pasó. Las horas son del día; el apagón va con la hora de la demo, igual que en su sistema. */
export const actividadDe = (ahora: number) => [
  { h: ahora - 1.2, que: 'sinluz', quien: 'Colmado La Fe', texto: 'Sin red eléctrica' }, ...(CASO === 'suelto' ? [{ h: ahora - 0.185, que: 'suelto', quien: 'Villa Naco', texto: 'Se desconectó de la red' }] : []), { h: 10.87, que: 'sindatos', quien: 'Casa Gazcue', texto: 'El Link dejó de responder' }, { h: 9.67, que: 'falla', quien: 'Nave Haina', texto: 'String 3 sin corriente' },
  { h: 9.1, que: 'vinculo', quien: 'Villa Cabrera', texto: 'Link vinculado' }, { h: 8.6, que: 'cotizacion', quien: 'Clínica Duarte', texto: 'Cotización aceptada' }, { h: 8.2, que: 'visita', quien: 'Casa Moca', texto: 'Informe validado' },
].map((a) => ({ ...a, ayer: a.h < 0 || a.h > ahora, h: (a.h + 24) % 24 })).sort((x, y) => +x.ayer - +y.ayer || y.h - x.h)
/** Cuánto lleva callado un Link, en horas. */
export const calladoHace = (ahora: number) => Math.max(0.73, ahora - 10.87)
/** Cuántas horas lleva lo que le pasa. Nulo: no se sabe. */
export const avisoHace = (x: Item, ahora: number): number | null => (x.sinLink || x.estado === 'bien' ? null : x.estado === 'sinluz' ? 1.2 : x.estado === 'sindatos' ? calladoHace(ahora) : x.estado === 'falla' ? Math.max(0, ahora - 9.67) : null)
export { claridad, num, pos, balance }
/** Días que faltan para la próxima visita: la de la agenda manda sobre el mantenimiento que toca. */
export const proximaDe = (x: Item) => enlace.proxima?.(x) ?? (JORNADA.some((p) => p.item.id === x.id) ? 0 : MANANA.some((p) => p.item.id === x.id) ? 1 : x.proxima)
/** La agenda de la oficina se conecta aquí al cargar (`negocio.ts`), para que la próxima visita sea la misma en todas partes. */
export const enlace: { proxima: ((x: Item) => number | null) | null; tipo: ((x: Item) => string | null) | null; /** Tenía visita hoy, ya se hizo y no hay otra puesta. */ hecha: ((x: Item, ahora: number) => boolean) | null; /** El día con lo que ya marcó el técnico. */ jornada?: ((ahora: number) => ReturnType<typeof agendaDe>) | null } = { proxima: null, tipo: null, hecha: null, jornada: null }
/** Aquí todo pasa a la misma hora. */
export const zonaDe = (_id: string) => 'UTC'
export const itemPor = (id: string | null | undefined) => FLOTA.find((x) => x.id === id)
export const sinSistemas = (): boolean => false
// «Ver como» cliente: en sus pantallas solo está esa planta.
if (mirando?.como === 'cliente') SISTEMAS.splice(0, SISTEMAS.length, sistemaDe(FLOTA.find((x) => x.id === mirando!.sistema) ?? FLOTA[0]!))
