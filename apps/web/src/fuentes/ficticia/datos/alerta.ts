/** El gemelo ficticio de `src/datos/alerta.ts`: un corte de red corto cada pocos días y lo que tenga hoy cada sistema del prototipo. Siempre salen iguales. */
import type * as Real from '../../../datos/alerta.ts'
import { mirando } from '../../../ui/mirar.ts'
import { diceDia, diceTramo } from '../../real/adaptar/tiempo.ts'
import { historialDe, sucesosDe } from './ficha.ts'
import { itemPor } from './flota.ts'
import { reloj } from './modelo.ts'
import { nombreDe } from './periodos.ts'

export type { Carril, EventoL, FichaA, Gravedad, OtraVez, PruebaA, SerieA } from '../../../datos/alerta.ts'
const H = 36e5, D = 24 * H, CERO = Date.UTC(2026, 0, 14), AHORA = 12, ZONA = 'UTC', dia = (ms: number) => Math.floor((CERO + D - 1 - ms) / D), horaDe = (ms: number) => (((ms % D) + D) % D) / H, a = (k: number, h: number) => CERO - k * D + h * H
const cuando = (ms: number) => `${nombreDe('dia', dia(ms)).medio}, ${reloj(horaDe(ms))}`, OCULTAS = new Set<string>()
export const puedeOcultar: typeof Real.puedeOcultar = () => !mirando
export const ocultarAlerta: typeof Real.ocultarAlerta = async (_s, id, si) => { if (si) OCULTAS.add(id); else OCULTAS.delete(id); return null }
export const relojS: typeof Real.relojS = (ms) => reloj(horaDe(ms)).replace(/(\s)/, `:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}$1`)
export const claveMomento: typeof Real.claveMomento = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', '-').replace(/:/g, '')
export const momentoDeClave: typeof Real.momentoDeClave = (k) => { const q = /^(\d{4}-\d\d-\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(k ?? ''), ms = q ? Date.parse(`${q[1]}T${q[2]}:${q[3]}:${q[4]}Z`) : NaN; return Number.isFinite(ms) && ms <= a(0, AHORA) ? { ms, hace: dia(ms), h: horaDe(ms) } : null }
export const CARRILES: typeof Real.CARRILES = { red: 'Red', inversor: 'Inversor', bateria: 'Batería', strings: 'Strings', conexion: 'Conexión', visitas: 'Visitas', cambios: 'Cambios', papeles: 'Papeles' }

function todos(sistema: string): Real.EventoL[] {
  const x = itemPor(sistema), L: Real.EventoL[] = [], pon = (id: string, carril: Real.Carril, t: string, desde: number, hasta: number | null, g: Real.Gravedad | null, visita: string | null = null, dato = '') => L.push({ id, carril, t, desde, hasta: hasta ?? a(0, AHORA), abierto: hasta === null, g, alerta: g ? id : null, visita, cuando: cuando(desde), lapso: hasta === null ? 'sigue' : hasta > desde ? `duró ${Math.round((hasta - desde) / 6e4)} min` : '', hora: reloj(horaDe(desde)), k: dia(desde), dato })
  if (x?.tipo !== 'aislado') for (let k = 360; k > 0; k -= 9) pon(`corte-${k}`, 'red', 'Corte de red', a(k, 6 + (k % 12)), a(k, 6 + (k % 12) + 0.8), 'info')
  if (x) for (const h of historialDe(x)) if (h.que !== 'aviso') pon(h.id, h.que === 'cambio' ? 'cambios' : 'visitas', h.titulo, a(h.hace, 9), h.que === 'cambio' ? a(h.hace, 9) : a(h.hace, 9 + (h.dura ?? 1)), null, h.que === 'cambio' ? null : h.id, h.salud ? `Salud ${h.salud}` : '')
  if (x) for (const q of sucesosDe(x, AHORA)) if (q.g !== 'bien') pon(`hoy-${q.n}-${q.h}`, q.n === 'sindatos' ? 'conexion' : q.n === 'termometro' ? 'bateria' : q.n === 'alerta' ? 'strings' : 'red', q.t, a(0, q.h), q.hasta ? null : a(0, q.h), q.g)
  return L.sort((p, q) => p.desde - q.desde)
}
export const eventosDe: typeof Real.eventosDe = (sistema, k0, dias) => ({ L: todos(sistema).filter((e) => e.hasta >= a(k0, 0) && e.desde < a(k0 - dias, 0)), faltan: 0 })
export const tramoDe: typeof Real.tramoDe = (sistema, desde, hasta) => ({ L: todos(sistema).filter((e) => e.hasta >= desde && e.desde <= hasta), falta: [], mal: null })
export const reintentarTramo: typeof Real.reintentarTramo = () => {}
export const diasDe: typeof Real.diasDe = (sistema) => { const T = todos(sistema); return { primero: T[0]?.desde ?? null, dias: T.map((e) => ({ k: e.k, c: e.carril, g: e.g, n: 1, fin: dia(e.hasta) < e.k ? dia(e.hasta) : null })) } }
export const ahoraL: typeof Real.ahoraL = () => a(0, AHORA)
const HOY = CERO / D
export const nombreDia: typeof Real.nombreDia = (k) => diceDia(HOY - k, HOY)
export const nombreTramo: typeof Real.nombreTramo = (de, z) => diceTramo(de, z, a(0, AHORA), ZONA)
export const mesDe: typeof Real.mesDe = (n) => { const h = new Date(CERO), de = Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - n, 1), z = Date.UTC(h.getUTCFullYear(), h.getUTCMonth() - n + 1, 1); return { t: new Date(de).toLocaleDateString('es', { month: 'long', timeZone: ZONA }).replace(/^./, (c) => c.toUpperCase()), k: HOY - de / D, dias: (z - de) / D, hueco: (new Date(de).getUTCDay() + 6) % 7 } }
export const diasConEventos: typeof Real.diasConEventos = (sistema, k0, dias) => new Map(todos(sistema).filter((e) => e.g && dia(e.desde) <= k0 && dia(e.desde) > k0 - dias).map((e) => [dia(e.desde), { g: e.g!, n: 1 }]))
export const diasMarcados: typeof Real.diasMarcados = (sistema, ini) => { const I = ini.map((_, i) => ini.length - 1 - i), M = diasConEventos(sistema, ini.length - 1, ini.length); return ini.length > 12 || ini.length === 7 ? I.map((k) => M.get(k)) : [] }
export const inicioHace: typeof Real.inicioHace = (k) => a(k, 0)
export const horaEnFila: typeof Real.horaEnFila = (ms, k0) => (ms - a(k0, 0)) / H
export const haceDias: typeof Real.haceDias = (ms) => dia(ms)
export const marcasDe: typeof Real.marcasDe = (de, z, caben) => {
  const paso = [5e3, 15e3, 3e4, 6e4, 3e5, 6e5, 9e5, H / 2, H, 3 * H, 6 * H, D, 2 * D, 7 * D, 14 * D, 30 * D, 61 * D].find((p) => (z - de) / p <= caben) ?? 183 * D, L: ReturnType<typeof Real.marcasDe> = []
  for (let ms = Math.ceil(de / paso) * paso; ms <= z; ms += paso) { const esDia = ms % D === 0; L.push({ ms, dia: esDia, t: esDia ? nombreDe('dia', dia(ms)).medio : paso < 6e4 ? relojS(ms, ZONA) : reloj(horaDe(ms)) }) }
  return L
}
export const fichaDeAlerta: typeof Real.fichaDeAlerta = (sistema, id) => {
  const x = itemPor(sistema), T = todos(sistema), e = T.find((q) => q.id === id) ?? (/^[ap]-/.test(id) ? T.at(id[0] === 'a' ? -1 : -3) : undefined); if (!e) return 'Esta alerta ya no está'
  const de = e.desde - H, n = 90, corte = e.carril === 'red', s: Real.SerieA = { id: 'red.tension', nombre: 'Red', u: 'V', t: Array.from({ length: n }, (_, i) => de + (i * 3 * H) / n), v: Array.from({ length: n }, (_, i) => { const t = de + (i * 3 * H) / n; return corte && t >= e.desde && t < e.hasta ? 0 : 121 + Math.sin(i / 5) }) }, otras = T.filter((q) => q.t === e.t && q.id !== id).reverse()
  return { id, sistema, carril: e.carril, casa: x?.nombre ?? '', zona: ZONA, x: x as unknown as Real.FichaA['x'], titulo: e.t, asunto: corte ? 'apagon' : 'aviso_equipo', g: e.g ?? 'info', abierta: e.abierto, oculta: OCULTAS.has(id), desde: e.desde, hasta: e.hasta, cuando: e.cuando, lapso: e.lapso, veces: [], significa: corte ? 'La red eléctrica se cortó.' : 'El equipo avisó de algo.', hacer: { texto: 'No hay que hacer nada.', quien: 'nadie' },
    prueba: corte ? { desde: de, hasta: de + 3 * H, hay: { cada: 'Medias de 2 min', de, a: de + 3 * H, entero: true }, inversor: null, series: [s], malas: [], banda: { min: 108, max: 132, aprox: true }, limite: null, puntos: [] } : null, tecnico: null, otras: { total: otras.length, L: otras.map((q) => ({ id: q.id, ms: q.desde, g: q.g!, cuando: q.cuando, lapso: q.lapso })) }, hoy: a(0, AHORA) }
}
export const reintentarFicha: typeof Real.reintentarFicha = () => {}
