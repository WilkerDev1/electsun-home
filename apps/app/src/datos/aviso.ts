/** Lo único que la app tiene que decir sobre lo que aún no está a salvo. Lo usa cualquier pantalla. */
import { useEnLinea } from './tecnico'
import { useSesion } from './consultas'
import { olvidarRechazos, useCola } from './visita'

export interface AvisoGuardado {
  tipo: 'vencida' | 'sinDisco' | 'rechazo'
  texto: string
  accion?: { nombre: string; hacer: () => void }
  /** La visita a la que se refiere, para quien ya la tiene a la vista. */
  visitaId?: string
}

export function useAvisoGuardado(): AvisoGuardado | null {
  const { vencida, volverAEntrar } = useSesion(), cola = useCola(), enLinea = useEnLinea()
  if (vencida) {
    // Sin señal no se puede entrar: no se ofrece, para no dejar a nadie fuera a mitad del trabajo.
    return { tipo: 'vencida', texto: cola.pendientes.length ? 'Tu sesión venció. Entra de nuevo para subir lo pendiente.' : 'Tu sesión venció. Entra de nuevo.', accion: enLinea ? { nombre: 'Entrar', hacer: () => void volverAEntrar() } : undefined }
  }
  if (cola.sinDisco) return { tipo: 'sinDisco', texto: 'El teléfono no pudo guardar. No cierres la app.' }
  const r = cola.rechazos.at(-1)
  return r ? { tipo: 'rechazo', texto: `No se guardó: ${r.motivo}`, visitaId: r.que.visitaId, accion: { nombre: 'Entendido', hacer: () => void olvidarRechazos() } } : null
}
