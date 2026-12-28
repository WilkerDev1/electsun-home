import { animate } from 'motion/react'
import { quieto } from '../movimiento'
import { entre, sujeta } from './andar.ts'
import { dedos } from './dedos.ts'
import type { Caja, Grupo, Sitio, Vista } from './grupos.ts'
import type { arma, cajaDeRotulo } from './encima.ts'
import type { etiqueta } from './etiquetas.tsx'

export interface Marco { /** El centro de lo que queda libre, en px desde la esquina. */ cx: number; cy: number; caja: Caja; min: number; max: number
  /** El mapa es la pantalla: un dedo lo mueve y la rueda sola acerca. Dentro de una página, eso es de la página. */ grande?: boolean }
export interface Avisos { /** Lo movió la persona. */ mio: () => void; /** Se quedó quieto. */ para: () => void; doble: () => void }
/** Lo que hay puesto en el mapa ahora mismo. */
export interface Lienzo extends Marco { pinta: () => void; S: Sitio[]; G: Grupo[]; aw: number; ah: number; sel?: string | null; elegir: (id: string) => void; alJuntos?: (ids: string[]) => void; alVacio?: () => void; todo: () => void }
/** Un punto del mapa que puede llevar su nombre al lado. `grave`: 0 es lo peor. */
export interface Rotulado { id: string; nombre: string; x: number; y: number; r: number; grave: number; solo: boolean; /** El elegido o el que se señala. */ on: boolean; /** Lo que ocupan sus etiquetas, desde su centro. */ mas?: (readonly [number, number, number, number])[] }
export interface Donde { w: number; h: number; cx: number; cy: number; cerca: boolean }
export interface Mando { readonly v: Vista; pon: (z: Vista) => void; lleva: (z: Vista, s?: number, curva?: [number, number, number, number]) => void; frena: () => void; ocupado: () => boolean; quita: () => void; /** Lo tienen cogido los dedos o el ratón. */ cogido?: boolean; /** Se acerca hasta separar un grupo, o dice cuáles son. */ abre: (g: Grupo) => void; rotula: (R: Rotulado[], q: Donde) => (Rotulado & { dx: number; dy: number; an: number })[]; arma: typeof arma; etiqueta: typeof etiqueta; caja: typeof cajaDeRotulo }

/**
 * Cómo se mueve la silueta: cambia `vista` y llama a `pinta` una vez por fotograma, sin pasar por React.
 * Se baja aparte con sus gestos (`dedos.ts`): mientras, el mapa ya se ve y se puede tocar un sistema.
 */
export function mando(n: HTMLElement, vista: { current: Vista }, marco: () => Lienzo, avisa: Avisos): Mando {
  let va: { stop: () => void } | null = null, cuadro = 0, fin = 0, suelta = () => {}
  const da = (z: Vista) => { const q = marco(); vista.current = sujeta(z, q.caja, q.min, q.max); if (!cuadro) cuadro = requestAnimationFrame(() => { cuadro = 0; marco().pinta() }); clearTimeout(fin); fin = window.setTimeout(avisa.para, 140) }, frena = () => { va?.stop(); va = null }
  const m = {
    get v() { return vista.current }, frena, pon: (z) => { frena(); da(z) }, ocupado: () => !!(m.cogido || va),
    lleva: (z, duration = 0.42, ease = [0.2, 0, 0, 1]) => { frena(); const q = marco(), a = m.v, b = sujeta(z, q.caja, q.min, q.max); if (quieto()) da(b); else va = animate(0, 1, { duration, ease, onUpdate: (t) => da(entre(a, b, t)), onComplete: () => { va = null } }) },
    quita: () => { frena(); clearTimeout(fin); cancelAnimationFrame(cuadro); suelta() },
  } as Mando
  suelta = dedos(n, m, marco, avisa)
  return m
}
