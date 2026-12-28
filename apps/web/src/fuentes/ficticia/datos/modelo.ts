/** Planta ficticia: de aquí salen TODAS las cifras del prototipo, para que cuadren entre sí. Paso de 10 minutos. */
import { faseLuna } from '@electsun/sol'

export const PASO = 10
export const N = 144
export const horaDe = (i: number) => (i * PASO) / 60
export type Tipo = 'hibrido' | 'inyeccion' | 'aislado'
export type EscenaId = 'casa' | 'villa' | 'edificio' | 'comercio' | 'fabrica' | 'finca'

// ── Sol de Santo Domingo, martes 12 de enero de 2027 ──
const LAT = 18.47, MEDIODIA = 12.8
const rad = Math.PI / 180
export const declinacion = (dia: number) => -23.44 * Math.cos((2 * Math.PI * (dia + 10)) / 365)
export function sol(hora: number, dia = 12) {
  const dec = declinacion(dia) * rad, h = (hora - MEDIODIA) * 15 * rad
  const altura = Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(h)) / rad
  const media = Math.acos(-Math.tan(LAT * rad) * Math.tan(dec)) / rad / 15
  return { altura, sale: MEDIODIA - media, pone: MEDIODIA + media }
}
export const SALE = sol(12).sale, PONE = sol(12).pone
/** Cuándo salió y se puso el sol hace `k` días. */
export const salePone = (k = 0): [number, number] => { const s = sol(12, 12 - k); return [s.sale, s.pone] }
/** Cómo está la luna hoy a esa hora. */
export const luna = (h: number) => faseLuna(Date.UTC(2027, 0, 12, 4) + h * 3_600_000)
/** 0 al salir, 1 al ponerse; la noche se estira a los lados. Es la `d` de las escenas. */
export const fraccionDia = (h: number) => { const d = (h - SALE) / (PONE - SALE); return d <= 1.5 ? d : d - 24 / (PONE - SALE) }
/** W/m² sobre un techo inclinado 15° al sur, con cielo limpio. */
export const irradianciaLimpia = (hora: number, dia = 12) => { const a = sol(hora, dia).altura; return a <= 0 ? 0 : 1130 * Math.pow(Math.sin(Math.min(90, a + 9) * rad), 1.28) * Math.min(1, a / 7) }

export const azar = (s: number) => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
export const ruido = (x: number, s = 0) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return azar(i + s * 57) * (1 - k) + azar(i + 1 + s * 57) * k }

export interface Planta { kwp: number; inversorKw: number; bateriaKwh: number; tipo: Tipo; consumo: number; semilla: number; negocio?: boolean; nubes?: number; /** Lo que la batería guarda en un apagón, en %. Sale del ajuste del inversor o de quien instaló. Sin dato no se supone. */ reserva?: number; /** La batería solo entra cuando se va la luz. */ respaldo?: boolean }
export interface Dia { pv: (number | null)[]; casa: (number | null)[]; bateria: (number | null)[]; calle: (number | null)[]; soc: (number | null)[]; esperado: number[]; margen: number[]; sinLuz: boolean[]; /** Con luz en la calle y el inversor suelto de ella. Falta si no pasó. */ suelto?: boolean[] }
export interface Apagon { dia: number; desde: number; hasta: number; /** Hay luz, pero el inversor se soltó de ella: ni compra ni entrega. No es un corte. */ suelto?: boolean }

const consumoDe = (p: Planta, h: number, dia: number) => {
  const g = (c: number, a: number, k: number) => k * Math.exp(-((h - c) ** 2) / (2 * a * a))
  const base = p.negocio ? 0.45 + (h > 7 && h < 20 ? 1.1 : 0) + g(12, 3, 0.5) : 0.42 + g(7.2, 0.8, 0.9) + g(13, 1.6, 0.75) + g(20.2, 1.9, 1.75) + g(23.2, 1.2, 0.7)
  const golpe = ruido(h * 3.1, p.semilla + dia * 3) > 0.8 ? 0.55 : 0
  return p.consumo * (base * (0.84 + 0.32 * ruido(h * 2, p.semilla + dia)) + golpe * 0.5)
}
/**
 * Rendimiento del inversor al pasar de continua a alterna. Paneles y batería se miden en continua; casa y calle, en alterna.
 * Siempre: casa = ETA × (paneles + batería) + calle. Lo que falta es calor y sale en el inversor, nunca en la casa ni en la calle.
 */
export const ETA = 0.975
/** Cuánto deja pasar el cielo, 0 a 1. */
export const claridad = (p: Planta, h: number, dia: number) => {
  const n = p.nubes ?? 0.25, suave = ruido(h * 0.9, p.semilla + dia * 7), corto = ruido(h * 4.5, p.semilla + dia * 11)
  return Math.max(0.12, 1 - n * 0.55 * suave - (corto > 0.78 - n * 0.25 ? n * 1.1 * (corto - 0.5) : 0))
}

/** `previsto`: hora desde la que ya no hay medida y el día sigue con lo esperado, con su batería y su calle. */
export function dia(p: Planta, d = 12, o: { apagones?: Apagon[]; sinSeries?: number; socInicial?: number; previsto?: number } = {}): Dia {
  const r: Dia = { pv: [], casa: [], bateria: [], calle: [], soc: [], esperado: [], margen: [], sinLuz: [] }
  let soc = p.respaldo ? 1 : o.socInicial ?? 0.42
  const dt = PASO / 60, tope = p.inversorKw * 0.55
  for (let i = 0; i < N; i++) {
    const h = horaDe(i), g = irradianciaLimpia(h, d) / 1000
    const limpio = Math.min(p.inversorKw, p.kwp * g * 0.84)
    const esperado = limpio * (1 - 0.3 * (p.nubes ?? 0.25))
    let pv = (h > (o.previsto ?? 99) ? esperado : limpio * claridad(p, h, d)) * (1 - (o.sinSeries ?? 0)), casa = consumoDe(p, h, d)
    const corte = p.tipo === 'aislado' ? undefined : (o.apagones ?? []).find((a) => a.dia === d && h >= a.desde && h < a.hasta), sinLuz = !!corte && !corte.suelto
    const hayRed = p.tipo !== 'aislado' && !corte
    if (corte?.suelto) (r.suelto ??= Array<boolean>(N).fill(false))[i] = true
    let bat = 0, calle = 0
    if (p.bateriaKwh) {
      const sobra = pv - casa / ETA
      if (sobra > 0) { bat = -Math.min(sobra, tope, ((1 - soc) * p.bateriaKwh) / dt) } else { const piso = hayRed ? (p.respaldo ? 1 : 0.2) : (p.reserva ?? 8) / 100; bat = Math.min(-sobra, hayRed ? tope : p.inversorKw, Math.max(0, ((soc - piso) * p.bateriaKwh) / dt)) }
      soc -= (bat * dt * (bat < 0 ? 0.97 : 1.03)) / p.bateriaKwh
    }
    // Sin calle, lo que sobra no se saca del techo; y si no alcanza, la casa recibe lo que hay.
    const sale = ETA * (pv + bat)
    if (hayRed) calle = casa - sale; else if (sale > casa) pv = casa / ETA - bat; else casa = sale
    if (sinLuz && !p.bateriaKwh) { r.pv.push(0); r.casa.push(0); r.bateria.push(0); r.calle.push(0) } else { r.pv.push(pv); r.casa.push(casa); r.bateria.push(bat); r.calle.push(calle) }
    r.soc.push(p.bateriaKwh ? Math.round(soc * 1000) / 10 : null)
    r.esperado.push(esperado); r.margen.push(esperado * (0.08 + 0.1 * (p.nubes ?? 0.25) + 0.05 * Math.abs(h - 12) / 6)); r.sinLuz.push(sinLuz)
  }
  return r
}

/** El total solo si no falta ningún paso. */
export const sumaEntera = (v: (number | null)[]): number | null => (v.every((x) => x !== null) ? suma(v) : null)
export const suma = (v: (number | null)[], hasta = N, f = (x: number) => x) => { let s = 0; for (let i = 0; i < Math.min(hasta, v.length); i++) s += f(v[i] ?? 0); return (s * PASO) / 60 }
export const pos = (x: number) => Math.max(0, x), neg = (x: number) => Math.max(0, -x)
export const en = (v: (number | null)[], h: number): number | null => {
  const x = Math.min(N - 1, Math.max(0, (h * 60) / PASO)), i = Math.floor(x), a = v[i] ?? null, b = v[Math.min(N - 1, i + 1)] ?? null
  return a === null || b === null ? null : a + (b - a) * (x - i)
}

/** De dónde salió y adónde fue la energía hasta `hasta`, en kWh. Lo que entra (sol, batería, calle) es igual a lo que sale (casa, batería, calle y la pérdida del inversor). */
export function balance(d: Dia, hasta = N) {
  const f = { sol: 0, solCasa: 0, solBateria: 0, solCalle: 0, bateriaCasa: 0, bateriaSale: 0, calleCasa: 0, perdida: 0 }
  for (let i = 0; i < Math.min(hasta, N); i++) {
    const pv = d.pv[i] ?? 0, bat = d.bateria[i] ?? 0, calle = d.calle[i] ?? 0, directo = pv - neg(bat)
    f.sol += pv; f.solBateria += neg(bat); f.solCalle += neg(calle); f.solCasa += directo * ETA - neg(calle); f.bateriaSale += pos(bat); f.bateriaCasa += pos(bat) * ETA; f.calleCasa += pos(calle); f.perdida += (directo + pos(bat)) * (1 - ETA)
  }
  const k = PASO / 60; for (const c of Object.keys(f) as (keyof typeof f)[]) f[c] *= k
  const casa = f.solCasa + f.bateriaCasa + f.calleCasa, util = f.solCasa + f.solBateria + f.solCalle
  return { ...f, casa, comprada: f.calleCasa, solABateria: f.solBateria, calleABateria: 0, independencia: casa ? 1 - f.calleCasa / casa : null, autoconsumo: util ? 1 - f.solCalle / util : null }
}

// ── Formato dominicano ──
/** Uno por cantidad de decimales: hacerlo cuesta más que usarlo, y al llevar la hora se escriben cientos de cifras. */
const FORMATOS: Intl.NumberFormat[] = [], formato = (dec: number) => (FORMATOS[dec] ??= new Intl.NumberFormat('es-DO', { minimumFractionDigits: dec, maximumFractionDigits: dec }))
export const num = (x: number | null | undefined, dec = 1) => (x === null || x === undefined || Number.isNaN(x) ? '—' : formato(dec).format(Object.is(+x.toFixed(dec), -0) ? 0 : +x.toFixed(dec)).replace('-', '−'))
/** Lo de la red que no llega a la décima no es un cero: hay inversores que escriben 0 por debajo de 100 W. */
export const roza = (v: number | null | undefined): v is number => typeof v === 'number' && +Math.abs(v).toFixed(1) === 0
/** Una cifra de una curva, con lo de la red que roza el cero. Sin luz sí es cero. */
export const numDe = (id: string, v: number | null | undefined, dec = 1, sinLuz = false) => (id === 'calle' && !sinLuz && roza(v) ? `<${num(0.1)}` : num(v, dec))
export const reloj = (h: number, min = true) => { const m = Math.round((((h % 24) + 24) % 24) * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return `${H % 12 || 12}${min || M ? ':' + String(M).padStart(2, '0') : ''}\u00a0${H < 12 ? 'am' : 'pm'}` }
export const duracion = (h: number) => { const m = Math.round(h * 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` }

/** Aquí no hay sistemas con varios inversores. */
export const vanEn = (_d: unknown, _h: number): null => null
