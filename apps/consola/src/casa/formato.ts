import { Api } from '@electsun/contratos'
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

/** Por debajo de esto es ruido del medidor: se enseña 0 y se dice «sin uso». */
export const RUIDO_W = 50
/** Potencia (ahora). Sin signo: el sentido se dice con palabras. */
export function potencia(w: number | null | undefined, unidad?: 'W' | 'kW'): Cifra {
  if (!vale(w)) return NADA
  const a = Math.abs(w), u = unidad ?? (a < 950 ? 'W' : 'kW')
  if (a < RUIDO_W) return { valor: '0', unidad: u }
  return u === 'W' ? { valor: numero(Math.round(a / 10) * 10, 0), unidad: u } : { valor: numero(a / 1000, a < 99_950 ? 1 : 0), unidad: u }
}
/** Energía (acumulado). Siempre en kWh, como la factura de la luz. */
export function energia(kwh: number | null | undefined): Cifra {
  if (!vale(kwh)) return NADA
  if (Math.abs(kwh) < 0.05) return { valor: '0', unidad: 'kWh' }
  return { valor: numero(kwh, kwh < 99.95 ? 1 : 0), unidad: 'kWh' }
}
export const porciento = (n: number | null | undefined): Cifra => (vale(n) ? { valor: numero(n, 0), unidad: '%' } : NADA)
/** Minutos del día → «2:15 pm». */
export function horaDe(minuto: number): string {
  const m = ((Math.floor(minuto + 1e-6) % 1440) + 1440) % 1440
  const h = Math.floor(m / 60)
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}

/** «12:40 pm» de un instante, en la zona del sistema. */
export const horaEn = (iso: string, zona: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: zona, hour: 'numeric', minute: '2-digit' }).toLowerCase().replace(/\s/g, ' ')

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
/** «jueves 14 de enero»; el año solo si no es el de hoy. */
export function fechaLarga(dia: string, hoy?: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number]
  const semana = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]
  return hoy && hoy.slice(0, 4) !== dia.slice(0, 4) ? `${d} de ${MESES[m - 1]} de ${a}` : `${semana} ${d} de ${MESES[m - 1]}`
}
export const fechaCorta = (dia: string) => { const [a, m, d] = dia.split('-').map(Number) as [number, number, number]; return `${d} ${MESES[m - 1]!.slice(0, 3)} ${a}` }

export const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Cómo se nombra el sitio según su edificio, con sus concordancias: «tu negocio», «del negocio», «conectado». */
export function sitio(escena: Api.Escena = 'casa') {
  const l = Api.LUGAR[escena], el = l.del.startsWith('el ')
  return { ...l, Suyo: mayuscula(l.suyo), mio: l.suyo.replace(/^tu /, 'mi '), deEl: el ? `del ${l.del.slice(3)}` : `de ${l.del}`, conectado: el ? 'conectado' : 'conectada' }
}
