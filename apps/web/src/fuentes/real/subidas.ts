/** La cola de verdad: lo que el técnico hizo, guardado en el teléfono y subido cuando se puede. Base de las visitas. */
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen.ts'
import { entradaDe } from './campo.ts'
import { claseDeFallo, crearCola, type Pendiente, type Rechazo } from './cola.ts'
import { COPIA_VISITA, escribir, guardarCopia, leerCopia } from './copias.ts'
import { disco } from './disco.ts'
import { ErrorDatos, type Fuente } from './fuente.ts'

const COLA = 'electsun.cola', RECHAZOS = 'electsun.rechazos', NOMBRES = 'electsun.hallazgos'
/** Una lista guardada. Si está rota se aparta, no se pisa: ahí puede haber trabajo recuperable a mano. */
async function lista<T>(clave: string): Promise<T[]> {
  const t = await disco.getItem(clave)
  if (!t) return []
  try { return JSON.parse(t) as T[] } catch { await escribir(`${clave}.rota`, t); return [] }
}
const conArchivo = async (p: Pendiente): Promise<Pendiente> => (p.tipo === 'foto' ? { ...p, foto: { ...p.foto, uri: await almacen.leer(p.foto.clienteId, p.foto.uri) } } : p)

/** Cómo se llama en el servidor lo que nació en este aparato. Se guardan los últimos: solo hace falta mientras quede algo suyo en la cola. */
const apuntados = async () => JSON.parse((await disco.getItem(NOMBRES)) ?? '{}') as Record<string, string>
const apunta = async (aqui: string, alli: string) => { if (aqui !== alli) await disco.setItem(NOMBRES, JSON.stringify(Object.fromEntries([...Object.entries(await apuntados()), [aqui, alli]].slice(-400)))) }
/** La foto de una avería suelta se hace antes de que el servidor le ponga nombre: se guarda con el del teléfono, y al subir se cambia por el suyo. */
export const DE_AQUI = 'hallazgo:@'
async function conNombre(p: Pendiente & { tipo: 'foto' }): Promise<Pendiente & { tipo: 'foto' }> {
  if (!p.foto.campo.startsWith(DE_AQUI)) return p
  const id = (await apuntados())[p.foto.campo.slice(DE_AQUI.length)]
  // Su avería no entró: la foto sube igual, sin ella.
  return { ...p, foto: { ...p.foto, campo: id ? `hallazgo:${id}` : '' } }
}
/** Ya estaba enviada: un envío que llegó pero cuya respuesta se perdió. */
const yaEnviada = (e: unknown) => { if (!(e instanceof ErrorDatos && e.codigo === 'enviada')) throw e; return null }

export function crearSubidas(fuente: Fuente) {
  const oyeEnvio = new Set<(p: Pendiente, r: unknown) => void>()
  const cola = crearCola({
    async enviar(p) {
      const id = p.visitaId; let r: unknown = null
      switch (p.tipo) {
        case 'respuestas': r = await fuente.pedir('responder', { id, entrada: { respuestas: p.respuestas } }); break
        case 'campo': r = await fuente.pedir('guardarCampo', { id, entrada: entradaDe(p.datos, p.hecho) }); break
        case 'foto': { const f = await fuente.subirFoto(id, (await conNombre(p)).foto); await almacen.pasar(p.foto.clienteId, f.id).catch(() => {}); await apunta(p.foto.clienteId, f.id); r = f; break }
        case 'quitarFoto': await fuente.pedir('borrarFoto', { id: (await apuntados())[p.id] ?? p.id }); break
        case 'cambios': r = await fuente.pedir('guardarCambios', { id, entrada: p.cambios.map(({ descripcion: _d, ...c }) => c) }); break
        case 'cambio': r = await fuente.pedir('agregarCambio', { id, entrada: p.cambio }); break
        case 'quitarCambio': r = await fuente.pedir('quitarCambio', { id: p.id }); break
        case 'hecho': await fuente.pedir('marcar', { entrada: p.hecho }); break
        case 'desmarcar': await fuente.pedir('desmarcar', { id: p.id }); break
        case 'empezar': r = await fuente.pedir('empezarVisita', { id }); break
        case 'preparar': r = await fuente.pedir('prepararVisita', { id, entrada: p.entrada }); break
        case 'noPuedo': await fuente.pedir('noPuedo', { entrada: p.ausencia }); break
        // Primero el informe: si le falta algo, la visita no se da por terminada. La hora es la del técnico, no la de cuando hubo señal.
        case 'enviar': r = await fuente.pedir('enviarVisita', { id }).catch(yaEnviada); await fuente.pedir('marcar', { entrada: p.termine }); break
        case 'hallazgo': { const h = await fuente.pedir('anotarHallazgo', { id, entrada: p.hallazgo }); await apunta(p.hallazgo.clienteId, h.id); r = h }
      }
      // Ya está en el servidor: un fallo al refrescar la pantalla no lo devuelve a la cola.
      await Promise.all([...oyeEnvio].map((f) => f(p, r))).catch(() => {})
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
    alEnviar(f: (p: Pendiente, r: unknown) => void) { oyeEnvio.add(f); return () => { oyeEnvio.delete(f) } },
    /** La visita del servidor, guardada en el teléfono; sin señal, la copia. */
    async pedirVisita(id: string): Promise<Api.Visita> {
      try { const v = await fuente.pedir('visita', { id }); void guardarCopia(COPIA_VISITA + id, v); return v } catch (e) {
        const v = valeLaCopia(e) ? await leerCopia<Api.Visita>(COPIA_VISITA + id) : null
        if (v) return { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await almacen.leer(f.id, f.url) }))) }
        throw e
      }
    },
    /** Da por vistos los rechazos; las fotos que no entraron ya no se guardan. */
    async olvidarRechazo(r: Rechazo): Promise<void> { if (await cola.olvidarRechazo(r) && r.que.tipo === 'foto') await almacen.borrar(r.que.foto.clienteId) },
    async olvidarRechazos(): Promise<void> {
      for (const { que } of await cola.olvidarRechazos()) if (que.tipo === 'foto') await almacen.borrar(que.foto.clienteId)
    },
  }
}
/** Sin señal, o con la sesión vencida, vale lo guardado en el teléfono. */
export const valeLaCopia = (e: unknown) => ['red', 'sesion'].includes(claseDeFallo(e))
