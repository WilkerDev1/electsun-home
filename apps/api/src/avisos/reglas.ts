/**
 * Qué se avisa, a quién y con cuánta prisa. Todo lo que se decide de eso está en esta tabla y en los números de abajo;
 * `test/notificaciones.test.ts` la comprueba por papel.
 */
import { createHash } from 'node:crypto'
import type { Api } from '@electsun/contratos'
import { diaLocal, horaDelDia, inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'

export interface Regla {
  /** Quién lo recibe. Además tiene que poder ver aquello de lo que habla. */
  a: readonly Api.Rol[]
  canal: Api.CanalAviso
  gravedad: Api.Alerta['gravedad']
  /** Minutos que se deja pasar antes de decirlo: lo que se abre y se cierra, o se mueve dos veces, no avisa. */
  espera: number
  /** Horas que vale: después ya no se dice. Las visitas y cotizaciones caducan con su día. */
  vale: number
}
const regla = (canal: Api.CanalAviso, a: readonly Api.Rol[], x: Partial<Regla> = {}): Regla => ({ a, canal, gravedad: 'info', espera: 0, vale: 72, ...x })

export const REGLAS: Record<Api.QueAviso, Regla> = {
  // Cliente, técnico y oficina; a la oficina, solo mientras no haya visita puesta.
  falla: regla('fallas', ['cliente', 'tecnico', 'administrador'], { gravedad: 'critica', espera: 5, vale: 24 }),
  apagon: regla('apagones', ['cliente'], { gravedad: 'aviso', espera: 5, vale: 12 }),
  luz: regla('apagones', ['cliente'], { vale: 12 }),
  // De un apagón general, a la oficina uno solo que dice cuántos.
  apagon_general: regla('apagones', ['administrador'], { gravedad: 'aviso', espera: 5, vale: 12 }),
  visita_puesta: regla('visitas', ['cliente'], { espera: 5 }),
  visita_asignada: regla('visitas', ['tecnico'], { espera: 5 }),
  visita_cambiada: regla('visitas', ['cliente', 'tecnico'], { espera: 5 }),
  visita_quitada: regla('visitas', ['tecnico'], { espera: 5 }),
  manana: regla('visitas', ['cliente', 'tecnico']),
  cotizacion: regla('cotizaciones', ['cliente']),
  respuesta: regla('cotizaciones', ['administrador']),
  solicitud: regla('solicitudes', ['administrador']),
}

/** La gravedad que despierta de noche, y la que se calla avisando. */
export const GRAVE: Api.Alerta['gravedad'] = 'critica'
export const canalGrave = (c: Api.CanalAviso) => Object.values(REGLAS).some((r) => r.canal === c && r.gravedad === GRAVE)
/** Los canales que tiene algo para ese papel. */
export const canalesDe = (rol: Api.Rol): Api.CanalAviso[] => [...new Set(Object.values(REGLAS).filter((r) => r.a.includes(rol)).map((r) => r.canal))]

/** De noche, de 9 pm a 7 am, solo lo grave. */
export const DE_NOCHE = 21
const DE_DIA = 7
/** A qué hora se dice lo de mañana. */
export const HORA_DE_MANANA = 18
/** Por persona y día. */
export const TOPE_AL_DIA = { grave: 20, normal: 8 }
/** Más fallas que estas de una vez se cuentan en un solo aviso. */
export const FALLAS_SUELTAS = 3
/** Con estos sistemas sin red a la vez, es un apagón general. */
export const APAGON_GENERAL = 5

export const esDeNoche = (t: Date) => { const h = horaDelDia(t, ZONA); return h >= DE_NOCHE || h < DE_DIA }
/** Las siete que vienen. */
export const alAmanecer = (t: Date): Date => {
  const hoy = diaLocal(t, ZONA)
  return new Date(inicioDia(horaDelDia(t, ZONA) < DE_DIA ? hoy : sumarDias(hoy, 1), ZONA).getTime() + DE_DIA * 3_600_000)
}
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
}
