import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import type { Api, Entrada } from '@electsun/contratos'
import type { Hueco } from '@electsun/contratos/visita'
import { useVisitasEnteras } from './cliente'
import { almacen } from './almacen'
import { useSesion } from './consultas'
import { COPIA_DATO, COPIA_VISITA, guardarCopia, leerCopia } from './copias'
import { correoAjeno, ErrorDatos } from './fuente'
import { deNuevaLectura } from './lectura'
import { fuente } from './origen'
import { guardarCopiaVisita, valeLaCopia } from './visita'

/** Lo del técnico y el administrador. Lo que hace falta en una azotea se guarda en el teléfono para cuando no haya señal. */
export async function conCopia<T>(clave: string, pedir: () => Promise<T>): Promise<T> {
  try {
    const v = await pedir()
    void guardarCopia(COPIA_DATO + clave, v)
    return v
  } catch (e) {
    const c = valeLaCopia(e) ? await leerCopia<T>(COPIA_DATO + clave) : null
    if (c) return c
    throw e
  }
}

export { correoAjeno }

const hayRed = () => Platform.OS !== 'web' || typeof navigator === 'undefined' || navigator.onLine !== false
const escucharRed = (f: () => void) => {
  if (Platform.OS !== 'web' || typeof addEventListener !== 'function') return () => {}
  addEventListener('online', f); addEventListener('offline', f)
  return () => { removeEventListener('online', f); removeEventListener('offline', f) }
}
/** Si el teléfono tiene red. En nativo lo dice la cola al fallar un envío. */
export const useEnLinea = () => useSyncExternalStore(escucharRed, hayRed, () => true)

export type EstadoCarga = 'bien' | 'cargando' | 'sinSenal' | 'error'
/** Una consulta que se pausó por falta de red no está «cargando»: está esperando señal. */
export const cargaDe = (q: { data?: unknown; isError: boolean; fetchStatus: string }): EstadoCarga =>
  q.data !== undefined ? 'bien' : q.isError ? 'error' : q.fetchStatus === 'paused' ? 'sinSenal' : 'cargando'

// ── Lecturas ───────────────────────────────────────────────────────────────
export function usePendientes() {
  const { usuario } = useSesion()
  return useQuery({ queryKey: ['pendientes', usuario?.id], networkMode: 'always', enabled: !!usuario, refetchInterval: 60_000, queryFn: () => conCopia(`pendientes.${usuario!.id}`, () => fuente.pedir('pendientes')) })
}
/** El perfil del sistema con copia en el teléfono: sin él no se sabe qué strings y baterías medir. */
export function useSistemaGuardado(id?: string) {
  return useQuery({ queryKey: ['sistema-guardado', id], networkMode: 'always', enabled: !!id, staleTime: 5 * 60_000, queryFn: () => conCopia(`sistema.${id}`, () => fuente.pedir('sistema', { id })) })
}
export const useCatalogo = (activo = true) => useQuery({ queryKey: ['catalogo'], networkMode: 'always', enabled: activo, staleTime: Infinity, queryFn: () => conCopia('catalogo', () => fuente.pedir('catalogo')) })

/** Las de hoy quedan en el teléfono antes de subir a la azotea: la visita, su sistema y el catálogo. */
export function usePrecargar(visitas: readonly Api.VisitaResumen[]) {
  const qc = useQueryClient()
  const claves = visitas.map((v) => `${v.id}|${v.sistemaId}`).join(',')
  useEffect(() => {
    if (!claves || !hayRed()) return
    for (const par of claves.split(',')) {
      const [id, sistemaId] = par.split('|') as [string, string]
      void guardarCopiaVisita(id).catch(() => {})
      void qc.prefetchQuery({ queryKey: ['sistema-guardado', sistemaId], staleTime: 5 * 60_000, queryFn: () => conCopia(`sistema.${sistemaId}`, () => fuente.pedir('sistema', { id: sistemaId })) })
    }
    void qc.prefetchQuery({ queryKey: ['catalogo'], staleTime: Infinity, queryFn: () => conCopia('catalogo', () => fuente.pedir('catalogo')) })
  }, [claves, qc])
}

/** Los hallazgos de un sistema viven dentro de sus visitas: se juntan los de las cerradas y las enviadas. */
export interface HallazgoDeSistema { hallazgo: Api.Hallazgo; visita: Api.VisitaResumen }
export function useHallazgosDe(visitas: readonly Api.VisitaResumen[] | undefined) {
  const con = (visitas ?? []).filter((v) => v.estado === 'cerrada' || v.estado === 'pendiente_validacion').slice(0, 12)
  const q = useVisitasEnteras(con.map((v) => v.id))
  const datos: HallazgoDeSistema[] = q.visitas.flatMap((v) => v.hallazgos.map((hallazgo) => ({ hallazgo, visita: v })))
  return { datos, cargando: !visitas || q.cargando }
}

export const useCobertura = (hallazgoId?: string) => useQuery({ queryKey: ['cobertura', hallazgoId], enabled: !!hallazgoId, queryFn: () => fuente.pedir('coberturaHallazgo', { id: hallazgoId }) })

// ── Acciones ───────────────────────────────────────────────────────────────
/** Tras cambiar algo de un sistema, todo lo que lo cuenta se vuelve a pedir. */
export function refrescar(qc: QueryClient, sistemaId?: string) {
  void qc.invalidateQueries({ queryKey: ['pendientes'] }); void qc.invalidateQueries({ queryKey: ['sistemas'] })
  if (sistemaId) for (const k of ['sistema', 'sistema-guardado', 'visitas', 'salud', 'alertas', 'cotizaciones', 'facturas', 'solicitudes']) void qc.invalidateQueries({ queryKey: [k, sistemaId] })
}
const ponerVisita = (qc: QueryClient, v: Api.Visita) => { qc.setQueryData(['visita', v.id], v); void guardarCopia(COPIA_VISITA + v.id, v); refrescar(qc, v.sistemaId) }

export function useCrearVisita() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ sistemaId, ...entrada }: { sistemaId: string } & Entrada<'crearVisita'>) => fuente.pedir('crearVisita', { id: sistemaId, entrada }),
    onSuccess: (v) => refrescar(qc, v.sistemaId),
  })
}
export function useEmpezar(id: string) {
  const qc = useQueryClient()
  return useMutation({ networkMode: 'always', mutationFn: () => fuente.pedir('empezarVisita', { id }), onSuccess: (v) => ponerVisita(qc, v) })
}
/**
 * La lectura del inversor en una visita, y volver a tomarla mientras dura. Sin una guardada, la toma el servidor y queda en
 * el informe. Con una, el servidor no la cambia: la nueva solo escribe las medidas (sin pisar lo hecho a mano).
 */
export function useLecturaVisita(v: Api.Visita, s: Api.Sistema, huecos: readonly Hueco[], responder: (clave: string, valor: number) => unknown) {
  const qc = useQueryClient(), [otra, setOtra] = useState<Api.Lectura | null>(null)
  const releer = useMutation({
    mutationFn: async () => {
      const muda = () => new ErrorDatos(0, 'sin_lectura', 'El inversor no contesta.')
      if (!v.lecturaInversor) {
        const n = await fuente.pedir('empezarVisita', { id: v.id })
        ponerVisita(qc, n)
        if (!n.lecturaInversor) throw muda()
        return
      }
      const nueva = await fuente.pedir('ahora', { id: s.id })
      if (!nueva || nueva.antigua) throw muda()
      const equipos = { strings: s.strings, baterias: s.equipos.filter((x) => x.tipo === 'bateria').length }
      for (const [clave, valor] of Object.entries(deNuevaLectura(huecos, v.respuestas, [v.lecturaInversor, otra], nueva, equipos))) await responder(clave, valor)
      setOtra(nueva)
    },
  })
  return { lectura: otra ?? v.lecturaInversor, releer: releer.mutateAsync, releyendo: releer.isPending }
}

export function useEnviar(id: string) {
  const qc = useQueryClient()
  // Ya está en el servidor: las copias de sus fotos dejan de hacer falta.
  return useMutation({ networkMode: 'always', mutationFn: () => fuente.pedir('enviarVisita', { id }), onSuccess: (v) => { ponerVisita(qc, v); v.fotos.forEach((f) => void almacen.borrar(f.id)) } })
}
export function useCerrar(id: string) {
  const qc = useQueryClient()
  return useMutation({ networkMode: 'always', mutationFn: (entrada: Entrada<'cerrarVisita'>) => fuente.pedir('cerrarVisita', { id, entrada }), onSuccess: (v) => ponerVisita(qc, v) })
}
export function useCotizar() {
  const qc = useQueryClient()
  return useMutation({
    networkMode: 'always', mutationFn: (p: { hallazgoId: string; entrada: Entrada<'cotizarHallazgo'> }) => fuente.pedir('cotizarHallazgo', { id: p.hallazgoId, entrada: p.entrada }),
    onSuccess: (c) => { refrescar(qc, c.sistemaId); if (c.visitaId) void qc.invalidateQueries({ queryKey: ['visita', c.visitaId] }) },
  })
}
export function useMarcarAveria(id: string) {
  const qc = useQueryClient()
  return useMutation({ networkMode: 'always', mutationFn: (entrada: Entrada<'marcarAveria'>) => fuente.pedir('marcarAveria', { id, entrada }), onSuccess: () => refrescar(qc, id) })
}

export function useEscanear(sistemaId: string) {
  const qc = useQueryClient()
  return useMutation({ networkMode: 'always', mutationFn: () => fuente.pedir('escanear', { id: sistemaId }), onSuccess: (e) => qc.setQueryData(['escaneo', e.id], e) })
}
/** Mientras el equipo lee el inversor se vuelve a preguntar cada segundo. */
export const useEscaneo = (id?: string | null) => useQuery({ queryKey: ['escaneo', id], enabled: !!id, refetchInterval: (q) => (q.state.data?.estado === 'pendiente' ? 1000 : false), queryFn: () => fuente.pedir('escaneo', { id: id! }) })
export function useAplicarEscaneo(sistemaId: string) {
  const qc = useQueryClient()
  return useMutation({
    networkMode: 'always', mutationFn: (p: { escaneoId: string; campos: string[] }) => fuente.pedir('aplicarEscaneo', { id: p.escaneoId, entrada: { campos: p.campos } }),
    onSuccess: (s) => { qc.setQueryData(['sistema', sistemaId], s); refrescar(qc, sistemaId) },
  })
}

/** 404 = el sistema no es emulado: no hay nada que mandar. */
export const useEmulador = (id?: string) => useQuery({ queryKey: ['emulador', id], enabled: !!id, retry: false, queryFn: () => fuente.pedir('emulador', { id }) })
export function useAjustarEmulador(id: string) {
  const qc = useQueryClient()
  return useMutation({
    networkMode: 'always', mutationFn: (entrada: Entrada<'ajustarEmulador'>) => fuente.pedir('ajustarEmulador', { id, entrada }),
    onSuccess: (e) => { qc.setQueryData(['emulador', id], e); void qc.invalidateQueries({ queryKey: ['ahora', id] }); refrescar(qc, id) },
  })
}

/** Avisos de compatibilidad del servidor mientras se arma el perfil. Espera a que se deje de tocar. */
export function useRevisar(entrada: Api.EntradaSistema | null) {
  const [quieta, poner] = useState(entrada), firma = JSON.stringify(entrada)
  useEffect(() => { const t = setTimeout(() => poner(entrada), 400); return () => clearTimeout(t) }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps
  return useQuery({ queryKey: ['revisar', quieta], enabled: !!quieta, placeholderData: (p) => p, queryFn: () => fuente.pedir('revisarSistema', { entrada: quieta! }) })
}
export function useCrearSistema() {
  const qc = useQueryClient()
  return useMutation({ networkMode: 'always', mutationFn: (entrada: Entrada<'crearSistema'>) => fuente.pedir('crearSistema', { entrada }), onSuccess: (r) => refrescar(qc, r.sistema.id) })
}
