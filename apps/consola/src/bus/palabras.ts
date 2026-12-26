import type { Intercambio } from './cinta'
import { esEstado, nombreEstado } from '../estado'
import type { Lectura } from './trama'

const TEMAS: [RegExp, string][] = [
  [/^(crudo\.)?(alarma|falla)\./, 'averías'], [/^(crudo\.)?energia\.hoy|^crudo\.energia\.(ayer)/, 'lo de hoy'], [/^(crudo\.)?energia\./, 'lo acumulado'], [/^(crudo\.)?pv\./, 'paneles'], [/^(crudo\.)?bateria\./, 'batería'],
  [/^(crudo\.)?red\./, 'calle'], [/^carga\./, 'casa'], [/^(crudo\.)?inversor\./, 'inversor'], [/^respaldo\./, 'respaldo'], [/^(crudo\.)?generador\./, 'generador'], [/^identidad\./, 'quién es'], [/^config\./, 'ajustes'],
]
/** Lo que más dice de una pregunta va primero. */
const ORDEN = ['paneles', 'batería', 'calle', 'casa', 'averías', 'lo de hoy', 'lo acumulado', 'inversor', 'respaldo', 'quién es', 'ajustes', 'generador']
export const temaDe = (clave: string) => TEMAS.find(([r]) => r.test(clave))?.[1] ?? 'otros'

export const juntar = (x: readonly string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} ${/^h?i(?!e)/i.test(x.at(-1)!) ? 'e' : 'y'} ${x.at(-1)}`)

/** De qué va una pregunta: «Paneles, batería y calle». */
export function preguntaDe(i: Pick<Intercambio, 'pide'>): string {
  const { claves, funcion, cantidad, direccion } = i.pide
  if (funcion === null) return 'Ruido en el cable'
  if (funcion !== 3 && funcion !== 4) return 'Quiso cambiar algo'
  const temas = [...new Set(claves.map(temaDe))].sort((a, b) => ORDEN.indexOf(a) - ORDEN.indexOf(b)).slice(0, 3)
  const t = temas.length ? juntar(temas) : `${cantidad} registros desde el ${direccion}`
  return t[0]!.toUpperCase() + t.slice(1)
}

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

const averia = (l: Lectura) => /^(alarma|falla)\./.test(l.clave) && l.significa.length > 0
const PRIMERO = ['inversor.estado', 'pv.potencia', 'pv.1.potencia', 'pv.2.potencia', 'pv.3.potencia', 'bateria.soc', 'carga.potencia', 'red.potencia', 'crudo.red.exportada.potencia', 'crudo.red.importada.potencia', 'red.tension', 'red.1.tension', 'inversor.potencia', 'bateria.potencia', 'energia.hoy.pv', 'energia.hoy.carga', 'energia.total.pv', 'inversor.disipador.temperatura', 'identidad.modelo']
const CORTO: Record<string, string> = {
  'pv.potencia': 'paneles', 'pv.1.potencia': 'string 1', 'pv.2.potencia': 'string 2', 'pv.3.potencia': 'string 3', 'bateria.soc': 'batería', 'carga.potencia': 'casa', 'red.potencia': 'calle', 'crudo.red.exportada.potencia': 'a la calle', 'crudo.red.importada.potencia': 'de la calle', 'inversor.potencia': 'inversor', 'bateria.potencia': 'batería', 'energia.hoy.pv': 'hoy', 'energia.hoy.carga': 'gastado hoy', 'energia.total.pv': 'en total', 'inversor.disipador.temperatura': 'radiador',
}
/** La tensión de una sola línea no es la de la calle entera: se dice cuál es. */
const corto = (l: Lectura) => (/^red\.(1\.)?tension$/.test(l.clave) ? (/\bL1-N\b|fase R/i.test(l.nombre) ? 'línea 1' : 'calle') : CORTO[l.clave])
/** Lo que contestó: lo que va mal primero; después, lo que más cuenta. Cada parte se entiende sola, por si no caben todas. */
export function respuestaDe(i: Intercambio, cuantas = 3): { partes: string[]; mal: boolean } {
  const { pide, responde, lecturas } = i
  // Dormir de noche no es una avería.
  if (!responde) return pide.nota === 'el inversor está apagado' ? { partes: ['Dormido, no contesta'], mal: false } : { partes: [pide.nota ? `Silencio: ${pide.nota}` : 'Esperando respuesta'], mal: pide.nota !== null }
  if (responde.nota) return { partes: [({ 'excepción 01': 'No: aquí solo se lee', 'excepción 02': 'Ese registro no existe', 'excepción 03': 'Son demasiados registros' })[responde.nota] ?? responde.nota], mal: true }
  const malas = lecturas.filter(averia)
  if (malas.length) return { partes: malas.map(valorDe).slice(0, 2), mal: true }
  const buenas = PRIMERO.flatMap((k) => lecturas.filter((l) => l.clave === k && l.valor !== null)).slice(0, cuantas)
  if (!buenas.length) return { partes: [`${lecturas.length || pide.cantidad} valores`], mal: false }
  return { partes: buenas.map((l) => [valorDe(l), corto(l)].filter(Boolean).join(' ')), mal: false }
}
