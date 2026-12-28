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
    poner(h, 2, ascii('AB12345678', true))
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
  if (p.id === 'weco-xts' || p.id === 'senergy') {
    // De un gemelo de otra marca no se sabe qué nombre da: este es inventado.
    poner(h, 0x1a00, ascii(p.id === 'senergy' ? 'GEMELO-8K' : 'XTS-8K')); poner(h, 0x1a10, ascii('WX00000000000001')); h[0x1a18] = [0x0419, 0x0115, 0x0500][variante % 3]!
    poner(h, 0x1a1c, ascii('050400')); Object.assign(h, { 0x1a3b: 3, 0x1a5a: 3, 0x1a44: 1200, 0x1a46: 8000, 0x1a48: 2 })
    // 352 V y 6,1 A en un string, batería cargando, casa de 460 W colgada de BACKUP, como la que se ha visto: el registro de «la casa» da 0.
    Object.assign(h, { 0x1001: 1203, 0x1005: 6001, 0x1010: 3520, 0x1011: 610, 0x1013: 21472, 0x101c: 41, 0x101d: 3, 0x1028: 7400, 0x1049: 21472 })
    Object.assign(h, { 0x1301: 1200, 0x1302: 0xffff, 0x1303: 0xfda8, 0x130b: 0, 0x131a: 1293, 0x1333: 120, 0x1338: 5998, 0x134f: 5520, 0x1350: 1290, 0x1352: 163, 0x1354: 2100, 0x1355: 5998, 0x1356: 1280, 0x1358: 195, 0x135a: 2500, 0x1381: 2300, 0x1383: 3220 })
    Object.assign(h, { 0x2000: 78, 0x2006: variante % 2 ? 0 : 532, 0x2007: 0xffff, 0x2008: 0xf3b0, 0x2009: 0xffff, 0x200a: 0xbe60 })
  }
  if (p.id === 'huawei-sun2000') {
    poner(h, 30000, ascii('SUN2000-5KTL-L1')); poner(h, 30015, ascii('DEMO00000005'))
    Object.assign(h, { 30070: 344, 30071: 2, 30072: 2, 32016: 3520, 32017: 610, 32065: 4100, 32066: 2405, 32081: 4000, 32085: 6000, 32089: 512, 32115: 1530, 37101: 0, 37114: 1200 })
  }
  if (p.id === 'solis-s6-gr1p') Object.assign(e, { 2999: 0x00f1, 3002: 0, 3005: 4000, 3007: 4100, 3014: 153, 3021: 3520, 3022: 61, 3035: 2405, 3041: 410, 3042: 6000, 3043: 3, 35000: variante % 2 ? 0 : 0x1110 })
  return m
}
