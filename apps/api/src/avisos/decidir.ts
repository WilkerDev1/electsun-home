/**
 * Qué le llega a cada quien de cada sistema y con cuánto ruido (`docs/avisos.md`). Toda la decisión está aquí y no toca la
 * base: la usan apuntar, liberar, mandar, entregar y `GET /sistemas/:id/avisos`. Si puede ver el sistema no se mira aquí.
 */
import { Api } from '@electsun/contratos'
import { diaLocal, horaDelDia, inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'

type Tema = Api.TemaAviso
type Modo = Api.ModoAviso
type Regla = Api.ReglaAvisos

/** Lo del trabajo: no depende del sistema ni del nivel, salvo `nada`. */
export const esDeTrabajo = (t: Tema) => t === 'visitas' || t === 'cotizaciones' || t === 'solicitudes'

const nivel = (fallas: Modo, apagones: Modo, bateria: Modo, conexion: Modo, otros: Modo, trabajo: Modo = 'suena'): Record<Tema, Modo> =>
  ({ fallas, apagones, bateria, conexion, otros, visitas: trabajo, cotizaciones: trabajo, solicitudes: trabajo })

export const NIVELES: Record<Api.NivelAviso, Record<Tema, Modo>> = {
  todo: nivel('suena', 'suena', 'suena', 'suena', 'calla'),
  importante: nivel('suena', 'calla', 'calla', 'calla', 'no'),
  grave: nivel('suena', 'no', 'no', 'no', 'no'),
  nada: nivel('no', 'no', 'no', 'no', 'no', 'no'),
}

const regla = (n: Api.NivelAviso, noche = false): Regla => ({ nivel: n, cambios: {}, noche })
/** La general de fábrica de cada papel. */
export const GENERAL_DE: Record<Api.Rol, Regla> = { cliente: regla('todo'), tecnico: regla('importante'), administrador: regla('grave') }
/** La de los míos: todo, y también de noche. */
export const MIOS: Regla = regla('todo', true)
export const NOCHE: Api.NocheAvisos = { desde: 21 * 60, hasta: 7 * 60 }

export interface Grupo { id: string; nombre: string; regla: Regla; criterio: Api.CriterioGrupo }
/** Lo que ha elegido uno, tal como está guardado. */
export interface Suyas {
  /** Nulas: las de fábrica. */
  general: Regla | null
  mios: Regla | null
  /** Nula: de noche suena igual que de día. */
  noche: Api.NocheAvisos | null
  pausa: Date | null
  sistemas: ReadonlyMap<string, { regla: Regla | null; mio: boolean }>
  grupos: readonly Grupo[]
}
export const SIN_ELEGIR: Suyas = { general: null, mios: null, noche: NOCHE, pausa: null, sistemas: new Map(), grupos: [] }

/** Lo que un filtro mira de un sistema. Para una lista basta el `id`. */
export interface DeUnSistema { id: string; tipo?: Api.TipoSistema; provincia?: string | null; tecnicos?: readonly string[] }

export const recoge = (c: Api.CriterioGrupo, s: DeUnSistema): boolean => (c.de === 'lista' ? c.sistemas.includes(s.id)
  : (c.tipo === undefined || c.tipo === s.tipo) && (c.provincia === undefined || c.provincia === s.provincia) && (c.tecnicoId === undefined || !!s.tecnicos?.includes(c.tecnicoId)))

export const modoDe = (r: Regla, t: Tema): Modo => r.cambios[t] ?? NIVELES[r.nivel][t]
export const CUANTO_AVISA: Record<Modo, number> = { no: 0, calla: 1, suena: 2 }
const elQueMas = (a: Modo, b: Modo) => (CUANTO_AVISA[b] > CUANTO_AVISA[a] ? b : a)

export interface Decision {
  /** De todos los temas; los del trabajo salen siempre de la general. */
  modos: Record<Tema, Modo>
  mio: boolean
  /** Qué regla manda en lo del sistema. */
  de: Api.AvisosDeSistema['de']
  /** Los que lo recogen, manden o no. */
  grupos: { id: string; nombre: string }[]
  /** Si lo que no es grave suena también de noche: lo del sistema y lo del trabajo. */
  noche: { sistema: boolean; trabajo: boolean }
  /** El aviso de la oficina de un apagón general: lo apaga callar los apagones o `nada`, no el nivel `grave`. */
  apagonGeneral: Modo
}

/** `sistema` nulo: un aviso que no es de ninguno, con la general. */
export function decidir(rol: Api.Rol, suyas: Suyas, sistema: DeUnSistema | null): Decision {
  const general = suyas.general ?? GENERAL_DE[rol]
  const suyo = sistema ? suyas.sistemas.get(sistema.id) : undefined
  const mio = !!suyo?.mio
  const grupos = sistema ? suyas.grupos.filter((g) => recoge(g.criterio, sistema)) : []
  // La del sistema; si no, la de los míos; si no, las de sus grupos; si no, la general.
  const [de, reglas]: [Decision['de'], Regla[]] = suyo?.regla ? ['sistema', [suyo.regla]]
    : mio ? ['mios', [suyas.mios ?? MIOS]]
    : grupos.length ? ['grupo', grupos.map((g) => g.regla)]
    : ['general', [general]]
  const modos = Object.fromEntries(Api.TemaAviso.options.map((t) => [t, esDeTrabajo(t) ? modoDe(general, t) : reglas.map((r) => modoDe(r, t)).reduce(elQueMas)])) as Record<Tema, Modo>
  return {
    modos, mio, de, grupos: grupos.map(({ id, nombre }) => ({ id, nombre })),
    noche: { sistema: !suyas.noche || reglas.some((r) => r.noche), trabajo: !suyas.noche || general.noche },
    apagonGeneral: general.cambios.apagones ?? (general.nivel === 'nada' ? 'no' : 'suena'),
  }
}

/** Cuándo acaba la noche en la que cae `t`. Nulo: no es de noche. Puede cruzar las 12. */
export function finDeNoche(t: Date, n: Api.NocheAvisos | null): Date | null {
  if (!n || n.desde === n.hasta) return null
  const m = Math.floor(horaDelDia(t, ZONA) * 60 + 0.001)
  if (!(n.desde < n.hasta ? m >= n.desde && m < n.hasta : m >= n.desde || m < n.hasta)) return null
  const hoy = diaLocal(t, ZONA)
  return new Date(inicioDia(m < n.hasta ? hoy : sumarDias(hoy, 1), ZONA).getTime() + n.hasta * 60_000)
}

/** Para lo que suena y no es grave: hasta cuándo esperar, por la pausa o por la noche. Nulo: puede sonar ya. */
export function esperaHasta(suyas: Suyas, ahora: Date, suenaDeNoche: boolean): Date | null {
  if (suyas.pausa && suyas.pausa > ahora) return suyas.pausa
  return suenaDeNoche ? null : finDeNoche(ahora, suyas.noche)
}

/** El canal de Android: por cómo suena, no por de qué va. */
export function canalDe(que: Api.QueAviso, tema: Tema, modo: Modo, mio: boolean): Api.CanalAviso {
  if (modo === 'calla') return 'silencio'
  if (que === 'prueba') return 'aviso'
  if (esDeTrabajo(tema)) return 'trabajo'
  if (mio) return 'mio'
  return que === 'falla' ? 'grave' : 'aviso'
}
