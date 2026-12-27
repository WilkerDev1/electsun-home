import { calleDe, lecturas, limitesDe, linkDe, PANEL, type Estado, type Momento, type Sistema, type StringL } from '../datos/sistemas.ts'
import { irradianciaLimpia, type Dia } from '../datos/modelo.ts'

/** Conductor y protección. Aquí va siempre nulo: lo anotado está en `instalacion/`, y lo que nadie anotó no se deduce de la potencia. */
export interface Conductor { calibre: string; tipo: string; proteccion: number }
export interface Tramo { id: string; nombre: string; kw: number | null; v: number | null; a: number | null; hz?: number | null; conductor: Conductor | null; ca: boolean; string?: StringL; vEsperado?: number }

/** Todo lo eléctrico de una hora: un tramo por cable. Lo que no se lee va nulo. */
export function circuito(s: Sistema, d: Dia, h: number, estado: Estado, m: Momento) {
  const L = lecturas(s, d, h, estado), sin = m.pv === null, q = (x: number | null) => (sin ? null : x), red = calleDe(s, h, m.sinLuz, m.suelto), P = s.planta, tri = s.tipo === 'inyeccion' && P.kwp > 25
  const va = tri ? (red.tension || 240) * 2 : red.tension || 240, amp = (kw: number | null, v = va) => (kw === null ? null : (Math.abs(kw) * 1000) / (tri ? v * 1.732 : v)), tope = (P.inversorKw * 1000) / (tri ? 480 * 1.732 : 240), g = irradianciaLimpia(h), frio = 1 + (PANEL.coefV / 100) * (28 + g * 0.028 - 25)
  const strings: Tramo[] = L.strings.map((x, i) => ({ id: `s${i}`, nombre: x.nombre, kw: x.mudo ? null : q(x.kw), v: x.mudo ? null : q(x.v), a: x.mudo ? null : q(x.a), ca: false, string: x, vEsperado: g > 60 ? x.n * PANEL.voc * frio : undefined, conductor: null }))
  // Lo que sale en alterna: lo que gasta la casa menos lo que pone la calle. La diferencia con lo que entra en continua es calor.
  const sale = m.casa === null ? null : m.casa - (m.sinLuz ? 0 : m.calle ?? 0), perdida = sale === null ? null : (m.pv ?? 0) + (m.bateria ?? 0) - sale
  const n = s.equipos.find((e) => e.id === 'bateria')?.cantidad ?? 0
  const T: Record<string, Tramo> = {
    bateria: { id: 'bateria', nombre: 'Batería', kw: m.bateria, v: q(L.bateriaV), a: q(L.bateriaA), ca: false, conductor: null },
    calle: { id: 'calle', nombre: 'La calle', kw: m.sinLuz ? 0 : m.calle, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : amp(m.calle)), hz: q(red.frecuencia), ca: true, conductor: null },
    casa: { id: 'casa', nombre: 'Casa', kw: m.casa, v: q(va), a: amp(m.casa), hz: q(m.sinLuz ? 60 : red.frecuencia || 60), ca: true, conductor: null },
    inversor: { id: 'inversor', nombre: 'Salida del inversor', kw: sale, v: q(m.sinLuz ? 0 : va), a: q(m.sinLuz ? 0 : amp(sale)), hz: q(red.frecuencia), ca: true, conductor: null },
    generador: { id: 'generador', nombre: 'Generador', kw: sin ? null : 0, v: q(0), a: q(0), hz: q(0), ca: true, conductor: null },
    datos: { id: 'datos', nombre: 'RS485', kw: null, v: null, a: null, ca: false, conductor: null },
  }
  return { strings, T, L, red, tri, baterias: n, link: linkDe(s, estado), limites: limitesDe(s), perdida, sin, /** Lo que el equipo dice de sí mismo. Nulo si no lo dice: entonces no hay etiqueta. */ modo: m.suelto && !sin ? 'Respaldo' : sin || s.equipos.find((e) => e.id === 'inversor')?.marca === 'Fronius' && !(s.averia && estado === 'falla') ? null : s.averia && estado === 'falla' && h > 9.67 ? 'Parado' : m.sinLuz || s.tipo === 'aislado' ? (m.sinLuz ? 'Respaldo' : 'Aislado') : s.equipos.find((e) => e.id === 'inversor')?.marca === 'WeCo' && (m.bateria ?? 0) < -0.05 ? 'Prioridad a la batería' : (m.bateria ?? 0) > 0.05 ? 'Con la batería' : (m.pv ?? 0) > 0.05 ? ((m.calle ?? 0) < -0.05 ? 'Entregando' : 'Autoconsumo') : 'Con la calle' }
}
export type Circuito = ReturnType<typeof circuito>
