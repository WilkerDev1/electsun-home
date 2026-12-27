/** El prototipo no tiene cuentas: las pantallas no enseñan nada que se pueda cambiar. */
export const HAY_CUENTAS = false
export type Rol = 'tecnico' | 'administrador'
export type Clase = 'tecnico' | 'oficina' | 'administrador'
export interface Cuenta { id: string; nombre: string; correo: string; telefono: string | null; rol: Rol; clase: Clase; provincias: string[]; fuera: boolean; conClave: boolean; estado: string; yo: boolean }
export interface Datos { nombre: string; correo: string; telefono: string; clase: Clase; provincias: string[] }
export interface Pendiente { porSoltar: number; confirmadas: number; enCurso: number; sistemas: number }
export interface Enlace { url: string; vence: string }
export interface Cambio { id: string; soltadas: number; enCurso: number }
export const cuentas = (): Cuenta[] | null => null
export const daAccesos = () => false
export const guardaZona = async (_id: string, _d: { telefono?: string | null; provincias?: string[] }): Promise<Cambio | { mal: string }> => ({ mal: '' })
export const guardaCuenta = async (_id: string | null, _d: Datos): Promise<Cambio | { mal: string }> => ({ mal: '' })
export const enlaceDe = async (_id: string): Promise<Enlace | string> => ''
export const pendienteDe = async (_id: string): Promise<Pendiente | string> => ''
export const ponAcceso = async (_id: string, _activo: boolean): Promise<Cambio | { mal: string }> => ({ mal: '' })
export const mensajeEquipo = (q: Enlace) => q.url
export const marcable = (_t: string | null) => ''
