import type { FaseLink, VistaLink } from '@electsun/contratos'
import { DeVerdad, Simulada } from '../ui/piezas'
import type { NombreSigno } from '../ui/Signo'
import type { Ficha } from './datos'

const FASES: Record<FaseLink, { texto: string; tono: 'bien' | 'aviso' | 'mal' | 'quieto' }> = {
  arrancando: { texto: 'Arrancando', tono: 'quieto' }, sin_adaptador: { texto: 'Sin adaptador', tono: 'aviso' }, oyendo: { texto: 'Oyendo el cable', tono: 'quieto' }, cable_ocupado: { texto: 'Cable ocupado', tono: 'aviso' },
  buscando: { texto: 'Buscando el inversor', tono: 'quieto' }, leyendo: { texto: 'Leyendo', tono: 'bien' }, no_contesta: { texto: 'El inversor no contesta', tono: 'mal' }, dormido: { texto: 'Inversor dormido', tono: 'quieto' }, desconocido: { texto: 'Inversor desconocido', tono: 'aviso' },
}
/** Qué se dice de un Link: si no contesta él, lo de su inversor ya no cuenta. */
export function como(f: Ficha): { texto: string; tono: 'bien' | 'aviso' | 'mal' | 'quieto'; signo: NombreSigno | null } {
  const x = f.esta && f.vista ? FASES[f.vista.fase] : { texto: f.porQue === 'otro_idioma' ? 'No es un Link, o es de otra versión' : f.porQue ? 'No contesta' : 'Conectando', tono: f.porQue ? 'mal' as const : 'quieto' as const }
  return { ...x, signo: x.tono === 'mal' ? 'falla' : x.tono === 'aviso' ? 'alerta' : x.tono === 'bien' ? 'listo' : null }
}
export const Sello = ({ o }: { o: VistaLink['origen'] | undefined }) => (o === 'real' ? <DeVerdad /> : o === 'emulado' ? <Simulada dicho="Simulado" /> : o === 'grabado' ? <Simulada dicho="Grabado" /> : null)
/** El modelo que consta. Si no se sabe cuál de la familia es, así se dice. */
export const inversorDe = (v: VistaLink | null) => (!v?.equipo ? null : v.modelo?.texto ?? ([v.equipo.marca, v.equipo.modelo].filter(Boolean).join(' ') || 'Desconocido'))
