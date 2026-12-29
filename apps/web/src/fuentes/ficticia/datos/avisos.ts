/** El gemelo ficticio de `src/datos/avisos.ts`: vive en memoria. */
import type { AvisosDeSistema, Criterio, MisAvisos, Modo, Nivel, Regla, SistemaAvisa, Tema } from '../../../datos/avisos.ts'
import { aplica, decide, type Cambio } from '../../../ui/avisos.ts'
import { mirando, negar } from '../../../ui/mirar.ts'
import { tecnicoDeItem } from './app.ts'
import { FLOTA } from './flota.ts'

const T: Tema[] = ['fallas', 'apagones', 'bateria', 'conexion', 'otros', 'visitas', 'solicitudes'], nivel = (...M: Modo[]) => Object.fromEntries(T.map((t, i) => [t, M[Math.min(i, M.length - 1)]!]))
const NIVELES = { todo: nivel('suena', 'suena', 'suena', 'suena', 'calla', 'suena'), importante: nivel('suena', 'calla', 'calla', 'calla', 'no', 'suena'), grave: nivel('suena', 'no', 'no', 'no', 'no', 'suena'), nada: nivel('no') }
const regla = (n: Nivel, noche = false): Regla => ({ nivel: n, cambios: {}, noche })

const L: SistemaAvisa[] = FLOTA.map((x) => ({ id: x.id, nombre: x.nombre, sub: [x.sector, x.provincia].filter(Boolean).join(', '), tipo: x.tipo, provincia: x.provincia, tecnico: tecnicoDeItem(x) }))
let A: MisAvisos = { temas: T.map((tema) => ({ tema, grave: tema === 'fallas' })), niveles: NIVELES, general: regla('grave'), mios: { sistemas: L.slice(0, 1).map(({ id, nombre }) => ({ id, nombre })), regla: regla('todo', true) }, grupos: [], sistemas: [], noche: { desde: 1260, hasta: 420 }, pausa: null, aparatos: { n: 1, despierta: true } }
const oyen = new Set<() => void>()
export const oye = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
export const cuenta = (): unknown => A
export const sistemasAvisan = () => L
export const misAvisos = (): MisAvisos | string | null => A
export const avisosDeSistema = (id: string): AvisosDeSistema | string | null => { const s = L.find((q) => q.id === id); return s ? decide(A, s) : null }
export const grupoDe = (a: MisAvisos, id: string) => a.grupos.find((g) => g.id === id)

const pon = (c: Cambio) => { if (mirando) return negar(); A = aplica(A, c, L); oyen.forEach((f) => f()) }
export const ponGeneral = (d: Extract<Cambio, { que: 'general' }>['d'], _seguro?: boolean) => pon({ que: 'general', d })
export const ponSistema = (s: { id: string; nombre: string }, d: Extract<Cambio, { que: 'sistema' }>['d'], _seguro?: boolean) => pon({ que: 'sistema', id: s.id, nombre: s.nombre, d })
export const ponGrupo = (id: string | null, d: { nombre: string; criterio: Criterio; regla: Regla }, _seguro?: boolean) => pon({ que: 'grupo', id: id ?? `g${Date.now()}`, d })
export const borraGrupo = (id: string) => pon({ que: 'grupo', id, d: null })
export const sinSubir = () => false
export const pruebaAviso = async (): Promise<number | string> => A.aparatos.n
export const dicePausa = (a: MisAvisos): string | null => (a.pausa ? 'mañana, 7:00 am' : null)
export const enHoras = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString()
export const alasH = (_h: number) => enHoras(12)
