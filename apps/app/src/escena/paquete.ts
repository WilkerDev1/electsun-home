import type { Capa } from './luz'
import type { Tramo } from './flujos'

export type Punto2 = readonly [number, number]
type Trozo = { oculto: boolean; puntos: (readonly number[])[] }
type Recorte = readonly [number, number, number, number]
export type Variantes = Partial<Record<string, { recorte?: Recorte; capas?: Partial<Record<Capa, string>> }>>
/** `escena.json` de packages/escenas. Capas premultiplicadas: lineal = (píxel/255)² · escala. Puntos de 0 a 1, origen arriba a la izquierda. */
export interface Paquete {
  id: string
  ancho: number
  alto: number
  capas: Partial<Record<Capa, { archivo: string; escala: number; tinte?: readonly [number, number, number] }>>
  alfa: string
  /** 1 cerca, 0 lejos. */
  profundidad: { archivo: string }
  /** Cada tipo de sistema repinta solo el recorte donde están los equipos. */
  variantes: Variantes
  /** Los equipos a 2,5×, para cuando la vista se acerca. `recorte` va en píxeles de la imagen entera; el de sus variantes, en los del propio detalle. */
  detalle?: { recorte: Recorte; ancho: number; alto: number; alfa: string; capas: Partial<Record<Capa, string>>; variantes: Variantes }
  anclajes: Partial<Record<'paneles' | 'inversor' | 'bateria' | 'medidor' | 'casa' | 'red', { x: number; y: number }>>
  flujos: Partial<Record<'paneles_inversor' | 'bateria_inversor' | 'red_inversor' | 'inversor_casa', { tramos: Trozo[] }>>
  /** Pesos de las capas según la hora. */
  curva: readonly (readonly number[])[]
}

/** Cada cable de la app, con el nombre del paquete y si allí va en el sentido contrario. */
const CABLES: Record<Tramo, { flujo: keyof Paquete['flujos']; signo: 1 | -1 }> = {
  paneles: { flujo: 'paneles_inversor', signo: 1 }, bateria: { flujo: 'bateria_inversor', signo: -1 }, casa: { flujo: 'inversor_casa', signo: 1 }, calle: { flujo: 'red_inversor', signo: -1 },
}
export function cableDe(p: Paquete, t: Tramo): { signo: 1 | -1; puntos: { p: Punto2; visible: number }[] } | null {
  const { flujo, signo } = CABLES[t], f = p.flujos[flujo]
  if (!f) return null
  return { signo, puntos: f.tramos.flatMap((z) => suavizar(z.puntos.map((q) => [q[0]!, q[1]!] as const)).map((q) => ({ p: q, visible: z.oculto ? 0 : 1 }))) }
}

/** Redondea las esquinas de un recorrido con un radio corto: el pulso sigue el tubo, no ataja. */
export function suavizar(p: readonly Punto2[], radio = 0.007): Punto2[] {
  if (p.length < 3) return [...p]
  const r: Punto2[] = [p[0]!]
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1]!, q = p[i]!, b = p[i + 1]!
    const hacia = (o: Punto2): Punto2 => { const d = Math.hypot(o[0] - q[0], o[1] - q[1]) || 1, k = Math.min(radio, d / 2) / d; return [q[0] + (o[0] - q[0]) * k, q[1] + (o[1] - q[1]) * k] }
    const x = hacia(a), y = hacia(b)
    for (let j = 0; j <= 6; j++) { const t = j / 6, u = 1 - t; r.push([u * u * x[0] + 2 * u * t * q[0] + t * t * y[0], u * u * x[1] + 2 * u * t * q[1] + t * t * y[1]]) }
  }
  r.push(p.at(-1)!)
  return r
}

/** Centro en fracción de la imagen y aumento. */
export interface Camara { x: number; y: number; k: number }
export const LEJOS: Camara = { x: 0.5, y: 0.5, k: 1 }
type Caja = readonly [number, number, number, number]
/**
 * A dónde se acerca la vista al tocar una cifra: la pared de equipos, o el techo si se pregunta por los paneles.
 * @param ventana lo que se ve de la imagen, en fracción de su ancho y de su alto
 */
export function encuadre(ed: { caja: Caja; alero: number; equipos: Caja }, foco: Tramo | null, ventana: { ancho: number; alto: number }): Camara {
  if (!foco) return LEJOS
  const q = ed.equipos, medio = (ed.caja[0] + ed.caja[2]) / 2
  const c: Caja = foco === 'paneles' ? [medio - 0.2, ed.alero, Math.max(q[2], medio + 0.2), q[3]] : foco === 'casa' ? [ed.caja[0] + 0.08, q[1] - 0.08, q[2], ed.caja[3]] : q
  const aire = foco === 'paneles' || foco === 'casa' ? 0.94 : 0.72
  return { x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2, k: Math.min(3.2, Math.max(1.15, Math.min((ventana.ancho * aire) / (c[2] - c[0]), (ventana.alto * aire) / (c[3] - c[1])))) }
}
