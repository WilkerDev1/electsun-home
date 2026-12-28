/** Las vistas de verdad, cada una con lo suyo: qué se compone, de qué sistema y dónde se guarda. */
import type { Cambios, Hay, Vista } from '@electsun/vistas'
import { useEffect, useMemo } from 'react'
import { usarQuieto } from '../contexto'
import type { Item } from '../datos/flota.ts'
import { sistemaDe } from '../datos/flota.ts'
import { diasLeidos, hayDe } from '../datos/inicio.ts'
import { useVista } from '../datos/vistas.ts'
import { apuntaEditor, cambiaAjuste, enMarco, plantillaDe, ponAjuste, sueltaEditor, useAjuste } from './ajuste.ts'
import { FLOTA_HAY, useEditor, type Fuente } from './useEditor'

const forma = (ancha: boolean) => (ancha ? 'ancho' as const : 'movil' as const)
export function useVistaCliente(vista: Extract<Vista, `${string}-cliente`>, ancha: boolean) {
  const { sistema: s } = usarQuieto(), suya = useVista(vista, s.id || null), A = useAjuste(), u = A.activo ? A.vistas[vista] : undefined
  const P = u ? plantillaDe(A, vista) : null, fuente = useMemo((): Fuente => {
    if (!u) return suya
    // Editando se ve lo que pone la oficina; al mirar, si se pide, con lo que cambió encima una de sus cuentas.
    const c = A.editando ? null : u.de.delCliente.find((q) => q.quien === A.con), guarda = (x: Cambios) => cambiaAjuste(vista, x)
    return { capas: { plantilla: P?.cambios ?? null, sistema: u.mio, ...(c && { todos: c.todos, mio: c.mio }) }, disponibles: undefined, mio: u.mio, rechazo: null, guarda, original: () => { guarda({}); return () => guarda(u.mio) }, oficina: true }
  }, [u, A.elegida, A.plantillas, A.editando, A.con, suya, vista]) // eslint-disable-line react/exhaustive-deps
  const E = useEditor({ vista, casa: s.id, forma: forma(ancha), hay: hayDe(s), fuente, tiene: () => true, ...(u && { editando: A.editando && (enMarco || !A.telefono), alEditar: (v: boolean) => ponAjuste({ editando: v }) }) })
  // Con el teléfono delante, la página de detrás no cuenta.
  const cuenta = !!u && (enMarco || !A.telefono)
  useEffect(() => { if (cuenta) apuntaEditor(vista, E) })
  useEffect(() => (cuenta ? () => sueltaEditor(vista) : undefined), [cuenta, vista])
  return E
}
/** El inicio del técnico o de la oficina: de toda la flota. */
export const useVistaFlota = (vista: 'inicio-tecnico' | 'inicio-admin', ancha: boolean, tiene: (t: string) => boolean = () => true) => useEditor({ vista, forma: forma(ancha), hay: FLOTA_HAY, fuente: useVista(vista, null), tiene })
/** La ficha: lo que se ordena vale para todos los sistemas. En la computadora, «Qué pasa» va dentro del diagrama. */
export function useVistaFicha(vista: 'sistema-tecnico' | 'sistema-admin', x: Item, ancha: boolean) {
  const s = sistemaDe(x), hay: Hay = { ...FLOTA_HAY, dias: x.sinLink ? 0 : diasLeidos(s), bateria: s.planta.bateriaKwh > 0, calle: s.tipo !== 'aislado', link: !x.sinLink }
  return useEditor({ vista, forma: forma(ancha), hay, fuente: useVista(vista, x.id || null), tiene: (t) => !(ancha && t === 'diagnostico') })
}
