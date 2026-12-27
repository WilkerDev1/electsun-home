/** Índice de salud: cuatro componentes visibles y el total como resumen (informe de apps, sección 5). */
import type { Api } from '@electsun/contratos'

type Componente = Api.Salud['componentes'][number]
export const PESOS = { produccion: 40, equipos: 25, bateria: 15, mantenimiento: 20 } as const
const ETIQUETAS = { produccion: 'Producción', equipos: 'Equipos y alarmas', bateria: 'Batería', mantenimiento: 'Mantenimiento' } as const

const componente = (clave: Componente['clave'], puntaje: number | null, explicacion: string): Componente =>
  ({ clave, etiqueta: ETIQUETAS[clave], peso: PESOS[clave], puntaje: puntaje === null ? null : Math.round(puntaje), explicacion })

/**
 * `dias`: producción real y esperada de cada día que sirve para comparar en los últimos 30; `sol`, si lo esperado sale del
 * sol que hubo ese día. `llenos`: los que no sirven, por tener la batería llena.
 */
export function produccion(dias: { real: number; esperado: number; sol?: boolean }[], llenos = 0, supuesto: Api.Supuesto[] = []): Componente {
  if (dias.length < 20 && dias.length + llenos >= 20) return componente('produccion', null, 'La batería se llena casi a diario y los paneles se frenan: no se puede saber cuánto más darían.')
  if (dias.length < 20) return componente('produccion', null, `Faltan datos: ${dias.length} de 20 días necesarios.`)
  const razon = dias.reduce((s, d) => s + d.real, 0) / dias.reduce((s, d) => s + d.esperado, 0)
  const p = razon >= 0.9 ? 100 : razon <= 0.5 ? 0 : ((razon - 0.5) / 0.4) * 100
  // Con casi todos los días medidos ya se puede decir contra qué.
  const contra = dias.filter((d) => d.sol).length >= 20 ? 'lo que daba el sol de estos días' : 'lo esperado'
  return componente('produccion', p, `Produce el ${Math.round(razon * 100)} % de ${contra}${supuesto.includes('inclinacion') ? ', suponiendo los paneles en horizontal' : supuesto.length ? ', suponiendo los paneles hacia el sur' : ''}.`)
}

/** `peor`: la falla activa más grave del equipo (sin contar red pública ni comunicación). Nulo `dato` = sin monitoreo. */
export function equipos(dato: boolean, peor: 'aviso' | 'critica' | null): Componente {
  if (!dato) return componente('equipos', null, 'Sin datos del equipo en las últimas 24 horas.')
  if (peor === 'critica') return componente('equipos', 0, 'Hay una falla activa.')
  if (peor === 'aviso') return componente('equipos', 60, 'Hay un aviso activo.')
  return componente('equipos', 100, 'Sin fallas activas.')
}

export function bateria(soh: number | null, alerta: boolean): Componente {
  if (soh === null) return componente('bateria', null, 'La batería no informa su salud.')
  const tramo = (x: number, x0: number, x1: number, y0: number, y1: number) => y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
  const p = soh >= 90 ? 100 : soh >= 80 ? tramo(soh, 80, 90, 70, 100) : soh > 70 ? tramo(soh, 70, 80, 40, 70) : 40
  return componente('bateria', alerta ? Math.min(p, 60) : p, `${Math.round(soh)} % de salud según la batería${alerta ? ' y tiene un aviso activo' : ''}.`)
}

/** `vence`: fecha en que tocaba la siguiente visita. Nulo = nunca visitado. */
export function mantenimiento(vence: string | null, hoy: string): Componente {
  if (vence === null) return componente('mantenimiento', null, 'Aún no hay visitas registradas.')
  const atraso = (Date.parse(hoy) - Date.parse(vence)) / 86_400_000
  if (atraso <= 0) return componente('mantenimiento', 100, 'Al día.')
  return componente('mantenimiento', atraso <= 30 ? 70 : 40, `Mantenimiento vencido hace ${atraso} días.`)
}

/** Con algo grave sin arreglar no se pasa de aquí, midan lo que midan los paneles. */
export const TOPE_GRAVE = 74

export function indice(componentes: Componente[], tope: boolean): Pick<Api.Salud, 'puntaje' | 'estado' | 'resumen' | 'componentes'> {
  const conDato = componentes.filter((c) => c.puntaje !== null)
  const peso = (cs: Componente[]) => cs.reduce((s, c) => s + c.peso, 0)
  if (!componentes.length || peso(conDato) < peso(componentes) * 0.6) {
    return { puntaje: null, estado: 'desconocida', resumen: 'Sin datos suficientes.', componentes }
  }
  let puntaje = Math.round(conDato.reduce((s, c) => s + c.peso * c.puntaje!, 0) / peso(conDato))
  if (tope) puntaje = Math.min(puntaje, TOPE_GRAVE)
  const estado = puntaje >= 90 ? 'bien' : puntaje >= 75 ? 'atencion' : 'revisar'
  const bajo = [...conDato].sort((a, b) => a.puntaje! - b.puntaje!)[0]!
  const resumen = estado === 'bien' && bajo.puntaje! >= 90 ? 'Todo en orden' : bajo.explicacion
  const parcial = conDato.length < componentes.length ? ` (con ${conDato.length} de ${componentes.length} datos)` : ''
  return { puntaje, estado, resumen: resumen + parcial, componentes }
}
