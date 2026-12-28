/**
 * Las funciones en prueba: las que se pueden apagar desde Ajustes. Es un modo de prueba y no una arquitectura. **Sacar una de aquí es
 * borrar su línea** de `EN_PRUEBA`: queda encendida para siempre, sin interruptor, sin tocar nada más. La API y la web preguntan aquí.
 *
 * Apagada quiere decir que no está: la API no manda sus datos ni sus avisos, lo que escribe en ella contesta 409 y sus tareas se paran.
 * Los datos se guardan enteros. `hoja` no tiene rutas propias: cambia qué plantilla se le da a la visita (`visita.ts`).
 */
import { z } from 'zod'
import type { NombreApi } from './rutas.ts'

export const Funcion = z.enum(['cotizaciones', 'cobros', 'planes', 'hoja'])
export type Funcion = z.infer<typeof Funcion>
export type GrupoFuncion = 'Negocio' | 'Mantenimiento'

export interface DeUnaFuncion {
  id: Funcion
  grupo: GrupoFuncion
  nombre: string
  /** Sus rutas: las que escriben contestan 409 y las que solo la leen contestan vacío. Una de dos funciones se para con cualquiera. */
  rutas: readonly NombreApi[]
  /** Sus pantallas: no salen en el menú y un enlace viejo lleva al inicio. */
  paginas: readonly string[]
  /** Sus tarjetas del catálogo (`@electsun/vistas`) y de los tableros. */
  tarjetas: readonly string[]
  /** Los avisos al teléfono que manda y el canal que los calla. */
  avisos: readonly string[]
  canales: readonly string[]
  /** Los cobros que se apuntan solos (`cuotas`): se paran con cualquiera de las que la nombre. */
  tareas: readonly 'cuotas'[]
}

/** Una función por línea, para que sacarla de prueba sea borrarla. */
export const EN_PRUEBA: readonly DeUnaFuncion[] = [
  { id: 'cotizaciones', grupo: 'Negocio', nombre: 'Cotizaciones', paginas: ['cotizaciones'], tarjetas: ['cotizaciones', 'cotizado'], avisos: ['cotizacion', 'respuesta'], canales: ['cotizaciones'], tareas: [], rutas: ['cotizaciones', 'listaCotizaciones', 'listaCotizacionesTodas', 'coberturaHallazgo', 'cotizarHallazgo', 'cotizarCliente', 'responderCotizacion', 'anotarRespuesta', 'deshacerRespuesta', 'asignarCotizacion', 'editarCotizacion', 'borrarCotizacion', 'enviarCotizacion', 'deshacerEnvio', 'cotizacionVista', 'apuntarCobro'] },
  { id: 'cobros', grupo: 'Negocio', nombre: 'Cobros', paginas: ['cobros', 'facturas'], tarjetas: ['cobros'], avisos: [], canales: [], tareas: ['cuotas'], rutas: ['cobros', 'facturas', 'listaFacturas', 'pagarFactura', 'deshacerPago', 'anularFactura', 'anotarComprobante', 'apuntarCobro', 'apuntarCuota', 'pararCuota'] },
  { id: 'planes', grupo: 'Mantenimiento', nombre: 'Planes', paginas: ['contratos'], tarjetas: ['contrato', 'contratos'], avisos: [], canales: [], tareas: ['cuotas'], rutas: ['editarContrato', 'pararCuota', 'apuntarCuota'] },
  { id: 'hoja', grupo: 'Mantenimiento', nombre: 'Formulario de mantenimiento', paginas: [], tarjetas: [], avisos: [], canales: [], tareas: [], rutas: [] },
]

/** Las tarjetas que juntan cosas de varias: cada una calla lo suyo por dentro y, sin ninguna, no sale. */
const MIXTAS: Record<string, readonly Funcion[]> = { dinero: ['cotizaciones', 'cobros', 'planes'] }

/** `apagadas`: las que alguien apagó. Lo que ya no está en la lista está siempre encendido. */
export const encendida = (f: Funcion, apagadas: readonly Funcion[] | ReadonlySet<Funcion>): boolean =>
  !(EN_PRUEBA.some((x) => x.id === f) && (apagadas instanceof Set ? apagadas.has(f) : (apagadas as readonly Funcion[]).includes(f)))

/** ¿Alguna de las apagadas tiene esto suyo? */
const deApagada = (que: 'rutas' | 'paginas' | 'tarjetas' | 'avisos' | 'canales' | 'tareas', x: string, apagadas: readonly Funcion[] | ReadonlySet<Funcion>): boolean =>
  EN_PRUEBA.some((f) => !encendida(f.id, apagadas) && (f[que] as readonly string[]).includes(x))
export const rutaApagada = (nombre: NombreApi, a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('rutas', nombre, a)
export const paginaApagada = (id: string, a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('paginas', id, a)
export const tarjetaApagada = (id: string, a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('tarjetas', id, a) || !!MIXTAS[id]?.every((f) => !encendida(f, a))
export const avisoApagado = (que: string, a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('avisos', que, a)
export const canalApagado = (canal: string, a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('canales', canal, a)
export const tareaParada = (t: 'cuotas', a: readonly Funcion[] | ReadonlySet<Funcion>) => deApagada('tareas', t, a)

export const Funciones = z.strictObject({ apagadas: z.array(Funcion) })
export type Funciones = z.infer<typeof Funciones>

/** Lo que solo ven quienes dan accesos: cuándo cambió cada una y qué deja de verse al apagarla. */
export const AjusteFuncion = z.strictObject({
  id: Funcion,
  grupo: z.enum(['Negocio', 'Mantenimiento']),
  nombre: z.string(),
  encendida: z.boolean(),
  /** La última vez que alguien la cambió. Nulo: está como vino. */
  cambio: z.strictObject({ quien: z.string(), cuando: z.iso.datetime() }).nullable(),
  /** Lo que hay dentro, con sus números: «3 cotizaciones esperando respuesta». */
  cuenta: z.array(z.string()),
  /** Lo que la empresa aún no ha contestado y la tiene en prueba. */
  preguntas: z.array(z.string()),
})
export type AjusteFuncion = z.infer<typeof AjusteFuncion>
export const AjustesFunciones = z.strictObject({ funciones: z.array(AjusteFuncion) })
export type AjustesFunciones = z.infer<typeof AjustesFunciones>
export const CambioFunciones = z.strictObject({ funciones: z.array(Funcion).min(1).max(4), encendida: z.boolean() })
export type CambioFunciones = z.infer<typeof CambioFunciones>
