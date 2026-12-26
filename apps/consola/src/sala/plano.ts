/** Dónde va cada pieza de la sala de máquinas. De estos números salen a la vez el HTML y los ríos que lo unen. */
export interface Caja { x: number; y: number; ancho: number; alto: number }
export interface PlanoSala {
  /** `ancha`: la energía va de izquierda a derecha. `alta`: de arriba abajo, en el teléfono. */
  forma: 'ancha' | 'alta'
  ancho: number
  alto: number
  strings: Caja[]
  inversor: Caja
  bateria: Caja | null
  calle: Caja
  link: Caja
  /** En la forma alta la casa es una tarjeta; en la ancha, la suma de sus aparatos. */
  casa: Caja | null
  /** Donde se juntan el inversor y la calle antes de repartirse por la casa. */
  tablero: { x: number; y: number }
  aparatos: Caja[]
  /** La cuchilla que corta la luz. */
  cuchilla: { x: number; y: number } | null
  /** Grosor del río más grande. */
  tope: number
}
interface Entrada { ancho: number; /** Lo que hay libre; la sala puede pedir más. */ alto: number; strings: number; bateria: boolean; aparatos: number; tactil: boolean; /** Cuánto ha crecido la letra. */ escala?: number }

export function planoSala({ ancho: W, alto: H, strings: n, bateria, aparatos: m, tactil, escala: k = 1 }: Entrada): PlanoSala {
  if (W < 900 || k > 1.4) return alta(W, H, n, bateria, k)
  const borde = W >= 1100 ? 40 : 20, colS = (W >= 1600 ? 268 : W >= 1100 ? 228 : 186) * k, colA = (W >= 1600 ? 270 : W >= 1100 ? 234 : 208) * k
  const fila = tactil ? 44 : Math.min(42, Math.max(26 * k, (H - 16) / m)), alto = Math.max(H, fila * m + 16, n * 92 * k + 16, 316 * k)
  const hS = Math.min(132 * k, (alto - 16) / n), x0 = borde + colS, tramo = W - borde - colA - x0
  const w = Math.min(244 * k, Math.max(150, tramo * 0.24)), hI = Math.min(158 * k, alto * 0.41), hB = Math.min(142 * k, alto * 0.385), yI = Math.max(12, alto * 0.05), yB = alto - hB - Math.max(12, alto * 0.05)
  const cx = x0 + Math.max(w / 2 + 62, tramo * 0.25), tx = x0 + tramo - Math.max(w / 2 + 62, tramo * 0.24), cy = yI + hI / 2, wL = Math.min(176 * k, tx - cx - w - 24)
  return {
    forma: 'ancha', ancho: W, alto, tope: Math.min(72, alto * 0.18), casa: null,
    strings: Array.from({ length: n }, (_, i) => ({ x: borde, y: (alto - hS * n) / 2 + hS * i, ancho: colS, alto: hS })),
    inversor: { x: cx - w / 2, y: yI, ancho: w, alto: hI },
    bateria: bateria ? { x: cx - w / 2, y: yB, ancho: w, alto: hB } : null,
    link: { x: (cx + tx - wL) / 2, y: yB, ancho: wL, alto: hB },
    tablero: { x: tx + 84, y: cy }, calle: { x: tx - w / 2, y: yB, ancho: w, alto: hB },
    cuchilla: { x: tx, y: (cy + yB) / 2 + 20 },
    aparatos: Array.from({ length: m }, (_, i) => ({ x: W - borde - colA, y: (alto - fila * m) / 2 + fila * i, ancho: colA, alto: fila })),
  }
}

/** Tres filas: paneles; batería, inversor y calle; Link y casa. Entre ellas, solo el sitio que necesita el agua. */
function alta(W: number, H: number, n: number, bateria: boolean, k: number): PlanoSala {
  const grande = W >= 700, borde = grande ? Math.max(28, (W - 860) / 2) : 12, util = W - borde * 2, g = grande ? 46 : Math.min(28, W * 0.066), col = (util - g * 2) / 3
  // Si sobra alto, crecen los pasos del agua y las tarjetas; si falta, ceden hasta donde se siguen leyendo.
  const base = { a: 78, b: 126, c: 74, v: 34 }, pide = base.a + base.b + base.c + base.v * 2 + 14, f = Math.min(grande ? 1.7 : 1.22, Math.max(1, H / (pide * k)))
  const hA = base.a * k * f, hB = base.b * k * f, hC = base.c * k * f, v = base.v * Math.min(1.5, f * f), gS = n > 3 ? 8 : grande ? 20 : 10, wS = Math.min(col * 1.7, (util - gS * (n - 1)) / n), xS = (W - wS * n - gS * (n - 1)) / 2
  const yB = 4 + hA + v, yC = yB + hB + v, X = (i: number) => borde + (col + g) * i, dos = { x: X(1), y: yC, ancho: util - col - g, alto: hC }
  return {
    forma: 'alta', ancho: W, alto: yC + hC + 10, tope: Math.min(56, v * 0.92, g * 1.6), cuchilla: null, aparatos: [],
    strings: Array.from({ length: n }, (_, i) => ({ x: xS + (wS + gS) * i, y: 4, ancho: wS, alto: hA })),
    bateria: bateria ? { x: X(0), y: yB, ancho: col, alto: hB } : null, inversor: { x: X(1), y: yB, ancho: col, alto: hB }, calle: { x: X(2), y: yB, ancho: col, alto: hB },
    link: { x: X(0), y: bateria ? yC : yB, ancho: col, alto: bateria ? hC : hB }, casa: bateria ? dos : { x: borde, y: yC, ancho: util, alto: hC }, tablero: { x: W / 2, y: yC },
  }
}
