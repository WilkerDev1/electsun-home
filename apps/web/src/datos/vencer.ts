/** Lo que vence: garantías, planes y mantenimientos, por fecha. Lo que no tiene fecha anotada no está: no se sabe si venció. */
import { corta, diaDe } from '../fuentes/real/adaptar/tiempo.ts'
import { hora } from '../fuentes/real/tienda.ts'
import { DATOS, itemPor, type Item } from './flota.ts'
import { visitaPara } from './alertas.ts'

export type QueVence = 'garantia' | 'plan' | 'mantenimiento'
export interface Vence { id: string; que: QueVence; x: Item | undefined; sistema: string; nombre: string; t: string; /** Días que faltan. Negativo: ya venció. */ dias: number; fecha: string; tecnico: string | null; visita: { id: string; cuando: string } | null; /** Pide algo este mes. */ pide: boolean }
const NOMBRE: Record<QueVence, string> = { garantia: 'Garantía', plan: 'Plan', mantenimiento: 'Mantenimiento' }
export const nombreVence = (q: QueVence) => NOMBRE[q]
/** Lo que se cuenta: vencido, o que vence en estos días, y sin visita ya puesta si es un mantenimiento. */
const PRONTO = 30
let hechas: Vence[] | null = null, de = -1
/** Nulo mientras no llega. */
export function porVencer(): Vence[] | null {
  const f = DATOS; if (!f) return null
  if (de === hora.version && hechas) return hechas
  const arma = (que: QueVence, id: string, sistema: string, nombre: string, vence: string, t: string): Vence => {
    const x = itemPor(sistema), n = diaDe(vence), dias = n - hora.dia, v = que === 'mantenimiento' ? visitaPara(sistema) : null
    return { id: `${que}-${id}`, que, x, sistema, nombre: x?.nombre ?? nombre, t, dias, fecha: corta(n, Math.abs(dias) > 330), tecnico: f.sistemas.find((s) => s.id === sistema)?.tecnico?.nombre ?? null, visita: v && { id: v.id, cuando: v.cuando }, pide: dias <= PRONTO && !v }
  }
  de = hora.version
  return hechas = [
    ...f.vencimientos.garantias.map((g, i) => arma('garantia', `${g.equipoId}-${i}`, g.sistemaId, g.sistema, g.vence, `${g.equipo}, ${g.concepto.toLowerCase()}`)),
    ...f.vencimientos.contratos.map((c) => arma('plan', c.sistemaId, c.sistemaId, c.sistema, c.vence, c.nombre)),
    ...f.vencimientos.mantenimientos.map((m) => arma('mantenimiento', m.sistemaId, m.sistemaId, m.sistema, m.vence, 'Preventivo')),
  ].sort((a, b) => a.dias - b.dias)
}
/** La misma cuenta que enseña el menú. */
export const cuantoVence = (que?: QueVence) => (porVencer() ?? []).filter((v) => v.pide && (!que || v.que === que)).length
/** Los cuadros de precios de la luz que se acaban sin otro detrás. Solo le llega a la oficina. */
export const preciosPorVencer = (): { t: string; dias: number; fecha: string }[] => { const D = (DATOS?.vencimientos.tarifas ?? []); return [...new Set(D.map((q) => q.hasta))].sort().map((f) => ({ t: D.filter((q) => q.hasta === f).map((q) => ({ EDESUR: 'Edesur', EDENORTE: 'Edenorte', EDEESTE: 'Edeeste', CEPM: 'CEPM' })[q.distribuidora]).join(', '), dias: diaDe(f) - hora.dia, fecha: corta(diaDe(f), false) })) }
