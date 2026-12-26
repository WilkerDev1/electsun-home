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
/** Varias potencias que se leen juntas llevan la misma unidad: 4.6, 0.7 y 0 kW, no «690 W» al lado de «4.6 kW». */
export function potencias(w: readonly (number | null | undefined)[]): Cifra[] {
  const u = w.some((x) => vale(x) && Math.abs(x) >= 950) ? 'kW' : 'W'
  return w.map((x) => potencia(x, u))
}
/** Energía (acumulado). */
export function energia(kwh: number | null | undefined): Cifra {
  if (!vale(kwh)) return NADA
  if (Math.abs(kwh) < 0.05) return { valor: '0', unidad: 'kWh' }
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

/** «12:40 pm» de un instante, en la zona del sistema. */
export const horaEn = (iso: string, zona: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: zona, hour: 'numeric', minute: '2-digit' }).toLowerCase().replace(/\s/g, ' ')

/** Lo que hace cada parte, dicho como se habla. `antes` es para una lectura vieja. */
type Hacer = { ahora: string; antes: string }
const di = (ahora: string, antes: string): Hacer => ({ ahora, antes })
export function haciendo(que: 'paneles' | 'casa' | 'calle', w: number | null, deNoche = false): Hacer {
  if (w === null) return di('sin lectura', 'sin lectura')
  const mas = w >= RUIDO_W, menos = w <= -RUIDO_W
  if (que === 'paneles') return mas ? di('dando luz', 'daban luz') : deNoche ? di('de noche', 'de noche') : di('en espera', 'en espera')
  if (que === 'casa') return mas ? di('gastando', 'gastaba') : di('sin gasto', 'sin gasto')
  return mas ? di('comprando', 'comprabas') : menos ? di('mandando', 'mandabas') : di('sin uso', 'sin uso')
}
export const BATERIA: Record<Api.Situacion['bateria'], Hacer> = {
  cargando: di('cargando', 'cargaba'), en_uso: di('dando luz', 'daba luz'), en_reposo: di('en reposo', 'en reposo'), sin_dato: di('sin lectura', 'sin lectura'), no_tiene: di('', ''),
}
/** «Te alcanza hasta las 3:10 am», como lo dice la frase. La cuenta es del servidor (`autonomiaMin`); `minuto` es la hora local de ahora. */
export function alcanza(min: number | null, minuto: number): string | null {
  if (!min) return null
  if (min > 720) return 'Te alcanza por muchas horas'
  const h = horaDe(Math.round((minuto + min) / 10) * 10)
  return `Te alcanza hasta ${h.startsWith('1:') ? 'la' : 'las'} ${h}`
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

/** Cómo se nombra el sitio según su edificio, con sus concordancias: «tu negocio», «del negocio», «conectado». */
export function sitio(escena: Api.Escena = 'casa') {
  const l = Api.LUGAR[escena], el = l.del.startsWith('el ')
  return { ...l, Suyo: mayuscula(l.suyo), mio: l.suyo.replace(/^tu /, 'mi '), deEl: el ? `del ${l.del.slice(3)}` : `de ${l.del}`, conectado: el ? 'conectado' : 'conectada' }
}

// ── Periodos ───────────────────────────────────────────────────────────────
const utc = (dia: string) => { const [a, m, d] = dia.split('-').map(Number) as [number, number, number]; return new Date(Date.UTC(a, m - 1, d)) }
const iso = (x: Date) => x.toISOString().slice(0, 10)
/** El lunes de la semana, el día 1 del mes o del año: la misma fecha para el mismo periodo. */
export function inicioPeriodo(p: Api.Periodo, dia: string): string {
  const x = utc(dia)
  if (p === 'semana') x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7))
  return p === 'mes' ? `${dia.slice(0, 7)}-01` : p === 'anio' ? `${dia.slice(0, 4)}-01-01` : iso(x)
}
/** El periodo de al lado: -1 el anterior, 1 el siguiente. */
export function moverPeriodo(p: Api.Periodo, dia: string, n: number): string {
  const x = utc(inicioPeriodo(p, dia))
  if (p === 'dia') x.setUTCDate(x.getUTCDate() + n)
  else if (p === 'semana') x.setUTCDate(x.getUTCDate() + n * 7)
  else if (p === 'mes') x.setUTCMonth(x.getUTCMonth() + n)
  else x.setUTCFullYear(x.getUTCFullYear() + n)
  return iso(x)
}
/** «Hoy», «Ayer», «lunes 14 de enero», «Esta semana», «12 al 18 de enero», «Este mes», «enero», «2025». */
export function nombrePeriodo(p: Api.Periodo, dia: string, hoy: string): string {
  const a = inicioPeriodo(p, dia), x = utc(a), mes = MESES[x.getUTCMonth()]!, otro = a.slice(0, 4) !== hoy.slice(0, 4) ? ` ${a.slice(0, 4)}` : ''
  if (a === inicioPeriodo(p, hoy)) return { dia: 'Hoy', semana: 'Esta semana', mes: 'Este mes', anio: 'Este año' }[p]
  if (p === 'dia') return a === moverPeriodo('dia', hoy, -1) ? 'Ayer' : mayuscula(fechaLarga(a, hoy))
  if (p === 'mes') return `${mayuscula(mes)}${otro}`
  if (p === 'anio') return a.slice(0, 4)
  const f = new Date(x.getTime() + 6 * 86_400_000), mf = MESES[f.getUTCMonth()]!
  return `${x.getUTCDate()}${mf === mes ? '' : ` ${mes.slice(0, 3)}`} al ${f.getUTCDate()} ${mf.slice(0, 3)}${otro}`
}
/** Diferencia en palabras. Nulo si falta un lado o si son casi iguales no se exagera: «igual». */
export function comparar(valor: number | null, antes: number | null): { sentido: 1 | 0 | -1; texto: string } | null {
  if (!vale(valor) || !vale(antes) || antes <= 0) return null
  const k = Math.round(((valor - antes) / antes) * 100)
  return Math.abs(k) < 3 ? { sentido: 0, texto: 'casi igual' } : { sentido: k > 0 ? 1 : -1, texto: `${Math.abs(k)}% ${k > 0 ? 'más' : 'menos'}` }
}

/** Contra qué se compara el periodo de `dia`: «que el jueves», «que en octubre», «que en 2025». */
export function contraElAnterior(p: Api.Periodo, dia: string): string {
  const a = moverPeriodo(p, dia, -1), x = utc(a)
  if (p === 'dia') return `que el ${DIAS[x.getUTCDay()]}`
  if (p === 'semana') return 'que la semana anterior'
  return p === 'mes' ? `que en ${MESES[x.getUTCMonth()]}` : `que en ${a.slice(0, 4)}`
}
/** Cuánto duró algo: «45 min», «1 h», «1 h 20 min». */
export function rato(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  return !h ? `${m} min` : m ? `${h} h ${m} min` : `${h} h`
}
