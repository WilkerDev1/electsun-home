import { useSyncExternalStore } from 'react'
import { alBordes, type Bordes } from './puente.ts'

/**
 * Lo que tapa el sistema, para todo el mundo en `--arr`, `--aba`, `--izq`, `--der` y `--tec` (`estilos.css`). En el navegador valen lo de siempre,
 * `env(safe-area-inset-*)`; en la app los da el binario, que también sabe del teclado.
 */
let ahora: Bordes = { arriba: 0, abajo: 0, izq: 0, der: 0, teclado: 0 }
const oyen = new Set<() => void>()
export const bordes = () => ahora
/** Avisa cuando cambian: lo que se mide en JavaScript (una hoja) no se entera por el CSS. */
export const alCambiarBordes = (f: () => void) => { oyen.add(f); return () => { oyen.delete(f) } }
const px = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0)
export function ponBordes(b: Bordes, r: HTMLElement = document.documentElement) {
  ahora = { arriba: px(b.arriba), abajo: px(b.abajo), izq: px(b.izq), der: px(b.der), teclado: px(b.teclado) }
  for (const [k, v] of [['arr', ahora.arriba], /* con el teclado puesto, la barra de gestos queda dentro de él */ ['aba', ahora.teclado ? 0 : ahora.abajo], ['izq', ahora.izq], ['der', ahora.der], ['tec', ahora.teclado]] as const) r.style.setProperty(`--${k}`, `${v}px`)
  if (ahora.teclado) r.dataset.teclado = 'si'; else delete r.dataset.teclado
  oyen.forEach((f) => f())
}
export const sigueBordes = () => alBordes((b) => ponBordes(b))
/** Los de ahora mismo, para quien coloca cosas a mano (el dibujo a pantalla completa). En el navegador, cero. */
export const useBordes = () => useSyncExternalStore(alCambiarBordes, bordes, bordes)
