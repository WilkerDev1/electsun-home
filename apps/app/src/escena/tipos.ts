import type { Api } from '@electsun/contratos'
import { rgb, type RGB } from '@electsun/tokens'
import { fuentePrincipal, type Flujos, type Tramo } from './flujos'
import type { Camara } from './paquete'

export interface EscenaProps {
  escena: Api.Escena
  tipo: Api.TipoSistema
  ancho: number
  /** Nulo = no se sabe: los cables quedan quietos. */
  flujos: Flujos | null
  /** La lectura es vieja: la casa pierde color. */
  apagada?: boolean
  resaltado?: Tramo | null
  /** A dónde se acerca la vista. Por defecto, la escena entera. */
  camara?: Camara
  /** 0 despejado, 1 cubierto. */
  nubes?: number
  /** Falso = la casa está sin energía: ni una luz. */
  luces?: boolean
  /** Descripción para lectores de pantalla. */
  etiqueta: string
}
/** Color de la energía según de dónde viene. Los mismos en los dos temas; el visor los adapta a la luz. */
const LUZ: Record<'paneles' | 'bateria' | 'calle', string> = { paneles: '#FF9A1A', bateria: '#1FA9EE', calle: '#8FA6D6' }
const n = (h: string): RGB => { const [r, g, b] = rgb(h); return [r / 255, g / 255, b / 255] }
export function coloresFlujo(f: Flujos | null): Record<Tramo, RGB> {
  const casa = f ? fuentePrincipal(f) : null
  // Lo que entra a la batería o sale a la calle viene de los paneles; lo que sale de ellas lleva su propio color.
  return { paneles: n(LUZ.paneles), bateria: n((f?.bateria ?? 0) < 0 ? LUZ.bateria : LUZ.paneles), calle: n((f?.calle ?? 0) < 0 ? LUZ.calle : LUZ.paneles), casa: n(LUZ[casa ?? 'paneles']) }
}
export const colorCss = (c: RGB) => `rgb(${c.map((x) => Math.round(x * 255)).join(',')})`
