/** Lo que piden las pantallas del cliente, sobre la misma fuente y las mismas claves de caché que el resto. */
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Api } from '@electsun/contratos'
import { fuente } from './origen'

export const useVisita = (id?: string) => useQuery({ queryKey: ['visita', id], queryFn: () => fuente.pedir('visita', { id }), enabled: !!id })
/** Varias visitas completas: los hallazgos y las fotos no vienen en la lista. */
export const useVisitasEnteras = (ids: readonly string[]) =>
  useQueries({
    queries: ids.map((id) => ({ queryKey: ['visita', id], queryFn: () => fuente.pedir('visita', { id }) })),
    combine: (r) => ({ visitas: r.flatMap((q) => (q.data ? [q.data] : [])), cargando: r.some((q) => q.isLoading) }),
  })

/** Los precios solo los ven el cliente y administración: al técnico no se le preguntan. */
export const useCotizaciones = (sistemaId?: string, puede = true) =>
  useQuery({ queryKey: ['cotizaciones', sistemaId], queryFn: () => fuente.pedir('cotizaciones', { id: sistemaId }), enabled: !!sistemaId && puede })
export const useFacturas = (sistemaId?: string, puede = true) =>
  useQuery({ queryKey: ['facturas', sistemaId], queryFn: () => fuente.pedir('facturas', { id: sistemaId }), enabled: !!sistemaId && puede })
export const useSolicitudes = (sistemaId?: string) =>
  useQuery({ queryKey: ['solicitudes', sistemaId], queryFn: () => fuente.pedir('solicitudes', { id: sistemaId }), enabled: !!sistemaId })

/** El número de Electsun. Es público: también sirve antes de entrar. */
export const useSoporteServidor = () => useQuery({ queryKey: ['soporte'], queryFn: () => fuente.pedir('soporte'), staleTime: 3_600_000 })

export function useResponderCotizacion() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { id: string; acepta: boolean }) => fuente.pedir('responderCotizacion', { id: p.id, entrada: { acepta: p.acepta } }),
    // Al aceptar, el servidor agenda la reparación: las visitas también cambian.
    onSuccess: () => Promise.all(['cotizaciones', 'visitas', 'visita'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** Equipos a la vista del servidor, preguntando otra vez mientras se busca. */
export const useLinksCercanos = (buscar: boolean) =>
  useQuery({ queryKey: ['links'], queryFn: () => fuente.pedir('linksCercanos'), enabled: buscar, refetchInterval: buscar ? 4000 : false, staleTime: 0 })

export function useVincular(sistemaId?: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (p: { linkId: string; codigo: string; metodo: Api.Monitoreo['metodo'] }) => fuente.pedir('vincular', { id: sistemaId, entrada: p }),
    onSuccess: async () => {
      await Promise.all(['sistema', 'ahora', 'historia', 'salud', 'alertas'].map((k) => qc.invalidateQueries({ queryKey: [k, sistemaId] })))
      await qc.invalidateQueries({ queryKey: ['sistemas'] })
    },
  })
}

/** La historia sin parpadear al cambiar de fecha: se ve la anterior hasta que llega la nueva. Misma clave que `useHistoria`. */
export const useHistoriaSuave = (id: string | undefined, periodo: Api.Periodo, fecha?: string) =>
  useQuery({ queryKey: ['historia', id, periodo, fecha], queryFn: () => fuente.pedir('historia', { id, consulta: { periodo, fecha } }), refetchInterval: periodo === 'dia' && !fecha ? 120_000 : false, enabled: !!id, placeholderData: keepPreviousData })
