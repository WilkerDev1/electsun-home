/** El color de la app: según la hora, como el cielo que se ve, o el que cada quien elija. Se guarda en este aparato, no en la cuenta. */
import { useSyncExternalStore } from 'react'
import { color } from '../../tokens'
import { sol } from '../datos/modelo.ts'

export type Tema = 'hora' | 'dia' | 'noche'
const CLAVE = 'electsun-tema', oyen = new Set<() => void>()
const lee = (): Tema => { try { const v = localStorage.getItem(CLAVE); return v === 'dia' || v === 'noche' ? v : 'hora' } catch { return 'hora' } }
let tema: Tema | null = null
export const elegido = (): Tema => (tema ??= lee())
export function ponTema(t: Tema) { tema = t; try { if (t === 'hora') localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, t) } catch { /* sin almacén: vale mientras esté abierta */ } oyen.forEach((f) => f()) }
export const useTema = (): Tema => useSyncExternalStore((f) => { oyen.add(f); return () => { oyen.delete(f) } }, elegido)
/** Viste la página y, con ella, la barra de arriba del teléfono. */
export function viste(t: 'dia' | 'noche') { document.documentElement.dataset.tema = t; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color[t].fondo) }
/** El que toca a esa hora. */
export const temaA = (t: Tema, h: number): 'dia' | 'noche' => (t !== 'hora' ? t : sol(h).altura < -0.6 ? 'noche' : 'dia')
