/** El prototipo no tiene visitas por validar: la oficina no las ve. */
import type { Item } from './flota.ts'
import type { HallazgoV } from './visita.ts'
export interface PorValidar { id: string; x: Item; tecnico: string; dia: number; hora: number; tarde: 'cancelada' | 'reasignada' | null }
export interface Validacion { pendientes: { id: string; texto: string }[]; resueltos: { id: string; texto: string }[]; nota: string | null; dicho: boolean | null; quien: string | null; otros: { quien: string; hora: number; resueltos: { id: string; texto: string }[]; pendientes: { id: string; texto: string }[]; nota: string | null }[]; tarde: string | null; faltan: string[]; averias: Pick<HallazgoV, 'id' | 'titulo' | 'severidad' | 'nota' | 'queda'>[]; fotos: { id: string; url: string; rotulo: string }[]; resumen: string; salud: number | null }
export const porValidar = (): PorValidar[] => [], validacionDe = (_id: string): Validacion | null => null
export const publicaVisita = async (_id: string, _o: { resumen: string; salud: number | null; motivo?: string; resueltos?: string[] }): Promise<string | null> => null
