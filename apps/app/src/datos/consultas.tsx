import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { AppState, Platform } from 'react-native'
import type { Api } from '@electsun/contratos'
import { purgarCopias } from './copias'
import { ErrorDatos } from './fuente'
import { fuente } from './origen'
import { abrirSesion, cerrarPendientes, dejarSesion, recuperarSesion, reentrar as volverConClave, soltarSesion } from './sesion'
import { cola } from './visita'

export { fuente }

const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => n < 2 && !(e instanceof ErrorDatos && (fuente.demo || (e.estado >= 400 && e.estado < 500))) } } })
export const Datos = ({ children }: PropsWithChildren) => <QueryClientProvider client={cliente}><SesionProv>{children}</SesionProv></QueryClientProvider>

// ── Sesión ─────────────────────────────────────────────────────────────────
interface SesionCtx {
  /** `undefined` mientras se mira si había una guardada. */
  usuario: Api.Usuario | null | undefined
  /** El servidor ya no acepta la sesión: se puede seguir trabajando, pero nada se sube hasta entrar de nuevo. */
  vencida: boolean
  /** Vencida al abrir la app y sin nada por subir: antes de enseñar nada, la clave. */
  bloqueada: boolean
  /** Hay que pedir la clave ahora. Se pone solo al vencer; `ahoraNo` la aparta y `pedirClave` la vuelve a pedir. */
  pideClave: boolean
  pedirClave: () => void
  ahoraNo: () => void
  /** La misma persona da su clave: sigue en la misma pantalla y sube lo pendiente. */
  reentrar: (clave: string) => Promise<void>
  entrar: (correo: string, clave: string) => Promise<Api.Usuario>
  entrarDemo: (rol: Api.Rol) => Promise<Api.Usuario>
  /** Borra del teléfono las copias; lo pendiente se guarda para su dueño. */
  salir: () => Promise<void>
  /** A la pantalla de entrada sin borrar nada: para entrar con otra cuenta tras vencer la sesión. */
  volverAEntrar: () => Promise<void>
}
const Sesion = createContext<SesionCtx | null>(null)
export const useSesion = () => useContext(Sesion)!
const partes = { fuente, cola }

function SesionProv({ children }: PropsWithChildren) {
  const qc = useQueryClient()
  const [usuario, setUsuario] = useState<Api.Usuario | null>()
  const [vencida, setVencida] = useState(false), [bloqueada, setBloqueada] = useState(false), [pideClave, setPideClave] = useState(false)
  // Un 401 trae detrás otros: la clave se pide una vez, y apartarla no la hace volver sola.
  const yaVencida = useRef(false)
  const vence = useCallback(() => { setVencida(true); if (!yaVencida.current) setPideClave(true); yaVencida.current = true }, [])
  const alDia = useCallback(() => { yaVencida.current = false; setVencida(false); setBloqueada(false); setPideClave(false) }, [])
  useEffect(() => {
    // El único sitio donde se atiende un 401: `datos/api.ts` avisa y aquí se para la cola y se pide la clave.
    fuente.alVencer(() => { cola.vencer(); vence() })
    void purgarCopias().catch(() => {})
    void recuperarSesion(partes).then((r) => { if (r.vencida) vence(); setBloqueada(!!r.bloqueada); setUsuario(r.usuario) })
    // Las sesiones que se cerraron sin señal se cierran en el servidor en cuanto vuelve.
    const cerrar = () => void cerrarPendientes(fuente).catch(() => {})
    cerrar()
    if (Platform.OS === 'web') addEventListener('online', cerrar)
    const app = AppState.addEventListener('change', (e) => { if (e === 'active') cerrar() })
    return () => { if (Platform.OS === 'web') removeEventListener('online', cerrar); app.remove() }
  }, [])
  const abrir = useCallback(async (s: Api.Sesion) => {
    await abrirSesion(partes, s)
    qc.clear(); alDia(); setUsuario(s.usuario)
    return s.usuario
  }, [qc, alDia])
  const valor = useMemo<SesionCtx>(() => {
    const fuera = async (como: typeof dejarSesion) => { await como(partes); setUsuario(null); alDia(); qc.clear() }
    return {
      usuario, vencida, bloqueada, pideClave,
      pedirClave: () => setPideClave(true),
      ahoraNo: () => setPideClave(false),
      reentrar: async (clave) => {
        const u = await volverConClave(partes, usuario!.correo, clave)
        alDia(); setUsuario(u)
        // Sin vaciar nada: la pantalla se queda como está y se pone al día por detrás.
        void qc.invalidateQueries()
      },
      entrar: async (correo, clave) => abrir(await fuente.pedir('entrar', { entrada: { correo, clave } })),
      entrarDemo: async (rol) => abrir(await fuente.pedir('entrarDemo', { entrada: { rol } })),
      salir: () => fuera(dejarSesion),
      volverAEntrar: () => fuera(soltarSesion),
    }
  }, [usuario, vencida, bloqueada, pideClave, abrir, alDia, qc])
  return <Sesion value={valor}>{children}</Sesion>
}

// ── Sistema elegido ────────────────────────────────────────────────────────
export const useSistemas = () => useQuery({ queryKey: ['sistemas'], queryFn: () => fuente.pedir('sistemas') })

let elegidoId: string | null = null
const oyentes = new Set<() => void>()
export function useSistemaElegido() {
  const q = useSistemas()
  const [, avisar] = useState(0)
  useEffect(() => { const f = () => avisar((x) => x + 1); oyentes.add(f); return () => { oyentes.delete(f) } }, [])
  const sistema = q.data?.find((s) => s.id === elegidoId) ?? q.data?.[0]
  return { ...q, sistema, elegir: useCallback((id: string) => { elegidoId = id; oyentes.forEach((f) => f()) }, []) }
}

// ── Un sistema ─────────────────────────────────────────────────────────────
const si = (id: string | undefined) => ({ enabled: !!id })
export const useSistema = (id?: string) => useQuery({ queryKey: ['sistema', id], queryFn: () => fuente.pedir('sistema', { id }), refetchInterval: 60_000, ...si(id) })
export const useHistoria = (id: string | undefined, periodo: Api.Periodo, fecha?: string) =>
  useQuery({ queryKey: ['historia', id, periodo, fecha], queryFn: () => fuente.pedir('historia', { id, consulta: { periodo, fecha } }), refetchInterval: periodo === 'dia' ? 120_000 : false, ...si(id) })
export const useSalud = (id?: string) => useQuery({ queryKey: ['salud', id], queryFn: () => fuente.pedir('salud', { id }), ...si(id) })
export const useAlertas = (id?: string) => useQuery({ queryKey: ['alertas', id], queryFn: () => fuente.pedir('alertas', { id }), ...si(id) })
export const useVisitas = (id?: string) => useQuery({ queryKey: ['visitas', id], queryFn: () => fuente.pedir('visitas', { id }), ...si(id) })

/** Última lectura, al día por SSE. Un aviso del vivo refresca lo que depende de él; ninguna pantalla recalcula. */
export function useAhora(id?: string) {
  const qc = useQueryClient()
  useEffect(() => {
    if (!id) return
    return fuente.escuchar(id, (a) => {
      if (a.event === 'lectura') {
        qc.setQueryData(['ahora', id], a.data)
      } else if (a.event === 'situacion') {
        // Lo que está pasando lo decide el servidor: aquí solo se reparte.
        const poner = <T extends { id: string }>(s: T) => (s.id === id ? { ...s, situacion: a.data } : s)
        qc.setQueryData<Api.Sistema>(['sistema', id], (s) => s && poner(s)); qc.setQueryData<Api.SistemaResumen[]>(['sistemas'], (l) => l?.map(poner))
      } else {
        void qc.invalidateQueries({ queryKey: ['alertas', id] }); void qc.invalidateQueries({ queryKey: ['sistema', id] }); void qc.invalidateQueries({ queryKey: ['sistemas'] })
      }
    })
  }, [id, qc])
  return useQuery({ queryKey: ['ahora', id], queryFn: () => fuente.pedir('ahora', { id }), refetchInterval: 60_000, ...si(id) })
}

export function useCambiarEscena(id?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (escena: Api.Escena) => fuente.pedir('cambiarEscena', { id, entrada: { escena } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['sistema', id] }); void qc.invalidateQueries({ queryKey: ['sistemas'] }) },
  })
}
export function useSolicitar(id?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { tipo: Api.Solicitud['tipo']; detalle?: string; alertaId?: string; equipoId?: string }) => fuente.pedir('solicitar', { id, entrada: p }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['solicitudes', id] }),
  })
}
