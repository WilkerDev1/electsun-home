/**
 * Lo que de una visita le llega al cliente, por lista de lo permitido: un campo se ve solo si la plantilla de hoy lo dice. Las
 * visitas guardan su copia de la plantilla, pero quién ve qué lo decide la de ahora; lo que no esté en ella no sale.
 */
import type { Api } from '@electsun/contratos'
import { NO_APLICA, PLANTILLA } from '@electsun/contratos/visita'

const SUYOS = new Map(PLANTILLA.pasos.flatMap((p) => p.campos).filter((c) => c.cliente).map((c) => [c.id, c]))

export interface DeFoto { campo: string | null; hallazgoId: string | null }
export interface DeHallazgo { id: string; campo: string | null; estado: Api.Hallazgo['estado'] }

/** La visita de una cotización, para su cliente: cuál es y cuándo. Ni quién va ni por qué más. */
export const visitaDeCotizacion = (v: { id: string; programada: Date }) => ({ id: v.id, programada: v.programada.toISOString() })

/** `plantilla`: el id de la de la visita. `clave`: un campo o `campo#equipo`; lo que lleva `:` son las notas. */
const campoSuyo = (plantilla: string, clave: string) =>
  (plantilla === PLANTILLA.id && !clave.includes(':') ? SUYOS.get(clave.split('#')[0]!) : undefined)
export const veCampo = (plantilla: string, clave: string | null): boolean => !!clave && !!campoSuyo(plantilla, clave)

/** Las averías de las que es una foto: por su id, o por la pregunta de la que salieron. */
const deLaFoto = (f: DeFoto, hs: DeHallazgo[]) => hs.filter((h) => h.id === f.hallazgoId || (h.campo !== null && f.campo === h.campo))

/** `hs`: todos los hallazgos de su visita, también los descartados. */
export function veFoto(plantilla: string, f: DeFoto, hs: DeHallazgo[]): boolean {
  const de = deLaFoto(f, hs)
  if (de.length) return de.some((h) => h.estado !== 'descartado')
  return !f.hallazgoId && veCampo(plantilla, f.campo)
}

/** Cómo se le dice de qué es: la que se ve solo por su avería no nombra la pregunta. */
export function campoDeFoto(plantilla: string, f: DeFoto, hs: DeHallazgo[]): string | null {
  if (veCampo(plantilla, f.campo)) return f.campo
  const h = deLaFoto(f, hs).find((x) => x.estado !== 'descartado')
  return h ? `hallazgo:${h.id}` : null
}

/** La portada: una foto de las que se piden como foto. Las de una avería no hacen de portada. */
export const dePortada = (plantilla: string, f: DeFoto) => !f.hallazgoId && !!f.campo && campoSuyo(plantilla, f.campo)?.tipo === 'foto'

export function respuestasCliente(plantilla: string, r: Record<string, Api.Respuesta>, hs: DeHallazgo[]): Record<string, Api.Respuesta> {
  return Object.fromEntries(Object.entries(r).flatMap(([k, v]) => {
    if (!veCampo(plantilla, k)) return []
    // La respuesta mala que dio pie a una avería descartada se va con ella.
    const de = hs.filter((h) => h.campo === k)
    if (de.length && de.every((h) => h.estado === 'descartado')) return []
    // Por qué no se pudo es cosa del técnico y la oficina: a él le llega que no se hizo.
    return [[k, typeof v === 'object' && v !== null ? { noMedido: v.noMedido.trim() === NO_APLICA ? NO_APLICA : 'No se pudo' } : v]]
  }))
}

/** Sin las ayudas, que son para el técnico, ni lo que solo sirve para rellenar la hoja. */
export const plantillaCliente = (p: Api.Plantilla): Api.Plantilla => ({
  id: p.id, version: p.version, titulo: p.titulo,
  pasos: p.pasos.flatMap(({ ayuda: _, ...paso }) => {
    const campos = paso.campos.filter((c) => veCampo(p.id, c.id)).map(({ ayuda: _a, siCampo: _s, hallazgo: _h, metrica: _m, noRevisado: _n, cliente: _c, ...campo }) => campo)
    return campos.length ? [{ ...paso, campos }] : []
  }),
})
