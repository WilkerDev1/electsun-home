import type { Edificio } from '@/escena/catalogo'

/**
 * Dónde va cada cosa en la primera vista. Dos formas de repartirla:
 * - `pila`: palabras, casa y cifras, una debajo de otra. Teléfono y tableta de pie.
 * - `columna`: palabras y cifras a la izquierda, el día a la derecha. Escritorio y teléfono acostado.
 */
export type Forma = 'pila' | 'columna'
export interface Marco {
  x: number; ancho: number
  /** Donde el sol toca el techo, y cuánto sube como mucho. */
  base: number; alto: number
  /** La luna tiene su propio suelo: nunca se esconde detrás de la casa. */
  baseLuna: number
}
export interface Plano {
  forma: Forma
  /** Alto de la primera vista. */
  alto: number
  /** El escenario: cielo y casa. */
  etapa: { x: number; ancho: number; desde: number; hasta: number }
  casa: { x: number; y: number; ancho: number; alto: number }
  marco: Marco
}
interface Entrada { forma: Forma; ed: Pick<Edificio, 'proporcion' | 'caja' | 'alero' | 'copas'>; /** Lo que ocupan de alto las palabras: el día empieza debajo. */ texto: number; x: number; ancho: number; /** Alto disponible hasta las cifras. */ hasta: number; margen: number; /** Debajo sigue algo dibujado: la imagen acaba con su jardín, no solo con la casa. */ entera?: boolean }

const DE_NOCHE = 0.3 // fracción de la pantalla, por cada lado, por donde anda la luna

export function planoDe({ forma, ed, texto, x, ancho, hasta, margen, entera }: Entrada): Plano {
  const [x0, , x1, suelo] = ed.caja, y1 = entera ? 0.985 : suelo, cuerpo = y1 - ed.alero, anchoCaja = x1 - x0
  const minimo = 160, fin = Math.max(hasta, texto + minimo), libre = fin - texto
  // El sol necesita sitio para subir: la casa cede antes que él, pero nunca por debajo de la mitad.
  const arco = Math.min(libre * 0.46, Math.max(64, libre * 0.36)), aire = Math.min(20, libre * 0.05)
  const porAlto = ((libre - arco - aire) / cuerpo) * ed.proporcion, porAncho = (ancho - margen * 2) / anchoCaja
  const w = Math.min(porAlto, porAncho), h = w / ed.proporcion
  // El edificio, no la imagen, queda centrado y apoyado: el jardín puede salirse.
  const casa = { x: x + ancho / 2 - ((x0 + x1) / 2) * w, y: fin - aire - y1 * h, ancho: w, alto: h }
  const techo = casa.y + ed.alero * h, cima = texto + Math.min(44, libre * 0.14), base = techo + 4
  let copa = Infinity
  ed.copas.forEach((c, i) => { const px = (casa.x + (i / (ed.copas.length - 1)) * w - x) / ancho; if (px > 0 && px < 1 && (px < DE_NOCHE || px > 1 - DE_NOCHE)) copa = Math.min(copa, casa.y + c * h) })
  const baseLuna = Math.min(techo - 14, Math.max(copa - 18, cima + 46))
  return { forma, alto: fin, etapa: { x, ancho, desde: texto, hasta: fin }, casa, marco: { x, ancho, base, alto: Math.max(48, base - cima), baseLuna: Math.min(base, baseLuna) } }
}

/** Dónde empieza a haber algo pintado debajo de un punto del cielo: sirve para saber si cabe un rótulo. */
export function copaEn(p: Plano, copas: readonly number[], desde: number, hasta: number): number {
  let y = Infinity
  copas.forEach((c, i) => { const px = p.casa.x + (i / (copas.length - 1)) * p.casa.ancho; if (px >= desde && px <= hasta) y = Math.min(y, p.casa.y + c * p.casa.alto) })
  return y
}
