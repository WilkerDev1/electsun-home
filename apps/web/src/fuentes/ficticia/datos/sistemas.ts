import { azar, balance, dia, duracion, en, reloj, ETA, horaDe, irradianciaLimpia, N, ruido, sol, suma, type Apagon, type Dia, type EscenaId, type Planta, type Tipo } from './modelo.ts'
import { alrededor, TARDE, type Tramo } from './dicho.ts'
import { CASO } from './casos.ts'
import { DESDE_MUDO, repartoDe, type Especial } from './plantas.ts'

export type Estado = 'normal' | 'sinluz' | 'falla' | 'sindatos'
/** `cat`: su ficha del catálogo; de ahí sale la foto. */
export interface Equipo { id: 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'link'; cat?: string; nombre: string; marca: string; modelo: string; cantidad: number; modelos?: { modelo: string; marca: string; n: number }[]; garantia: number; de: number }
export interface Sistema {
  id: string; nombre: string; sector: string; escena: EscenaId; tipo: Tipo; planta: Planta; tarifa: number; costo: number; ahorrado: number
  salud: { total: number; partes: { id: string; nombre: string; valor: number }[] }; ciclos: number; soh: number
  equipos: Equipo[]; apagones: Apagon[]; visita: { dia: number; mes: string; semana: string; /** Solo si se le dijo algo además del día. */ dicho?: Tramo; tecnico: string }; contrato: { nombre: string; vence: string; queda: number }
  /** Hora a la que empezó a leerse hoy, si es recién instalado. */
  desde?: number
  /** Con el estado «falla»: lo que está parado es el inversor, no un string. */
  averia?: 'inversor'; sinLink?: boolean
  /** Hay luz en la calle, pero el inversor se soltó de ella hace estas horas. */
  suelto?: number
  /** Para qué se usa la batería, según lo que hace el inversor. Sin saberlo, falta. */
  usoBateria?: 'respaldo' | 'diario'
  /** Una planta armada a mano, inversor por inversor. */
  especial?: Especial
  /** Cuántos paneles van en cada string, si alguien lo anotó. */
  reparto?: number[]
  /** Grados de más en la batería, por mala ventilación. */
  calor?: number
  /** Porción que le falta al techo en los últimos tres días, por suciedad. */
  flojo?: number
}
export const HOY = 12
export const equipos = (n: number, panel: string, inv: [string, string, string?, number?], bat: [string, string, number, string?] | null): Equipo[] => [
  { id: 'paneles', cat: 'eq-mod-cs-590', nombre: 'Paneles', marca: 'Canadian Solar', modelo: panel, cantidad: n, garantia: 23.9, de: 25 },
  { id: 'inversor', cat: inv[2], nombre: 'Inversor', marca: inv[0], modelo: inv[1], cantidad: inv[3] ?? 1, garantia: 8.9, de: 10 },
  ...(bat ? [{ id: 'bateria' as const, cat: bat[3], nombre: 'Batería', marca: bat[0], modelo: bat[1], cantidad: bat[2], garantia: 8.9, de: 10 }] : []),
  { id: 'medidor', nombre: 'Medidor', marca: 'Bidireccional', modelo: 'Fase dividida 240 V', cantidad: 1, garantia: 0.9, de: 2 },
  { id: 'link', nombre: 'Electsun Link', marca: 'Electsun', modelo: 'RS485 y wifi', cantidad: 1, garantia: 1.9, de: 3 },
]
export const SISTEMAS: Sistema[] = [
  {
    id: 'villa', averia: CASO === 'inversor' ? 'inversor' : undefined, suelto: CASO === 'suelto' ? 0.185 : undefined, nombre: 'Villa Naco', sector: 'Naco', escena: 'villa', tipo: 'hibrido', tarifa: 11.5, costo: 792_000, ahorrado: 146_300, ciclos: 214, soh: 98,
    planta: { kwp: 11.8, inversorKw: 12, bateriaKwh: 28.6, reserva: 10, tipo: 'hibrido', consumo: 1.3, semilla: 4, nubes: 0.24 },
    salud: { total: 94, partes: [{ id: 'produccion', nombre: 'Producción', valor: 96 }, { id: 'equipos', nombre: 'Equipos', valor: 100 }, { id: 'bateria', nombre: 'Batería', valor: 98 }, { id: 'mantenimiento', nombre: 'Mantenimiento', valor: 78 }] },
    equipos: equipos(20, 'CS6.1-72TB-590', ['LuxpowerTek', 'LXP-LB-US 12K', 'eq-inv-luxpowertek-lxp-lb-us-12k'], ['HinaESS', 'PowerGem Plus 14.3', 2, 'eq-bat-hinaess-powergem-plus-14-3-kwh']),
    apagones: [{ dia: 6, desde: 14.2, hasta: 15.9 }, { dia: 8, desde: 9.3, hasta: 9.8 }, { dia: 9, desde: 20.1, hasta: 22.4 }, { dia: 11, desde: 6.4, hasta: 7.2 }],
    visita: { dia: 28, mes: 'ene', semana: 'jueves', tecnico: 'Rafael Peña' }, contrato: { nombre: 'Plan Cuidado', vence: '10 feb', queda: 29 },
  },
  {
    id: 'colmado', nombre: 'Colmado La Fe', sector: 'Villa Mella', escena: 'comercio', tipo: 'hibrido', tarifa: 13.2, costo: 1_164_000, ahorrado: 344_500, ciclos: 402, soh: 95,
    planta: { kwp: 17.7, inversorKw: 16, bateriaKwh: 32, tipo: 'hibrido', consumo: 2.3, semilla: 9, nubes: 0.34, negocio: true },
    salud: { total: 88, partes: [{ id: 'produccion', nombre: 'Producción', valor: 86 }, { id: 'equipos', nombre: 'Equipos', valor: 92 }, { id: 'bateria', nombre: 'Batería', valor: 95 }, { id: 'mantenimiento', nombre: 'Mantenimiento', valor: 82 }] },
    equipos: equipos(30, 'CS6.1-72TB-590', ['LuxpowerTek', 'GEN-LB-US 16K', 'eq-inv-luxpowertek-gen-lb-us-16k'], ['HinaESS', '16K', 2, 'eq-bat-hinaess-16k']),
    apagones: [{ dia: 6, desde: 10.2, hasta: 12.4 }, { dia: 7, desde: 18.5, hasta: 20 }, { dia: 9, desde: 13, hasta: 16.2 }, { dia: 10, desde: 19.6, hasta: 21 }, { dia: 11, desde: 8.1, hasta: 8.8 }],
    visita: { dia: 19, mes: 'ene', semana: 'martes', dicho: TARDE, tecnico: 'Rafael Peña' }, contrato: { nombre: 'Plan Negocio', vence: '3 ago', queda: 203 },
  },
  {
    id: 'finca', nombre: 'Finca Jamao', sector: 'Jamao al Norte', escena: 'finca', tipo: 'aislado', tarifa: 16, costo: 545_000, ahorrado: 134_100, ciclos: 611, soh: 93,
    planta: { kwp: 7.1, inversorKw: 6, bateriaKwh: 28.6, reserva: 15, tipo: 'aislado', consumo: 0.82, semilla: 15, nubes: 0.42 },
    salud: { total: 91, partes: [{ id: 'produccion', nombre: 'Producción', valor: 90 }, { id: 'equipos', nombre: 'Equipos', valor: 100 }, { id: 'bateria', nombre: 'Batería', valor: 93 }, { id: 'mantenimiento', nombre: 'Mantenimiento', valor: 80 }] },
    equipos: equipos(12, 'CS6.1-72TB-590', ['LuxpowerTek', 'SNA-US-6K', 'eq-inv-luxpower-sna-us-6k'], ['HinaESS', 'PowerGem Plus 14.3', 2, 'eq-bat-hinaess-powergem-plus-14-3-kwh']).filter((e) => e.id !== 'medidor'),
    apagones: [], visita: { dia: 14, mes: 'ene', semana: 'jueves', dicho: alrededor(14), tecnico: 'Daniela Cruz' }, contrato: { nombre: 'Plan Cuidado', vence: '22 sep', queda: 253 },
  },
]
if (CASO === 'sinbateria') { const v = SISTEMAS[0]!; v.tipo = 'inyeccion'; v.ahorrado = 62_400; v.planta = { ...v.planta, tipo: 'inyeccion', bateriaKwh: 0 }; v.equipos = v.equipos.filter((e) => e.id !== 'bateria') }
// Una casa encendida ayer no tiene cortes de la semana pasada.
if (CASO === 'respaldo') { const v = SISTEMAS[0]!; v.usoBateria = 'respaldo'; v.planta = { ...v.planta, respaldo: true }; v.ciclos = 31 }
if (CASO === 'nuevo') for (const s of SISTEMAS) { s.ciclos = 1; s.soh = 100; s.salud = { total: 100, partes: s.salud.partes.map((p) => ({ ...p, valor: 100 })) } }
if (CASO === 'nuevo') for (const s of SISTEMAS) s.apagones = s.apagones.filter((a) => a.dia >= HOY - 1)

export interface Momento { hora: number; pv: number | null; casa: number | null; bateria: number | null; calle: number | null; soc: number | null; estimado: boolean; sinLuz: boolean; /** Hay luz y el inversor está suelto de ella. */ suelto?: boolean }
const memoria = new Map<string, Dia>()
/** Desde cuándo está suelto de la calle, como tramo del día. */
export const sueltoHoy = (s: Sistema, ahora: number): Apagon[] => (s.suelto ? [{ dia: HOY, desde: ahora - s.suelto, hasta: 24, suelto: true }] : [])
/** El día de hoy según el estado que se enseña: el apagón empieza 47 min antes de `ahora`; la falla es un string caído desde las 9:40. */
export function hoyDe(s: Sistema, estado: Estado, ahora: number): Dia {
  const k = `${s.id}|${estado}|${ahora.toFixed(2)}`, previsto = ahora + 0.09
  let d = memoria.get(k)
  if (!d) {
    d = dia(s.planta, HOY, { previsto, socInicial: s.tipo === 'aislado' ? 0.55 : 0.36, apagones: estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 0.783, hasta: 24 }] : sueltoHoy(s, ahora) })
    if (estado === 'falla') {
      const sano = d, malo = dia(s.planta, HOY, { previsto, socInicial: 0.36, sinSeries: s.averia ? 1 : 1 / stringsDe(s).length })
      const c = Math.round(9.67 * 6), mezcla = (a: (number | null)[], b: (number | null)[]) => a.map((x, i) => (i < c ? x : b[i]!))
      d = { ...sano, pv: mezcla(sano.pv, malo.pv), casa: mezcla(sano.casa, malo.casa), bateria: mezcla(sano.bateria, malo.bateria), calle: mezcla(sano.calle, malo.calle), soc: mezcla(sano.soc, malo.soc), esperado: sano.esperado.map((x, i) => (i >= ahora * 6 - 1 ? x * (s.averia ? 0 : 1 - 1 / stringsDe(s).length) : x)), margen: sano.margen.map((x, i) => (i >= ahora * 6 - 1 ? x * (s.averia ? 0 : 1 - 1 / stringsDe(s).length) : x)) }
    }
    if (memoria.size > 60) memoria.clear()
    memoria.set(k, d)
  }
  return d
}
export const CORTE_DATOS = 0.95
export function momentoDe(d: Dia, h: number, ahora: number, estado: Estado): Momento {
  const ultima = estado === 'sindatos' ? ahora - CORTE_DATOS : ahora
  if (estado === 'sindatos' && h > ultima) return { hora: h, pv: null, casa: null, bateria: null, calle: null, soc: null, estimado: false, sinLuz: false }
  const futuro = h > ahora + 0.09
  return { hora: h, pv: en(d.pv, h), casa: en(d.casa, h), bateria: en(d.bateria, h), calle: en(d.calle, h), soc: en(d.soc, h), estimado: futuro, sinLuz: !!d.sinLuz[Math.min(N - 1, Math.round(h * 6))], suelto: !!d.suelto?.[Math.min(N - 1, Math.round(h * 6))] }
}

/** Cuánto dura la batería al consumo de los próximos ratos, y cuándo se llena. */
export function autonomia(s: Sistema, d: Dia, h: number) {
  const soc = en(d.soc, h); if (soc === null) return null
  let e = ((soc - (s.planta.reserva ?? 8)) / 100) * s.planta.bateriaKwh, t = 0
  while (e > 0 && t < 48) { const c = en(d.casa, (h + t) % 24) ?? 0.5; e -= c / ETA / 6; t += 1 / 6 }
  return t
}
export const llena = (d: Dia, h: number) => { for (let i = Math.round(h * 6); i < N; i++) if ((d.soc[i] ?? 0) >= 99) return horaDe(i); return null }

// ── Historia: 30 días, 12 meses y mapa de calor ──
export const nubesDia = (s: Sistema, k: number) => Math.min(0.95, 0.12 + 0.75 * Math.pow(azar(s.planta.semilla * 13 + k * 3.7), 2.2))
const historia = new Map<string, { dias: { k: number; pv: number; esperado: number; casa: number; comprada: number; cargada: number; sacada: number; entregada: number; perdida: number }[]; calor: number[][] }>()
export function historiaDe(s: Sistema) {
  let r = historia.get(s.id)
  if (!r) {
    const dias = [], calor: number[][] = []
    for (let k = 30; k >= 1; k--) {
      const d = diaPasado(s, k), b = balance(d)
      dias.push({ k, pv: suma(d.pv), esperado: suma(dia({ ...s.planta, nubes: 0.3 }, HOY - k).esperado), casa: b.casa, comprada: b.calleCasa, cargada: b.solBateria, sacada: b.bateriaSale, perdida: b.perdida, entregada: b.solCalle })
      if (k <= 14) calor.push(Array.from({ length: 24 }, (_, h) => suma(d.pv.slice(h * 6, h * 6 + 6))))
    }
    historia.set(s.id, (r = { dias, calor }))
  }
  return r
}
/** Cortes de la calle antes de la última semana, que es la que viene escrita en cada sistema. Casi todos caen por la tarde y la noche. */
const antiguos = new Map<string, Apagon[]>()
export function cortesCalle(s: Sistema): Apagon[] {
  if (s.tipo === 'aislado') return []
  let L = antiguos.get(s.id)
  if (!L) { L = []; for (let k = 345; k > 6; k--) { const r = s.planta.semilla * 31 + k * 5.3; if (azar(r) > 0.36) continue; const desde = azar(r + 1) > 0.42 ? 17.5 + azar(r + 2) * 4.5 : 6 + azar(r + 2) * 10; L.push({ dia: HOY - k, desde: +desde.toFixed(2), hasta: +Math.min(23.7, desde + 0.35 + Math.pow(azar(r + 3), 2) * 4.2).toFixed(2) }) } L.push(...s.apagones); antiguos.set(s.id, L) }
  return L
}
const pasados = new Map<string, Dia>()
/** Un día de atrás, siempre el mismo: `k` son los días que hace. De aquí salen la historia, los meses y lo que se mira en cada pantalla. */
export function diaPasado(s: Sistema, k: number): Dia {
  const c = `${s.id}|${k}`; let d = pasados.get(c)
  if (!d) { d = dia({ ...s.planta, nubes: nubesDia(s, k) }, HOY - k, { socInicial: 0.4, apagones: cortesCalle(s).filter((a) => a.dia === HOY - k), sinSeries: k < 4 ? s.flojo : 0 }); if (pasados.size > 1400) pasados.clear(); pasados.set(c, d) }
  return d
}
/** El día de ayer, el mismo que cuenta la historia. */
export const ayerDe = (s: Sistema): Dia => diaPasado(s, 1)
const MESES = ['feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic', 'ene'], sumados = new Map<string, { mes: string; kwh: number; esperado: number; ahorro: number; casa: number; compra: number; venta: number }[]>()
/** Los doce últimos meses, sumando sus días. Enero va hasta ayer. */
export const mesesDe = (s: Sistema) => {
  const c = `${s.id}|${s.tarifa}`; let r = sumados.get(c)
  if (!r) {
    r = MESES.map((mes) => ({ mes, kwh: 0, esperado: 0, ahorro: 0, casa: 0, compra: 0, venta: 0 }))
    for (let k = 1; k <= 345; k++) { const f = new Date(Date.UTC(2027, 0, HOY - k)), i = 11 - ((2027 - f.getUTCFullYear()) * 12 - f.getUTCMonth()), d = diaPasado(s, k), b = balance(d), q = r[i]!; q.kwh += b.sol; q.casa += b.casa; q.compra += b.calleCasa; q.venta += b.solCalle; q.esperado += s.tipo === 'aislado' ? b.sol / (0.93 + 0.1 * azar(k)) : suma(d.esperado); q.ahorro += (b.casa - b.calleCasa) * s.tarifa }
    for (const q of r) q.ahorro = Math.round(q.ahorro); sumados.set(c, r)
  }
  return r
}

// ── Clima del sector (estimado, no medido) ──
export type Cielo = 'despejado' | 'parcial' | 'nublado' | 'lluvia' | 'tormenta' | 'noche'
export interface Hora { h: number; temp: number; /** Ya escrita. */ lluvia: string; cielo: Cielo }
export interface DiaClima { nombre: string; min: number; max: number; lluvia: number; cielo: Cielo; kwh: number; mas: number; menos: number }
export function climaDe(s: Sistema, h: number) {
  const n = s.planta.nubes ?? 0.25, hh = ((h % 24) + 24) % 24
  const temp = 25.6 + 4.1 * Math.cos(((hh - 14.2) / 24) * 2 * Math.PI) - n
  const altura = sol(hh).altura
  const irr = Math.round(irradianciaLimpia(hh) * (1 - 0.3 * n))
  const cieloA = (x: number): Cielo => { const y = ((x % 24) + 24) % 24, r = ruido(x * 0.4, s.planta.semilla); return r > 0.82 ? 'lluvia' : sol(y).altura < -1 ? 'noche' : r > 0.62 ? 'nublado' : r > 0.34 ? 'parcial' : 'despejado' }
  const horas: Hora[] = Array.from({ length: 24 }, (_, i) => { const x = Math.floor(h) + 1 + i, y = x % 24, c = cieloA(x); return { h: y, temp: 25.6 + 4.1 * Math.cos(((y - 14.2) / 24) * 2 * Math.PI) - n, lluvia: `${c === 'lluvia' ? 60 + Math.round(20 * azar(x)) : c === 'nublado' ? 30 : Math.round(12 * azar(x))}%`, cielo: c } })
  const cielos: Cielo[] = ['parcial', 'despejado', 'lluvia', 'nublado', 'despejado', 'despejado', 'parcial']
  const factor: Record<Cielo, number> = { despejado: 0.95, parcial: 0.82, nublado: 0.55, lluvia: 0.42, tormenta: 0.3, noche: 0 }
  const pleno = suma(dia({ ...s.planta, nubes: 0 }, HOY).pv)
  const dias: DiaClima[] = ['Hoy', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom', 'Lun'].map((nombre, i) => { const c = i ? cielos[(i + (s.planta.semilla % 2 ? 1 : 0)) % 7]! : ('parcial' as Cielo), kwh = i ? pleno * factor[c] : suma(dia(s.planta, HOY).esperado); return { nombre, cielo: c, min: 21 + Math.round(azar(i + 3) * 2), max: 28 + Math.round(azar(i + 9) * 3), lluvia: c === 'lluvia' ? 78 : c === 'nublado' ? 40 : c === 'parcial' ? 15 : 5, kwh, mas: kwh * (0.06 + 0.025 * i), menos: kwh * (0.06 + 0.025 * i) } })
  return { temp, sensacion: temp + 2.4, humedad: Math.round(78 - (temp - 22) * 2.4), viento: +(9 + 7 * ruido(hh / 3, 5)).toFixed(0), rumbo: 78, nubes: Math.round(n * 110 + 12 * ruido(hh, 3)), uv: Math.max(0, Math.round((9.4 * irr) / 900)), irradiancia: irr, cielo: altura < -1 ? ('noche' as Cielo) : n > 0.38 ? ('nublado' as Cielo) : ('parcial' as Cielo), horas, dias }
}
/** La calle hoy: tensión por minutos y sus extremos. */
export function calleDe(s: Sistema, h: number, sinLuz: boolean, suelto = false): { tension: number; min: number; max: number; frecuencia: number; serie: number[] } {
  if (suelto) { const r = calleDe(s, h, false), v = 259 + 2.6 * ruido(h * 9, 5); return { ...r, tension: v, max: Math.max(r.max, v), frecuencia: 60.02 + 0.05 * ruido(h * 7, 3) } }
  const v = Array.from({ length: 48 }, (_, i) => 236 + 9 * (ruido(i / 5, s.planta.semilla + 2) - 0.5) * 2 - (i > 36 ? 6 : 0))
  const q = Math.min(47, h * 2), i = Math.floor(q), hasta = v.slice(0, Math.max(2, i + 1))
  return { tension: sinLuz ? 0 : v[i]! + (v[Math.min(47, i + 1)]! - v[i]!) * (q - i), min: Math.min(...hasta), max: Math.max(...hasta), frecuencia: sinLuz ? 0 : 59.97 + 0.06 * ruido(h * 5, 8), serie: v }
}

/** Cuántos strings tiene el techo y cuántos paneles lleva cada uno: los que admite la entrada del inversor. */
export function stringsDe(s: Sistema) {
  if (s.reparto?.length) return s.reparto
  const n = s.equipos[0]!.cantidad, k = Math.max(2, Math.ceil(n / (s.tipo === 'inyeccion' && s.planta.kwp > 12 ? 18 : 11)))
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0))
}
/** De qué inversor es cada string. Nulo: nadie lo anotó. */
export const deInversor = (s: Sistema) => repartoDe(s.especial, stringsDe(s).length, s.equipos.find((e) => e.id === 'inversor')!.cantidad)
/** Cómo se llama cada string. En una planta, por su inversor y su puesto en él: «String 3.4». */
const llamados = new WeakMap<Sistema, string[]>()
export function nombresDe(s: Sistema): string[] {
  let L = llamados.get(s); if (L) return L
  const D = s.especial ? deInversor(s) : null, n = new Map<number, number>(); L = stringsDe(s).map((_, i) => { if (!D || s.especial!.strings.length < 2) return `String ${i + 1}`; const k = D[i]!, j = (n.get(k) ?? 0) + 1; n.set(k, j); return `String ${k + 1}.${j}` }); llamados.set(s, L); return L
}
/** Solo su número: «3.4». */
export const numeroDe = (s: Sistema, i: number) => nombresDe(s)[i]!.slice(7)
/** Los inversores que a esta hora ya no se leen. */
export const mudosDe = (s: Sistema, h: number): ReadonlySet<number> => new Set(h > DESDE_MUDO ? s.especial?.sinLeer ?? [] : [])
/** La parte del techo que se está leyendo: lo que falta no cuenta como cero, falta. */
export function parteLeida(s: Sistema, h: number, /** Contar lo que los flojos dejan de dar. */ conBajos = true): number { const E = s.especial; if (!E) return 1; const D = E.strings.flatMap((L, k) => L.map((n) => ({ n, k }))), M = mudosDe(s, h), todo = D.reduce((a, q) => a + q.n, 0); return D.reduce((a, q, i) => a + (M.has(q.k) ? 0 : q.n * (conBajos ? E.bajos?.[`s${i}`] ?? 1 : 1)), 0) / todo }
/** Aquí sí se sabe lo de cada uno a cualquier hora: no hay nada que pedir. */
export const pideCadaUno = (_s: Sistema, _h: number) => {}
export const totalesDe = (_s: Sistema, _h: number): (number | null)[] | null => null
export const sinHoraDe = (_s: Sistema, _h: number) => false
/** Desde cuándo calla uno. */
export const mudoDesde = (_s: Sistema, _k: number, ahora: number): { cuando: string; lapso: string } | null => ({ cuando: `Hoy, ${reloj(DESDE_MUDO)}`, lapso: `lleva ${duracion(Math.max(0.1, ahora - DESDE_MUDO))}` })
/** Cuántos inversores se están leyendo. Nulo si es uno solo o están todos: entonces no hay nada que decir. */
export const leidosDe = (s: Sistema, h: number): { n: number; de: number } | null => { const M = mudosDe(s, h).size, de = s.equipos.find((e) => e.id === 'inversor')!.cantidad; return M && de > 1 ? { n: de - M, de } : null }
/** El que se cae en el estado de falla, contando desde 0. */
export const caidoDe = (s: Sistema) => (stringsDe(s).length > 2 ? 2 : 1)
/** Límites del inversor, de su ficha. */
export const topeEntrada = (s: Sistema, _i: number): number | null => limitesDe(s).aMax
export const limitesDe = (s: Sistema): { vMax: number; mppt: [number, number]; aMax: number; porEntrada?: number[] } => (s.tipo === 'inyeccion' && s.planta.kwp > 12 ? { vMax: 1080, mppt: [200, 1000] as [number, number], aMax: 26 } : s.tipo === 'aislado' ? { vMax: 480, mppt: [120, 385] as [number, number], aMax: 17 } : { vMax: 600, mppt: [120, 500] as [number, number], aMax: 26 })
/** Ficha del panel, en condiciones de laboratorio. */
export const PANEL = { w: 590, voc: 52.3, isc: 14.23, vmp: 43.9, imp: 13.44, celdas: 144, largo: 2382, ancho: 1134, eficiencia: 21.8, coefP: -0.29, coefV: -0.25 }
export interface StringL { nombre: string; n: number; v: number; a: number; kw: number; caido: boolean; /** Su inversor no se está leyendo, o no se sabe cuál es el suyo. */ mudo?: boolean }
/** Lo que marca cada equipo a una hora. Todo sale del mismo día simulado. */
export function lecturas(s: Sistema, d: Dia, h: number, estado: Estado) {
  const pv = en(d.pv, h) ?? 0, bat = en(d.bateria, h) ?? 0, soc = en(d.soc, h), casa = en(d.casa, h) ?? 0, S = stringsDe(s), parado = estado === 'falla' && h > 9.67 && s.averia === 'inversor', malo = estado === 'falla' && h > 9.67 && !parado ? caidoDe(s) : -1, luz = sol(h).altura
  const mudos = mudosDe(s, h), suyo = mudos.size ? deInversor(s) : null, /** Hay varios inversores y nadie anotó a cuál llega cada string: de uno solo no se sabe nada. */ sinSaber = !!s.especial?.sinReparto, bajo = s.especial?.bajos
  const peso = S.map((n, i) => (i === malo || (suyo && mudos.has(suyo[i]!)) ? 0 : n * (bajo?.[`s${i}`] ?? 1) * (1 + 0.014 * Math.sin(i * 2.7 + 1)))), total = peso.reduce((a, x) => a + x, 0), carga = pv / (s.planta.kwp || 1)
  const N1 = nombresDe(s), strings: StringL[] = S.map((n, i) => { const kw = (pv * peso[i]!) / total, v = parado ? (luz > 4 ? n * PANEL.voc * (0.955 + 0.02 * Math.min(1, luz / 45)) * (1 - 0.003 * (i % 3)) : 0) : i === malo || pv <= 0.05 ? 0 : n * 43.6 * (0.985 - 0.045 * carga) * (1 - 0.004 * (i % 3)); return { nombre: N1[i]!, n, kw, v, a: v ? (kw * 1000) / v : 0, caido: i === malo || (bajo?.[`s${i}`] === 0 && luz > 8), ...((sinSaber || (suyo && mudos.has(suyo[i]!))) && { mudo: true }) } })
  const sale = ETA * (pv + bat), vb = soc === null ? null : 50.6 + (soc / 100) * 3.1 - bat * 0.09 * Math.min(1, 12 / s.planta.inversorKw)
  return {
    strings, inversorTemp: 33 + 25 * (pv / s.planta.inversorKw) + 9 * Math.min(1, casa / s.planta.inversorKw), disipadorTemp: 36 + 34 * (pv / s.planta.inversorKw) + 11 * Math.min(1, casa / s.planta.inversorKw), inversorKw: Math.max(pv, sale),
    bateriaV: vb, bateriaA: vb ? (bat * 1000) / vb : null, bateriaTemp: 27.4 + Math.abs(bat) * 0.6 * Math.min(1, 12 / s.planta.inversorKw) + (s.calor ?? 0) * Math.max(0, Math.min(1, (h - 6.5) / 5)) * (h > 15 ? Math.max(0.35, 1 - (h - 15) / 9) : 1), celdaMax: vb ? vb / 16 + 0.006 : null, celdaMin: vb ? vb / 16 - 0.006 - 0.002 * ruido(h * 2, 4) : null,
  }
}
/** Series de 24 h de cualquier parámetro, para las pistas con cursor común. */
export const serieDe = (s: Sistema, d: Dia, f: (l: ReturnType<typeof lecturas>) => number | null, estado: Estado) => Array.from({ length: N }, (_, i) => f(lecturas(s, d, horaDe(i), estado)))
/** El Electsun Link: el aparato que lee el inversor. Señal en dBm; `perdidas` es la porción de lecturas que no llegó hoy. */
export const linkDe = (s: Sistema, estado: Estado) => estado === 'sindatos'
  ? { enLinea: false, via: 'Wi-Fi', dbm: null, barras: 0, hace: '57 min', cola: 342, perdidas: 0.041, llegan: 95.9, ritmo: 10, puerto: 'RS485', baudios: 19200, direccion: 1, perfil: 'Luxpower híbrido' }
  : { enLinea: true, via: s.tipo === 'aislado' ? 'LTE' : 'Wi-Fi', dbm: s.tipo === 'aislado' ? -89 : -58, barras: s.tipo === 'aislado' ? 2 : 4, hace: '4 s', cola: 0, perdidas: 0.002, llegan: 99.8, ritmo: 10, puerto: 'RS485', baudios: 19200, direccion: 1, perfil: 'Luxpower híbrido' }
