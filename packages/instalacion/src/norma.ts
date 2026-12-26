/**
 * Lo que dice la norma, como datos. En República Dominicana rige el Código Eléctrico Nacional (Resolución SIE-056-2016-MEMI), hecho
 * a partir del NEC: aquí se citan los artículos del NEC, que son los que dan los fabricantes y los que conocen los técnicos.
 */
import { cuenta } from './valor.ts'
import type { Cable, Con, Fuente } from './tipos.ts'

export const NORMA = {
  pais: { titulo: 'Código Eléctrico Nacional de la República Dominicana, Resolución SIE-056-2016-MEMI, basado en el NEC', url: 'https://bridge360rd.com/emision-del-codigo-electrico-nacional-de-dominicana/' },
  tubo: { titulo: 'NEC, tabla 310.16 (310.15(B)(16) en 2014), columna de 75 °C', url: 'https://www.productinfo.schneider-electric.com/na-std-ref/viewer/5c0fee4b347bdf0001de4d55/5c0fee5b347bdf0001de4d6b/r/ConductorAmpacityBasedOnThe2017Nati-F20AB318' },
  aire: { titulo: 'NEC, tabla 310.17 (310.15(B)(17) en 2014), columna de 75 °C', url: 'https://wireref.com/ampacity/free-air/' },
  estandar: { titulo: 'NEC 240.6(A)', url: 'https://www.ecmweb.com/national-electrical-code/qa/article/20904390/code-qa-fuse-and-breaker-ratings' },
  protege: { titulo: 'NEC 240.4, (B) y (D)', url: 'https://ecmweb.com/national-electrical-code/qa/article/20903615/stumped-by-the-code-code-requirement-for-sizing-the-overcurrent-protection-of-conductors' },
  continua: { titulo: 'NEC 210.20(A) y 215.3, con la definición de carga continua del artículo 100: 3 horas o más', url: 'https://iaeimagazine.org/magazine/2016/07/19/100-vs-80-choosing-the-right-ocpd-solution/' },
  solar: { titulo: 'NEC 690.8(A) y 690.9(B)', url: 'https://iaeimagazine.org/columns/photovoltaic/photovoltaic-power-system-overcurrent-protection-why-how-and-where/' },
} as const satisfies Record<string, Fuente>

/**
 * Amperios por conductor aislado, columna de 75 °C, a 30 °C de ambiente: en tubo con tres cargados como mucho, y suelto al aire.
 * [calibre, cobre en tubo, aluminio en tubo, cobre al aire, aluminio al aire]. Nulo: la norma no da ese aluminio.
 */
const AMPERIOS: [string, number, number | null, number, number | null][] = [
  ['14', 20, null, 30, null], ['12', 25, 20, 35, 30], ['10', 35, 30, 50, 40], ['8', 50, 40, 70, 55], ['6', 65, 50, 95, 75], ['4', 85, 65, 125, 100],
  ['3', 100, 75, 145, 115], ['2', 115, 90, 170, 135], ['1', 130, 100, 195, 155], ['1/0', 150, 120, 230, 180], ['2/0', 175, 135, 265, 210],
  ['3/0', 200, 155, 310, 240], ['4/0', 230, 180, 360, 280], ['250', 255, 205, 405, null], ['300', 285, 230, 445, null], ['350', 310, 250, 505, null],
  ['400', 335, 270, 545, null], ['500', 380, 310, 620, null], ['600', 420, 340, 690, null],
]
/** Los finos no pueden llevar un breaker mayor que este, aguanten lo que aguanten: 240.4(D). */
const FINOS: Record<string, { cobre: number; aluminio: number }> = { 14: { cobre: 15, aluminio: 0 }, 12: { cobre: 20, aluminio: 15 }, 10: { cobre: 30, aluminio: 25 } }
export const ESTANDAR = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500, 600, 700, 800, 1000, 1200, 1600, 2000]

/** «2 × 3/0 AWG» → dos por polo del 3/0. Nulo: no se entiende lo escrito. */
export function calibre(texto: string | null | undefined): { tamano: string | null; mm2: number; porPolo: number } | null {
  const m = /^\s*(?:(\d+)\s*[x×]\s*)?#?\s*(\d+(?:[.,]\d+)?|[1-4]\/0)\s*(awg|kcmil|mcm|mm2|mm²)?\s*$/i.exec(texto ?? '')
  if (!m) return null
  const porPolo = Number(m[1] ?? 1), n = Number(m[2]!.replace(',', '.')), u = (m[3] ?? '').toLowerCase()
  if (u.startsWith('mm')) return n > 0 ? { tamano: null, mm2: n, porPolo } : null
  const fila = AMPERIOS.find(([t]) => t === m[2])
  if (!fila || (n >= 250) !== (u === 'kcmil' || u === 'mcm')) return null
  // El AWG es una escala geométrica: el 36 mide 0,127 mm, y 39 pasos más arriba es 92 veces mayor. El 1/0 es el cero, el 2/0 el −1…
  const paso = m[2]!.endsWith('/0') ? 1 - Number(m[2]![0]) : n
  return { tamano: fila[0], mm2: n >= 250 ? n * 0.5067 : (Math.PI / 4) * (0.127 * 92 ** ((36 - paso) / 39)) ** 2, porPolo }
}

/** Los amperios de un cable. Nulo sin calibre o material, o si no está en la tabla. `al`: como si fuera por ahí. */
export function aguantaCable(c: Cable, al: 'tubo' | 'aire' = c.va ?? 'tubo'): Con | null {
  const k = calibre(c.calibre), n = (c.porPolo ?? 1) * (k?.porPolo ?? 1)
  if (c.aguantaA) return cuenta(c.aguantaA * n, [])
  const fila = k && AMPERIOS.find(([t]) => t === k.tamano)
  if (!fila || !c.material) return null
  const a = al === 'tubo' ? fila[c.material === 'cobre' ? 1 : 2] : fila[c.material === 'cobre' ? 3 : 4] ?? fila[2]
  return a === null ? null : cuenta(a * n, [], ['tabla_cable'])
}

/** El mayor breaker que protege ese cable: el siguiente tamaño que existe, salvo en los finos. */
export function breakerPara(c: Cable): number | null {
  const a = aguantaCable(c, c.va ?? 'aire'), fino = FINOS[calibre(c.calibre)?.tamano ?? '']
  if (!a) return null
  if (fino && c.material) return fino[c.material]
  return a.valor > 800 ? a.valor : ESTANDAR.find((x) => x >= a.valor)!
}

/** Ohmios por metro de un conductor a 75 °C: resistividad del cobre recocido y del aluminio (IACS, IEC 60028), y un 2 % más por ir trenzado. */
export function ohmiosPorMetro(c: Cable): number | null {
  const k = calibre(c.calibre)
  if (!k || !c.material) return null
  const ro = c.material === 'cobre' ? 0.017241 * (1 + 0.00393 * 55) : 0.028264 * (1 + 0.00403 * 55)
  return (ro * 1.02) / (k.mm2 * k.porPolo * (c.porPolo ?? 1))
}
