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
  /** Donde se juntan el inversor y la calle antes de repartirse por la casa. */
  tablero: { x: number; y: number }
  aparatos: Caja[]
  /** La cuchilla que corta la luz. */
  cuchilla: { x: number; y: number }
  /** Altura por la que el cable de la casa rodea las tarjetas, si tiene que hacerlo. */
  rodeo: number | null
  /** Grosor del río más grande. */
  tope: number
}
interface Entrada { ancho: number; /** Lo que hay libre; la sala puede pedir más. */ alto: number; strings: number; bateria: boolean; aparatos: number; tactil: boolean; /** Cuánto ha crecido la letra. */ escala?: number }

export function planoSala({ ancho: W, alto: H, strings: n, bateria, aparatos: m, tactil, escala: k = 1 }: Entrada): PlanoSala {
  if (W < 900 || k > 1.4) return alta(W, n, bateria, m, k)
  const borde = W >= 1100 ? 40 : 20, colS = (W >= 1600 ? 250 : W >= 1100 ? 214 : 176) * k, colA = (W >= 1600 ? 262 : W >= 1100 ? 226 : 224) * k
  const fila = tactil ? 44 : Math.min(42, Math.max(26 * k, (H - 16) / m)), alto = Math.max(H, fila * m + 16, n * 92 * k + 16)
  const hS = Math.min(124 * k, (alto - 16) / n), x0 = borde + colS, tramo = W - borde - colA - x0
  const w = Math.min(208 * k, Math.max(170, tramo * 0.24)), hI = Math.min(128 * k, Math.max(98 * k, alto * 0.34)), hB = Math.min(116 * k, Math.max(86 * k, alto * 0.3))
  const cx = x0 + tramo * 0.37, tx = x0 + tramo * 0.7, yI = Math.max(30, alto * 0.14), cy = yI + hI / 2, yB = alto - hB - Math.max(10, alto * 0.05)
  return {
    forma: 'ancha', ancho: W, alto, rodeo: null, tope: Math.min(72, alto * 0.19),
    strings: Array.from({ length: n }, (_, i) => ({ x: borde, y: (alto - hS * n) / 2 + hS * i, ancho: colS, alto: hS })),
    inversor: { x: cx - w / 2, y: yI, ancho: w, alto: hI },
    bateria: bateria ? { x: cx - w / 2, y: yB, ancho: w, alto: hB } : null,
    tablero: { x: tx + 84, y: cy }, calle: { x: tx - w / 2, y: yB, ancho: w, alto: hB },
    cuchilla: { x: tx, y: (cy + yB) / 2 + 16 },
    aparatos: Array.from({ length: m }, (_, i) => ({ x: W - borde - colA, y: (alto - fila * m) / 2 + fila * i, ancho: colA, alto: fila })),
  }
}

function alta(W: number, n: number, bateria: boolean, m: number, k: number): PlanoSala {
  const borde = W < 600 ? 16 : 40, util = W - borde * 2, hS = 124 * k, cx = W / 2
  const wI = Math.min(util, 230 * k), hI = 112 * k, yI = hS + 74, canal = Math.min(84, W * 0.17), wB = Math.min(240 * k, (util - canal) / 2), hB = 104 * k, yB = yI + hI + 128
  const dos = util / k >= 620, fila = 48 * k, cols = dos ? 2 : 1, filas = Math.ceil(m / cols), tope = Math.min(56, canal * 0.62),
    // En una columna, el cable de la casa baja entre las dos tarjetas y las rodea por debajo: necesita su propio paso.
    yR = yB + hB + 14 + tope / 2, yA = yB + hB + (dos ? 44 : tope + 66), wA = dos ? (util - 72) / 2 : util - 26
  return {
    forma: 'alta', ancho: W, alto: yA + filas * fila + 12, tope, rodeo: dos ? null : yR,
    strings: Array.from({ length: n }, (_, i) => ({ x: borde + (util / n) * i, y: 0, ancho: util / n, alto: hS })),
    inversor: { x: cx - wI / 2, y: yI, ancho: wI, alto: hI },
    bateria: bateria ? { x: cx - canal / 2 - wB, y: yB, ancho: wB, alto: hB } : null,
    tablero: { x: cx, y: yI + hI + 124 }, calle: { x: cx + canal / 2, y: yB, ancho: wB, alto: hB },
    cuchilla: { x: cx + canal / 2 + wB / 2, y: yB - 30 },
    aparatos: Array.from({ length: m }, (_, i) => { const c = dos && i >= filas ? 1 : 0, f = i - c * filas; return { x: dos ? (c ? cx + 36 : borde) : borde + 26, y: yA + fila * f, ancho: wA, alto: fila } }),
  }
}
