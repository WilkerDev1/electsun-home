/**
 * Los días feriados de la República Dominicana y la ley que traslada algunos al lunes.
 * Fuentes: Ley 139-97 (Gaceta Oficial 9957, 25 de junio de 1997), artículos 1 a 4, y los calendarios del Ministerio de
 * Trabajo de 2024, 2026 y 2027, con los que se comprueba en las pruebas.
 */
import { diaSemana, sumarDias } from './tiempo.ts'
import type { Dia } from './tipos.ts'

/** `[mes, día]`, o los días que van detrás del Domingo de Resurrección. */
const FERIADOS: { nombre: string; en: [number, number] | number; seTraslada?: true }[] = [
  { nombre: 'Año Nuevo', en: [1, 1] },
  { nombre: 'Día de Reyes', en: [1, 6], seTraslada: true },
  { nombre: 'La Altagracia', en: [1, 21] },
  { nombre: 'Día de Duarte', en: [1, 26], seTraslada: true },
  { nombre: 'Independencia', en: [2, 27] },
  { nombre: 'Viernes Santo', en: -2 },
  { nombre: 'Día del Trabajo', en: [5, 1], seTraslada: true },
  { nombre: 'Corpus Christi', en: 60 },
  { nombre: 'Restauración', en: [8, 16], seTraslada: true },
  { nombre: 'Las Mercedes', en: [9, 24] },
  { nombre: 'Día de la Constitución', en: [11, 6], seTraslada: true },
  { nombre: 'Navidad', en: [12, 25] },
]
/** Artículo 1: martes y miércoles, al lunes anterior; jueves y viernes, al siguiente. De domingo a sábado. */
const TRASLADO = [0, 0, -1, -2, 4, 3, 0]

function trasladado(dia: Dia): Dia {
  // El cambio de gobierno, cada cuatro años, no se mueve (artículo 2). El 1 de mayo en domingo pasa al lunes (artículo 4).
  if (dia.endsWith('-08-16') && +dia.slice(0, 4) % 4 === 0) return dia
  if (dia.endsWith('-05-01') && diaSemana(dia) === 0) return sumarDias(dia, 1)
  return sumarDias(dia, TRASLADO[diaSemana(dia)]!)
}

/** Domingo de Resurrección (Meeus, calendario gregoriano). */
function resurreccion(anio: number): Dia {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = b >> 2, e = b % 4
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433), mes = Math.floor((h + l - 7 * m + 90) / 25)
  return fechaDe(anio, mes, (h + l - 7 * m + 33 * mes + 19) % 32)
}
const fechaDe = (anio: number, mes: number, dia: number): Dia => `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

const anios = new Map<number, Map<Dia, string>>()
/** El día en que no se trabaja y por qué. */
export function feriados(anio: number): Map<Dia, string> {
  let r = anios.get(anio)
  if (!r) {
    r = new Map(FERIADOS.map(({ nombre, en, seTraslada }) => {
      const dia = typeof en === 'number' ? sumarDias(resurreccion(anio), en) : fechaDe(anio, ...en)
      return [seTraslada ? trasladado(dia) : dia, nombre]
    }))
    anios.set(anio, r)
  }
  return r
}
export const feriado = (dia: Dia): string | null => feriados(+dia.slice(0, 4)).get(dia) ?? null
