import { esEstado, nombreEstado } from '../estado'
import { dormido, type Intercambio } from './cinta'
import { GRUPOS, ORDEN } from './grupos'
import type { Lectura } from './trama'

const juntar = (x: readonly string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} ${/^h?i(?!e)/i.test(x.at(-1)!) ? 'e' : 'y'} ${x.at(-1)}`)
export { juntar }

const miles = (n: number, dec: number) => { const [e, d] = Math.abs(n).toFixed(dec).split('.') as [string, string?]; return `${n < 0 ? '−' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d ? `.${d}` : ''}` }
/** El valor de un registro como se lee: con sus decimales justos, su unidad y sus palabras. */
export function valorDe(l: Lectura): string {
  if (l.valor === null) return 'Sin dato'
  if (/^(alarma|falla)\./.test(l.clave)) return l.significa.length ? juntar(l.significa) : 'Ninguna'
  if (typeof l.valor === 'string') return l.clave === 'inversor.estado' && esEstado(l.valor) ? nombreEstado(l.valor) : l.valor
  if (l.significa.length) return juntar(l.significa)
  const dec = l.escala % 1 === 0 ? 0 : Math.min(3, (String(l.escala).split('.')[1] ?? '').length)
  return `${miles(l.valor, dec)}${l.unidad ? (l.unidad === '%' ? '%' : ` ${l.unidad}`) : ''}`
}
export const averia = (l: Lectura) => /^(alarma|falla)\./.test(l.clave) && l.significa.length > 0

/** Qué registros se piden: «100–139». */
export const tramoDe = (i: Pick<Intercambio, 'pide'>): string => { const { direccion: d, cantidad: n } = i.pide; return d === null || n === null ? '' : n < 2 ? String(d) : `${d}–${d + n - 1}` }
/** De qué va una pregunta, para quien la oye en vez de verla. */
export const temaDe = (i: Pick<Intercambio, 'pide' | 'grupos'>): string => {
  if (i.pide.funcion === null) return 'Ruido'
  if (i.pide.funcion !== 3 && i.pide.funcion !== 4) return 'Escritura rechazada'
  return i.grupos.length ? juntar(ORDEN.filter((g) => i.grupos.includes(g)).map((g, k) => (k ? GRUPOS[g].nombre.toLowerCase() : GRUPOS[g].nombre))) : `Registros ${tramoDe(i)}`
}
/** Por qué no sirvió, en dos palabras. */
export const falloDe = (i: Intercambio): string => {
  const f = i.fallo
  if (!f) return ''
  if (dormido(i)) return 'En reposo'
  const ex = /excepci[oó]n\s*(?:0x)?0*(\w+)/i.exec(f)
  return ex ? ({ 1: 'Solo se lee', 2: 'No existe', 3: 'Demasiados' } as Record<string, string>)[ex[1]!] ?? `Error ${ex[1]}` : f.charAt(0).toUpperCase() + f.slice(1)
}

const PRIMERO = ['inversor.estado', 'pv.potencia', 'pv.1.potencia', 'pv.2.potencia', 'bateria.soc', 'carga.potencia', 'red.potencia', 'crudo.red.exportada.potencia', 'crudo.red.importada.potencia', 'red.tension', 'red.1.tension', 'inversor.potencia', 'bateria.potencia', 'energia.hoy.pv', 'energia.total.pv', 'inversor.disipador.temperatura', 'identidad.modelo']
/** Lo que más dice de una respuesta: lo que va mal primero. */
export function loMejor(i: Intercambio): Lectura | null {
  return i.lecturas.find(averia) ?? PRIMERO.flatMap((k) => i.lecturas.filter((l) => l.clave === k && l.valor !== null))[0] ?? i.lecturas.find((l) => l.valor !== null) ?? null
}
