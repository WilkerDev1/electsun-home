import AsyncStorage from '@react-native-async-storage/async-storage'
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import type { Api } from '@electsun/contratos'
import { ErrorDatos, type Fuente } from './fuente'

/** El interruptor: con EXPO_PUBLIC_API_URL habla con la API (p. ej. `/api`); sin ella, demostración en memoria. */
export let fuente: Fuente
// Con `require` dentro del `if`, al exportar solo viaja la que se usa.
if (process.env.EXPO_PUBLIC_API_URL) fuente = (require('./api') as typeof import('./api')).fuenteApi(process.env.EXPO_PUBLIC_API_URL)
else fuente = (require('./demo/fuenteDemo') as typeof import('./demo/fuenteDemo')).fuenteDemo()

const cliente = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => n < 2 && !(e instanceof ErrorDatos && (fuente.demo || (e.estado >= 400 && e.estado < 500))) } } })
export const Datos = ({ children }: PropsWithChildren) => <QueryClientProvider client={cliente}><SesionProv>{children}</SesionProv></QueryClientProvider>

// ── Sesión ─────────────────────────────────────────────────────────────────
interface SesionCtx {
  /** `undefined` mientras se mira si había una guardada. */
  usuario: Api.Usuario | null | undefined
  entrar: (correo: string, clave: string) => Promise<Api.Usuario>
  entrarDemo: (rol: Api.Rol) => Promise<Api.Usuario>
  salir: () => Promise<void>
}
const Sesion = createContext<SesionCtx | null>(null)
export const useSesion = () => useContext(Sesion)!
const GUARDADA = 'electsun.sesion', QUIEN = 'electsun.usuario'
const recordar = (u: Api.Usuario) => AsyncStorage.setItem(QUIEN, JSON.stringify(u)).catch(() => {})

function SesionProv({ children }: PropsWithChildren) {
  const qc = useQueryClient()
  const [usuario, setUsuario] = useState<Api.Usuario | null>()
  useEffect(() => {
    void (async () => {
      const t = await AsyncStorage.getItem(GUARDADA).catch(() => null)
      if (!t) return setUsuario(null)
      fuente.ponerToken(t)
      try { const u = await fuente.pedir('yo'); setUsuario(u); void recordar(u) } catch (e) {
        // Sin internet no se echa a nadie: el técnico abre la app en azoteas sin señal. Solo cierra la sesión el servidor.
        const u = !(e instanceof ErrorDatos) || e.estado === 0 || e.estado >= 500 ? await AsyncStorage.getItem(QUIEN).catch(() => null) : null
        if (u) return setUsuario(JSON.parse(u) as Api.Usuario)
        fuente.ponerToken(null); setUsuario(null)
      }
    })()
  }, [])
  const abrir = useCallback(async (s: Api.Sesion) => {
    fuente.ponerToken(s.token); qc.clear(); setUsuario(s.usuario)
    await Promise.all([AsyncStorage.setItem(GUARDADA, s.token).catch(() => {}), recordar(s.usuario)])
    return s.usuario
  }, [qc])
  const valor = useMemo<SesionCtx>(() => ({
    usuario,
    entrar: async (correo, clave) => abrir(await fuente.pedir('entrar', { entrada: { correo, clave } })),
    entrarDemo: async (rol) => abrir(await fuente.pedir('entrarDemo', { entrada: { rol } })),
    salir: async () => {
      await fuente.pedir('salir').catch(() => {})
      fuente.ponerToken(null); setUsuario(null); qc.clear()
      await Promise.all([GUARDADA, QUIEN].map((k) => AsyncStorage.removeItem(k).catch(() => {})))
    },
  }), [usuario, abrir, qc])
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
