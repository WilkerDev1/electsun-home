/**
 * El índice de salud de la demostración, con las reglas y las frases del servidor (`apps/api/src/dominio/indice.ts`).
 * `test/demo.test.ts` compara las dos; si el servidor cambia una frase, la prueba lo dice.
 */
import type { Api } from '@electsun/contratos'

type Componente = Api.Salud['componentes'][number]
const PESOS = { produccion: 40, equipos: 25, bateria: 15, mantenimiento: 20 } as const
const ETIQUETAS = { produccion: 'Producción', equipos: 'Equipos y alarmas', bateria: 'Batería', mantenimiento: 'Mantenimiento' } as const
const componente = (clave: Componente['clave'], puntaje: number | null, explicacion: string): Componente =>
  ({ clave, etiqueta: ETIQUETAS[clave], peso: PESOS[clave], puntaje: puntaje === null ? null : Math.round(puntaje), explicacion })

export interface Estado {
  /** La nota que tiene este sistema de ejemplo cuando nada falla. */
  nota: number
  conBateria: boolean
  /** Sin monitoreo no hay datos del equipo. */
  sinDatos: boolean
  peor: 'aviso' | 'critica' | null
}
/** De la nota de ejemplo se deduce cuánto produce: así los renglones suman lo que dice el total. */
export function componentes({ nota, conBateria, sinDatos, peor }: Estado): Componente[] {
  const peso = conBateria ? 100 : 85, resto = 25 * 100 + 20 * 100 + (conBateria ? 15 * 100 : 0)
  const razon = 0.5 + (0.4 * Math.min(100, Math.max(0, (nota * peso - resto) / PESOS.produccion))) / 100
  // La nota sale de la razón con la cuenta del servidor, para que redondee igual.
  const p = razon >= 0.9 ? 100 : razon <= 0.5 ? 0 : ((razon - 0.5) / 0.4) * 100
  return [
    componente('produccion', sinDatos ? null : p, sinDatos ? 'Faltan datos: 0 de 20 días necesarios.' : `Produce el ${Math.round(razon * 100)} % de lo esperado.`),
    componente('equipos', sinDatos ? null : peor === 'critica' ? 0 : peor === 'aviso' ? 60 : 100,
      sinDatos ? 'Sin datos del equipo en las últimas 24 horas.' : peor === 'critica' ? 'Hay una falla activa.' : peor === 'aviso' ? 'Hay un aviso activo.' : 'Sin fallas activas.'),
    ...(conBateria ? [componente('bateria', sinDatos ? null : 100, sinDatos ? 'La batería no informa su salud.' : '98 % de salud según la batería.')] : []),
    componente('mantenimiento', 100, 'Al día.'),
  ]
}
export function indice(cs: Componente[], tope: boolean): Pick<Api.Salud, 'puntaje' | 'estado' | 'resumen' | 'componentes'> {
  const conDato = cs.filter((c) => c.puntaje !== null)
  const peso = (x: Componente[]) => x.reduce((s, c) => s + c.peso, 0)
  if (!cs.length || peso(conDato) < peso(cs) * 0.6) return { puntaje: null, estado: 'desconocida', resumen: 'Sin datos suficientes.', componentes: cs }
  let puntaje = Math.round(conDato.reduce((s, c) => s + c.peso * c.puntaje!, 0) / peso(conDato))
  if (tope) puntaje = Math.min(puntaje, 74)
  const estado = puntaje >= 90 ? 'bien' : puntaje >= 75 ? 'atencion' : 'revisar'
  const bajo = [...conDato].sort((a, b) => a.puntaje! - b.puntaje!)[0]!
  const parcial = conDato.length < cs.length ? ` (con ${conDato.length} de ${cs.length} datos)` : ''
  return { puntaje, estado, resumen: (estado === 'bien' && bajo.puntaje! >= 90 ? 'Todo en orden.' : bajo.explicacion) + parcial, componentes: cs }
}
