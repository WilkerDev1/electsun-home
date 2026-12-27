/**
 * Las alertas de quien atiende: lo que está mal ahora y lo que ya pasó. Lo que vence (garantías, planes) tiene su propia lista (`vencer.ts`).
 * El menú y la pantalla cuentan con la misma función, así que dicen el mismo número.
 */
import type { Api } from '@electsun/contratos'
import { corto } from '../fuentes/real/adaptar/flota.ts'
import { rato } from '../fuentes/real/adaptar/historial.ts'
import { conHora, corta, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { falloDe, hora, leer } from '../fuentes/real/tienda.ts'
import type { NombreIcono } from '../iconos'
import type { Dia } from './modelo.ts'
import { DATOS, FLOTA, itemPor, kmEntre, visitasDe, zonaDe, type Item } from './flota.ts'
import { diaDeSistema } from './sistemas.ts'

export type Gravedad = 'critica' | 'aviso' | 'info'
export type Que = Exclude<Api.Asunto, 'garantia' | 'contrato'> | 'averiado'
export interface Suceso {
  id: string; sistema: string; x: Item | undefined; nombre: string; sector: string; provincia: string; tecnico: { id: string; nombre: string } | null
  que: Que; titulo: string; detalle: string; /** Lo que dice el fabricante. */ codigo: string | null; gravedad: Gravedad
  /** Además alguien lo marcó como averiado, y por qué. */ marcado?: string
  /** En ms. Nulo: no se sabe desde cuándo. */ desde: number | null; hasta: number | null
  /** «Hoy, 10:12 am», y «lleva 48 min» o «duró 2 h». */ cuando: string; lapso: string
}
/** Un suceso o varios iguales a la vez en la misma zona: un apagón se dice una vez. */
export interface Alerta { id: string; S: Suceso[]; que: Que; titulo: string; gravedad: Gravedad; desde: number | null; hasta: number | null; cuando: string; lapso: string; /** El sistema o, si son varios, dónde. */ donde: string }
export const QUE: Record<Que, { t: string; n: NombreIcono }> = {
  apagon: { t: 'Sin luz', n: 'sinluz' }, voltaje_calle: { t: 'Voltaje de la calle', n: 'poste' }, suelto_de_calle: { t: 'Suelto de la calle', n: 'poste' }, sin_conexion: { t: 'Sin conexión', n: 'sindatos' },
  bateria_baja: { t: 'Batería baja', n: 'bateria' }, bateria_caliente: { t: 'Batería caliente', n: 'termometro' }, bateria_sin_lectura: { t: 'Batería sin lectura', n: 'bateria' }, inversor_caliente: { t: 'Inversor caliente', n: 'termometro' },
  falla_equipo: { t: 'Falla del equipo', n: 'inversor' }, aviso_equipo: { t: 'Aviso del equipo', n: 'inversor' }, averiado: { t: 'Marcado como averiado', n: 'llave' },
}
export const GRAVEDAD: Record<Gravedad, string> = { critica: 'Críticas', aviso: 'Avisos', info: 'Informativas' }
export const PESO: Record<Gravedad, number> = { critica: 0, aviso: 1, info: 2 }

const PAPELEO = new Set<Api.Asunto>(['garantia', 'contrato'])
const lapsoDe = (desde: number | null, hasta: number | null) => (desde === null ? '' : hasta === null ? `lleva ${rato(Math.max(0, hora.ms - desde))}` : `duró ${rato(Math.max(0, hasta - desde))}`)
const cuandoDe = (ms: number | null, id: string) => (ms === null ? '—' : conHora(deTs(new Date(ms).toISOString(), zonaDe(id)), hora.dia))
/** Lo de las lecturas se dice con nuestras palabras; lo que reporta el equipo, con las del fabricante. */
const DEL_EQUIPO = new Set<Api.Asunto>(['falla_equipo', 'aviso_equipo']), tituloDe = (a: Api.Alerta) => (a.asunto === 'suelto_de_calle' ? QUE.suelto_de_calle.t : DEL_EQUIPO.has(a.asunto) && !/^El inversor reporta/.test(a.titulo) ? a.titulo : corto(a))
function sucesoDe(sistema: string, nombre: string, a: Api.Alerta, provincia: string | null): Suceso {
  const x = itemPor(sistema), q = DATOS?.sistemas.find((s) => s.id === sistema), desde = Date.parse(a.desde), hasta = a.hasta ? Date.parse(a.hasta) : null
  return { id: a.id, sistema, x, nombre: x?.nombre ?? nombre, sector: x?.sector ?? '', provincia: provincia ?? x?.provincia ?? 'Sin provincia', tecnico: q?.tecnico ?? null, que: a.asunto as Que, titulo: tituloDe(a), detalle: a.detalle, codigo: DEL_EQUIPO.has(a.asunto) && !a.tecnico?.includes(tituloDe(a)) ? a.tecnico : null, gravedad: a.gravedad, desde, hasta, cuando: cuandoDe(desde, sistema), lapso: lapsoDe(desde, hasta) }
}
const suelto = (x: Item, q: Api.SistemaFlota, id: string, que: Que, titulo: string, detalle: string, gravedad: Gravedad, desde: number | null): Suceso =>
  ({ id, sistema: x.id, x, nombre: x.nombre, sector: x.sector, provincia: x.provincia, tecnico: q.tecnico ?? null, que, titulo, detalle, codigo: null, gravedad, desde, hasta: null, cuando: cuandoDe(desde, x.id), lapso: lapsoDe(desde, null) })
/** Marcado a mano: está aunque tenga otros avisos, o no tenga Electsun Link. Si ya hay una crítica del mismo sistema, se dice en ella y no dos veces. */
const marcado = (x: Item, q: Api.SistemaFlota): Suceso | null => (q.averiado ? suelto(x, q, `m-${x.id}`, 'averiado', QUE.averiado.t, q.averiado.motivo, 'critica', Date.parse(q.averiado.desde)) : null)
/** Lo que la lista de sistemas da por malo y no tiene aviso: callado antes de que se avise, o casi sin batería. */
function sinAviso(x: Item, q: Api.SistemaFlota): Suceso | null {
  if (q.averiado || x.estado === 'bien' || x.estado === 'aviso' || x.sinLink || !q.ultimaLectura) return null
  const que: Que = x.estado === 'sinluz' ? 'apagon' : x.estado === 'sindatos' ? 'sin_conexion' : 'bateria_baja'
  return suelto(x, q, `s-${x.id}`, que, x.asunto ?? QUE[que].t, '', que === 'bateria_baja' ? 'critica' : 'aviso', que === 'sin_conexion' ? Date.parse(q.ultimaLectura) : null)
}

// ── Juntar lo que es lo mismo ──
/** Solo lo que viene de la calle le pasa a un sector entero. */
const DE_ZONA = new Set<Que>(['apagon', 'voltaje_calle']), CERCA_KM = 6, A_LA_VEZ = 20 * 60_000
const vecinos = (a: Suceso, b: Suceso) => (a.x && b.x ? kmEntre(a.x, b.x) <= CERCA_KM : a.sector !== '' && a.sector === b.sector && a.provincia === b.provincia)
function alertaDe(S: Suceso[]): Alerta {
  const L = [...S].sort((a, b) => (a.desde ?? 0) - (b.desde ?? 0)), p = L[0]!, varios = new Set(L.map((s) => s.sistema)).size > 1, sectores = [...new Set(L.map((s) => s.sector).filter(Boolean))]
  const hasta = L.some((s) => s.hasta === null) ? null : Math.max(...L.map((s) => s.hasta!)), gravedad = L.reduce<Gravedad>((g, s) => (PESO[s.gravedad] < PESO[g] ? s.gravedad : g), 'info')
  return { id: p.id, S: L, que: p.que, titulo: p.titulo, gravedad, desde: p.desde, hasta, cuando: p.cuando, lapso: lapsoDe(p.desde, hasta), donde: !varios ? p.nombre : sectores.length > 2 ? `${sectores[0]} y ${sectores.length - 1} sectores más` : sectores.join(' y ') || p.provincia }
}
/** Se junta lo que empezó casi a la vez y cerca. Lo abierto no se junta con lo que ya acabó. */
export function junta(L: Suceso[]): Alerta[] {
  const R: Suceso[][] = [], porQue = new Map<Que, Suceso[][]>()
  for (const s of [...L].sort((a, b) => (a.desde ?? 0) - (b.desde ?? 0))) {
    const G = DE_ZONA.has(s.que) && s.desde !== null ? porQue.get(s.que) ?? [] : null
    // Van por hora: basta con mirar los últimos.
    let en: Suceso[] | undefined; if (G) for (let i = G.length - 1; i >= 0; i--) { const g = G[i]!, d = s.desde! - g[0]!.desde!; if (d > A_LA_VEZ) { if (d > 4 * A_LA_VEZ) break; continue } if ((g[0]!.hasta === null) === (s.hasta === null) && vecinos(g[0]!, s)) { en = g; break } }
    if (en) en.push(s); else { const g = [s]; R.push(g); if (G) { G.push(g); porQue.set(s.que, G) } }
  }
  return R.map(alertaDe)
}
/** Lo más grave, arriba; dentro, lo que toca a más y lo más reciente. */
const porGravedad = (a: Alerta, b: Alerta) => PESO[a.gravedad] - PESO[b.gravedad] || (b.desde ?? 0) - (a.desde ?? 0)

// ── Lo de ahora ──
let hechas: Alerta[] | null = null, de = -1
/** Nulo mientras no llega. */
export function alertasAhora(): Alerta[] | null {
  if (!DATOS) return null
  if (de === hora.version && hechas) return hechas
  const con = new Set<string>(), L = DATOS.alertas.filter((a) => !PAPELEO.has(a.alerta.asunto)).map((a) => { con.add(a.sistemaId); return sucesoDe(a.sistemaId, a.sistema, a.alerta, null) })
  const de1 = new Map(DATOS.sistemas.map((s) => [s.id, s]))
  for (const x of FLOTA) {
    const q = de1.get(x.id); if (!q) continue
    const m = marcado(x, q), grave = m && L.find((s) => s.sistema === x.id && s.gravedad === 'critica'), s = con.has(x.id) ? null : sinAviso(x, q)
    if (grave) grave.marcado = m.detalle; else if (m) L.push(m)
    if (s) L.push(s)
  }
  de = hora.version; return hechas = junta(L).sort(porGravedad)
}
export const cuantasAlertas = () => alertasAhora()?.length ?? 0

// ── Lo que ya pasó ──
export interface Filtro { gravedad?: Gravedad; que?: Que; provincia?: string; tecnico?: string; q?: string }
const TANDA = 200, pide = (f: Filtro, pagina: number) => ({ consulta: { abierta: 'false', vencimientos: 'false', orden: '-desde', porPagina: TANDA, pagina, ...(f.gravedad && { gravedad: f.gravedad }), ...(f.que && f.que !== 'averiado' && { asunto: f.que }), ...(f.provincia && { provincia: f.provincia }), ...(f.tecnico && { tecnico: f.tecnico }), ...(f.q?.trim() && { q: f.q.trim().slice(0, 100) }) } })
export interface Pasadas { L: Alerta[]; /** Cuántas hay, antes de juntarlas. */ total: number; /** Hay otra tanda que pedir, y ninguna en camino. */ mas: boolean }
/** Las de esas tandas, la más reciente primero. Nulo mientras no llega la primera; si no va a llegar, por qué. */
export function alertasPasadas(f: Filtro, tandas = 1): Pasadas | string | null {
  const a = leer('listaAlertas', pide(f, 1), 60_000); if (!a) return falloDe('listaAlertas', pide(f, 1))?.message ?? null
  const F = [...a.filas], hay = Math.ceil(a.totalFilas / TANDA); let n = 1
  while (n < Math.min(tandas, hay)) { const p = leer('listaAlertas', pide(f, n + 1), 60_000); if (!p) break; F.push(...p.filas); n++ }
  return { L: junta([...new Map(F.map((q) => [q.alerta.id, q])).values()].map((q) => sucesoDe(q.sistemaId, q.sistema, q.alerta, q.provincia))).sort((x, y) => (y.desde ?? 0) - (x.desde ?? 0)), total: a.totalFilas, mas: n < hay && n >= tandas }
}
/** Las veces anteriores que a ese sistema le pasó lo mismo. Nulo mientras no llega. */
export function antesDe(s: Suceso): { L: { id: string; cuando: string; lapso: string }[]; total: number } | null {
  if (s.que === 'averiado') return { L: [], total: 0 }
  const a = leer('listaAlertas', { consulta: { sistema: s.sistema, asunto: s.que, orden: '-desde', porPagina: 8 } }, 5 * 60_000); if (!a) return null
  const L = a.filas.filter((q) => q.alerta.id !== s.id && Date.parse(q.alerta.desde) <= (s.desde ?? Infinity)); if (s.desde !== null && !a.filas.some((q) => q.alerta.id === s.id) && a.totalFilas > a.filas.length) return { L: [], total: 0 }
  const despues = a.filas.filter((q) => Date.parse(q.alerta.desde) > (s.desde ?? Infinity)).length
  return { L: L.slice(0, 5).map((q) => { const z = sucesoDe(q.sistemaId, q.sistema, q.alerta, null); return { id: z.id, cuando: z.cuando, lapso: z.lapso } }), total: Math.max(L.length, a.totalFilas - despues - (s.id.startsWith('s-') ? 0 : 1)) }
}
/** Las lecturas del día en que empezó, para verlo dibujado. `desde` y `hasta`, en horas de ese día. */
export function diaDeSuceso(s: Suceso): { dia: Dia; t: string; fin: number; desde: number; hasta: number } | null {
  if (!s.x || s.desde === null) return null
  const z = zonaDe(s.sistema), a = deTs(new Date(s.desde).toISOString(), z), b = s.hasta === null ? { dia: hora.dia, h: hora.h } : deTs(new Date(s.hasta).toISOString(), z), hoy = a.dia === hora.dia, d = diaDeSistema(s.sistema, a.dia)
  return d.pv.some((v) => v !== null) || d.casa.some((v) => v !== null) ? { dia: d, t: hoy ? 'Hoy' : corta(a.dia, false), fin: hoy ? hora.h : 24, desde: a.h, hasta: b.dia > a.dia ? (hoy ? hora.h : 24) : b.h } : null
}
/** La visita abierta de ese sistema, si ya la tiene. */
export function visitaPara(sistema: string): { id: string; cuando: string; tecnico: string | null; mia: string | null } | null {
  const v = DATOS && visitasDe(DATOS).filter((q) => q.sistemaId === sistema && (q.estado === 'programada' || q.estado === 'en_curso')).sort((a, b) => a.programada.localeCompare(b.programada))[0]; if (!v) return null
  const t = deTs(v.programada, zonaDe(sistema)); return { id: v.id, cuando: v.estado === 'en_curso' ? 'en curso' : v.dia === null ? 'por agendar' : conHora(t, hora.dia).toLowerCase(), tecnico: v.tecnico ?? null, mia: v.tecnicoId ?? null }
}
/** Para los desplegables: lo que hay en la flota de quien mira. */
export const zonas = () => [...new Set(FLOTA.map((x) => x.provincia))].sort((a, b) => a.localeCompare(b, 'es'))
export const tecnicosDeFlota = (): { id: string; nombre: string }[] => [...new Map((DATOS?.sistemas ?? []).flatMap((s) => (s.tecnico ? [[s.tecnico.id, s.tecnico] as const] : []))).values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
