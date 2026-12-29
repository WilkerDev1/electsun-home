/**
 * Qué se avisa, a quién puede llegarle y con cuánta prisa: esta tabla y los números de abajo. Qué quiere cada quien, en
 * `decidir.ts`. `test/notificaciones.test.ts` la comprueba por papel.
 */
import { createHash } from 'node:crypto'
import { Api } from '@electsun/contratos'
import { GOLPE_CALLE } from '../dominio/entradas.ts'
import { inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'
import type { Decision } from './decidir.ts'

export interface Regla {
  /** A quién puede llegarle. Además tiene que poder ver aquello de lo que habla, y quererlo (`decidir.ts`). */
  a: readonly Api.Rol[]
  tema: Api.TemaAviso
  gravedad: Api.Alerta['gravedad']
  /** Minutos que se deja pasar antes de decirlo: lo que se abre y se cierra, o se mueve dos veces, no avisa. */
  espera: number
  /** Horas que vale: después ya no se dice. Las visitas y cotizaciones caducan con su día. */
  vale: number
}
const regla = (tema: Api.TemaAviso, a: readonly Api.Rol[], x: Partial<Regla> = {}): Regla => ({ a, tema, gravedad: 'info', espera: 0, vale: 72, ...x })
const TODOS = ['cliente', 'tecnico', 'administrador'] as const

export const REGLAS: Record<Api.QueAviso, Regla> = {
  // Con la regla general, a la oficina solo mientras no haya visita puesta.
  falla: regla('fallas', TODOS, { gravedad: 'critica', espera: 5, vale: 24 }),
  apagon: regla('apagones', TODOS, { gravedad: 'aviso', espera: 5, vale: 12 }),
  luz: regla('apagones', TODOS, { vale: 12 }),
  // De un apagón general, a la oficina uno solo que dice cuántos.
  apagon_general: regla('apagones', ['administrador'], { gravedad: 'aviso', espera: 5, vale: 12 }),
  // Hay luz y el inversor no la toma. Tarda unos minutos en volver solo después de un corte.
  suelto: regla('apagones', TODOS, { gravedad: 'aviso', espera: 7, vale: 12 }),
  bateria: regla('bateria', TODOS, { gravedad: 'aviso', espera: 5, vale: 12 }),
  conexion: regla('conexion', TODOS, { gravedad: 'aviso', espera: 5, vale: 24 }),
  aviso: regla('otros', TODOS, { gravedad: 'aviso', espera: 5, vale: 24 }),
  visita_puesta: regla('visitas', ['cliente'], { espera: 5 }),
  visita_asignada: regla('visitas', ['tecnico'], { espera: 5 }),
  visita_cambiada: regla('visitas', ['cliente', 'tecnico'], { espera: 5 }),
  visita_quitada: regla('visitas', ['tecnico'], { espera: 5 }),
  manana: regla('visitas', ['cliente', 'tecnico']),
  cotizacion: regla('cotizaciones', ['cliente']),
  respuesta: regla('cotizaciones', ['administrador']),
  solicitud: regla('solicitudes', ['administrador']),
  // La que pide uno mismo desde los ajustes: sale sin mirar qué eligió.
  prueba: regla('otros', TODOS, { vale: 1 }),
}

/** Los temas que tienen algo para ese papel. */
export const temasDe = (rol: Api.Rol): Api.TemaAviso[] => {
  const suyos = new Set(Object.entries(REGLAS).flatMap(([que, r]) => (que !== 'prueba' && r.a.includes(rol) ? [r.tema] : [])))
  return Api.TemaAviso.options.filter((t) => suyos.has(t))
}

/** Cómo le llega a quien decidió `d`. */
export const modoDeAviso = (que: Api.QueAviso, d: Decision): Api.ModoAviso => (que === 'apagon_general' ? d.apagonGeneral : d.modos[REGLAS[que].tema])

/**
 * De qué avisa una alerta abierta, si de algo. Lo que es solo informativo no avisa (ni la inestabilidad de la red), salvo el
 * apagón; tampoco lo de garantías y contratos.
 */
export function queDeAlerta(a: { asunto: Api.Asunto; gravedad: Api.Alerta['gravedad']; codigo: string }): 'falla' | 'apagon' | 'suelto' | 'bateria' | 'conexion' | 'aviso' | null {
  if (a.asunto === 'apagon') return 'apagon'
  if (a.asunto === 'suelto_de_calle') return 'suelto'
  if (a.gravedad === 'critica') return 'falla'
  if (a.asunto === 'sin_conexion') return 'conexion'
  if (a.asunto === 'bateria_baja') return 'bateria'
  return a.gravedad === 'info' || a.codigo === GOLPE_CALLE || a.asunto === 'garantia' || a.asunto === 'contrato' ? null : 'aviso'
}

/** A qué hora se dice lo de mañana, y desde cuál ya no se apunta: es tarde para que suene. */
export const HORA_DE_MANANA = 18
export const HASTA_DE_MANANA = 21
/** Por persona y día. Lo de los míos lleva su propia cuenta. */
export const TOPE_AL_DIA = { grave: 20, normal: 8, calla: 30 }
/** Más fallas que estas de una vez se cuentan en un solo aviso. */
export const FALLAS_SUELTAS = 3
/** Con estos sistemas sin red a la vez, es un apagón general. */
export const APAGON_GENERAL = 5

/** Cuando acaba ese día. */
export const finDelDia = (dia: string) => inicioDia(sumarDias(dia, 1), ZONA)

/** El número del aviso: sale de quién y de por qué, así que es el mismo si se vuelve a apuntar en otro servidor. */
export const numeroDe = (usuarioId: string, llave: string): number => createHash('sha256').update(`${usuarioId}|${llave}`).digest().readUIntBE(0, 6) + 1

/** Cómo estaba una visita para alguien. */
export interface SuVisita { dia: string; desde: number | null; hasta: number | null }
export interface DatosAviso {
  /** En un reintento: las sesiones de los teléfonos a los que no llegó. Sin él, todos. */
  faltan?: string[]
  /** De una visita: lo que sabía antes de este aviso y lo que dice. Nulo: nada. */
  sabia?: SuVisita | null
  dice?: SuVisita | null
  /** Habla de varias fallas. */
  varias?: boolean
  /** Las alertas que juntó, para saber si ya se leyeron. */
  refs?: string[]
  /** La sesión desde la que se marcó visto: a ese aparato no hace falta decírselo. */
  menos?: string
  /** Espera a que acabe la noche o la pausa: si cambia sus ajustes, se vuelve a mirar. */
  aplazado?: boolean
  /** Contra qué tope del día contó al salir. Se apunta entonces: con los ajustes de después no se sabría cómo llegó. */
  bolsa?: string
}
