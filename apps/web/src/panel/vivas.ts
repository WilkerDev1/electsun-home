/** Las vistas de verdad, cada una con lo suyo: qué se compone, de qué sistema y dónde se guarda. */
import type { Hay, Vista } from '@electsun/vistas'
import { usarQuieto } from '../contexto'
import type { Item } from '../datos/flota.ts'
import { sistemaDe } from '../datos/flota.ts'
import { diasLeidos, hayDe } from '../datos/inicio.ts'
import { useVista } from '../datos/vistas.ts'
import { FLOTA_HAY, useEditor } from './useEditor'

const forma = (ancha: boolean) => (ancha ? 'ancho' as const : 'movil' as const)
export function useVistaCliente(vista: Extract<Vista, `${string}-cliente`>, ancha: boolean) {
  const { sistema: s } = usarQuieto(), fuente = useVista(vista, s.id || null)
  return useEditor({ vista, forma: forma(ancha), hay: hayDe(s), fuente, tiene: () => true })
}
/** El inicio del técnico o de la oficina: de toda la flota. */
export const useVistaFlota = (vista: 'inicio-tecnico' | 'inicio-admin', ancha: boolean, tiene: (t: string) => boolean = () => true) => useEditor({ vista, forma: forma(ancha), hay: FLOTA_HAY, fuente: useVista(vista, null), tiene })
/** La ficha: lo que se ordena vale para todos los sistemas. En la computadora, «Qué pasa» va dentro del diagrama. */
export function useVistaFicha(vista: 'sistema-tecnico' | 'sistema-admin', x: Item, ancha: boolean) {
  const s = sistemaDe(x), hay: Hay = { ...FLOTA_HAY, dias: x.sinLink ? 0 : diasLeidos(s), bateria: s.planta.bateriaKwh > 0, calle: s.tipo !== 'aislado', link: !x.sinLink }
  return useEditor({ vista, forma: forma(ancha), hay, fuente: useVista(vista, x.id || null), tiene: (t) => !(ancha && t === 'diagnostico') })
}
