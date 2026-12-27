import type { EstadoInversor } from '@electsun/contratos'
import type { Detalle, Vista } from '../datos'
import { vistaDe, type Manifiesto } from './Equipo'

/** Qué luz enseña cada equipo. Una sola tabla: la tarjeta, la ficha y el selector dicen lo mismo, en la simulada y en la de verdad. */
export type Luz = 'luz-bien' | 'luz-bien:sin_calle' | 'luz-espera' | 'luz-aviso' | 'luz-falla' | null
interface Dice { estado: EstadoInversor | null; avisos: readonly { gravedad: string; clase: string }[] }
/** Lo que está contando, sin colores: para ponerle además una forma. */
export function gravedadDe({ estado, avisos }: Dice): 'falla' | 'aviso' | null {
  if (estado === null) return null
  return estado === 'falla' || avisos.some((a) => a.gravedad === 'critica') ? 'falla' : avisos.some((a) => a.gravedad !== 'info') ? 'aviso' : null
}
/** Cada marca enciende lo que tiene: la que no trae luz de espera, o una propia para un apagón, usa la de siempre. */
export function luzDe(m: Manifiesto | null, pieza: string | null, d: Dice): Luz {
  const { estado, avisos } = d, g = gravedadDe(d)
  if (estado === null) return null
  if (g === 'falla') return 'luz-falla'
  // Un apagón no es una avería suya: si tiene cómo decirlo aparte, así lo dice.
  if ((estado === 'respaldo' || estado === 'aislado') && pieza && m?.piezas[pieza]?.luces?.['luz-bien']?.sin_calle && avisos.every((a) => a.clase === 'red' || a.gravedad === 'info')) return 'luz-bien:sin_calle'
  if (g === 'aviso') return 'luz-aviso'
  if ((estado === 'espera' || estado === 'comprobando') && vistaDe(m, pieza)?.capas['luz-espera']) return 'luz-espera'
  return estado === 'comprobando' ? 'luz-aviso' : 'luz-bien'
}
export const diceDe = (d: Detalle): Dice => ({ estado: d.inversor.estado, avisos: d.codigos })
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
export const FASES: Record<Fase, string> = { arrancando: 'Arrancando', sin_adaptador: 'Sin adaptador', oyendo: 'Oyendo', cable_ocupado: 'Cable ocupado', buscando: 'Buscando', leyendo: 'Leyendo', no_contesta: 'Sin respuesta', dormido: 'En reposo', desconocido: 'Desconocido' }
/** Lo mismo, sabiendo además lo que le hicieron al cable: el Link tarda unas vueltas en dar por mudo al inversor. */
export const dichoLink = (d: Detalle): string => (d.link && !d.radio?.activa && d.puerto?.suelto ? 'Cable desconectado' : d.link ? FASES[d.link.fase] : d.lector ? 'Lee esta consola' : 'Nadie lee')
