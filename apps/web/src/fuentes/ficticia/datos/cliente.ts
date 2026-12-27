import { azar, balance, ETA, horaDe, N, num, suma, type Dia } from './modelo.ts'
import { calleDe, climaDe, cortesCalle, diaPasado, HOY, lecturas, mesesDe, nubesDia, type Cielo, type Estado, type Sistema } from './sistemas.ts'

/**
 * Lo que enseñan las pantallas del cliente, calculado aparte. Nada de aquí toca la pantalla ni el reloj: recibe el sistema, el día de hoy y la hora.
 * En la app, cada función se cambia por lo que ya da la API (`/historia`, `/ahorro`, `/calle`, `/clima`, `/pronostico`).
 */
export type Bal = ReturnType<typeof balance>
const CAMPOS = ['sol', 'solCasa', 'solBateria', 'solCalle', 'bateriaCasa', 'bateriaSale', 'calleCasa', 'perdida'] as const
export function sumaBal(L: Bal[]): Bal {
  const r = Object.fromEntries(CAMPOS.map((c) => [c, L.reduce((a, b) => a + b[c], 0)])) as Record<(typeof CAMPOS)[number], number>, casa = r.solCasa + r.bateriaCasa + r.calleCasa, util = r.solCasa + r.solBateria + r.solCalle
  return { ...r, casa, comprada: r.calleCasa, solABateria: r.solBateria, calleABateria: 0, independencia: casa ? 1 - r.calleCasa / casa : null, autoconsumo: util ? 1 - r.solCalle / util : null }
}

// ── Fechas ──
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'], SEM = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const F = (k: number) => new Date(Date.UTC(2027, 0, HOY - k)), may = (t: string) => t[0]!.toUpperCase() + t.slice(1)
export const diaLargo = (k: number) => (k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : `${may(SEM[F(k).getUTCDay()]!)} ${F(k).getUTCDate()} de ${MES[F(k).getUTCMonth()]}`)
export const diaCorto = (k: number) => `${F(k).getUTCDate()} ${MES[F(k).getUTCMonth()]!.slice(0, 3)}`
/** Días que hace del primero de cada mes. 0 es este mes. */
const primero = (m: number) => Math.round((Date.UTC(2027, 0, HOY) - Date.UTC(2027, -m, 1)) / 864e5)

// ── Energía ──
export type Periodo = 'dia' | 'semana' | 'mes' | 'anio'
export interface TramoE { id: string; /** Días que hace, si es un día; meses, si es un mes. */ k: number; t: string; largo: string; b: Bal; esperado: number }
export interface DatosEnergia {
  periodo: Periodo; paso: number; titulo: string; hayAntes: boolean; tramos: TramoE[]; total: Bal; esperado: number
  /** El mismo periodo, justo antes, hasta la misma altura. */
  antes: { nombre: string; sol: number; casa: number } | null
  /** Solo en un día: sus curvas y hasta qué hora hay medida. */
  dia: Dia | null
  /** Pico de producción del periodo y lo que gasta la casa cuando todos duermen. */
  pico: { kw: number; h: number; cuando: string } | null; dormida: number | null
}
const espDe = (s: Sistema, k: number) => { const d = diaPasado(s, k); return s.tipo === 'aislado' ? suma(d.pv) / (0.93 + 0.1 * azar(k)) : suma(d.esperado) }
const tramoDe = (s: Sistema, k: number, hoy: Dia, ahora: number, t: string): TramoE => (k === 0 ? { id: 'k0', k, t, largo: 'Hoy', b: balance(hoy, Math.round(ahora * 6)), esperado: suma(hoy.esperado.slice(0, Math.round(ahora * 6))) } : { id: `k${k}`, k, t, largo: diaLargo(k), b: balance(diaPasado(s, k)), esperado: espDe(s, k) })
/** `paso`: cuántos periodos hacia atrás. `edad`: días desde que se encendió, para no pasar de ahí. */
export function energiaDe(s: Sistema, hoy: Dia, ahora: number, periodo: Periodo, paso: number, edad: number): DatosEnergia {
  const dias = (a: number, b: number, t: (k: number) => string) => Array.from({ length: a - b + 1 }, (_, i) => tramoDe(s, a - i, hoy, ahora, t(a - i))), tope = Math.min(edad, 344), num2 = (k: number) => String(F(k).getUTCDate())
  let tramos: TramoE[], titulo: string, A: TramoE[] = [], nombre = '', hay = false
  if (periodo === 'dia') { tramos = [tramoDe(s, paso, hoy, ahora, '')]; titulo = diaLargo(paso); hay = paso < tope; if (hay) { const i = paso ? N : Math.round(ahora * 6); A = [{ ...tramos[0]!, b: balance(diaPasado(s, paso + 1), i) }]; nombre = paso ? 'el día antes' : 'ayer a esta hora' } }
  else if (periodo === 'semana') { const b = paso * 7, a = Math.min(tope, b + 6); tramos = dias(a, b, (k) => SEM[F(k).getUTCDay()]!.slice(0, 3)); titulo = paso ? `${diaCorto(a)} a ${diaCorto(b)}` : 'Últimos 7 días'; hay = b + 7 <= tope; if (b + 13 <= tope) { A = dias(b + 13, b + 7, () => ''); nombre = 'la semana antes' } }
  else if (periodo === 'mes') { const a = Math.min(tope, primero(paso)), b = paso ? primero(paso - 1) + 1 : 0; tramos = dias(a, b, num2); titulo = `${may(MES[(12 - paso) % 12]!)}${paso ? ' 2026' : ''}`; hay = primero(paso) < tope; const a2 = primero(paso + 1); if (a2 <= tope) { A = dias(a2, paso ? a + 1 : Math.max(a + 1, a2 - a + b), () => ''); nombre = paso ? MES[(11 - paso + 12) % 12]! : `el ${num2(0)} de ${MES[11]}` } }
  else { tramos = Array.from({ length: 12 }, (_, i) => 11 - i).filter((m) => (m ? primero(m - 1) + 1 : 0) <= tope).map((m) => { const a = Math.min(tope, primero(m)), D = dias(a, m ? primero(m - 1) + 1 : 0, () => ''); return { id: `m${m}`, k: m, t: MES[(12 - m) % 12]![0]!.toUpperCase(), largo: `${may(MES[(12 - m) % 12]!)}${m ? ' 2026' : ''}`, b: sumaBal(D.map((x) => x.b)), esperado: D.reduce((q, x) => q + x.esperado, 0) } }); titulo = 'Últimos 12 meses' }
  const total = sumaBal(tramos.map((x) => x.b)), cada = periodo === 'anio' ? [] : tramos, suyo = (k: number) => (k ? diaPasado(s, k) : hoy)
  let pico: DatosEnergia['pico'] = null; for (const x of cada) suyo(x.k).pv.forEach((v, i) => { if (v !== null && (x.k || i <= ahora * 6) && v > (pico?.kw ?? 0.2)) pico = { kw: v, h: horaDe(i), cuando: x.largo } })
  const N2 = cada.filter((x) => x.k || ahora > 5).flatMap((x) => suyo(x.k).casa.slice(6, 30)).filter((v): v is number => v !== null)
  return { periodo, paso, titulo, hayAntes: hay, tramos, total, esperado: tramos.reduce((a, x) => a + x.esperado, 0), antes: A.length ? { nombre, sol: A.reduce((a, x) => a + x.b.sol, 0), casa: A.reduce((a, x) => a + x.b.casa, 0) } : null, dia: periodo === 'dia' ? suyo(paso) : null, pico, dormida: N2.length ? N2.reduce((a, v) => a + v, 0) / N2.length : null }
}

/** El reloj de la casa: qué gasta a cada hora, de media, y quién se lo da. */
export interface HoraCasa { h: number; kw: number; sol: number; bateria: number; calle: number; planta: number; sin: number }
export function relojCasa(s: Sistema, dias = 14): HoraCasa[] {
  return Array.from({ length: 24 }, (_, h) => {
    const q = { sol: 0, bateria: 0, calle: 0 }; let n = 0
    for (let k = 1; k <= dias; k++) { const d = diaPasado(s, k); for (let i = h * 6; i < h * 6 + 6; i++) { const c = d.casa[i], b = Math.max(0, (d.bateria[i] ?? 0) * ETA), r = Math.max(0, d.calle[i] ?? 0); if (c === null || c === undefined) continue; q.bateria += b; q.calle += r; q.sol += Math.max(0, c - b - r); n++ } }
    const f = 1 / Math.max(1, n); return { h, sol: q.sol * f, bateria: q.bateria * f, calle: q.calle * f, planta: 0, sin: 0, kw: (q.sol + q.bateria + q.calle) * f }
  })
}

// ── La calle ──
export interface CorteC { k: number; desde: number; hasta: number; abierto?: boolean }
export interface DatosCalle {
  dias: number; cortes: CorteC[]; horas: number; /** Parte del tiempo con luz. */ conLuz: number; cubre: boolean
  /** Cuántos cortes tocaron cada hora del día. */
  porHora: number[]; peor: { desde: number; hasta: number } | null
  tension: { serie: number[]; ahora: number | null; min: number; max: number; bueno: [number, number] }; frecuencia: number | null
  /** kWh que dio y que recibió, día a día. */
  compra: { k: number; de: number; a: number }[]; comprado: number; entregado: number; tarifa: number
}
export function calleCliente(s: Sistema, hoy: Dia, ahora: number, estado: Estado, tarifa: number, dias = 30): DatosCalle {
  const cortes: CorteC[] = [...cortesCalle(s).filter((a) => HOY - a.dia < dias).map((a) => ({ k: HOY - a.dia, desde: a.desde, hasta: a.hasta })), ...(estado === 'sinluz' ? [{ k: 0, desde: ahora - 0.783, hasta: ahora, abierto: true }] : [])], horas = cortes.reduce((a, c) => a + c.hasta - c.desde, 0)
  const porHora = Array.from({ length: 24 }, (_, h) => cortes.filter((c) => c.desde < h + 1 && c.hasta > h).length)
  let peor: DatosCalle['peor'] = null, mas = 0; for (let h = 0; h < 22; h++) { const v = porHora[h]! + porHora[h + 1]! + porHora[h + 2]!; if (v > mas) { mas = v; peor = { desde: h, hasta: h + 3 } } }
  const sinLuz = estado === 'sinluz', r = calleDe(s, ahora, sinLuz, !!s.suelto && estado === 'normal'), i = Math.floor(ahora * 2), compra = Array.from({ length: dias }, (_, j) => { const k = dias - 1 - j, b = k ? balance(diaPasado(s, k)) : balance(hoy, Math.round(ahora * 6)); return { k, de: b.calleCasa, a: b.solCalle } })
  return { dias, cortes, horas, conLuz: 1 - horas / ((dias - 1) * 24 + ahora), cubre: s.planta.bateriaKwh > 0, porHora, peor: mas > 1 ? peor : null, tension: { serie: r.serie.slice(0, i + 1), ahora: estado === 'sindatos' ? null : r.tension, min: r.min, max: r.max, bueno: [216, 254] }, frecuencia: estado === 'sindatos' ? null : r.frecuencia, compra, comprado: compra.reduce((a, x) => a + x.de, 0), entregado: compra.reduce((a, x) => a + x.a, 0), tarifa }
}

// ── Clima ──
export interface DiaCielo { nombre: string; largo: string; cielo: Cielo; min: number; max: number; lluvia: number; kwh: number; margen: number; /** kW esperados cada hora y lo que suele gastar la casa. */ curva: number[] }
export interface DatosClima { ahora: ReturnType<typeof climaDe>; dias: DiaCielo[]; gasto: number[]; /** El mejor rato para lo que más gasta, por día: cuando sobra sol. */ rato: ({ desde: number; hasta: number; kw: number } | null)[]; /** Lo que se dijo y lo que fue, de los últimos siete días. */ acierto: { k: number; dicho: number; fue: number }[]; error: number }
export function climaCliente(s: Sistema, hoy: Dia, h: number): DatosClima {
  const c = climaDe(s, h), gasto = relojCasa(s).map((q) => q.kw), pleno = suma(hoy.esperado)
  const dias = c.dias.map((d, i): DiaCielo => { const f = i ? d.kwh / pleno : 1, bache = (q: number) => (i && (d.cielo === 'lluvia' || d.cielo === 'nublado') ? 1 - 0.34 * azar(i * 7 + q) : 1), curva = Array.from({ length: 24 }, (_, q) => (suma(hoy.esperado.slice(q * 6, q * 6 + 6)) * f * bache(q))), kwh = curva.reduce((a, x) => a + x, 0); return { ...d, largo: i ? may(SEM[F(-i).getUTCDay()]!) : 'Hoy', kwh, margen: (d.mas / d.kwh) * kwh, curva } })
  const rato = dias.map((d, i) => { let r: { desde: number; hasta: number; kw: number } | null = null; for (let q = i ? 6 : Math.ceil(h); q <= 16; q++) { const kw = [0, 1, 2].reduce((a, z) => a + (d.curva[q + z] ?? 0) - (gasto[q + z] ?? 0), 0) / 3; if (kw > (r?.kw ?? 0.6)) r = { desde: q, hasta: q + 3, kw } } return r })
  const acierto = Array.from({ length: 7 }, (_, i) => { const k = 7 - i, fue = suma(diaPasado(s, k).pv); return { k, dicho: fue * (1 + (azar(k * 3 + s.planta.semilla) - 0.5) * (0.1 + 0.24 * nubesDia(s, k))), fue } })
  return { ahora: c, dias, gasto, rato, acierto, error: acierto.reduce((a, x) => a + Math.abs(x.dicho - x.fue) / x.fue, 0) / 7 }
}

// ── Ahorro ──
export interface DatosAhorro {
  /** Los pone el cliente o la oficina; nulos si nadie los ha puesto. */
  tarifa: number | null; costo: number | null
  meses: { k: number; t: string; largo: string; propio: number; calle: number; ahorro: number | null }[]
  mes: { ahorro: number | null; sinPaneles: number | null; conPaneles: number | null; propio: number }
  acumulado: number | null; anual: number | null; desde: string; edad: number; /** Porción recuperada y cuándo se acaba de recuperar. */ parte: number | null; recupera: { k: number; fecha: string; ya: boolean } | null
  /** Lo ganado menos lo que costó, año por año desde el principio. `medido` hasta hoy. */
  camino: { a: number; v: number; medido: boolean }[]; co2: number
}
/** kg por kWh: el factor del SENI de 2024 que usa la API. */
export const CO2 = 0.6277
export function ahorroDe(s: Sistema, edad: number, tarifa: number | null, costo: number | null): DatosAhorro {
  const meses = Array.from({ length: 12 }, (_, i) => 11 - i).filter((m) => (m ? primero(m - 1) + 1 : 1) <= edad).map((m) => { const a = Math.min(edad, primero(m), 345), b = m ? primero(m - 1) + 1 : 1, q = sumaBal(Array.from({ length: Math.max(0, a - b + 1) }, (_, i) => balance(diaPasado(s, a - i)))), propio = q.solCasa + q.bateriaCasa; return { k: m, t: MES[(12 - m) % 12]![0]!.toUpperCase(), largo: `${may(MES[(12 - m) % 12]!)}${m ? ' 2026' : ''}`, propio, calle: q.calleCasa, ahorro: tarifa === null ? null : propio * tarifa } })
  const llenos = meses.slice(meses.length > 2 && meses[0]!.k * 30 > edad - 20 ? 1 : 0, -1), porMes = llenos.reduce((a, x) => a + x.propio, 0) / Math.max(1, llenos.length), totalKwh = s.ahorrado / s.tarifa, acumulado = tarifa === null ? null : totalKwh * tarifa, anual = tarifa === null ? null : porMes * 12 * tarifa, este = meses.at(-1)!
  const falta = acumulado === null || anual === null || costo === null ? null : (costo - acumulado) / anual, kFin = falta === null ? 0 : Math.round(-falta * 365), ff = F(kFin)
  const hoyA = edad / 365, fin = 25, camino = acumulado === null || anual === null ? [] : Array.from({ length: fin * 4 + 1 }, (_, i) => i / 4).map((a) => ({ a, v: (a <= hoyA ? (acumulado * a) / hoyA : acumulado + anual * (a - hoyA) * (1 - 0.0025 * (a - hoyA))) - (costo ?? 0), medido: a <= hoyA }))
  return { tarifa, costo, meses, mes: { ahorro: este.ahorro, sinPaneles: tarifa === null ? null : (este.propio + este.calle) * tarifa, conPaneles: tarifa === null ? null : este.calle * tarifa, propio: este.propio }, acumulado, anual, desde: diaCorto(edad) + ` ${F(edad).getUTCFullYear()}`, edad, parte: acumulado === null || costo === null || !costo ? null : acumulado / costo, recupera: falta === null ? null : { k: kFin, fecha: `${MES[ff.getUTCMonth()]} de ${ff.getUTCFullYear()}`, ya: falta <= 0 }, camino, co2: totalKwh * CO2 }
}
export const pesos = (v: number | null | undefined, dec = 0) => (v === null || v === undefined ? '—' : `RD$ ${num(v, dec)}`)
export { lecturas, mesesDe }
