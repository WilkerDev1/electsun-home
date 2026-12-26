import { alternaDe, amperiosDe, conductoresDe, duerme, enlaceDe, estaSinLink, generadorDe, modoDe, tension480, type Conductor } from '../datos/app.ts'
import { calleDe, lecturas, limitesDe, linkDe, type Estado, type Momento, type Sistema, type StringL } from '../datos/sistemas.ts'
import type { Dia } from '../datos/modelo.ts'

export type { Conductor }
const TABLA: [number, string][] = [[30, '10 AWG'], [40, '8 AWG'], [55, '6 AWG'], [70, '4 AWG'], [95, '2 AWG'], [150, '1/0 AWG'], [200, '3/0 AWG'], [310, '350 kcmil'], [9999, '2 × 3/0 AWG']]
const NORMA = [15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 500, 600, 800]
const para = (a: number, tipo: string): Conductor => { const q = a * 1.25; return { calibre: TABLA.find(([t]) => t >= q)?.[1] ?? null, tipo, proteccion: NORMA.find((x) => x >= q) ?? 1000 } }
export interface Tramo { id: string; nombre: string; kw: number | null; v: number | null; a: number | null; /** Los amperios son una cuenta, no una medida. */ calc?: boolean; hz?: number | null; conductor: Conductor | null; ca: boolean; string?: StringL }

/** Todo lo eléctrico de una hora: un tramo por cable. Lo que no se lee va nulo. */
export function circuito(s: Sistema, d: Dia, h: number, estado: Estado, m: Momento) {
  const L = lecturas(s, d, h, estado), sin = m.pv === null, q = (x: number | null) => (sin ? null : x), red = calleDe(s, h, m.sinLuz), P = s.planta, tri = tension480(s), A = conductoresDe(s), R = alternaDe(s, m.sinLuz ? 0 : red.tension), G = generadorDe(s), I = R ? amperiosDe(s, h) : null, M = modoDe(s, h), con = (id: string, c: Conductor) => (A ? A(id) : c)
  const va = R ? R.v : tri ? (red.tension || 240) * 2 : red.tension || 240, amp = (kw: number | null, v = va) => (R || kw === null || v === null ? null : (Math.abs(kw) * 1000) / (tri ? v * 1.732 : v)), tope = (P.inversorKw * 1000) / (tri ? 480 * 1.732 : 240)
  const strings: Tramo[] = L.strings.map((x, i) => ({ id: `s${i}`, nombre: x.nombre, kw: q(x.kw), v: q(x.v), a: q(x.a), ca: false, string: x, conductor: con(`s${i}`, { calibre: '10 AWG', tipo: 'Solar, rojo y negro', proteccion: 20 }) }))
  // Lo que sale en alterna: lo que gasta la casa menos lo que pone la calle. La diferencia con lo que entra en continua es calor.
  const sale = m.casa === null || (R && !m.sinLuz && m.calle === null && s.tipo !== 'aislado') ? null : m.casa - (m.sinLuz ? 0 : m.calle ?? 0), resto = sale === null || (R && m.pv === null) ? null : (m.pv ?? 0) + (m.bateria ?? 0) - sale, // Con datos de verdad no se dice: los bloques de una lectura no son del mismo instante, y con nubes no suman. La diferencia no es calor ni una falla.
    perdida = R ? null : resto
  const n = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0
  const T: Record<string, Tramo> = {
    bateria: { id: 'bateria', nombre: 'Batería', kw: m.bateria, v: q(L.bateriaV), a: q(L.bateriaA), ca: false, conductor: con('bateria', para(P.inversorKw * 1000 / 51.2, 'Batería, naranja y negro')) },
    calle: { id: 'calle', nombre: 'La calle', kw: m.sinLuz ? 0 : m.calle, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : I ? I.calle : amp(m.calle)), calc: !!I && !m.sinLuz, hz: q(red.frecuencia), ca: true, conductor: con('calle', para(tope, 'THHN')) },
    casa: { id: 'casa', nombre: 'Casa', kw: m.casa, v: q(R && m.sinLuz ? null : va), a: I ? I.casa : amp(m.casa), calc: !!I, hz: q(R ? (m.sinLuz ? null : red.frecuencia) : m.sinLuz ? 60 : red.frecuencia || 60), ca: true, conductor: con('casa', para(tope, 'THHN')) },
    inversor: { id: 'inversor', nombre: 'Salida del inversor', kw: sale, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : I ? I.inversor : amp(sale)), calc: !!I && !m.sinLuz, hz: q(red.frecuencia), ca: true, conductor: con('inversor', para(tope, 'THHN')) },
    generador: { id: 'generador', nombre: 'Generador', kw: sin ? null : G?.kw ?? null, v: q(G?.v ?? null), a: R ? null : q(0), hz: R ? null : q(0), ca: true, conductor: con('generador', para(tope * 0.8, 'THHN')) },
    datos: { id: 'datos', nombre: enlaceDe(s), kw: null, v: null, a: null, ca: false, conductor: con('datos', { calibre: '22 AWG', tipo: 'Par trenzado', proteccion: 0 }) },
  }
  return { strings, T, L, red, tri, baterias: n, link: linkDe(s, estado), sinLink: estaSinLink(s), /** Sin cable entre el Link y el inversor. */ aire: enlaceDe(s) === 'Bluetooth', duerme: duerme(s), limites: limitesDe(s), perdida, sin, /** Lo que dice el inversor de cómo trabaja; nulo si no lo dice. */ modo: sin || s.equipos.find((e) => e.id === 'inversor')?.marca === 'Fronius' && !(s.averia && estado === 'falla') ? null : M !== undefined ? M : s.averia && estado === 'falla' && h > 9.67 ? 'Parado' : m.sinLuz || s.tipo === 'aislado' ? (m.sinLuz ? 'Respaldo' : 'Aislado') : s.equipos.find((e) => e.id === 'inversor')?.marca === 'WeCo' && (m.bateria ?? 0) < -0.05 ? 'Prioridad a la batería' : (m.bateria ?? 0) > 0.05 ? 'Con la batería' : (m.pv ?? 0) > 0.05 ? ((m.calle ?? 0) < -0.05 ? 'Entregando' : 'Autoconsumo') : 'Con la calle' }
}
export type Circuito = ReturnType<typeof circuito>
