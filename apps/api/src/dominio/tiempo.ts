/** Días y horas en la zona del sistema. Un día es `AAAA-MM-DD`. */
const formatos = new Map<string, Intl.DateTimeFormat>()
/** La de las casas que aún no dicen otra, y la de lo que cruza sistemas: la de la República Dominicana. */
export const ZONA = 'America/Santo_Domingo'

function partes(t: Date, zona: string) {
  let f = formatos.get(zona)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    formatos.set(zona, f)
  }
  return Object.fromEntries(f.formatToParts(t).map((p) => [p.type, p.value])) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>
}

export function diaLocal(t: Date, zona: string): string {
  const p = partes(t, zona)
  return `${p.year}-${p.month}-${p.day}`
}

/** «2026-12-26 13:05», en la hora del lugar: para una hoja de cálculo, que así la entiende y la ordena. */
export function fechaHora(t: Date, zona: string): string {
  const p = partes(t, zona)
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/** «7:53 pm» */
export function hora12(t: Date, zona: string): string {
  const p = partes(t, zona)
  const h = Number(p.hour)
  return `${h % 12 || 12}:${p.minute} ${h < 12 ? 'am' : 'pm'}`
}

/** «las 7:53 pm», «la 1:05 am». */
export function aLas(t: Date, zona: string): string {
  const h = hora12(t, zona)
  return `${h.startsWith('1:') ? 'la' : 'las'} ${h}`
}

export function horaDelDia(t: Date, zona: string): number {
  const p = partes(t, zona)
  return Number(p.hour) + Number(p.minute) / 60
}

/** Diferencia entre la hora local y UTC en ese instante, en ms. */
function desfase(t: Date, zona: string): number {
  const p = partes(t, zona)
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t.getTime() / 1000) * 1000
}

export function inicioDia(dia: string, zona: string): Date {
  const utc = Date.parse(`${dia}T00:00:00Z`)
  const aprox = utc - desfase(new Date(utc), zona)
  return new Date(utc - desfase(new Date(aprox), zona))
}

export function sumarDias(dia: string, n: number): string {
  return new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

export function sumarMeses(dia: string, n: number): string {
  const f = new Date(`${dia}T00:00:00Z`)
  const d = f.getUTCDate()
  f.setUTCDate(1)
  f.setUTCMonth(f.getUTCMonth() + n)
  const ultimo = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate()
  f.setUTCDate(Math.min(d, ultimo))
  return f.toISOString().slice(0, 10)
}

export const rangoDias = (desde: string, hasta: string): string[] => {
  const r: string[] = []
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) r.push(d)
  return r
}

export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** Cuántos días van de `hoy` a `dia`; negativo si ya pasó. */
export const diasHasta = (dia: string, hoy: string) => Math.round((Date.parse(dia) - Date.parse(hoy)) / 86_400_000)
export const fechaCorta = (dia: string) => `${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]}`
