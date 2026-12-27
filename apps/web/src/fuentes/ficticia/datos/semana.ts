/** La agenda del equipo la calcula el servidor. En la versión ficticia no está en el menú: se ve en el prototipo. */
import { alrededor, enPalabras, MANANA, TARDE, type Tramo } from './dicho.ts'
import type { AusenciaS, Dicho, Hecho, Mensaje, OpcionS, PruebaS, SemanaS, SitioS, VisitaS } from '../../../datos/semana.ts'
export type * from '../../../datos/semana.ts'

const NO = 'En la versión de muestra no se puede.', no = async (): Promise<string> => NO, mal = async (): Promise<Hecho> => ({ mal: NO })
export const lunesDe = (d: number) => d
export const semanaDe = (_k: number): SemanaS | null => null
export const falloSemana = (_k: number): string | null => 'La agenda se ve en el prototipo.'
export const visitaEn = (_S: SemanaS, _id: string): VisitaS | null => null
export const propuestasDe: (casa: string) => Promise<OpcionS[] | string> = no
export const arreglosDe: (visita: string) => Promise<OpcionS[] | string> = no
export const urgenciaDe: (casa: string) => Promise<OpcionS[] | string> = no
export const cancelarDe: (visita: string, por: string) => Promise<OpcionS[] | string> = no
export const noViene: (tecnico: string, de: number, a: number, nota: string) => Promise<OpcionS[] | string> = no
export const descartarDe: (casa: string, motivos: string[], nota: string) => Promise<OpcionS | string> = no
export const probar: (casa: string, s: SitioS) => Promise<PruebaS | string> = no
export const acepta: (o: OpcionS) => Promise<Hecho> = mal
export const sinDia: (id: string, k: number) => Promise<Hecho> = mal
export const quitaAusencia: (id: AusenciaS['id'], k: number) => Promise<Hecho> = mal
export const recupera: (id: string, k: number) => Promise<Hecho> = mal
export const tramoDe = (q: Dicho, llega: number): Tramo | null => (q === 'dia' ? null : q === 'manana' ? MANANA : q === 'tarde' ? TARDE : alrededor(llega))
export const dichoDe = (t: Tramo | null): Dicho => (!t ? 'dia' : t === MANANA ? 'manana' : t === TARDE ? 'tarde' : 'hora')
export { enPalabras }
export const diceAl: (id: string, t: Tramo | null) => Promise<Hecho> = mal
export const confirma: (id: string, si: boolean) => Promise<Hecho> = mal
export const tardara: (id: string, minutos: number | null) => Promise<Hecho> = mal
export const paraCliente: (visita: string) => Promise<Mensaje | string> = no
export const paraTecnico: (tecnico: string, d: number) => Promise<Mensaje | string> = no
