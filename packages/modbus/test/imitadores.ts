import type { Perfil } from '@electsun/contratos'

/** Mapas creíbles de cada marca, con datos inventados, para probar que ninguna se confunde con otra. */
const ascii = (t: string, intercambiado = false) => Array.from({ length: Math.ceil(t.length / 2) }, (_, i) => {
  const [a, b] = [t.charCodeAt(i * 2) || 0, t.charCodeAt(i * 2 + 1) || 0]
  return intercambiado ? (b << 8) | a : (a << 8) | b
})
type Mapa = Record<number, Record<number, number>>
const poner = (m: Record<number, number>, d: number, w: number[]) => w.forEach((x, i) => { m[d + i] = x })

export function imitar(p: Perfil, variante = 0): Mapa {
  const m: Mapa = { 3: {}, 4: {} }
  for (const r of p.registros) for (let i = 0; i < r.palabras; i++) m[r.funcion]![r.direccion + i] ??= 0
  for (const b of p.bloques) for (let i = 0; i < b.cantidad; i++) m[b.funcion]![b.direccion + i] ??= 0
  const h = m[3]!, e = m[4]!
  const lux = (tipo: number, fw: string) => {
    poner(h, 7, ascii(fw, true)); h[15] = 1; h[19] = tipo
    Object.assign(e, { 0: 12, 1: 3520, 2: 3480, 4: 532, 5: (99 << 8) | 78, 7: 2100, 8: 1900, 10: 1500, 11: 0, 12: 2412, 15: 6001, 20: 2410, 23: 6000, 26: 300, 27: 0, 64: 41, 65: 45, 170: 2200 })
    poner(e, 115, ascii('AB12345678', true))
  }
  if (p.id === 'luxpower-lxp') lux([44, 12, 999][variante % 3]!, 'FAAB')
  if (p.id === 'luxpower-sna') lux([38, 54, 999][variante % 3]!, 'CCAA')
  if (p.id === 'deye') {
    h[0] = [3, 768, 259][variante % 3]!; h[1] = 1; h[18] = 0x0201; poner(h, 3, ascii('2600000008'))
    Object.assign(h, { 59: 2, 79: 6000, 90: 1410, 91: 1450, 108: 153, 109: 3520, 110: 61, 150: 1201, 151: 1199, 169: 0xff38, 178: 1800, 182: 1250, 183: 5321, 184: 78, 186: 2100, 187: 1700, 190: 0xfa24, 191: 0xf4cb, 200: 1 })
  }
  if (p.id === 'weco-xt') {
    Object.assign(h, { 12548: 0x42, 12560: 1203, 12569: 6000, 12606: variante % 2 ? 0 : 531, 12608: 532, 12613: 780, 12592: 3520, 12594: 2100 })
    poner(h, 4660, ascii('WX0000000001')); poner(h, 4636, ascii('HYBRID 8K'))
  }
  if (p.id === 'huawei-sun2000') {
    poner(h, 30000, ascii('SUN2000-5KTL-L1')); poner(h, 30015, ascii('DEMO00000005'))
    Object.assign(h, { 30070: 344, 30071: 2, 30072: 2, 32016: 3520, 32017: 610, 32065: 4100, 32066: 2405, 32081: 4000, 32085: 6000, 32089: 512, 32115: 1530, 37101: 0, 37114: 1200 })
  }
  if (p.id === 'solis-s6-gr1p') Object.assign(e, { 2999: 0x00f1, 3002: 0, 3005: 4000, 3007: 4100, 3014: 153, 3021: 3520, 3022: 61, 3035: 2405, 3041: 410, 3042: 6000, 3043: 3, 35000: variante % 2 ? 0 : 0x1110 })
  return m
}
