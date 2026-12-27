/** El gemelo ficticio de `src/datos/vinculo.ts`: en el prototipo no hay ningún Link que vincular. */
import type { Candidato, Destino, Direccion, Marcha, Pedido } from '../../../datos/vinculo.ts'

export type { Pedido }
export const usePedido = (): Pedido | null => null
export const ponPedido = (_p: Pedido | null) => {}
export const leerEnlace = (_t: string): { linkId: string; codigo: string | null } | null => null
export const escribirLink = (t: string) => t.toUpperCase()
export const puedeQuitar = () => false
export const puedeEscanear = () => false
export const candidatos = (_q: string, _n = 6): { lista: Candidato[]; mas: number } => ({ lista: [], mas: 0 })
export const destinoDe = (id: string): Destino => ({ id, nombre: '—', falta: null, inversores: [], links: [], cabe: false })
export const cercanos = (): { linkId: string; inversor: string | null; senal: number | null; simulado: boolean }[] => []
export const buscaCercanos = () => {}
export const vincula = async (_s: string, _q: { linkId: string; codigo: string; metodo: 'qr' | 'wifi' | 'manual'; inversor?: string }): Promise<string | null> => null
export const desvincula = async (_s: string, _l: string): Promise<string | null> => null
export const direccionesDe = (_s: string, _l: string): Direccion[] => []
export const asignaDirecciones = async (_s: string, _l: string, _c: { idModbus: number; inversorId: string }[]): Promise<string | null> => null
export const marchaDe = (_s: string, _l: string): Marcha => ({ detectado: null, lectura: null, detectados: false, leidos: false, enLinea: false, distinto: null, duerme: false })
export const miraMarcha = (_s: string) => {}
