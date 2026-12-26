/** La hora y el día del sistema, no los del teléfono. Un día es un número: los transcurridos desde 1970 en su zona. */
export const ZONA = 'America/Santo_Domingo'
const HORA = 3_600_000, DIA = 24 * HORA
const formatos = new Map<string, Intl.DateTimeFormat>(), desfases = new Map<string, number>()
/** Cuánto hay que sumarle a la hora universal para tener la de esa zona, en ms. */
export function desfase(ms: number, zona = ZONA): number {
  const k = `${zona}|${Math.floor(ms / HORA)}`, v = desfases.get(k); if (v !== undefined) return v
  let f = formatos.get(zona); if (!f) formatos.set(zona, f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
  const p = Object.fromEntries(f.formatToParts(ms).map((q) => [q.type, +q.value])) as Record<'year' | 'month' | 'day' | 'hour' | 'minute', number>
  const d = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60_000) * 60_000
  if (desfases.size > 4000) desfases.clear()
  desfases.set(k, d); return d
}
/** Número de día y hora decimal en esa zona. */
export function local(ms: number, zona = ZONA) { const q = ms + desfase(ms, zona), dia = Math.floor(q / DIA); return { dia, h: (q - dia * DIA) / HORA } }
export const deTs = (ts: string, zona = ZONA) => local(Date.parse(ts), zona)
/** La medianoche de ese día, en ms. */
export function medianoche(dia: number, zona = ZONA) { const g = dia * DIA; return g - desfase(g - desfase(g, zona), zona) }
export const msDe = (dia: number, h: number, zona = ZONA) => medianoche(dia, zona) + h * HORA
export const diaDe = (fecha: string) => Math.round(Date.parse(`${fecha}T00:00:00Z`) / DIA)
export const fechaDe = (dia: number) => new Date(dia * DIA).toISOString().slice(0, 10)

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const partes = (dia: number) => { const f = new Date(dia * DIA); return { n: f.getUTCDate(), mes: f.getUTCMonth(), anio: f.getUTCFullYear(), semana: f.getUTCDay() } }
/** «26 dic 2026», o «26 dic». */
export const corta = (dia: number, anio = true) => { const p = partes(dia); return `${p.n} ${MES[p.mes]}${anio ? ` ${p.anio}` : ''}` }
export const nombreMes = (mes: number) => MES[((mes % 12) + 12) % 12]!
export const nombreDia = (dia: number) => SEMANA[partes(dia).semana]!
/** «Sábado 26», o «Sábado 26 de diciembre». */
export const larga = (dia: number, mes?: boolean) => { const p = partes(dia); return `${SEMANA[p.semana]} ${p.n}${mes ? ` de ${MESES[p.mes]}` : ''}` }
