/** Dónde está el sol. De aquí salen el tema, el cielo, la luz de la casa y las gráficas. */
const G = Math.PI / 180
const DIA = 86_400_000

export interface Lugar { latitud: number; longitud: number; zonaHoraria: string }
export const SANTO_DOMINGO: Lugar = { latitud: 18.48, longitud: -69.93, zonaHoraria: 'America/Santo_Domingo' }

/** Altura y azimut en grados (Meeus, precisión reducida). Azimut desde el norte hacia el este. */
export function posicionSol(ms: number, { latitud, longitud }: Pick<Lugar, 'latitud' | 'longitud'>) {
  const d = ms / DIA + 2440587.5 - 2451545
  const M = (357.5291 + 0.98560028 * d) * G
  const L = (280.4665 + 0.98564736 * d + 1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * G
  const e = (23.4393 - 3.563e-7 * d) * G
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const H = (280.46061837 + 360.98564736629 * d + longitud) * G - ra
  const f = latitud * G
  const altura = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H))
  const azimut = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H))
  return { altura: altura / G, azimut: (azimut / G + 360) % 360 }
}

const formatos = new Map<string, Intl.DateTimeFormat>()
const partes = (ms: number, zona: string) => {
  let f = formatos.get(zona)
  if (!f) formatos.set(zona, f = new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }))
  return Object.fromEntries(f.formatToParts(ms).map((p) => [p.type, p.value])) as Record<string, string>
}
/** Día AAAA-MM-DD en la zona del sistema. */
export const diaLocal = (ms: number, zona: string) => { const p = partes(ms, zona); return `${p.year}-${p.month}-${p.day}` }
/** Minutos desde la medianoche local, con decimales. */
export const minutoLocal = (ms: number, zona: string) => { const p = partes(ms, zona); return +p.hour! * 60 + +p.minute! + +p.second! / 60 }
/** El instante en que empieza un día en esa zona. */
export function inicioDe(dia: string, zona: string): number {
  const utc = Date.parse(`${dia}T00:00:00Z`)
  const desfase = (ms: number) => { const p = partes(ms, zona); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - ms }
  return utc - desfase(utc - desfase(utc))
}

export interface Jornada {
  dia: string
  /** Instante de la medianoche local. */
  inicio: number
  /** Minutos locales. */
  sale: number
  pone: number
}

/** Salida y puesta (borde superior del disco, con refracción: -0,833°). */
export function jornadaDe(dia: string, lugar: Lugar): Jornada {
  const inicio = inicioDe(dia, lugar.zonaHoraria)
  const alt = (m: number) => posicionSol(inicio + m * 60_000, lugar).altura + 0.833
  // En los trópicos el sol siempre sale y se pone; más al norte se acota al día.
  let alto = 0
  for (let m = 0; m < 1440; m += 10) if (alt(m) > alt(alto)) alto = m
  const cruce = (a: number, b: number) => { for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (alt(m) > 0) b = m; else a = m } return (a + b) / 2 }
  return { dia, inicio, sale: cruce(Math.max(0, alto - 720), alto), pone: cruce(Math.min(1440, alto + 720), alto) }
}

export const alturaEn = (j: Jornada, minuto: number, lugar: Lugar) => posicionSol(j.inicio + minuto * 60_000, lugar).altura

/** Fracción del día para la luz de la casa: 0 al salir el sol, 1 al ponerse; fuera de ahí, de noche (de -0,5 a 1,5). */
export function fraccionDia(j: Jornada, minuto: number): number {
  const d = (minuto - j.sale) / (j.pone - j.sale)
  return d <= 1.5 ? Math.max(-0.5, d) : Math.max(-0.5, (minuto - 1440 - j.sale) / (j.pone - j.sale))
}

/** Edad de la luna, de 0 (nueva) a 1, con 0,5 en la llena. */
export const faseLuna = (ms: number) => { const f = ((ms / DIA + 2440587.5 - 2451550.09765) / 29.530588853) % 1; return f < 0 ? f + 1 : f }
