/**
 * Qué me avisa el teléfono: lo general, los míos, mis grupos y los sistemas con regla propia (`docs/avisos.md`). Lo que se cambia se ve
 * al momento y sale por `fuentes/real/avisos.ts`; sin señal espera en el aparato. Las reglas son de cada persona.
 */
import type { Api } from '@electsun/contratos'
import { conHora, deTs, local, msDe } from '../fuentes/real/adaptar/tiempo.ts'
import { cola, conCuenta, encola, idDe, alRechazar, parado, sube } from '../fuentes/real/avisos.ts'
import { porque } from '../fuentes/real/fuente.ts'
import { ahoraMs, alPublicar, falloDe, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { aplica, decide, type Cambio } from '../ui/avisos.ts'
import { mirando, negar } from '../ui/mirar.ts'
import { tecnicoDeItem } from './app.ts'
import { FLOTA } from './flota.ts'
import { decir } from './negocio.ts'

export type Tema = Api.TemaAviso
export type Modo = Api.ModoAviso
export type Nivel = Api.NivelAviso
export type Regla = Api.ReglaAvisos
export type Noche = Api.NocheAvisos
export type Grupo = Api.GrupoAvisos
export type Criterio = Grupo['criterio']
export type MisAvisos = Api.AjustesAvisos
export type AvisosDeSistema = Api.AvisosDeSistema
/** Lo que un filtro mira de un sistema, y con qué se busca. `provincia` y `tecnico` nulos: no los tiene. */
export interface SistemaAvisa { id: string; nombre: string; sub: string; tipo: Api.TipoSistema; provincia: string | null; tecnico: string | null }

export { oye } from '../fuentes/real/avisos.ts'
/** Para saber si cambió algo sin comparar listas. */
export const cuenta = () => cola()

let S: { de: unknown; L: SistemaAvisa[] } = { de: null, L: [] }
/** Los que puedo ver, por su nombre. */
export function sistemasAvisan(): SistemaAvisa[] {
  if (S.de !== FLOTA) S = { de: FLOTA, L: FLOTA.map((x) => ({ id: x.id, nombre: x.nombre, sub: [x.sector, x.provincia].filter(Boolean).join(', '), tipo: x.tipo as Api.TipoSistema, provincia: x.provincia === 'Sin provincia' ? null : x.provincia, tecnico: tecnicoDeItem(x) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })) }
  return S.L
}
conCuenta((A, c) => aplica(A, c, sistemasAvisan()))
alRechazar((t) => decir(t))
alPublicar(() => void sube())

let M: { de: unknown; con: unknown; v: MisAvisos } | null = null
/** Lo elegido, con lo que aún no ha subido. Nulo mientras no llega; si no va a llegar, por qué. */
export function misAvisos(): MisAvisos | string | null {
  const de = leer('ajustesAvisos', {}, 60_000), con = cola(); if (!de) return falloDe('ajustesAvisos')?.message ?? null
  if (M?.de !== de || M.con !== con) M = { de, con, v: con.reduce((A, c) => aplica(A, c, sistemasAvisan()), de) }
  return M.v
}
/** Lo de un sistema. Con algo por subir se calcula aquí; si no, lo dice el servidor. */
export function avisosDeSistema(id: string): AvisosDeSistema | string | null {
  const A = misAvisos(); if (!A || typeof A === 'string') return A
  const s = sistemasAvisan().find((q) => q.id === id), dicho = leer('avisosDeSistema', { id }, 60_000)
  return (cola().length ? null : dicho) ?? (s ? decide(A, s) : null)
}
export const grupoDe = (A: MisAvisos, id: string) => A.grupos.find((g) => g.id === idDe(id))

const pon = (c: Cambio) => { if (mirando) return negar(); encola(c) }
export const ponGeneral = (d: Extract<Cambio, { que: 'general' }>['d'], seguro?: boolean) => pon({ que: 'general', d, seguro })
export const ponSistema = (s: { id: string; nombre: string }, d: Extract<Cambio, { que: 'sistema' }>['d'], seguro?: boolean) => pon({ que: 'sistema', id: s.id, nombre: s.nombre, d, seguro })
/** `id` nulo: uno nuevo. */
export const ponGrupo = (id: string | null, d: { nombre: string; criterio: Criterio; regla: Regla }, seguro?: boolean) => pon(id ? { que: 'grupo', id: idDe(id), d, seguro } : { que: 'grupo', id: `nuevo-${crypto.randomUUID()}`, nuevo: true, d, seguro })
export const borraGrupo = (id: string) => pon({ que: 'grupo', id: idDe(id), d: null })

/** Hay cambios que no han podido subir. */
export const sinSubir = () => parado()
/** Un aviso a mis teléfonos. Devuelve cuántos son, o por qué no se pudo. */
export async function pruebaAviso(): Promise<number | string> { try { return (await mandar('probarAviso', {})).aparatos } catch (e) { return porque(e) } }

/** Hasta cuándo dura la pausa, en palabras. Nulo: no hay. */
export function dicePausa(A: MisAvisos): string | null {
  if (!A.pausa || Date.parse(A.pausa) <= hora.ms) return null
  const t = deTs(A.pausa, hora.zona); return t.dia === hora.dia + 1 ? conHora(t, t.dia).replace('Hoy', 'mañana') : conHora(t, hora.dia).replace('Hoy', 'hoy')
}
/** El momento en que acaba una pausa de tantas horas, o la próxima vez que sean las `h`. */
export const enHoras = (n: number) => new Date(ahoraMs() + n * 3_600_000).toISOString()
export function alasH(h: number) { const ms = ahoraMs(), t = local(ms, hora.zona); return new Date(msDe(t.h < h ? t.dia : t.dia + 1, h, hora.zona)).toISOString() }
