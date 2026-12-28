/** «Ver como» en la demostración: lo dicen `?como=` y `?planta=`, y el papel de verdad sigue en `?papel=`. */
import { mirando, ponMirando, type Como } from '../../ui/mirar.ts'
import { cuentaPasos, entra, vuelve } from '../real/mirar.ts'

const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), como = q.get('como'), planta = q.get('planta')
if (planta && (como === 'cliente' || como === 'tecnico')) {
  ponMirando({ como, sistema: planta, sinDinero: como === 'cliente' && q.get('papel') === 'tecnico' })
  cuentaPasos()
}

const con = (cambia: Record<string, string | null>) => {
  const p = new URLSearchParams(location.search)
  for (const [k, v] of Object.entries(cambia)) v === null ? p.delete(k) : p.set(k, v)
  return `?${p}`
}
export function verComo(c: Como, sistema: string, ajusta = false): string | null {
  entra(con({ como: c, planta: sistema, ver: null, de: null, eq: null, ajusta: ajusta ? '1' : null }), sistema)
  return null
}
export const dejarDeMirar = () => { if (mirando) vuelve(con({ como: null, planta: null, ver: 'sistema', de: mirando.sistema, eq: null })) }
