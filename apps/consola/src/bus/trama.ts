import type { Perfil, Registro } from '@electsun/contratos'
import type { Trafico } from '../../../emulador/src/puerto.ts'
// El mismo descifrador que usa el Link: lo que aquí se lee es lo que él leería.
import { avisosDe, crudo, decodificar } from '../../../../packages/modbus/src/decodificar.ts'

export type Parte = 'equipo' | 'funcion' | 'serie' | 'direccion' | 'cantidad' | 'largo' | 'datos' | 'error' | 'sello'
export const PARTES: Record<Parte, string> = {
  equipo: 'Dirección', funcion: 'Función', serie: 'Serie', direccion: 'Registro', cantidad: 'Cantidad', largo: 'Largo', datos: 'Sin nombre', error: 'Excepción', sello: 'CRC',
}
export interface Trozo { parte: Parte; desde: number; hasta: number }
export interface Lectura {
  clave: string
  nombre: string
  direccion: number
  /** Dónde están sus bytes dentro de la respuesta. */
  desde: number
  hasta: number
  /** Como viaja y como se entiende. Nulo: el equipo dice que no tiene el dato. */
  crudo: number | null
  valor: number | string | null
  unidad: string | null
  /** Avisos encendidos, estados y opciones, en palabras del perfil. */
  significa: string[]
  escala: number
  confianza: Registro['confianza']
}

export const bytes = (h: string): number[] => h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []
export const hex = (n: number, largo = 2) => n.toString(16).toUpperCase().padStart(largo, '0')
/** La trama propia de Luxpower lleva la serie en medio y pregunta en 18 bytes; la estándar, en 8. */
const esLux = (pide: Trafico) => pide.hex.length === 36

const armar = (...x: [Parte, number][]): Trozo[] => { let i = 0; return x.filter(([, n]) => n > 0).map(([parte, n]) => ({ parte, desde: i, hasta: i += n })) }
/** De qué está hecha cada trama, byte a byte. */
export function partesDe(t: Trafico, lux: boolean): Trozo[] {
  const n = t.hex.length / 2
  if (t.sentido === 'rx') return t.funcion === null || n < 8 ? armar(['datos', n]) : armar(['equipo', 1], ['funcion', 1], ['serie', lux ? 10 : 0], ['direccion', 2], ['cantidad', 2], ['datos', n - (lux ? 18 : 8)], ['sello', 2])
  const falla = ((bytes(t.hex.slice(2, 4))[0] ?? 0) & 0x80) !== 0
  return armar(['equipo', 1], ['funcion', 1], ['serie', lux ? 10 : 0], ['direccion', lux ? 2 : 0], ...(falla ? [['error', 1] as [Parte, number]] : [['largo', 1] as [Parte, number], ['datos', n - (lux ? 17 : 5)] as [Parte, number]]), ['sello', 2])
}

/** Los registros que trae una respuesta, dichos según el perfil del inversor. */
export function lecturasDe(pide: Trafico, responde: Trafico | null, perfil: Perfil): Lectura[] {
  if (!responde || pide.direccion === null || pide.cantidad === null) return []
  const lux = esLux(pide), datos = partesDe(responde, lux).find((p) => p.parte === 'datos')
  if (!datos || datos.hasta - datos.desde < pide.cantidad * 2) return []
  const b = bytes(responde.hex), desde = pide.direccion
  const palabras = Array.from({ length: pide.cantidad }, (_, i) => { const [x, y] = [b[datos.desde + i * 2]!, b[datos.desde + i * 2 + 1]!]; return lux ? (y << 8) | x : (x << 8) | y })
  return perfil.registros
    .filter((r) => r.funcion === pide.funcion && r.direccion >= desde && r.direccion + r.palabras <= desde + palabras.length)
    .sort((x, y) => x.direccion - y.direccion)
    .map((r) => {
      const i = r.direccion - desde, w = palabras.slice(i, i + r.palabras), ini = datos.desde + i * 2
      return { clave: r.clave, nombre: r.descripcion, direccion: r.direccion, desde: ini, hasta: ini + r.palabras * 2, unidad: r.unidad, escala: r.escala, confianza: r.confianza, ...entender(r, w) }
    })
}

function entender(r: Registro, w: number[]): Pick<Lectura, 'crudo' | 'valor' | 'significa'> {
  // El Link tapa la serie con «*»: no es un número ni un texto que haya dicho el equipo.
  if (r.clave.startsWith('identidad.serie') && w.every((p) => p === 0x2a2a)) return { crudo: null, valor: 'Tapada', significa: [] }
  if (r.tipo === 'ascii') {
    const t = String.fromCharCode(...w.flatMap((p) => (r.byte === 'intercambiado' ? [p & 0xff, p >> 8] : [p >> 8, p & 0xff]))).replace(/[\0\xff\s]+$/g, '')
    return { crudo: null, valor: t || null, significa: [] }
  }
  const n = crudo(r, w), d = decodificar(r, w)
  const encendidos = r.bits ? Object.entries(r.bits).filter(([b]) => n & (1 << Number(b))).map(([, x]) => x.texto) : avisosDe(r, w).map((a) => a.texto)
  return { crudo: n, valor: d.ok ? d.valor : null, significa: encendidos }
}

export const luxDe = esLux
