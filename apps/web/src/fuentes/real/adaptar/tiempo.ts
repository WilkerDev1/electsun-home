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
/** «3:20 pm», «3 pm» o, si no se sabe, `—`. */
export const reloj = (h: number, min = true) => { if (!Number.isFinite(h)) return '—'; const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return `${H % 12 || 12}${min || M ? ':' + String(M).padStart(2, '0') : ''}\u00a0${H < 12 ? 'am' : 'pm'}` }
/** Cuándo fue algo: «a las 3:20 pm», «a la 1:05 pm» o, si no fue hoy, «el 24 dic». */
export const cuandoFue = (t: { dia: number; h: number }, hoy: number) => { if (t.dia !== hoy) return `el ${corta(t.dia, partes(t.dia).anio !== partes(hoy).anio && hoy - t.dia > 300)}`; const r = reloj(t.h); return `a la${r.startsWith('1:') ? '' : 's'} ${r}` }
/** La hora de algo que pasó: a las 5:16:50 son las 5:16, no las 5:17. */
export const relojDe = (h: number) => reloj(Math.floor(h * 60 + 1e-6) / 60)
/** Cuándo pasó un aviso, siempre con su hora: «Hoy, 5:16 pm», «Ayer, 7:20 pm», «24 dic, 3:00 pm». */
export const conHora = (t: { dia: number; h: number }, hoy: number) => `${t.dia === hoy ? 'Hoy' : t.dia === hoy - 1 ? 'Ayer' : corta(t.dia, partes(t.dia).anio !== partes(hoy).anio && hoy - t.dia > 300)}, ${relojDe(t.h)}`
/** «desde las 5:16 pm», «desde la 1:05 pm», «desde el 24 dic, 3:00 pm», «desde ayer, 7:20 pm». */
export const desdeCuando = (t: string) => !t || t === '—' ? '' : `desde ${/^\d{1,2}(:\d\d)?\s[ap]m$/.test(t) ? (/^1\D/.test(t) ? 'la ' : 'las ') : /^ayer/i.test(t) ? '' : 'el '}${/^ayer/i.test(t) ? t.toLowerCase() : t}`
export const nombreMes = (mes: number) => MES[((mes % 12) + 12) % 12]!
export const nombreDia = (dia: number) => SEMANA[partes(dia).semana]!
/** «Sábado 26», o «Sábado 26 de diciembre». */
export const larga = (dia: number, mes?: boolean) => { const p = partes(dia); return `${SEMANA[p.semana]} ${p.n}${mes ? ` de ${MESES[p.mes]}` : ''}` }

// ── El Historial ──
const semana3 = (dia: number) => SEMANA[partes(dia).semana]!.slice(0, 3).toLowerCase()
/** «Hoy», «Ayer», «sáb 26 dic» y, de otro año, «sáb 26 dic 2025». */
export const diceDia = (dia: number, hoy: number) => (dia === hoy ? 'Hoy' : dia === hoy - 1 ? 'Ayer' : `${semana3(dia)} ${corta(dia, partes(dia).anio !== partes(hoy).anio)}`)
/** Lo que se ve de un eje, en palabras: «12 – 18 dic», «28 nov – hoy», «sáb 26 dic, 2:10 pm – 8:10 pm». `hoyMs`: ahora; de ahí en adelante no hay nada que decir. */
export function diceTramo(a: number, b: number, hoyMs: number, zona = ZONA): string {
  const hoy = local(hoyMs, zona).dia, fin = Math.max(a, Math.min(b, hoyMs)), A = local(a, zona), Z = local(Math.max(a, fin - 1), zona), otro = partes(A.dia).anio !== partes(hoy).anio
  // De menos de un día, con sus horas; de un día justo, su nombre.
  if (b - a < 0.9 * DIA) { const u = b - a > 2 * HORA ? 5 : 1, h = (q: number) => reloj((Math.round((q * 60) / u) * u) / 60), y = local(fin, zona), F = y.h < 1e-6 && y.dia > A.dia ? { dia: y.dia - 1, h: 24 } : y; return A.dia === F.dia ? `${diceDia(A.dia, hoy)}, ${h(A.h)} – ${h(F.h)}` : `${corta(A.dia, otro)}, ${h(A.h)} – ${F.dia === hoy ? 'hoy' : corta(F.dia, false)}, ${h(F.h)}` }
  if (A.dia === Z.dia) return diceDia(A.dia, hoy)
  // Un día a medias entre dos: con la hora en punto, que al correrlo se vea moverse.
  if (b - a < 1.6 * DIA && Math.abs(A.h - Math.round(A.h / 24) * 24) > 0.02) { const h = (q: number) => reloj(Math.round(q) % 24).replace(':00', ''), y = local(fin, zona); const q = partes(y.dia); return `${!otro && y.dia !== hoy && q.mes === partes(A.dia).mes ? partes(A.dia).n : corta(A.dia, otro)}, ${h(A.h)} – ${y.dia === hoy ? 'hoy' : corta(y.dia, false)}, ${h(y.h)}` }
  const p = partes(A.dia), q = partes(Z.dia), anio = q.anio !== partes(hoy).anio ? ` ${q.anio}` : ''
  return `${p.anio !== q.anio ? corta(A.dia) : p.mes === q.mes && Z.dia !== hoy ? p.n : corta(A.dia, false)} – ${Z.dia === hoy ? 'hoy' : `${q.n} ${MES[q.mes]}${anio}`}`
}
