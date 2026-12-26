/** Las garantías que trae el papel de un equipo, escritas a mano. Ninguna es obligatoria; una a medias ni se manda ni se pierde. */
export interface GarantiaEscrita {
  /** Solo para que cada fila de la pantalla siga siendo la misma al quitar otra. */
  id: string
  concepto: string
  vence: string | null
  condiciones: string
}
export const nuevaGarantia = (): GarantiaEscrita => ({ id: Math.random().toString(36).slice(2), concepto: '', vence: null, condiciones: '' })

const tocada = (g: GarantiaEscrita) => !!(g.concepto.trim() || g.vence || g.condiciones.trim())
const completa = (g: GarantiaEscrita): g is GarantiaEscrita & { vence: string } => g.concepto.trim().length >= 2 && !!g.vence
/** Empezada y sin lo mínimo (qué cubre y hasta cuándo): hay que terminarla o quitarla. */
export const garantiaAMedias = (l: readonly GarantiaEscrita[] | undefined) => (l ?? []).some((g) => tocada(g) && !completa(g))
/** Lo que se manda, como lo pide el contrato. */
export const garantiasDe = (l: readonly GarantiaEscrita[] | undefined) => (l ?? []).filter(completa).map((g) => ({ concepto: g.concepto.trim(), vence: g.vence, condiciones: g.condiciones.trim() || null }))
