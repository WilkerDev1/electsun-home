import type { SharedValue } from 'react-native-reanimated'
/** Sol y luna sobre el cielo, en píxeles del propio cielo. `sol` y `luna` son su opacidad. */
export interface Astros { x: number; ySol: number; yLuna: number; sol: number; luna: number }
export interface CieloProps {
  ancho: number
  alto: number
  /** Dónde acaba el cielo y empieza el suelo, en píxeles. */
  horizonte: number
  astros?: SharedValue<Astros>
  /** 0 despejado, 1 cubierto. Sale de lo que de verdad producen los paneles. */
  nubes?: number
  /** Fija la altura del sol (muestrario); si falta, la del reloj. */
  altura?: number
}
export const SIN_ASTROS: Astros = { x: 0, ySol: 0, yLuna: 0, sol: 0, luna: 0 }
