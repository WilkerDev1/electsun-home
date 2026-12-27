/** El prototipo no tiene a quién contarle nada: la hoja se ve, y la lista sale vacía. */
export const HAY_PROBLEMAS = false
export type Contado = 'enviado' | 'guardado' | { mal: string }
export type Estado = 'abiertos' | 'arreglados'
export interface Aviso {
  id: string; quien: string; papel: string; texto: string
  pantalla: string; sistemaId: string | null; sistema: string | null
  cuando: string; foto: string | null; arreglado: string | null
  agente: string; tamano: string; tema: 'dia' | 'noche'; conSenal: boolean; version: string
  errores: { que: string; codigo: number | null; veces: number; cuando: string }[]
}
export const contar = async (_texto: string, _foto: Blob | null): Promise<Contado> => 'enviado'
export const oyeContados = (_f: () => void) => () => {}
export const porContar = () => '0|'
export const reintentaContar = () => {}
export const quienCuenta = () => ''
export const contados = (_estado: Estado, _paginas = 1): { L: Aviso[]; total: number; quedan: number; mas: boolean } | string | null => ({ L: [], total: 0, quedan: 0, mas: false })
export const cuantosQuedan = (): number | null => null
export const marcaArreglado = async (_id: string, _si: boolean): Promise<string | null> => null
