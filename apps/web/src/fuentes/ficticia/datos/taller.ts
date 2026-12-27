/** Completar un sistema es cosa del servidor: en la versión de muestra se edita sobre el mismo dibujo y al taller no se llega. */
import type { Item } from './flota.ts'
import { instalacionDe, type Perfil } from './instalacion.ts'
import type { Dicho, EquipoT, Pendiente, QueEquipo, Sitio, StringT, Tension } from '../../../datos/taller.ts'
import type { Falta, Id, Instalacion, Servicio } from '../../../instalacion/motor.ts'
export type * from '../../../datos/taller.ts'

export const TALLER = false
export const TOPE: Record<QueEquipo, number> = { inversor: 60, panel: 500, bateria: 100 }
export const equiposDe = (_p: Perfil, _q: QueEquipo): EquipoT[] => []
export const ponEquipo = (p: Perfil, _q: QueEquipo, id: Id | null): [Perfil, Id] => [p, id ?? '']
export const ponCantidad = (p: Perfil, _id: Id, _n: number): Perfil => p
export const ponPuesto = (p: Perfil, _id: Id, _dia: string): Perfil => p
export const igualesA = (_p: Perfil, _id: Id): Id[] => []
export const ponIguales = (p: Perfil, _s: string, _id: Id, _n: number): Perfil => p
export const ponSerie = (p: Perfil, _id: Id, _s: string): Perfil => p
export const quitaEquipo = (p: Perfil, _id: Id): Perfil => p
export const totales = (_p: Perfil): { kwp: number | null; kw: number | null; kwh: number | null } => ({ kwp: null, kw: null, kwh: null })
export const conHuecos = (p: Perfil): Instalacion => instalacionDe(p)
export const esHueco = (_p: Perfil, _id: Id): QueEquipo | null => null
export const deVerdad = (_p: Perfil, F: Falta[]): Falta[] => F
export const stringsDe = (_p: Perfil, _panel: Id): StringT[] => []
export const ponStrings = (p: Perfil, _panel: Id, _L: StringT[]): Perfil => p
export const atajosDe = (_p: Perfil, _panel: Id): StringT[][] => []
export const tensionDe = (_p: Perfil, _panel: Id, _s: Pick<StringT, 'enSerie' | 'inversorId'>): Tension => ({ frio: null, tope: null, min: null, trabaja: null })
export const cuantasEntradas = (_p: Perfil, _inversor: Id | null): number => 12
export const servicioDe = (p: Perfil): Servicio => ({ voltaje: null, fases: null, amperios: null, medicionNeta: null, ...p.servicio })
export const ponServicio = (p: Perfil, _s: Partial<Servicio>): Perfil => p
export const pinzaDe = (_p: Perfil): Id | null => null
export const ponPinzaDe = (p: Perfil, _id: Id): Perfil => p
export const pendientesDe = (_x: Item, _p: Perfil, _e: unknown, _F: Falta[]): Pendiente[] => []
export const perdidosDe = (_p: Perfil): { id: string; porque: string; quien: string }[] => []
export const incompleto = (_p: Perfil): boolean => false
export const sitioDe = (_x: Item): Sitio | null => null
export const ponSitio = async (_x: Item, _d: Partial<Sitio>): Promise<string | null> => 'En la versión de muestra no se puede.'
export const dichoDe = (_x: Item, _inversor: Id | null): { id: string; cuando: string; L: Dicho[] } | null => null
export const usaLoDicho = async (_x: Item, _escaneo: string, _campos: string[]): Promise<string | null> => 'En la versión de muestra no se puede.'
