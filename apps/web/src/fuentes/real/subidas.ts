/** La cola de verdad: lo que el técnico hizo, guardado en el teléfono y subido cuando se puede. Base de las visitas. */
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen.ts'
import { claseDeFallo, crearCola, type Pendiente, type Rechazo } from './cola.ts'
import { COPIA_VISITA, escribir, guardarCopia, leerCopia } from './copias.ts'
import { disco } from './disco.ts'
import type { Fuente } from './fuente.ts'

const COLA = 'electsun.cola', RECHAZOS = 'electsun.rechazos'
/** Una lista guardada. Si está rota se aparta, no se pisa: ahí puede haber trabajo recuperable a mano. */
async function lista<T>(clave: string): Promise<T[]> {
  const t = await disco.getItem(clave)
  if (!t) return []
  try { return JSON.parse(t) as T[] } catch { await escribir(`${clave}.rota`, t); return [] }
}
const conArchivo = async (p: Pendiente): Promise<Pendiente> => (p.tipo === 'foto' ? { ...p, foto: { ...p.foto, uri: await almacen.leer(p.foto.clienteId, p.foto.uri) } } : p)

export function crearSubidas(fuente: Fuente) {
  const oyeEnvio = new Set<(p: Pendiente) => void>()
  const cola = crearCola({
    async enviar(p) {
      if (p.tipo === 'respuestas') await fuente.pedir('responder', { id: p.visitaId, entrada: { respuestas: p.respuestas } })
      else if (p.tipo === 'foto') { const f = await fuente.subirFoto(p.visitaId, p.foto); await almacen.pasar(p.foto.clienteId, f.id).catch(() => {}) }
      else if (p.tipo === 'quitarFoto') await fuente.pedir('borrarFoto', { id: p.id })
      else if (p.tipo === 'cambios') await fuente.pedir('guardarCambios', { id: p.visitaId, entrada: p.cambios.map(({ descripcion: _d, ...c }) => c) })
      else await fuente.pedir('anotarHallazgo', { id: p.visitaId, entrada: p.hallazgo })
      // Ya está en el servidor: un fallo al refrescar la pantalla no lo devuelve a la cola.
      await Promise.all([...oyeEnvio].map((f) => f(p))).catch(() => {})
    },
    async guardar({ pendientes, rechazos }) { await escribir(COLA, JSON.stringify(pendientes)); await escribir(RECHAZOS, JSON.stringify(rechazos)) },
    async leer() {
      const [pendientes, rechazos] = await Promise.all([lista<Pendiente>(COLA), lista<Rechazo>(RECHAZOS)])
      return { pendientes: await Promise.all(pendientes.map(conArchivo)), rechazos }
    },
  })
  return {
    cola,
    /** Avisa de cada envío que llegó, para traer la versión del servidor antes de que lo pendiente deje de verse. */
    alEnviar(f: (p: Pendiente) => void) { oyeEnvio.add(f); return () => { oyeEnvio.delete(f) } },
    /** La visita del servidor, guardada en el teléfono; sin señal, la copia. */
    async pedirVisita(id: string): Promise<Api.Visita> {
      try { const v = await fuente.pedir('visita', { id }); void guardarCopia(COPIA_VISITA + id, v); return v } catch (e) {
        const v = valeLaCopia(e) ? await leerCopia<Api.Visita>(COPIA_VISITA + id) : null
        if (v) return { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await almacen.leer(f.id, f.url) }))) }
        throw e
      }
    },
    /** Da por vistos los rechazos; las fotos que no entraron ya no se guardan. */
    async olvidarRechazos(): Promise<void> {
      for (const { que } of await cola.olvidarRechazos()) if (que.tipo === 'foto') await almacen.borrar(que.foto.clienteId)
    },
  }
}
/** Sin señal, o con la sesión vencida, vale lo guardado en el teléfono. */
export const valeLaCopia = (e: unknown) => ['red', 'sesion'].includes(claseDeFallo(e))
