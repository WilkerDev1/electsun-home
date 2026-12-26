/** Días y horas en la zona de la agenda. Nada de aquí mira el reloj. */
import type { Dia, Instante, Minuto, Tramo } from './tipos.ts'

const MIN = 60_000, DIA_MS = 86_400_000
const formatos = new Map<string, Intl.DateTimeFormat>(), dias = new Map<string, Dia>(), ceros = new Map<string, Instante>()

function local(t: Instante, zona: string): number {
  let f = formatos.get(zona)
  if (!f) formatos.set(zona, (f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })))
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, +x.value]))
  return Date.UTC(p['year']!, p['month']! - 1, p['day'], p['hour'], p['minute'])
}

export function diaDe(t: Instante, zona: string): Dia {
  // Ninguna zona cambia de día fuera de un cuarto de hora en punto.
  const cuarto = Math.floor(t / (15 * MIN)), clave = `${zona}|${cuarto}`
  let d = dias.get(clave)
  if (!d) dias.set(clave, (d = new Date(local(cuarto * 15 * MIN, zona)).toISOString().slice(0, 10)))
  return d
}
/** El instante en que empieza un día. */
export function medianoche(dia: Dia, zona: string): Instante {
  const clave = `${zona}|${dia}`
  let t = ceros.get(clave)
  if (t === undefined) {
    const utc = Date.parse(`${dia}T00:00:00Z`)
    const tanteo = utc - (local(utc, zona) - utc)
    ceros.set(clave, (t = utc - (local(tanteo, zona) - tanteo)))
  }
  return t
}
export const minutoDe = (t: Instante, dia: Dia, zona: string): Minuto => Math.floor((t - medianoche(dia, zona)) / MIN)
export const instante = (dia: Dia, m: Minuto, zona: string): Instante => medianoche(dia, zona) + m * MIN
export const sumarDias = (dia: Dia, n: number): Dia => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10)
/** Domingo es 0. */
export const diaSemana = (dia: Dia): number => new Date(`${dia}T00:00:00Z`).getUTCDay()
export const entreDias = (desde: Dia, hasta: Dia): Dia[] => {
  const r: Dia[] = []
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) r.push(d)
  return r
}

// ── Lo que se le puede decir a un cliente además del día ──
export const MANANA: Tramo = { desde: 0, hasta: 720 }
export const TARDE: Tramo = { desde: 720, hasta: 1440 }
/** «≈ 10 am» es de 9 a 11. */
export const alrededor = (m: Minuto): Tramo => ({ desde: redonda(m) - 60, hasta: redonda(m) + 60 })
/** Cuando el cliente exige una hora: ese cuarto de hora. */
export const enPunto = (m: Minuto): Tramo => ({ desde: m, hasta: m + 15 })
const redonda = (m: Minuto) => Math.round(m / 30) * 30

// ── En palabras ──
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
/** «martes 12 de enero» */
export const fecha = (dia: Dia): string => `${SEMANA[diaSemana(dia)]} ${+dia.slice(8)} de ${MESES[+dia.slice(5, 7) - 1]}`
/** «hoy», «mañana», «ayer», «el jueves»; a más de seis días, «el jueves 14 de enero». */
export function cuando(dia: Dia, hoy: Dia): string {
  const n = Math.round((Date.parse(dia) - Date.parse(hoy)) / DIA_MS)
  return n === 0 ? 'hoy' : n === 1 ? 'mañana' : n === -1 ? 'ayer' : Math.abs(n) < 7 ? `el ${SEMANA[diaSemana(dia)]}` : `el ${fecha(dia)}`
}
/** «10:20 am» */
export const hora = (m: Minuto): string => {
  const h = Math.floor(m / 60) % 24, r = m % 60
  return `${h % 12 || 12}${r ? `:${String(r).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}
/** Una estimación, de cinco en cinco minutos: no finge más precisión de la que tiene. */
export const aprox = (m: Minuto): string => `≈ ${hora(Math.round(m / 5) * 5)}`
/** «1 h», «45 min», «1 h 30» */
export const duracion = (m: Minuto): string => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`)
/** «por la mañana», «≈ 10 am», «a las 10 am», «de 8 am a 11 am» */
export const enPalabras = (t: Tramo): string =>
  t.desde === MANANA.desde && t.hasta === MANANA.hasta ? 'por la mañana'
    : t.desde === TARDE.desde && t.hasta === TARDE.hasta ? 'por la tarde'
      : t.hasta - t.desde === 120 ? `≈ ${hora(t.desde + 60)}` : t.hasta - t.desde === 15 ? `a la${/^1\D/.test(hora(t.desde)) ? '' : 's'} ${hora(t.desde)}` : `de ${hora(t.desde)} a ${hora(t.hasta)}`
