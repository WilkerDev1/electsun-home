/** Los clientes del prototipo, sacados de su flota de ejemplo. Para ver las pantallas; se diseñan en el prototipo. */
import type { FichaCliente, FilaCliente, Enlace, EntradaContacto, Plata } from '../../../datos/clientes.ts'
import { FLOTA } from './flota.ts'
import type { Negocio } from './negocio.ts'

const nombres = () => [...new Set(FLOTA.map((x) => x.cliente))]
const filas = (): FilaCliente[] => nombres().map((nombre, i) => { const L = FLOTA.filter((x) => x.cliente === nombre); return { id: `k${i}`, nombre, contacto: null, telefono: null, correo: null, sistemas: L.map((x) => ({ id: x.id, nombre: x.nombre })), provincias: [...new Set(L.map((x) => x.provincia))], kwp: L.reduce((a, x) => a + x.kwp, 0), acceso: { estado: 'sin', correo: null, hace: null, vencido: false }, debe: [], vieja: 0, planes: { vigentes: 0, de: L.length }, ultima: null, proxima: null, alertas: 0, P: [] } })
export const filasClientes = (_S: Negocio, _p: Plata): FilaCliente[] | null => filas()
export const falloLista = (): string | null => null
export const fichaDeCliente = (_id: string, _S: Negocio, _p: Plata): FichaCliente | null => null
export const falloFichaCliente = (_id: string): string | null => 'La ficha del cliente se ve en el prototipo.'
export const guardaCliente = async (_id: string | null, _n: string, _c: EntradaContacto[]): Promise<{ id: string } | { mal: string }> => ({ mal: 'Aquí no se guarda.' })
export const invitaCliente = async (_id: string): Promise<Enlace | string> => 'Aquí no se invita.'
export const paraLlamar = (t: string | null) => t?.replace(/\D/g, '') || null
export const refresca = (_id: string) => {}
export const mesDe = (_d: number) => ''
export interface ParaCotizar { id: string; nombre: string; telefono: string | null; sistemas: { id: string; nombre: string }[] }
export const paraCotizar = (): ParaCotizar[] | null => filas()
export const DESDE = -365, HASTA = 182
export const mesesLinea = (): { dia: number; t: string; anio?: number }[] => []
