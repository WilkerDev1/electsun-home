import { azar, normal, ruido } from './azar.ts'
import { porMes } from './sol.ts'
import { diaLocal, diaSemana, inicioDia, mesDecimal } from './tiempo.ts'

export interface Casa {
  /** Consumo que nunca se apaga: módem, cámaras, equipos en espera (W). */
  base: number
  /** Potencia a fondo de cada aire acondicionado (W). */
  aires: number[]
  neveras: number
  /** Escala general de los demás aparatos. */
  escala: number
}

export const TODOS = ['siempre', 'nevera', 'aires', 'bomba', 'cocina', 'calentador', 'plancha', 'lavadora', 'television', 'luces', 'abanicos'] as const
export type Aparato = (typeof TODOS)[number]
/** Aparatos que alguien encendió o apagó a mano; los demás siguen la agenda de la casa. */
export type Mano = Partial<Record<Aparato, boolean>>
export type Consumos = Partial<Record<Aparato, number>>
interface Bloque { que: Aparato; ini: number; fin: number; w: number; forma: 'fijo' | 'aire' | 'termostato' }
/** Cuánto se usa el aire cada mes. */
const CALOR = [0.45, 0.45, 0.55, 0.7, 0.85, 0.95, 1, 1, 1, 0.9, 0.7, 0.5]

function agenda(semilla: number, casa: Casa, dia: number): Bloque[] {
  const base = inicioDia(dia)
  const finde = [0, 6].includes(diaSemana(dia))
  const calor = porMes(CALOR, mesDecimal(base + 43200))
  const r = (c: number) => azar(semilla, 300 + c, dia)
  const n = (c: number) => normal(semilla, 400 + c, dia)
  const b: Bloque[] = []
  const pon = (que: Aparato, hora: number, horas: number, w: number, forma: Bloque['forma'] = 'fijo') =>
    b.push({ que, ini: base + hora * 3600, fin: base + (hora + Math.max(0.03, horas)) * 3600, w, forma })
  const e = casa.escala

  for (const [k, w] of casa.aires.entries()) {
    if (r(k) < 0.35 + 0.65 * calor) pon('aires', 21.4 + 0.7 * k + 0.5 * n(k), 8.2 - 0.6 * k + 0.6 * n(k + 5) + (finde ? 1 : 0), w, 'aire')
    if (r(k + 10) < (finde ? 0.75 : 0.4) * calor) pon('aires', 13 + k * 0.4 + 0.5 * n(k + 10), 2.4 + 0.7 * n(k + 15), w, 'aire')
  }
  for (const [k, h] of [6.4, 12.2, 18.6].entries()) if (r(20 + k) < 0.75) pon('bomba', h + 0.6 * n(20 + k), 0.18 + 0.1 * r(25 + k), 780)
  // Cocina con gas: solo microondas, cafetera y licuadora.
  for (const [k, h] of [6.6, 12.4, 19.2].entries()) pon('cocina', h + 0.4 * n(30 + k), 0.09 + 0.07 * r(30 + k), 1100 * e)
  pon('calentador', 5.9 + 0.35 * n(35), 0.3 + 0.15 * r(35), 1450 * e, 'termostato')
  if (r(40) < (finde ? 0.45 : 0.18)) pon('plancha', 9.5 + 6 * r(41), 0.7 + 0.5 * r(42), 1200, 'termostato')
  if (r(43) < (finde ? 0.6 : 0.2)) pon('lavadora', 9 + 3 * r(44), 0.9 + 0.8 * r(45), 420 * e)
  pon('television', 18.2 + 0.7 * n(46), 4.4 + 0.5 * n(47), 130 * e)
  if (finde) pon('television', 10 + n(48), 3 + n(49), 110 * e)
  pon('luces', 18.4 + 0.2 * n(50), 4.6 + 0.5 * n(51), 150 * e)
  pon('luces', 5.5 + 0.3 * n(52), 1.4, 70 * e)
  pon('luces', 18.5, 11.8, 18)
  pon('abanicos', 8 + n(53), 9.5, (finde ? 150 : 90) * e)
  return b
}

const recientes = new WeakMap<Casa, Map<number, Bloque[]>>()
function agendaDe(semilla: number, casa: Casa, dia: number): Bloque[] {
  let dias = recientes.get(casa)
  if (!dias) recientes.set(casa, dias = new Map())
  const clave = semilla * 100_000 + dia
  let a = dias.get(clave)
  if (!a) {
    if (dias.size > 3) dias.clear()
    dias.set(clave, a = agenda(semilla, casa, dia))
  }
  return a
}

/** Lo que gasta cada aparato encendido a mano (W). Las mismas potencias que en la agenda. */
export const encendido = (que: Aparato, c: Casa): number => ({
  siempre: c.base, nevera: 145 * c.neveras, aires: c.aires.reduce((a, b) => a + b, 0) * 0.62, bomba: 780, cocina: 1100 * c.escala, calentador: 1450 * c.escala,
  plancha: 1200, lavadora: 420 * c.escala, television: 130 * c.escala, luces: 150 * c.escala, abanicos: 150 * c.escala,
})[que]

/** Lo que pide la casa en el instante `t`, por aparato (W). */
export function consumo(semilla: number, casa: Casa, t: number, temperatura: number, mano: Mano = {}): { total: number; aparatos: Consumos } {
  const dia = diaLocal(t)
  const aparatos: Consumos = { siempre: casa.base * (1 + 0.06 * ruido(semilla, 200, t, 600)) }
  let total = aparatos.siempre!
  const vibra = 1 + 0.012 * ruido(semilla, 230, t, 7) + 0.008 * ruido(semilla, 231, t, 45)
  const suma = (que: Aparato, w: number) => { aparatos[que] = (aparatos[que] ?? 0) + w * vibra; total += w * vibra }
  for (let k = 0; k < casa.neveras; k++) {
    const periodo = 2500 + 700 * azar(semilla, 201, k)
    const ciclo = t / periodo + 0.35 * ruido(semilla, 210 + k, t, 14000)
    const fase = ciclo - Math.floor(ciclo)
    if (fase < 0.36 + 0.012 * (temperatura - 24)) suma('nevera', fase < 0.008 ? 420 : 145)
  }
  for (const d of [dia - 1, dia]) for (const b of agendaDe(semilla, casa, d)) {
    if (t < b.ini || t >= b.fin) continue
    if (b.forma === 'fijo') suma(b.que, b.w)
    else if (b.forma === 'termostato') suma(b.que, t - b.ini < 240 || (t - b.ini) % 150 < 80 ? b.w : 0)
    else {
      // Aire de inversor: arranca a fondo y luego modula con el calor de afuera y el ruido del compresor.
      const enfriando = Math.exp(-(t - b.ini) / 900)
      const sostener = 0.38 + 0.024 * (temperatura - 23) + 0.07 * ruido(semilla, 220, t + b.w * 97, 500)
      suma(b.que, b.w * Math.max(0.18, sostener + (1 - sostener) * enfriando))
    }
  }
  for (const k of TODOS) {
    if (mano[k] === undefined) continue
    total -= aparatos[k] ?? 0
    delete aparatos[k]
    if (mano[k]) suma(k, encendido(k, casa))
  }
  return { total, aparatos }
}
