import type { EstadoInversor } from '@electsun/contratos'
import type { Detalle } from './datos'

/**
 * Cómo se llama cada estado del inversor. Es la única tabla: la tarjeta, la ficha, el cable y la frase dicen el que él publica
 * en su registro, que el perfil traduce a uno de estos. «Normal» no presume red: así lo publica un Deye aun en un apagón.
 */
const ESTADOS: Record<EstadoInversor, string> = {
  espera: 'En espera', comprobando: 'Comprobando la red', en_red: 'Normal', autoconsumo: 'Alimentando el consumo', cargando: 'Cargando la batería', descargando: 'Usando la batería',
  respaldo: 'En respaldo', aislado: 'Desconectado de la red', falla: 'En falla', actualizando: 'Actualizándose',
}
/** Nulo: está apagado y no contesta. */
export const nombreEstado = (e: EstadoInversor | null) => (e === null ? 'En reposo' : ESTADOS[e])
export const esEstado = (x: unknown): x is EstadoInversor => typeof x === 'string' && x in ESTADOS

/** Por debajo de esto no hay movimiento que contar: el mismo ruido que descuentan los inversores y la app. */
export const QUIETO_W = 50
/** De noche, sin sol y con la batería en reposo, no está trabajando ni averiado: descansa. */
export const descansa = (d: Detalle) => d.sol.elevacion <= 0 && (d.inversor.estado === null || d.inversor.estado === 'espera' || d.inversor.estado === 'en_red') && Math.abs(d.bateria?.potencia ?? 0) < QUIETO_W

/** Qué dice de sí el inversor y, si no mueve energía, por qué. */
export function estadoInversor(d: Detalle): { nombre: string; porque: string | null } {
  const { inversor: i } = d, nombre = nombreEstado(i.estado)
  const porque = descansa(d) ? 'en reposo hasta que salga el sol' : i.estado === 'falla' ? (d.fallas.includes('aislamiento') ? 'por la fuga a tierra' : d.codigos.find((c) => c.gravedad === 'critica')?.texto.toLowerCase() ?? null)
    : i.estado === null ? (d.bateria ? 'sin batería ni red' : 'le falta sol') : i.rendimiento !== null ? null : !d.red.presente && !d.bateria ? 'sin red no puede producir' : i.comprobando !== null ? 'antes de conectarse' : 'casi nada que mover'
  return { nombre, porque }
}
