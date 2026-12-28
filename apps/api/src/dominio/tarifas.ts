/**
 * Lo que cobra cada distribuidora, como datos (`datos/tarifas.json`): cada cuadro con sus fechas, su resolución y su fuente. El
 * del trimestre siguiente es una fila más. Un periodo usa el suyo; sin él, el más cercano, y se dice.
 */
import { z } from 'zod'
import { DISTRIBUIDORAS, type Api } from '@electsun/contratos'
import crudo from '../datos/tarifas.json' with { type: 'json' }
import { sumarDias } from './tiempo.ts'

const Fila = { distribuidora: z.enum(DISTRIBUIDORAS), desde: z.iso.date(), hasta: z.iso.date(), resolucion: z.string().min(1), fuente: z.string().min(1) }
const tope = z.number().positive().nullable()
/** Los rangos van en orden y el último queda abierto. */
const enOrden = (L: { hasta: number | null }[]) => L.every((x, i) => (i === L.length - 1 ? x.hasta === null : x.hasta !== null && x.hasta > (L[i - 1]?.hasta ?? 0)))
const Cuadro = z.strictObject({
  ...Fila, codigo: z.string().min(1),
  /** `potencia`: también cobra por kW. Aquí solo va su energía. */
  clase: z.enum(['casa', 'negocio', 'potencia']), moneda: z.enum(['DOP', 'USD']),
  /** Nulo: la resolución no lo publica. */
  fijo: z.array(z.strictObject({ hasta: tope, rd: z.number().min(0) })).min(1).refine(enOrden).nullable(),
  energia: z.array(z.strictObject({ hasta: tope, precio: z.number().positive() })).min(1).refine(enOrden),
  /** Al entrar en el último rango, todos los kWh del mes van a su precio. */
  todoAlUltimo: z.boolean(),
})
export const Tarifas = z.strictObject({
  cuadros: z.array(Cuadro),
  /** Lo que cuesta cada kWh que se manda a la red. */
  usoDeRed: z.array(z.strictObject({ ...Fila, rd: z.number().positive() })),
  /** Desde cuándo se lo cobra a quien ya tenía medición neta y se le venció el contrato. Nulo: no ha dado fecha. */
  contratosVencidos: z.array(z.strictObject({ distribuidora: Fila.distribuidora, desde: z.iso.date().nullable(), fuente: z.string() })),
}).refine((t) => [t.cuadros, t.usoDeRed].every((L) => L.every((a, i) => a.desde <= a.hasta && L.every((b, j) => i === j || a.distribuidora !== b.distribuidora || (a as { codigo?: string }).codigo !== (b as { codigo?: string }).codigo || a.hasta < b.desde || b.hasta < a.desde))), 'Dos cuadros de lo mismo se pisan.')
export type Tarifas = z.infer<typeof Tarifas>
export type Cuadro = z.infer<typeof Cuadro>
export const TARIFAS: Tarifas = Tarifas.parse(crudo)

/** `caducado`: el último que hubo. `supuesto`: el primero que se conoce, para antes de él. */
export type EstadoCuadro = Api.EstadoCuadro
export function vigente<T extends { desde: string; hasta: string }>(lista: T[], dia: string): { fila: T; estado: EstadoCuadro } | null {
  const L = [...lista].sort((a, b) => a.desde.localeCompare(b.desde)), suya = L.find((x) => x.desde <= dia && dia <= x.hasta)
  if (suya) return { fila: suya, estado: 'vigente' }
  const antes = L.findLast((x) => x.hasta < dia)
  return antes ? { fila: antes, estado: 'caducado' } : L[0] ? { fila: L[0], estado: 'supuesto' } : null
}
export const cuadroDe = (t: Tarifas, distribuidora: Api.Distribuidora, codigo: string, dia: string) =>
  vigente(t.cuadros.filter((c) => c.distribuidora === distribuidora && c.codigo === codigo), dia)

/** Las que se pueden elegir: en pesos. La que va en dólares no se mezcla con ellas. */
export const elegibles = (t: Tarifas): Cuadro[] => [...new Map(t.cuadros.filter((c) => c.moneda === 'DOP').map((c) => [`${c.distribuidora}|${c.codigo}`, c])).values()]

/** Días antes de acabarse un cuadro con los que se avisa a la oficina. */
const DIAS_AVISO = 10
/** Los cuadros que se acaban o ya se acabaron sin otro detrás. */
export const porRenovar = (t: Tarifas, hoy: string): { distribuidora: Api.Distribuidora; hasta: string }[] =>
  DISTRIBUIDORAS.flatMap((distribuidora) => {
    const hasta = t.cuadros.filter((c) => c.distribuidora === distribuidora).map((c) => c.hasta).sort().at(-1)
    return hasta && hasta <= sumarDias(hoy, DIAS_AVISO) ? [{ distribuidora, hasta }] : []
  })

// ── El cargo por lo que se manda a la red ──
/** Desde cuándo rige el reglamento SIE-007-2026-REG: la prensa dice «a finales de mayo de 2026». */
const REGLAMENTO = '2026-06-01', ANIOS_CONTRATO = 5
/** Cuando se empezó a cobrar a los contratos ya vencidos. */
const PRIMERA_ETAPA = '2026-11-01'
/**
 * Desde cuándo paga el cargo quien tiene medición neta. Un contrato de antes del reglamento lo conserva sin cargo hasta que cumple
 * cinco años; a los ya vencidos se lo cobra cada distribuidora desde que lo anuncia. El contrato se toma del día de la instalación.
 * Nulo: no se sabe que lo cobre.
 */
export function cargoDesde(t: Tarifas, distribuidora: Api.Distribuidora, instalado: string | null): string | null {
  if (instalado && instalado >= REGLAMENTO) return instalado
  const vence = instalado && `${Number(instalado.slice(0, 4)) + ANIOS_CONTRATO}${instalado.slice(4)}`.replace('-02-29', '-02-28')
  return vence && vence > PRIMERA_ETAPA ? vence : t.contratosVencidos.find((x) => x.distribuidora === distribuidora)?.desde ?? null
}

// ── Quién le cobra ──
const NORTE = ['santiago', 'la vega', 'duarte', 'puerto plata', 'espaillat', 'maria trinidad sanchez', 'monsenor nouel', 'sanchez ramirez', 'valverde', 'santiago rodriguez', 'monte cristi', 'montecristi', 'samana', 'hermanas mirabal', 'dajabon']
const SUR = ['san cristobal', 'san jose de ocoa', 'azua', 'san juan', 'elias pina', 'baoruco', 'bahoruco', 'independencia', 'barahona', 'pedernales', 'peravia']
const ESTE = ['monte plata', 'hato mayor', 'san pedro de macoris', 'el seibo', 'la romana']
const ZONA_CEPM = /punta cana|bavaro|veron|macao|cortecito|cabeza de toro|uvero alto|cap cana|bayahibe/
const llano = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
/** El límite entre Edesur y Edeeste en la capital es la avenida Máximo Gómez. A menos de un kilómetro no se propone ninguna. */
const MAXIMO_GOMEZ = -69.91, CERCA = 0.01
/** La que probablemente le cobra. Es una propuesta: lo confirma quien paga. */
export function proponer(s: { provincia: string | null; sector: string; longitud: number }): Api.Distribuidora | null {
  const p = llano(s.provincia ?? '')
  if (NORTE.includes(p)) return 'EDENORTE'
  if (SUR.includes(p)) return 'EDESUR'
  if (ESTE.includes(p)) return 'EDEESTE'
  if (p === 'la altagracia') return ZONA_CEPM.test(llano(s.sector)) ? 'CEPM' : 'EDEESTE'
  if (p === 'distrito nacional' || p === 'santo domingo') return s.longitud > MAXIMO_GOMEZ + CERCA ? 'EDEESTE' : s.longitud < MAXIMO_GOMEZ - CERCA ? 'EDESUR' : null
  return null
}
