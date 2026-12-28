/**
 * La cuota del plan y cómo se cobra (`cobroDelPlan`). «Automático» es que el cobro de cada período se apunta solo como pendiente:
 * no se le saca dinero a nadie. La oficina lo ve por la flota; el cliente, por la ficha de su sistema.
 */
import type { Api } from '@electsun/contratos'
import { deTs, diaDe, fechaDe, partes } from '../fuentes/real/adaptar/tiempo.ts'
import { ErrorDatos } from '../fuentes/real/fuente.ts'
import { caduca, cambiar, hora, leer, mandar, retocar } from '../fuentes/real/tienda.ts'
import { DATOS } from './flota.ts'
import { fichaDe } from './sistemas.ts'

const CADA: Record<Api.Cuota['cada'], string> = { mes: 'al mes', trimestre: 'cada tres meses', semestre: 'cada seis meses', anio: 'al año' }
const enDias = (f: string) => diaDe(f) - hora.dia, delTs = (t: string) => deTs(t, hora.zona).dia - hora.dia
/** Un período que ya empezó y no tiene cobro. `desde` es su nombre en el servidor. */
export interface PeriodoC { sistema: string; desde: string; concepto: string; total: number; moneda: Api.Cuota['moneda'] }
export interface CuotaC {
  total: number; moneda: Api.Cuota['moneda']; /** «al mes». */ cada: string
  automatica: boolean; /** Días hasta que se apunte el siguiente. Nulo: no se apunta solo, o el contrato no llega a otro. */ proximo: number | null
  /** Nulo: sin anotar. */ cancelable: boolean | null; /** `2027-06-30`, o vacío. */ hasta: string; motivo: string
  /** El cliente los paró: hace cuántos días y quién. */ parado: { dia: number; quien: string } | null
  /** Solo la oficina. */ sinCobro: PeriodoC[]
}
function cuotaC(sistema: string, q: Api.Cuota, p: Api.CobroDelPlan): CuotaC {
  return {
    total: q.total, moneda: q.moneda, cada: CADA[q.cada], automatica: p.automatico, proximo: p.proximo ? enDias(p.proximo) : null,
    cancelable: q.cancelable ?? null, hasta: q.comprometidoHasta ?? '', motivo: q.motivoCompromiso ?? '',
    parado: p.parado ? { dia: delTs(p.parado.cuando), quien: p.parado.quien } : null,
    sinCobro: (p.sinCobro ?? []).map((s) => ({ sistema, desde: s.desde, concepto: s.concepto, total: s.total, moneda: s.moneda })),
  }
}
const enFlota = (id: string) => DATOS?.sistemas.find((s) => s.id === id)

// ── La oficina ──
/** Nulo: sin cuota anotada, o aún no ha llegado. */
export function cuotaDe(sistema: string): CuotaC | null { const s = enFlota(sistema), q = s?.contrato?.cuota; return s && q && s.cobroDelPlan ? cuotaC(sistema, q, s.cobroDelPlan) : null }
/** Todo lo que falta por apuntar en la flota, lo más viejo primero. */
export const porApuntar = (): PeriodoC[] => (DATOS?.sistemas ?? []).flatMap((s) => (s.contrato?.cuota && s.cobroDelPlan ? cuotaC(s.id, s.contrato.cuota, s.cobroDelPlan).sinCobro : [])).sort((a, b) => a.desde.localeCompare(b.desde))

const porque = (e: unknown) => (e instanceof ErrorDatos && e.estado === 0 ? 'Hace falta señal para esto.' : e instanceof Error ? e.message : 'No se pudo. Prueba otra vez.')
/** Lo que contestó el servidor se ve ya; lo demás se vuelve a pedir. */
function alDia(s: Api.Sistema) {
  const c = s.contrato
  cambiar('flota', {}, (F) => ({ ...F, sistemas: F.sistemas.map((q) => (q.id === s.id ? { ...q, contrato: c ? { nombre: c.nombre, desde: c.desde ?? null, vence: c.vence, cubreMantenimiento: c.cubreMantenimiento, visitas: c.visitas ?? null, cuota: c.cuota ?? null } : null, cobroDelPlan: s.cobroDelPlan } : q)) }))
  retocar('fichaSistema', { id: s.id }, (f) => ({ ...f, sistema: { ...f.sistema, contrato: c, cobroDelPlan: s.cobroDelPlan } }))
  for (const n of ['flota', 'sistema', 'fichaSistema'] as const) caduca(n, n === 'flota' ? undefined : s.id)
  caduca('listaFacturas'); caduca('facturas', s.id)
}
export interface CambioCuota { automatica?: boolean; cancelable?: boolean | null; hasta?: string; motivo?: string; /** Vuelve a encender lo que paró el cliente. */ reactivar?: boolean }
/** Guarda el contrato con la cuota cambiada. Devuelve por qué no, o nulo. */
export async function guardaCuota(sistema: string, x: CambioCuota): Promise<string | null> {
  const c = enFlota(sistema)?.contrato; if (!c?.cuota) return 'Un momento, aún se carga.'
  const { visitas, ...resto } = c, no = (x.cancelable === undefined ? c.cuota.cancelable : x.cancelable) === false
  const cuota: Api.Cuota = { ...c.cuota, ...(x.automatica === undefined ? {} : { automatica: x.automatica }), ...(x.cancelable === undefined ? {} : { cancelable: x.cancelable }), ...(no && x.hasta !== undefined ? { comprometidoHasta: x.hasta || null } : {}), ...(no && x.motivo !== undefined ? { motivoCompromiso: x.motivo.trim() || null } : {}) }
  try { alDia(await mandar('editarContrato', { id: sistema, entrada: { contrato: { ...resto, ...(visitas ? { visitasIncluidas: visitas.incluidas } : {}), cuota }, ...(x.reactivar ? { reactivar: true } : {}) } })); return null } catch (e) { return porque(e) }
}
/** Lo que dice el contrato. `desde`: el primer período, vacío si se deja al servidor. */
export interface Condiciones { total: number; moneda: Api.Cuota['moneda']; cada: Api.Cuota['cada']; desde: string }
export function condicionesDe(sistema: string): Condiciones | null { const q = enFlota(sistema)?.contrato?.cuota; return q ? { total: q.total, moneda: q.moneda, cada: q.cada, desde: q.desde ?? '' } : null }
/** Los cobros del plan que ya tiene, anulados incluidos: su período no se vuelve a cobrar. Nulo: aún no se sabe. */
export const apuntadosDe = (sistema: string): number | null => leer('facturas', { id: sistema }, 60_000)?.filter((f) => f.periodo).length ?? null
/**
 * Pone o cambia la cuota; con nulo, la quita. Lo que no se manda (si se apunta sola, si se puede parar) se queda como estaba. La fecha
 * solo viaja si es otra: con una nueva, lo nuevo rige desde ella.
 */
export async function guardaCondiciones(sistema: string, x: Condiciones | null): Promise<string | null> {
  const c = enFlota(sistema)?.contrato; if (!c) return 'Un momento, aún se carga.'
  const { visitas, cuota: antes, ...resto } = c
  const cuota: Api.Cuota | null = x && { total: x.total, moneda: x.moneda, cada: x.cada, ...(x.desde && x.desde !== antes?.desde ? { desde: x.desde } : {}) }
  try { alDia(await mandar('editarContrato', { id: sistema, entrada: { contrato: { ...resto, ...(visitas ? { visitasIncluidas: visitas.incluidas } : {}), cuota } } })); return null } catch (e) { return porque(e) }
}
// ── Un plan nuevo ──
export interface PlanNuevo { nombre: string; desde: string; vence: string; /** Nulo: no se anotó. */ visitas: number | null; cubre: boolean; cuota: Condiciones | null }
/** Desde hoy, por un año. */
export function fechasDePlan(): { desde: string; vence: string } {
  const p = partes(hora.dia), vence = new Date(Date.UTC(p.anio + 1, p.mes, p.n))
  return { desde: fechaDe(hora.dia), vence: vence.toISOString().slice(0, 10) }
}
/** Lo crea en un sistema que no tiene. Devuelve por qué no, o nulo. */
export async function creaPlan(sistema: string, x: PlanNuevo): Promise<string | null> {
  const s = enFlota(sistema); if (!s) return 'Un momento, aún se carga.'
  if (s.contrato) return 'Ese sistema ya tiene un plan.'
  const cuota: Api.Cuota | null = x.cuota && { total: x.cuota.total, moneda: x.cuota.moneda, cada: x.cuota.cada, ...(x.cuota.desde ? { desde: x.cuota.desde } : {}) }
  try { alDia(await mandar('editarContrato', { id: sistema, entrada: { contrato: { nombre: x.nombre.trim(), desde: x.desde, vence: x.vence, cubreMantenimiento: x.cubre, visitasIncluidas: x.visitas, cuota } } })); return null } catch (e) { return porque(e) }
}
export async function apuntaCuota(p: PeriodoC): Promise<string | null> {
  try {
    await mandar('apuntarCuota', { id: p.sistema, entrada: { desde: p.desde } })
    cambiar('flota', {}, (F) => ({ ...F, sistemas: F.sistemas.map((q) => (q.id === p.sistema && q.cobroDelPlan?.sinCobro ? { ...q, cobroDelPlan: { ...q.cobroDelPlan, sinCobro: q.cobroDelPlan.sinCobro.filter((s) => s.desde !== p.desde) } } : q)) }))
    caduca('flota'); caduca('listaFacturas'); caduca('facturas', p.sistema); return null
  } catch (e) { caduca('flota'); return porque(e) }
}

// ── Lo aceptado sin cobro ──
/** Se aceptó con los cobros apagados. `cubierto`: queda apuntado y no se cobra. */
export interface AceptadaC { id: string; numero: string; sistema: string; concepto: string; total: number; moneda: Api.Cuota['moneda']; cubierto: boolean }
export const aceptadasSinCobro = (): AceptadaC[] => (leer('cobros', {}, 60_000)?.porApuntar ?? []).map((x) => ({ id: x.cotizacionId, numero: x.numero, sistema: x.sistemaId, concepto: x.concepto, total: x.total, moneda: x.moneda, cubierto: x.cubierto }))
export async function apuntaAceptada(q: AceptadaC): Promise<string | null> {
  try {
    await mandar('apuntarCobro', { id: q.id })
    cambiar('cobros', {}, (C) => ({ ...C, porApuntar: (C.porApuntar ?? []).filter((x) => x.cotizacionId !== q.id) }))
    caduca('cobros'); caduca('flota'); caduca('listaFacturas'); caduca('facturas', q.sistema); return null
  } catch (e) { caduca('cobros'); return porque(e) }
}

// ── El cliente ──
export interface MiCuotaC { automatica: boolean; proximo: number | null; puedeParar: boolean; cancelable: Api.CobroDelPlan['cancelable']; /** Con «no»: hasta cuándo y por qué, si se anotó. */ hasta: number | null; motivo: string; /** Hace cuántos días los paró. */ parado: number | null }
export function miCuotaDe(sistema: string): MiCuotaC | null {
  const s = fichaDe(sistema)?.sistema, q = s?.contrato?.cuota, p = s?.cobroDelPlan; if (!q || !p) return null
  return { automatica: p.automatico, proximo: p.proximo ? enDias(p.proximo) : null, puedeParar: p.puedeParar, cancelable: p.cancelable, hasta: q.comprometidoHasta ? enDias(q.comprometidoHasta) : null, motivo: q.motivoCompromiso ?? '', parado: p.parado ? delTs(p.parado.cuando) : null }
}
/** Para los automáticos desde el período siguiente. Ni el plan ni lo apuntado cambian. */
export async function paraCobros(sistema: string): Promise<string | null> {
  try { alDia(await mandar('pararCuota', { id: sistema })); return null } catch (e) { caduca('fichaSistema', sistema); return porque(e) }
}
