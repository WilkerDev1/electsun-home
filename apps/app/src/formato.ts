/** Cifras y horas como se leen aquí. Lo que no se ha leído es «—», nunca cero. */
export const AUSENTE = '—'
export interface Cifra { valor: string; unidad: string }
const NADA: Cifra = { valor: AUSENTE, unidad: '' }

const numero = (n: number, dec: number) => {
  const [e, d] = Math.abs(n).toFixed(dec).split('.') as [string, string?]
  const s = e.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? `.${d}` : '')
  return n < 0 && /[1-9]/.test(s) ? `−${s}` : s
}
const vale = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)

/** Potencia (ahora). Sin signo: el sentido se dice con palabras. */
export function potencia(w: number | null | undefined): Cifra {
  if (!vale(w)) return NADA
  const a = Math.abs(w)
  if (a < 950) return { valor: numero(Math.round(a / 10) * 10, 0), unidad: 'W' }
  return { valor: numero(a / 1000, a < 99_950 ? 1 : 0), unidad: 'kW' }
}
/** Energía (acumulado). */
export function energia(kwh: number | null | undefined): Cifra {
  if (!vale(kwh)) return NADA
  if (kwh === 0) return { valor: '0', unidad: 'kWh' }
  return kwh >= 9_950 ? { valor: numero(kwh / 1000, 1), unidad: 'MWh' } : { valor: numero(kwh, kwh < 99.95 ? 1 : 0), unidad: 'kWh' }
}
export const porciento = (n: number | null | undefined): Cifra => (vale(n) ? { valor: numero(n, 0), unidad: '%' } : NADA)
export const dinero = (n: number | null | undefined, moneda: 'DOP' | 'USD' = 'DOP') => (vale(n) ? `${moneda === 'DOP' ? 'RD$' : 'US$'}${numero(n, moneda === 'DOP' ? 0 : 2)}` : AUSENTE)
/** En una sola línea, para frases y lectores de pantalla. */
export const enTexto = (c: Cifra) => (c === NADA || c.valor === AUSENTE ? 'sin lectura' : c.unidad === '%' ? `${c.valor}%` : `${c.valor} ${c.unidad}`)

/** Minutos del día → «2:15 pm». */
export function horaDe(minuto: number): string {
  const m = ((Math.floor(minuto + 1e-6) % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
/** «jueves 14 de enero»; el año solo si no es el de hoy. */
export function fechaLarga(dia: string, hoy?: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number]
  const semana = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  return hoy && hoy.slice(0, 4) !== dia.slice(0, 4) ? `${d} de ${MESES[m - 1]} de ${a}` : `${semana} ${d} de ${MESES[m - 1]}`
}
export const fechaCorta = (dia: string) => { const [a, m, d] = dia.split('-').map(Number) as [number, number, number]; return `${d} ${MESES[m - 1]!.slice(0, 3)} ${a}` }

/** Cuánto hace: «ahora», «hace 4 min», «hace 3 h», «hace 2 días». */
export function hace(ms: number): string {
  const min = Math.floor(ms / 60_000)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`
}
export const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
