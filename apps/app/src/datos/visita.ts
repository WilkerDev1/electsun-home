import AsyncStorage from '@react-native-async-storage/async-storage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import type { Api } from '@electsun/contratos'
import { almacen } from './almacen'
import { tomarFoto } from './camara'
import { conPendientes, crearCola, type Pendiente } from './cola'
import { fuente } from './consultas'
import { ErrorDatos } from './fuente'

const COLA = 'electsun.cola', COPIA = 'electsun.visita.'
const oyeEnvio = new Set<(p: Pendiente) => void>()
const cola = crearCola({
  async enviar(p) {
    if (p.tipo === 'respuestas') await fuente.pedir('responder', { id: p.visitaId, entrada: { respuestas: p.respuestas } })
    else if (p.tipo === 'foto') { const f = await fuente.subirFoto(p.visitaId, p.foto); await almacen.pasar(p.foto.clienteId, f.id) }
    else if (p.tipo === 'quitarFoto') await fuente.pedir('borrarFoto', { id: p.id })
    else if (p.tipo === 'cambios') await fuente.pedir('guardarCambios', { id: p.visitaId, entrada: p.cambios.map(({ descripcion: _d, ...c }) => c) })
    else await fuente.pedir('anotarHallazgo', { id: p.visitaId, entrada: p.hallazgo })
    await Promise.all([...oyeEnvio].map((f) => f(p)))
  },
  guardar: (p) => AsyncStorage.setItem(COLA, JSON.stringify(p)).catch(() => {}),
  async leer() { const p = JSON.parse((await AsyncStorage.getItem(COLA)) ?? '[]') as Pendiente[]; return Promise.all(p.map(async (x) => (x.tipo === 'foto' ? { ...x, foto: { ...x.foto, uri: await almacen.leer(x.foto.clienteId, x.foto.uri) } } : x))) },
  esRed: (e) => !(e instanceof ErrorDatos) || e.estado === 0 || e.estado >= 500,
})
let abierta = false
/** Recupera lo que quedó sin subir y lo intenta. Se puede llamar las veces que sea. */
export function abrirCola() {
  if (abierta) return
  abierta = true; void cola.abrir()
  if (Platform.OS === 'web') addEventListener('online', () => void cola.vaciar())
  AppState.addEventListener('change', (s) => { if (s === 'active') void cola.vaciar() })
}
export const useCola = () => { useEffect(abrirCola, []); return useSyncExternalStore(cola.escuchar, cola.estado, cola.estado) }
const uuid = () => globalThis.crypto?.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (Math.random() * 16 >> (+c / 4))).toString(16))

/** La visita del servidor, guardada en el teléfono; sin señal, la copia. */
export async function pedirVisita(id: string): Promise<Api.Visita> {
  try { const v = await fuente.pedir('visita', { id }); void AsyncStorage.setItem(COPIA + id, JSON.stringify(v)).catch(() => {}); return v } catch (e) {
    const c = e instanceof ErrorDatos && e.estado === 0 ? await AsyncStorage.getItem(COPIA + id) : null
    if (c) { const v = JSON.parse(c) as Api.Visita; return { ...v, fotos: await Promise.all(v.fotos.map(async (f) => ({ ...f, url: await almacen.leer(f.id, f.url) }))) } }
    throw e
  }
}
export const guardarCopiaVisita = pedirVisita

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
    await almacen.guardar(clienteId, uri); await cola.agregar({ tipo: 'foto', visitaId: id, foto: { uri, tipo, rotulo, campo, clienteId } })
    return true
  }, [id])
  const quitarFoto = useCallback((foto: string) => cola.agregar({ tipo: 'quitarFoto', visitaId: id, id: foto }), [id])
  const anotar = useCallback((h: Pick<Api.Hallazgo, 'tipo' | 'severidad' | 'titulo' | 'descripcion'>) => cola.agregar({ tipo: 'hallazgo', visitaId: id, hallazgo: { ...h, clienteId: uuid() } }), [id])
  /** La lista entera de cambios de equipo, con su descripción para verla sin señal. */
  const cambiarEquipos = useCallback((cambios: Api.CambioEquipo[]) => cola.agregar({ tipo: 'cambios', visitaId: id, cambios }), [id])
  return { ...q, visita, cambiarEquipos, guardado: { ...estado, pendientes: estado.pendientes.filter((p) => p.visitaId === id) }, responder, fotografiar, quitarFoto, anotar, reintentar: cola.vaciar, olvidarRechazos: cola.olvidarRechazos }
}
