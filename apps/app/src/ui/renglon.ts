import type { Api } from '@electsun/contratos'
import type { ColorTema } from '@electsun/tokens'
import { sitio } from '@/formato'
import type { NombreIcono } from './trazos'

/** El icono de una alerta sale de su asunto, nunca del texto. */
export const ICONO_ASUNTO: Record<Api.Asunto, NombreIcono> = {
  apagon: 'torre', voltaje_calle: 'torre', suelto_de_calle: 'torre', sin_conexion: 'sinConexion', bateria_baja: 'bateria', bateria_caliente: 'bateria', bateria_sin_lectura: 'bateria', inversor_caliente: 'inversor', falla_equipo: 'critica', aviso_equipo: 'aviso', garantia: 'documento', contrato: 'documento',
}
export interface Renglon { icono: NombreIcono; color: ColorTema; texto: string; segundo: string | null; /** Calmado: solo dice. Aviso: hay algo que hacer. Urgente: hay que escribirnos ya. */ clase: 'calmado' | 'aviso' | 'urgente' }

type Vista = Pick<Api.Situacion, 'tono' | 'casa' | 'calle'>
/** En el apagón y con poca batería la frase ya cuenta qué pasa y hasta cuándo alcanza: aquí solo queda qué hacer. */
function queHacer(s: Vista, a: Api.Alerta, escena?: Api.Escena): string {
  // «Sin datos desde…» ya está dicho arriba: queda qué mirar.
  if (a.asunto === 'sin_conexion' && a.accion === 'revisar_breaker') return `Revisa el internet ${sitio(escena).deEl}`
  if (a.asunto !== 'apagon' && a.asunto !== 'bateria_baja') return a.detalle
  if (s.casa === 'apagada') return s.calle === 'no_tiene' ? 'Vuelve sola cuando el sol cargue la batería' : 'Todo vuelve solo cuando llegue la luz'
  return a.asunto === 'bateria_baja' ? 'Apaga lo que no necesites' : 'No tienes que hacer nada'
}

/**
 * Qué decir debajo de la frase, siempre en el mismo sitio: si está bien y si hay que hacer algo.
 * En una falla, lo primero que se pregunta uno: si hay luz y si se puede tocar. Lo dice el servidor en la alerta.
 * No repite la frase, que ya dice hasta cuándo alcanza. No decide nada: el tono, la alerta que manda y su acción los trae el servidor.
 */
export function renglonDe(s: Vista, alerta: Api.Alerta | undefined, averia: string | null = null, /** «hace 26 min». */ empezo?: string, escena?: Api.Escena): Renglon | null {
  if (averia && !alerta) return { icono: 'llave', color: 'critico', texto: averia, segundo: null, clase: 'aviso' }
  if (alerta ? alerta.accion === 'contactar' && s.tono === 'urgente' : s.tono === 'urgente') return { icono: 'critica', color: 'critico', texto: alerta?.detalle ?? 'Escríbenos para revisarlo.', segundo: [averia, alerta && empezo ? `Empezó ${empezo}` : null].filter(Boolean).join('. ') || null, clase: 'urgente' }
  // Dormido no es callado: cada noche es así, y mañana sigue solo.
  if (!alerta && s.tono === 'descanso') return { icono: 'luna', color: 'tinta', texto: 'Vuelve solo cuando salga el sol', segundo: null, clase: 'calmado' }
  if (!alerta) return s.tono === 'bien' ? { icono: 'listo', color: 'tinta', texto: 'Todo bien', segundo: null, clase: 'calmado' } : null
  const hacer = s.tono === 'urgente' || alerta.accion !== 'ninguna'
  return { icono: hacer ? ICONO_ASUNTO[alerta.asunto] : s.casa === 'apagada' ? 'info' : 'listo', color: hacer ? 'atencion' : 'tinta', texto: queHacer(s, alerta, escena), segundo: averia, clase: hacer ? 'aviso' : 'calmado' }
}
