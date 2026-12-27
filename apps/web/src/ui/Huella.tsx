import type { HuellaV } from '../datos/historial.ts'
import type { NombreIcono } from '../iconos'
import type { Forma } from '../formas'
import { Cifra, Insignia } from './base'

/** Kilos hasta la tonelada; de ahí en adelante, toneladas. */
const enPeso = (kg: number) => (kg >= 1000 ? { v: kg / 1000, dec: kg >= 100_000 ? 0 : 1, u: 't' } : { v: kg, dec: 0, u: 'kg' })
const TRES: [keyof HuellaV, NombreIcono, Forma, Forma, string][] = [['co2Kg', 'hoja', 'galleta9', 'flor', 'de CO₂ que no salió'], ['arboles', 'arbol', 'flor', 'galleta9', 'árboles en diez años'], ['carbonKg', 'carbon', 'gema', 'galleta6', 'de carbón sin quemar']]
/** Lo que evitó la energía de los paneles, en cosas que se entienden. Son equivalencias: siempre con «≈». */
export function Huella({ h, t = 44 }: { h: HuellaV; t?: number }) {
  return <div className="huella">{TRES.map(([k, n, de, a, dice]) => { const q = k === 'arboles' ? { v: h.arboles, dec: 0, u: undefined } : enPeso(h[k]); return <div key={k} className="celda"><Insignia n={n} de={de} a={a} t={t} fondo="var(--bienCaja)" tinta="var(--sobreBien)" /><span><span className="cifra-m">≈ <Cifra {...q} /></span><span className="etiqueta tinta2">{dice}</span></span></div> })}</div>
}
