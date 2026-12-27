/**
 * Varios inversores, un solo sistema: qué se suma, qué vale de uno solo y qué no se puede decir. Puro.
 *
 * Lo que falta nunca entra como cero: o la suma dice cuántos la forman, o no se da.
 */
import type { Api } from '@electsun/contratos'
import { balance, origenDe, type Cubo, type Totales } from './energia.ts'

/** `sumado`: no declara un total y es la suma de sus entradas. `entradas`: declara de más, y vale lo de sus entradas. */
export type DeDondePv = 'declarado' | 'sumado' | 'entradas' | 'sin_comprobar'
export type Valores = Record<string, number | string>
type Ausentes = NonNullable<Api.Lectura['ausentes']>
type Porque = Ausentes[string]['porque']

/** Lo que se espera de un inversor según la ficha. */
export interface Sitio {
  /** Las entradas de panel que tiene anotadas, y las de los strings que nadie dijo de quién son: podrían ser suyas. */
  entradas: string[]
  conPaneles: boolean
}
export interface Parte extends Sitio {
  /** Nulo: no se lee. */
  valores: Valores | null
  /** Tiene la pinza de la entrada. */
  pinza: boolean
  /** Lo suyo, si ya se comprobó lectura a lectura. */
  pv?: { w: number | null; de: DeDondePv }
  /** Todo lo que ha dado alguna vez: lo que no trae hoy y suele traer, falta. Nulo: nunca se le ha leído. */
  suele: ReadonlySet<string> | null
}
export interface Conjunto { /** Alguien anotó quién tiene la pinza. */ hayPinza: boolean; conCalle: boolean }

const num = (v: Valores | null, k: string): number | null => (typeof v?.[k] === 'number' ? v[k] : null)

/** Lo declarado puede pasar en esto de lo que suman sus entradas: medidas y conversión. */
const MARGEN = 1.2, MARGEN_W = 150
/**
 * Los vatios de paneles de este inversor y de nadie más. En paralelo, el principal de algunas marcas da los del grupo: se nota
 * en que declara bastante más de lo que suman sus entradas, y entonces vale lo de sus entradas. Sin ellas no hay cómo saberlo.
 */
export function pvPropio(v: Valores, entradas: string[] = []): { w: number | null; de: DeDondePv } {
  const declara = num(v, 'pv.potencia'), leidas = Object.keys(v).flatMap((k) => /^pv\.\d+(?=\.)/.exec(k)?.[0] ?? [])
  const vatios = [...new Set([...leidas, ...(declara === null ? entradas : [])])].map((n) => {
    const [t, a] = [num(v, `${n}.tension`), num(v, `${n}.corriente`)]
    return t !== null && a !== null ? t * a : num(v, `${n}.potencia`)
  })
  const suman = vatios.length && !vatios.includes(null) ? Math.round((vatios as number[]).reduce((a, b) => a + b, 0)) : null
  if (declara === null) return { w: suman, de: 'sumado' }
  if (suman === null) return { w: declara, de: 'sin_comprobar' }
  return declara > suman * MARGEN + MARGEN_W ? { w: suman, de: 'entradas' } : { w: declara, de: 'declarado' }
}

const SUMAN = [
  'pv.potencia', 'bateria.potencia', 'generador.potencia', 'inversor.potencia', 'respaldo.potencia',
  ...['hoy', 'total'].flatMap((x) => ['pv', 'cargaBateria', 'descargaBateria'].map((k) => `energia.${x}.${k}`)),
]
/** De la calle solo sabe quien tiene la pinza en la entrada. */
const DE_LA_PINZA = ['red.potencia', ...['hoy', 'total'].flatMap((x) => ['importada', 'exportada'].map((k) => `energia.${x}.${k}`))]
const es = (...patrones: RegExp[]) => (k: string) => patrones.some((p) => p.test(k))
/** Es la misma para todos: vale la de quien tiene la pinza o, si no, la más alta. */
const compartida = es(/^red\.(\d+\.)?tension$/, /^(red|respaldo)\.frecuencia$/, /^(respaldo|generador)\.tension$/)
/** Manda el peor. */
const laMayor = es(/temperatura(Max)?$/, /^bateria\.celda\.max$/), laMenor = es(/^bateria\.soh$/, /^bateria\.celda\.min$/, /temperaturaMin$/)
/** Con más diferencia que esta, la media de dos baterías no es la carga de ninguna. */
const SOC_PAREJO = 5

/** Lo que saca del lado de la casa no se sabe de quien da por separado lo que rectifica: su salida no lleva signo. */
const SIN_SIGNO = 'crudo.inversor.rectificada'

export interface Total {
  /** Los que se leen, con todas sus entradas de panel. */
  leidos: number; de: number
  valores: Record<string, number>; ausentes: Ausentes; pvEstimado: boolean
  /** La casa sale de paneles, batería y calle: lleva dentro lo que se pierde en los inversores. */
  cargaCalculada: boolean
}
const redondo = (x: number) => Math.round(x * 1000) / 1000

/** Una parte por inversor de la ficha, también los que no se leen. */
export function juntar(partes: Parte[], c: Conjunto): Total {
  const valores: Record<string, number> = {}, ausentes: Ausentes = {}, leidas = partes.filter((p) => p.valores), de = partes.length
  const claves = new Set(leidas.flatMap((p) => Object.keys(p.valores!))), suelen = new Set(partes.flatMap((p) => [...(p.suele ?? [])]))
  const suyos = partes.map((p) => (p.valores ? p.pv ?? pvPropio(p.valores, p.entradas) : { w: null, de: 'declarado' as const }))
  const delGrupo = suyos.some((x) => x.de === 'entradas'), espera = (p: Parte, k: string) => (/pv/.test(k) && p.conPaneles && (k === 'pv.potencia' || !p.suele)) || (p.suele ? p.suele.has(k) : !/pv/.test(k) && suelen.has(k))
  for (const k of SUMAN) {
    // El contador de quien declara lo del grupo también es el del grupo.
    if (delGrupo && /^energia\.\w+\.pv$/.test(k)) { if (claves.has(k)) ausentes[k] = { porque: 'del_grupo' }; continue }
    if (k !== 'pv.potencia' && !suelen.has(k) && !claves.has(k)) continue
    const v = partes.map((p, i) => (k === 'pv.potencia' ? suyos[i]!.w : num(p.valores, k))), hay = v.filter((x) => x !== null)
    const esperan = partes.filter((p, i) => v[i] !== null || (k === 'pv.potencia' ? p.conPaneles : espera(p, k))).length, suma = redondo(hay.reduce((a, b) => a + b, 0))
    if (hay.length < esperan) ausentes[k] = { porque: 'faltan_inversores', ...(hay.length && { van: { valor: suma, leidos: hay.length, de: esperan } }) }
    else if (hay.length) valores[k] = suma
  }
  const pinza = partes.find((p) => p.pinza), sinPinza: Porque = !c.hayPinza ? 'falta_pinza_de' : pinza?.valores ? 'falta_lectura' : 'faltan_inversores'
  if (c.conCalle) for (const k of DE_LA_PINZA) {
    const x = num(pinza?.valores ?? null, k)
    if (x !== null) valores[k] = x
    else if (k === 'red.potencia' || suelen.has(k)) ausentes[k] = { porque: sinPinza }
  }
  for (const k of claves) {
    const v = leidas.map((p) => num(p.valores, k)).filter((x) => x !== null)
    if (!v.length) continue
    if (compartida(k)) valores[k] = num(pinza?.valores ?? null, k) ?? Math.max(...v)
    else if (laMayor(k)) valores[k] = Math.max(...v)
    else if (laMenor(k)) valores[k] = Math.min(...v)
    else if (k === 'bateria.soc') {
      if (partes.some((p) => !p.valores && espera(p, k))) ausentes[k] = { porque: 'faltan_inversores' }
      else if (Math.max(...v) - Math.min(...v) <= SOC_PAREJO) valores[k] = Math.round(v.reduce((a, b) => a + b, 0) / v.length)
      else ausentes[k] = { porque: 'distintas' }
    }
  }
  const leidos = partes.filter((p, i) => p.valores && (!p.conPaneles || suyos[i]!.w !== null)).length
  // La casa: lo que sacan los inversores más lo que entra de la calle. Con uno sin leer saldría de menos.
  const calle = c.conCalle ? ['red.potencia'] : [], falta = (T: string[]) => T.find((k) => valores[k] === undefined)
  const conSigno = leidas.length === de && !delGrupo && partes.every((p) => num(p.valores, 'inversor.potencia') !== null && !p.suele?.has(SIN_SIGNO) && !num(p.valores, 'generador.potencia'))
  const T = conSigno ? ['inversor.potencia', ...calle] : ['pv.potencia', ...['bateria.potencia', 'generador.potencia'].filter((k) => suelen.has(k)), ...calle], no = falta(T)
  if (no || leidos < de) ausentes['carga.potencia'] = { porque: leidos < de ? 'faltan_inversores' : ausentes[no!]?.porque ?? 'falta_lectura' }
  else valores['carga.potencia'] = Math.max(0, Math.round(T.reduce((s, k) => s + valores[k]!, 0)))
  return { leidos, de, valores, ausentes, pvEstimado: suyos.some((x) => x.w !== null && x.de === 'sin_comprobar'), cargaCalculada: !conSigno && valores['carga.potencia'] !== undefined }
}

/** Lo de un inversor en un día. */
export interface DiaDeUno {
  pv: number | null; importada: number | null; exportada: number | null; cargaBateria: number | null; descargaBateria: number | null; generador: number | null
  /** Se sabe todo lo que dio: contado, o medido casi sin huecos. */
  entero: boolean
  cobertura: number; pvEstimado: boolean
}

type Suma = 'pv' | 'cargaBateria' | 'descargaBateria' | 'generador'
export type VanDia = Partial<Record<Suma, Api.Van>>
/** Las del tramo, en W. */
export type VanTramo = Partial<Record<'pv' | 'bateria' | 'generador', Api.Van>>
export interface SitioDelDia { conPaneles: boolean; conBateria: boolean; /** Nulo: ese día no dijo nada. */ dia: DiaDeUno | null }

/**
 * El día de la planta: la suma de los días de cada uno, no la de sus contadores, que daría saltos cada vez que uno calla.
 * `idos`: lo de los que ese día dejaron de estar. Lo que falte de alguno no da total: queda en `van` lo que suman los demás.
 */
export function juntarDia(sitios: SitioDelDia[], idos: DiaDeUno[], pinza: DiaDeUno | null, cubos: Cubo[], o: { conCalle: boolean; conBateria: boolean; deTodoElDia: boolean }) {
  const van: VanDia = {}, hay = [...sitios.flatMap((x) => x.dia ?? []), ...idos]
  const suma = (k: Suma): number | null => {
    const v = hay.map((d) => d[k]).filter((x) => x !== null), total = v.length ? redondo(v.reduce((a, b) => a + b, 0)) : null
    const cuentan = sitios.filter((x) => (k === 'pv' ? x.conPaneles : k === 'generador' ? x.dia : x.conBateria) || typeof x.dia?.[k] === 'number'), leidos = cuentan.filter((x) => x.dia?.entero && x.dia[k] !== null).length
    if (total === null || leidos === cuentan.length) return total
    van[k] = { valor: total, leidos, de: cuentan.length }
    return null
  }
  const generador = hay.some((d) => d.generador !== null) ? suma('generador') : null, calle = o.conCalle && pinza?.entero ? pinza : null
  const t: Totales = { pv: suma('pv'), carga: null, importada: calle?.importada ?? null, exportada: calle?.exportada ?? null, cargaBateria: suma('cargaBateria'), descargaBateria: suma('descargaBateria') }
  if (!Object.keys(van).length && sitios.every((x) => x.dia?.entero)) t.carga = balance(o.conCalle ? t : { ...t, importada: 0, exportada: 0 }, o.conBateria, generador)
  // Quien contó el día entero sin mandar todos sus tramos no tiene huecos: vale lo que cubrieron los demás.
  const mejor = Math.max(0, ...hay.map((d) => d.cobertura)), cobertura = sitios.reduce((s, { dia: d }) => s + (d ? (d.entero ? mejor : d.cobertura) : 0), 0) / Math.max(sitios.length, 1)
  return { ...t, generador, van: Object.keys(van).length ? van : null, cobertura, pvEstimado: hay.some((d) => d.pvEstimado), origen: origenDe(cubos, { ...t, generador }, o.deTodoElDia) }
}
