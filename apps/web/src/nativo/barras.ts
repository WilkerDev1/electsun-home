import { useEffect } from 'react'
import { coloresCielo } from '../escena/Cielo'
import { barras, esApp, type Fondo } from './puente.ts'

/**
 * De qué color van los iconos de la hora: según lo que tengan detrás. Lo normal es el fondo de la página, o sea el tema; quien pinta otra cosa ahí arriba
 * (un cielo, la cámara, una franja) lo dice con `useBarra` mientras está. Manda lo de más arriba: la pantalla, las franjas y lo que se abre encima.
 */
let tema: Fondo = 'claro', dicho: Fondo | null = null
type Detras = Fondo | 'tema' | 'alReves'
const pila: { f: Detras; nivel: number }[] = [], deTema = (f: Detras): Fondo => (f === 'tema' ? tema : f === 'alReves' ? (tema === 'claro' ? 'oscuro' : 'claro') : f)
const pon = () => { const q = pila.reduce<(typeof pila)[number] | null>((a, x) => (!a || x.nivel >= a.nivel ? x : a), null), f = q ? deTema(q.f) : tema; if (f !== dicho) { dicho = f; void barras(f) } }
/** El tema acaba de cambiar (`ui/tema.ts`). */
export const temaEnBarras = (t: 'dia' | 'noche') => { tema = t === 'dia' ? 'claro' : 'oscuro'; if (esApp) pon() }
export function useBarra(f: Detras | null, nivel: 0 | 1 | 2 = 0) {
  useEffect(() => { if (!esApp || !f) return; const q = { f, nivel }; pila.push(q); pon(); return () => { pila.splice(pila.indexOf(q), 1); pon() } }, [f, nivel])
}
/** Lo claro que es un color, como lo ve el ojo: de 0 a 1. */
export function luz(c: string) { const [r, g, b] = (c.match(/[\d.]+/g) ?? []).map((v) => { const x = +v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0) }
/** Por debajo de esto el blanco se lee mejor que el negro. */
export const fondoDe = (c: string): Fondo => (luz(c) > 0.18 ? 'claro' : 'oscuro')
/** Lo que hay detrás de la hora cuando la pantalla empieza por el cielo. Al desplazar se cubre con el fondo de la página. */
export const cieloArriba = (h: number, nubes = 0): Fondo => fondoDe(coloresCielo(h, nubes)[0]!)
