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
  /** La planta eléctrica llega a su borne. */
  conGenerador?: boolean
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
export interface Conjunto { /** Alguien anotó quién tiene la pinza. */ hayPinza: boolean; conCalle: boolean; /** Hay batería en la ficha: del inversor que no la diga, no se sabe lo que le entra. */ conBateria?: boolean; /** La casa toma ahora de la planta eléctrica, y nadie mide lo que da. */ generadorSuelto?: boolean; /** Hay una pinza dibujada y nadie ha dicho de quién es. */ pinzaSinDueno?: boolean; /** Algo cuelga antes de la pinza: de la calle no se sabe, como en el paquete de la instalación. */ cuelgaAntes?: boolean; /** Sin él, cada inversor tiene la suya. */ baterias?: Baterias }

const num = (v: Valores | null, k: string): number | null => (typeof v?.[k] === 'number' ? v[k] : null)

/** Lo declarado puede pasar en esto de lo que suman sus entradas: medidas y conversión. */
const MARGEN = 1.2, MARGEN_W = 150
/**
 * Los vatios de paneles de este inversor y de nadie más. En paralelo, el principal de algunas marcas da los del grupo: se nota
 * en que declara bastante más de lo que suman sus entradas, y entonces vale lo de sus entradas. Sin ellas no hay cómo saberlo.
 */
export function pvPropio(v: Valores, entradas: string[] = []): { w: number | null; de: DeDondePv } {
  const declara = num(v, 'pv.potencia'), todas = new Set([...Object.keys(v).flatMap((k) => /^pv\.\d+(?=\.)/.exec(k)?.[0] ?? []), ...entradas])
  const vatios = [...todas].map((n) => { const [t, a] = [num(v, `${n}.tension`), num(v, `${n}.corriente`)]; return t !== null && a !== null ? t * a : num(v, `${n}.potencia`) })
  const leidas = vatios.filter((x) => x !== null), suman = Math.round(leidas.reduce((a, b) => a + b, 0)), enteras = leidas.length > 0 && leidas.length === vatios.length
  if (declara === null) return { w: enteras ? suman : null, de: 'sumado' }
  if (leidas.length ? declara <= suman * MARGEN + MARGEN_W : declara <= 0) return { w: declara, de: 'declarado' }
  // Si falta una entrada, lo que declara de más puede ser justo eso.
  return enteras ? { w: suman, de: 'entradas' } : { w: declara, de: 'sin_comprobar' }
}

// ── De quién es cada batería ──
/** `de`: por cada inversor, el primero con el que comparte batería, o él mismo. `duda`: con lo visto no se puede decir. */
export interface Baterias { de: number[]; duda: boolean }
interface DeBateria { v: number | null; soc: number | null; a: number | null; w: number }
const suBateria = (x: Valores | null | undefined): DeBateria | null => {
  if (!x) return null
  const v = num(x, 'bateria.tension'), a = num(x, 'bateria.corriente'), w = num(x, 'bateria.potencia') ?? (v !== null && a !== null ? v * a : null)
  return w === null ? null : { v, soc: num(x, 'bateria.soc'), a, w }
}
const casi = (a: number | null, b: number | null, m: number) => (a === null || b === null ? null : Math.abs(a - b) <= m + 1e-9)
/** Por debajo está quieta: sumarla una vez o dos da lo mismo, y no dice de quién es. */
const QUIETA_A = 1, QUIETA_W = 50
/** Parten la lista en los que van unidos, directamente o por otro. */
function juntos(L: number[], une: (a: number, b: number) => boolean): number[][] {
  const quedan = new Set(L), R: number[][] = []
  for (const x of quedan) { quedan.delete(x); const G = [x]; for (const y of G) for (const z of quedan) if (une(y, z)) { quedan.delete(z); G.push(z) } R.push(G) }
  return R
}
type Voto = 'misma' | 'otra' | 'falta'
/**
 * Lo que un momento dice de cada pareja. La misma batería da a todos su tensión, su carga y su corriente; si en un banco uno da otra
 * corriente, es que cada uno mide la suya, aunque dos coincidan. Es la regla del paquete de la instalación con más margen en la
 * corriente, porque aquí son medias de cinco minutos leídas a segundos distintos: entre «igual» y «otra» queda un hueco que no vota.
 */
function votos(L: (Valores | null)[], vota: (i: number, j: number, v: Voto) => void): void {
  const B = L.map(suBateria), hay = B.flatMap((x, i) => (x ? [i] : []))
  for (const G of juntos(hay, (i, j) => casi(B[i]!.v, B[j]!.v, Math.max(0.1, (B[i]!.v ?? 0) * 0.002)) !== false && casi(B[i]!.soc, B[j]!.soc, 0.5) !== false)) {
    if (G.every((i) => Math.abs(B[i]!.a ?? 0) < QUIETA_A && Math.abs(B[i]!.w) < QUIETA_W)) continue
    const compara = (i: number, j: number): boolean | 'casi' | null => {
      const [x, y] = [B[i]!, B[j]!], conA = x.a !== null && y.a !== null, [p, q, minimo] = conA ? [x.a!, y.a!, 0.2] : [x.w, y.w, 10], dif = Math.abs(p - q), mayor = Math.max(Math.abs(p), Math.abs(q))
      if (dif > Math.max(conA ? QUIETA_A : QUIETA_W, mayor * 0.1)) return false
      if (dif > Math.max(minimo, mayor * 0.02)) return 'casi'
      return [x.v, y.v, x.soc, y.soc, x.a, y.a].includes(null) ? null : true
    }
    const T = juntos(G, (i, j) => compara(i, j) !== false), suelto = T.some((t) => t.length === 1)
    for (const [k, i] of G.entries()) for (const j of G.slice(k + 1)) {
      const c = compara(i, j)
      if (suelto || !T.some((t) => t.includes(i) && t.includes(j))) vota(i, j, 'otra')
      else if (c === true) vota(i, j, 'misma')
      else if (c === null) vota(i, j, 'falta')
    }
  }
  // Con otra tensión u otra carga no pueden ser la misma, estén quietas o no.
  for (const [k, i] of hay.entries()) for (const j of hay.slice(k + 1)) if (casi(B[i]!.v, B[j]!.v, Math.max(0.1, (B[i]!.v ?? 0) * 0.002)) === false || casi(B[i]!.soc, B[j]!.soc, 0.5) === false) vota(i, j, 'otra')
}

/**
 * Con lo visto en un rato, y no en un solo momento: una lectura suelta puede coincidir por azar, o estar tomada unos segundos después.
 * Cada fila, lo de todos los inversores a la vez. Manda lo que se vio más veces.
 */
export function repartirBaterias(filas: (Valores | null)[][], cuantos: number): Baterias {
  const V = new Map<string, Record<Voto, number>>()
  for (const f of filas) votos(f, (i, j, v) => { const k = `${i}|${j}`, x = V.get(k) ?? { misma: 0, otra: 0, falta: 0 }; x[v]++; V.set(k, x) })
  const de = Array.from({ length: cuantos }, (_, i) => i)
  for (const [k, x] of V) if (x.misma > x.otra) { const [i, j] = k.split('|').map(Number) as [number, number], [a, b] = [de[i]!, de[j]!]; for (const n of de.keys()) if (de[n] === Math.max(a, b)) de[n] = Math.min(a, b) }
  return { de, duda: [...V.values()].some((x) => x.falta > 0 && !x.misma && !x.otra) }
}
/** Dos contadores de la misma batería que marcan lo mismo son el mismo; si no, cada inversor cuenta lo que pasa por él. */
const repetido = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.2, Math.max(a, b) * 0.02)
/** Quita lo que ya dijo otro de la misma batería. */
export const sinRepetir = (v: (number | null)[], de: number[] | undefined, contador: boolean): (number | null)[] =>
  !de ? v : v.map((x, i) => (x !== null && v.some((y, k) => k < i && y !== null && de[k] === de[i] && (!contador || repetido(x, y))) ? null : x))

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
  /** Varios inversores repiten la misma batería, y se contó una vez. */
  bateriaEstimada: boolean
  /** La casa sale de paneles, batería y calle: lleva dentro lo que se pierde en los inversores. */
  cargaCalculada: boolean
}
const redondo = (x: number) => Math.round(x * 1000) / 1000

/** Una parte por inversor de la ficha, también los que no se leen. */
export function juntar(partes: Parte[], c: Conjunto): Total {
  const valores: Record<string, number> = {}, ausentes: Ausentes = {}, leidas = partes.filter((p) => p.valores), de = partes.length
  const claves = new Set(leidas.flatMap((p) => Object.keys(p.valores!))), suelen = new Set(partes.flatMap((p) => [...(p.suele ?? [])]))
  const suyos = partes.map((p) => (p.valores ? p.pv ?? pvPropio(p.valores, p.entradas) : { w: null, de: 'declarado' as const }))
  const delGrupo = suyos.some((x) => x.de === 'entradas')
  // Lo que pasa de la planta eléctrica a la casa puede ir dentro de su salida o no.
  const conPlanta = (p: Parte) => { const g = num(p.valores, 'generador.potencia'); return g === null ? !!p.conGenerador : g !== 0 }
  /** De sus paneles y su batería no puede salir mucho más de lo que dan. De noche es lo único que delata al que cuenta lo de todos. */
  const sacaDeMas = (p: Parte, i: number) => {
    const sale = num(p.valores, 'inversor.potencia'), pv = suyos[i]!.w, bateria = suBateria(p.valores)
    return sale !== null && pv !== null && !conPlanta(p) && (!!bateria || !c.conBateria) && sale > Math.max(0, pv + (bateria?.w ?? 0)) * MARGEN + MARGEN_W
  }
  const salidaDelGrupo = delGrupo || partes.some(sacaDeMas)
  const espera = (p: Parte, k: string) => (/pv/.test(k) && p.conPaneles && (k === 'pv.potencia' || !p.suele)) || (p.suele ? p.suele.has(k) : !/pv/.test(k) && suelen.has(k))
  for (const k of SUMAN) {
    // El contador de quien declara lo del grupo también es el del grupo.
    if (delGrupo && /^energia\.\w+\.pv$/.test(k)) { if (claves.has(k)) ausentes[k] = { porque: 'del_grupo' }; continue }
    // Y su salida, la de todos.
    if (salidaDelGrupo && /^(inversor|respaldo)\.potencia$/.test(k)) { if (claves.has(k)) ausentes[k] = { porque: 'del_grupo' }; continue }
    if (k !== 'pv.potencia' && !suelen.has(k) && !claves.has(k)) continue
    const v = partes.map((p, i) => (k === 'pv.potencia' ? suyos[i]!.w : num(p.valores, k))), deBateria = /bateria/i.test(k)
    const hay = (deBateria ? sinRepetir(v, c.baterias?.de, k !== 'bateria.potencia') : v).filter((x) => x !== null), leen = v.filter((x) => x !== null).length
    if (deBateria && c.baterias?.duda && hay.some((x) => Math.abs(x) > 0)) { ausentes[k] = { porque: 'bateria_compartida' }; continue }
    const esperan = partes.filter((p, i) => v[i] !== null || (k === 'pv.potencia' ? p.conPaneles : espera(p, k))).length, suma = redondo(hay.reduce((a, b) => a + b, 0))
    if (leen < esperan) ausentes[k] = { porque: 'faltan_inversores', ...(leen && { van: { valor: suma, leidos: leen, de: esperan } }) }
    else if (hay.length) valores[k] = suma
  }
  const pinza = partes.find((p) => p.pinza), sinPinza: Porque = !c.hayPinza ? (c.pinzaSinDueno ? 'falta_pinza_de' : 'falta_pinza') : pinza?.valores ? 'falta_lectura' : 'faltan_inversores'
  if (c.conCalle) for (const k of DE_LA_PINZA) {
    const x = num(pinza?.valores ?? null, k)
    if (c.cuelgaAntes) { if (k === 'red.potencia' || suelen.has(k) || x !== null) ausentes[k] = { porque: 'cuelga_antes' } }
    else if (x !== null) valores[k] = x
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
  const conSigno = leidas.length === de && !salidaDelGrupo && partes.every((p) => num(p.valores, 'inversor.potencia') !== null && !p.suele?.has(SIN_SIGNO) && !conPlanta(p))
  const T = conSigno ? ['inversor.potencia', ...calle] : ['pv.potencia', ...['bateria.potencia', 'generador.potencia'].filter((k) => suelen.has(k)), ...calle], no = falta(T)
  const sinMedir = !conSigno && partes.some((p) => p.conGenerador && num(p.valores, 'generador.potencia') === null)
  if (no || leidos < de || c.generadorSuelto || sinMedir) ausentes['carga.potencia'] = { porque: leidos < de ? 'faltan_inversores' : c.generadorSuelto ? 'planta_electrica' : (no ? ausentes[no]?.porque : undefined) ?? 'falta_lectura' }
  else valores['carga.potencia'] = Math.max(0, Math.round(T.reduce((s, k) => s + valores[k]!, 0)))
  return { leidos, de, valores, ausentes, pvEstimado: suyos.some((x) => x.w !== null && x.de === 'sin_comprobar'), bateriaEstimada: !!c.baterias?.de.some((d, i) => d !== i && num(partes[i]!.valores, 'bateria.potencia') !== null), cargaCalculada: !conSigno && valores['carga.potencia'] !== undefined }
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
export interface SitioDelDia { conPaneles: boolean; conBateria: boolean; /** El primero con el que comparte batería. */ bateriaDe?: number; /** Nulo: ese día no dijo nada. */ dia: DiaDeUno | null }

/**
 * El día de la planta: la suma de los días de cada uno, no la de sus contadores, que daría saltos cada vez que uno calla.
 * `idos`: lo de los que ese día dejaron de estar. Lo que falte de alguno no da total: queda en `van` lo que suman los demás.
 */
export function juntarDia(sitios: SitioDelDia[], idos: DiaDeUno[], pinza: DiaDeUno | null, cubos: Cubo[], o: { conCalle: boolean; cuelgaAntes?: boolean; conBateria: boolean; deTodoElDia: boolean; bateriaSinSaber?: boolean; /** Buena parte del día no se supo lo que gastaba la casa, aunque se leyera a todos. */ sinCasa?: boolean }) {
  const van: VanDia = {}, hay = [...sitios.flatMap((x) => x.dia ?? []), ...idos]
  const suma = (k: Suma): number | null => {
    const deBateria = k === 'cargaBateria' || k === 'descargaBateria', de = sitios.map((x, i) => x.bateriaDe ?? i)
    if (deBateria && o.bateriaSinSaber) return null
    const v = [...(deBateria ? sinRepetir(sitios.map((x) => x.dia?.[k] ?? null), de, true) : sitios.map((x) => x.dia?.[k] ?? null)), ...idos.map((d) => d[k])].filter((x) => x !== null), total = v.length ? redondo(v.reduce((a, b) => a + b, 0)) : null
    const cuentan = sitios.filter((x) => (k === 'pv' ? x.conPaneles : k === 'generador' ? x.dia : x.conBateria) || typeof x.dia?.[k] === 'number'), leidos = cuentan.filter((x) => x.dia?.entero && x.dia[k] !== null).length
    if (total === null || leidos === cuentan.length) return total
    van[k] = { valor: total, leidos, de: cuentan.length }
    return null
  }
  const generador = hay.some((d) => d.generador !== null) ? suma('generador') : null, calle = o.conCalle && !o.cuelgaAntes && pinza?.entero ? pinza : null
  const t: Totales = { pv: suma('pv'), carga: null, importada: calle?.importada ?? null, exportada: calle?.exportada ?? null, cargaBateria: suma('cargaBateria'), descargaBateria: suma('descargaBateria') }
  if (!o.sinCasa && !Object.keys(van).length && sitios.every((x) => x.dia?.entero)) t.carga = balance(o.conCalle ? t : { ...t, importada: 0, exportada: 0 }, o.conBateria, generador)
  // Quien contó el día entero sin mandar todos sus tramos no tiene huecos: vale lo que cubrieron los demás.
  const mejor = Math.max(0, ...hay.map((d) => d.cobertura)), cobertura = sitios.reduce((s, { dia: d }) => s + (d ? (d.entero ? mejor : d.cobertura) : 0), 0) / Math.max(sitios.length, 1)
  return { ...t, generador, van: Object.keys(van).length ? van : null, cobertura, pvEstimado: hay.some((d) => d.pvEstimado), bateriaEstimada: sitios.some((x, i) => x.bateriaDe !== undefined && x.bateriaDe !== i && x.dia), origen: origenDe(cubos, { ...t, generador }, o.deTodoElDia) }
}
