/** Crear un sistema es cosa del servidor: en la versión de muestra se ve en el prototipo. */
import type { Borrador, Creado, FichaC, PlantillaId, QueEquipo } from '../../../datos/alta.ts'
import type { Tipo } from './modelo.ts'
export type * from '../../../datos/alta.ts'

const L = new Map<string, Borrador>()
export const borradorDe = (cliente: string): Borrador => L.get(cliente) ?? { id: `alta-${cliente}`, cliente, plantilla: null, generador: false, bypass: false, nombre: '', lat: null, lon: null, provincia: null, sector: '', referencia: '', escena: 'casa', inversor: null, panel: null, bateria: null, uso: null, tecnico: '', desde: '' }
export const guardaBorrador = (b: Borrador) => { L.set(b.cliente, b) }
export const olvidaBorrador = (cliente: string) => { L.delete(cliente) }
export const hayBorrador = (cliente: string) => L.has(cliente)
export const tipoDe = (p: PlantillaId): Tipo => (p === 'inyeccion' ? 'inyeccion' : p === 'aislado' ? 'aislado' : 'hibrido')
export const buscaEquipo = (_q: QueEquipo, _t: Tipo | null, _b: string): FichaC[] | null => []
export const falloCatalogo = (): string | null => null
export const ubicaEnlace = async (_e: string): Promise<{ lat: number; lon: number } | { mal: string }> => ({ mal: 'En la versión de muestra no se abren enlaces. Pega las coordenadas' })
export const creaSistema = async (_b: Borrador, _n: string): Promise<Creado> => ({ mal: 'En la versión de muestra no se puede.' })
