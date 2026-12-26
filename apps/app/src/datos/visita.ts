import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen'
import { tomarFoto } from './camara'
import { claseDeFallo, conPendientes, crearCola, type Pendiente, type Rechazo } from './cola'
import { COPIA_VISITA, escribir, guardarCopia, leerCopia } from './copias'
import { fuente } from './origen'

const COLA = 'electsun.cola', RECHAZOS = 'electsun.rechazos'
const oyeEnvio = new Set<(p: Pendiente) => void>()
/** Una lista guardada. Si está rota se aparta, no se pisa: ahí puede haber trabajo recuperable a mano. */
async function lista<T>(clave: string): Promise<T[]> {
  const t = await AsyncStorage.getItem(clave)
  if (!t) return []
  try { return JSON.parse(t) as T[] } catch { await escribir(`${clave}.rota`, t); return [] }
}
const conArchivo = async (p: Pendiente): Promise<Pendiente> => (p.tipo === 'foto' ? { ...p, foto: { ...p.foto, uri: await almacen.leer(p.foto.clienteId, p.foto.uri) } } : p)
export const cola = crearCola({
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
let abierta = false
/** Recupera lo que quedó sin subir y lo intenta. Se puede llamar las veces que sea. */
export function abrirCola() {
  if (abierta) return
  abierta = true; void cola.vaciar()
  if (Platform.OS === 'web') addEventListener('online', () => void cola.vaciar())
  AppState.addEventListener('change', (s) => { if (s === 'active') void cola.vaciar() })
}
export const useCola = () => { useEffect(abrirCola, []); return useSyncExternalStore(cola.escuchar, cola.estado, cola.estado) }
const uuid = () => globalThis.crypto?.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (Math.random() * 16 >> (+c / 4))).toString(16))

/** Sin señal, o con la sesión vencida, vale lo guardado en el teléfono. */
export const valeLaCopia = (e: unknown) => ['red', 'sesion'].includes(claseDeFallo(e))

/** La visita del servidor, guardada en el teléfono; sin señal, la copia. */
export async function pedirVisita(id: string): Promise<Api.Visita> {
  try { const v = await fuente.pedir('visita', { id }); void guardarCopia(COPIA_VISITA + id, v); return v } catch (e) {
    const v = valeLaCopia(e) ? await leerCopia<Api.Visita>(COPIA_VISITA + id) : null
    if (v) return { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await almacen.leer(f.id, f.url) }))) }
    throw e
  }
}
export const guardarCopiaVisita = pedirVisita

/** Da por vistos los rechazos; las fotos que no entraron ya no se guardan. */
export async function olvidarRechazos(): Promise<void> {
  for (const { que } of await cola.olvidarRechazos()) if (que.tipo === 'foto') await almacen.borrar(que.foto.clienteId)
}

/**
 * Una visita que se puede hacer entera sin internet: se abre de la copia guardada, cada respuesta se guarda al momento
 * y sube cuando se puede. Las pantallas solo leen `visita` y llaman a estas funciones.
 */
export function useVisitaActiva(id: string) {
  const qc = useQueryClient(), estado = useCola()
  const q = useQuery({ queryKey: ['visita', id], networkMode: 'always', queryFn: () => pedirVisita(id) })
  // Lo enviado sale de la cola: antes de que desaparezca de la vista, se trae la versión del servidor.
  useEffect(() => { const f = async (p: Pendiente) => { if (p.visitaId === id) await qc.refetchQueries({ queryKey: ['visita', id] }) }; oyeEnvio.add(f); return () => { oyeEnvio.delete(f) } }, [id, qc])
  const visita = useMemo(() => (q.data ? conPendientes(q.data, estado.pendientes, new Date().toISOString()) : undefined), [q.data, estado.pendientes])
  const responder = useCallback((clave: string, valor: Api.Respuesta) => cola.agregar({ tipo: 'respuestas', visitaId: id, respuestas: { [clave]: valor } }), [id])
  const fotografiar = useCallback(async (campo: string, rotulo: string, tipo: Api.Foto['tipo']) => {
    const uri = await tomarFoto()
    if (!uri) return false
    const clienteId = uuid()
    // Sin sitio para el archivo la foto se manda igual, y se dice que no cierre la app.
    await almacen.guardar(clienteId, uri).catch(() => cola.fotoSinDisco(clienteId))
    await cola.agregar({ tipo: 'foto', visitaId: id, foto: { uri, tipo, rotulo, campo, clienteId } })
    return true
  }, [id])
  const quitarFoto = useCallback((foto: string) => cola.agregar({ tipo: 'quitarFoto', visitaId: id, id: foto }), [id])
  const anotar = useCallback((h: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'>) => cola.agregar({ tipo: 'hallazgo', visitaId: id, hallazgo: { ...h, clienteId: uuid() } }), [id])
  /** La lista entera de cambios de equipo, con su descripción para verla sin señal. */
  const cambiarEquipos = useCallback((cambios: Api.CambioEquipo[]) => cola.agregar({ tipo: 'cambios', visitaId: id, cambios }), [id])
  const guardado = { ...estado, pendientes: estado.pendientes.filter((p) => p.visitaId === id), rechazos: estado.rechazos.filter((r) => r.que.visitaId === id) }
  return { ...q, visita, cambiarEquipos, guardado, responder, fotografiar, quitarFoto, anotar, reintentar: cola.vaciar, olvidarRechazos }
}
