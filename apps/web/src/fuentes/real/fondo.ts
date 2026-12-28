/** Subir todo lo que se pueda, una vez, y decir cómo quedó. Es lo que corre con la app cerrada (`subir.ts`). */
import type { NombreApi } from '@electsun/contratos'
import { claseDeFallo, type EstadoCola, type Pendiente } from './cola.ts'
import { COPIA_DATO, guardarCopia } from './copias.ts'
import { disco } from './disco.ts'
import type { Fuente } from './fuente.ts'
import { anotaSubido } from './libreta.ts'
import type { crearAvisos } from './problemas.ts'
import { duenoDe, mismoAcceso, quienEra } from './sesion.ts'
import type { crearSubidas } from './subidas.ts'

/** `queda`: se vuelve a intentar más tarde. `para`: esa sesión no vale, y hasta que alguien entre no hay nada que intentar. */
export type Quedo = 'listo' | 'queda' | 'para'
interface Partes { fuente: Fuente; subidas: ReturnType<typeof crearSubidas>; avisos: ReturnType<typeof crearAvisos> }
/** Ya no va a hacer nada más por su cuenta: acabó, no hay red o la sesión no vale. Esperando a otra que envía, sigue. */
const quieta = (e: EstadoCola) => !e.enviando && (!e.pendientes.length || e.sinInternet || e.vencida)

/** Lo que cambia en las copias al subir algo de una visita, o de una instalación. */
const DE_VISITA: readonly NombreApi[] = ['visita', 'campoVisita'], DE_SISTEMA: readonly NombreApi[] = ['instalacion']
/**
 * Lo subido deja de estar en la cola, y las copias son de antes: abierta sin señal, la app enseñaría la visita como si no se hubiera hecho.
 * Se traen de nuevo solo las que ya estaban. Si no se puede, no pasa nada: se piden al abrir con señal.
 */
async function refresca(fuente: Fuente, yo: string, subido: readonly Pendiente[]) {
  const pide = new Map<string, () => Promise<unknown>>([['miAgenda||', () => fuente.pedir('miAgenda')]])
  for (const p of subido) for (const n of [...DE_VISITA, ...DE_SISTEMA]) pide.set(`${n}|${p.visitaId}|`, () => fuente.pedir(n, { id: p.visitaId }))
  await Promise.all([...pide].map(async ([k, trae]) => { try {
      if (!(await disco.getItem(COPIA_DATO + k))) return
      const v = await trae()
      // Si mientras tanto salió o entró otra persona, sus copias ya se borraron: no se vuelven a dejar.
      if ((await quienEra())?.id === yo) await guardarCopia(COPIA_DATO + k, v)
    } catch { /* se queda la que había */ } }))
}

export async function subeTodo({ fuente, subidas, avisos }: Partes, token: string): Promise<Quedo> {
  const era = await quienEra(), colas = [subidas.cola, avisos.cola], subido: Pendiente[] = []
  if (!token || !era || !duenoDe(era)) return 'para'
  fuente.ponerToken(token); fuente.alVencer(() => colas.forEach((c) => c.vencer()))
  try {
    // Solo sale con la sesión de su dueño y con el papel que tenía. Si algo de eso cambió, que lo resuelva la app al abrirse.
    if (!mismoAcceso(era, await fuente.pedir('yo'))) return 'para'
  } catch (e) { return claseDeFallo(e) === 'sesion' ? 'para' : 'queda' }
  subidas.alEnviar((p, r) => { subido.push(p); if (era.rol === 'tecnico') anotaSubido(era.id, p, r) })
  await Promise.all(colas.map(async (c) => {
    // Primero se lee lo guardado: antes de eso la cola parece vacía.
    await c.fotosEnEspera(); c.sesion(era.id); await c.vaciar()
    await new Promise<void>((si) => { const mira = () => { if (quieta(c.estado())) { deja(); si() } }, deja = c.escuchar(mira); mira() })
    c.cerrar()
  }))
  const E = colas.map((c) => c.estado())
  if (E.some((e) => e.vencida)) return 'para'
  if (subido.length) await refresca(fuente, era.id, subido)
  return E.some((e) => e.pendientes.length || e.sinDisco) ? 'queda' : 'listo'
}
