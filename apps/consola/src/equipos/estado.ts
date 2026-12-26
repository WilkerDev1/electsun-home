import type { Detalle, Vista } from '../datos'

/** Qué luz enseña cada equipo. Una sola tabla: la tarjeta, la ficha y el selector dicen lo mismo. */
export type Luz = 'luz-bien' | 'luz-aviso' | 'luz-falla' | null
export function luzInversor(d: Detalle): Luz {
  const { estado } = d.inversor
  if (estado === null) return null
  if (estado === 'falla') return 'luz-falla'
  return d.fallas.length > 0 || d.alarmas.length > 0 || estado === 'comprobando' ? 'luz-aviso' : 'luz-bien'
}
export const luzBateria = (d: Detalle): Luz => (!d.bateria ? null : !d.bateria.comunica ? 'luz-falla' : d.bateria.soc <= d.bateria.minimo + 5 ? 'luz-aviso' : 'luz-bien')

export type LuzLink = 'luz-en-linea' | 'luz-sin-internet' | 'luz-sin-inversor' | 'luz-vinculando' | null
type Fase = Vista['fase']
/** Nulo: no hay Link. */
export function luzLink(v: { fase: Fase; servidor: { conectado: boolean } } | null): LuzLink {
  if (!v) return null
  if (v.fase === 'leyendo' || v.fase === 'dormido') return v.servidor.conectado ? 'luz-en-linea' : 'luz-sin-internet'
  return v.fase === 'arrancando' || v.fase === 'oyendo' || v.fase === 'buscando' ? 'luz-vinculando' : 'luz-sin-inversor'
}
export const TONO_LUZ: Record<NonNullable<LuzLink>, string> = { 'luz-en-linea': 'var(--bien)', 'luz-sin-internet': 'var(--sol)', 'luz-sin-inversor': 'var(--fallaViva)', 'luz-vinculando': 'var(--bateria)' }
/** Lo que está haciendo el Link, en dos palabras. */
export const FASES: Record<Fase, string> = { arrancando: 'Arrancando', sin_adaptador: 'Sin adaptador', oyendo: 'Oyendo', cable_ocupado: 'Cable ocupado', buscando: 'Buscando', leyendo: 'Leyendo', no_contesta: 'No contesta', dormido: 'Dormido', desconocido: 'Desconocido' }
/** Lo mismo, sabiendo además lo que le hicieron al cable: el Link tarda unas vueltas en dar por mudo al inversor. */
export const dichoLink = (d: Detalle): string => (d.link && d.puerto?.suelto ? 'Cable suelto' : d.link ? FASES[d.link.fase] : d.lector ? 'Lee esta consola' : 'Nadie lee')
