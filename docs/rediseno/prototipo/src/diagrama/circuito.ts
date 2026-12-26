import { calleDe, lecturas, limitesDe, linkDe, PANEL, type Estado, type Momento, type Sistema, type StringL } from '../datos/sistemas.ts'
import { irradianciaLimpia, type Dia } from '../datos/modelo.ts'

/** Conductor y protección, tal como se anotan al instalar. El servidor aún no los guarda. */
export interface Conductor { calibre: string; tipo: string; proteccion: number }
const TABLA: [number, string][] = [[30, '10 AWG'], [40, '8 AWG'], [55, '6 AWG'], [70, '4 AWG'], [95, '2 AWG'], [150, '1/0 AWG'], [200, '3/0 AWG'], [310, '350 kcmil'], [9999, '2 × 3/0 AWG']]
const NORMA = [15, 20, 25, 30, 40, 50, 60, 70, 80, 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 500, 600, 800]
const para = (a: number, tipo: string): Conductor => { const q = a * 1.25; return { calibre: TABLA.find(([t]) => t >= q)![1], tipo, proteccion: NORMA.find((x) => x >= q) ?? 1000 } }
export interface Tramo { id: string; nombre: string; kw: number | null; v: number | null; a: number | null; hz?: number | null; conductor: Conductor | null; ca: boolean; string?: StringL; vEsperado?: number }

/** Todo lo eléctrico de una hora: un tramo por cable. Lo que no se lee va nulo. */
export function circuito(s: Sistema, d: Dia, h: number, estado: Estado, m: Momento) {
  const L = lecturas(s, d, h, estado), sin = m.pv === null, q = (x: number | null) => (sin ? null : x), red = calleDe(s, h, m.sinLuz), P = s.planta, tri = s.tipo === 'inyeccion' && P.kwp > 25
  const va = tri ? (red.tension || 240) * 2 : red.tension || 240, amp = (kw: number | null, v = va) => (kw === null ? null : (Math.abs(kw) * 1000) / (tri ? v * 1.732 : v)), tope = (P.inversorKw * 1000) / (tri ? 480 * 1.732 : 240), g = irradianciaLimpia(h), frio = 1 + (PANEL.coefV / 100) * (28 + g * 0.028 - 25)
  const strings: Tramo[] = L.strings.map((x, i) => ({ id: `s${i}`, nombre: x.nombre, kw: q(x.kw), v: q(x.v), a: q(x.a), ca: false, string: x, vEsperado: g > 60 ? x.n * PANEL.voc * frio : undefined, conductor: { calibre: '10 AWG', tipo: 'Solar, rojo y negro', proteccion: 20 } }))
  // Lo que sale en alterna: lo que gasta la casa menos lo que pone la calle. La diferencia con lo que entra en continua es calor.
  const sale = m.casa === null ? null : m.casa - (m.sinLuz ? 0 : m.calle ?? 0), perdida = sale === null ? null : (m.pv ?? 0) + (m.bateria ?? 0) - sale
  const n = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0
  const T: Record<string, Tramo> = {
    bateria: { id: 'bateria', nombre: 'Batería', kw: m.bateria, v: q(L.bateriaV), a: q(L.bateriaA), ca: false, conductor: para(P.inversorKw * 1000 / 51.2, 'Batería, naranja y negro') },
    calle: { id: 'calle', nombre: 'La calle', kw: m.sinLuz ? 0 : m.calle, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : amp(m.calle)), hz: q(red.frecuencia), ca: true, conductor: para(tope, 'THHN') },
    casa: { id: 'casa', nombre: 'Casa', kw: m.casa, v: q(va), a: amp(m.casa), hz: q(m.sinLuz ? 60 : red.frecuencia || 60), ca: true, conductor: para(tope, 'THHN') },
    inversor: { id: 'inversor', nombre: 'Salida del inversor', kw: sale, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : amp(sale)), hz: q(red.frecuencia), ca: true, conductor: para(tope, 'THHN') },
    generador: { id: 'generador', nombre: 'Generador', kw: sin ? null : 0, v: q(0), a: q(0), hz: q(0), ca: true, conductor: para(tope * 0.8, 'THHN') },
    datos: { id: 'datos', nombre: 'RS485', kw: null, v: null, a: null, ca: false, conductor: { calibre: '22 AWG', tipo: 'Par trenzado', proteccion: 0 } },
  }
  return { strings, T, L, red, tri, baterias: n, link: linkDe(s, estado), limites: limitesDe(s), perdida, sin, /** Lo que el equipo dice de sí mismo. Nulo si no lo dice: entonces no hay etiqueta. */ modo: sin || s.equipos.find((e) => e.id === 'inversor')?.marca === 'Fronius' && !(s.averia && estado === 'falla') ? null : s.averia && estado === 'falla' && h > 9.67 ? 'Parado' : m.sinLuz || s.tipo === 'aislado' ? (m.sinLuz ? 'Respaldo' : 'Aislado') : s.equipos.find((e) => e.id === 'inversor')?.marca === 'WeCo' && (m.bateria ?? 0) < -0.05 ? 'Prioridad a la batería' : (m.bateria ?? 0) > 0.05 ? 'Con la batería' : (m.pv ?? 0) > 0.05 ? ((m.calle ?? 0) < -0.05 ? 'Entregando' : 'Autoconsumo') : 'Con la calle' }
}
export type Circuito = ReturnType<typeof circuito>
