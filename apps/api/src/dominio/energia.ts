/** Totales de energía y de dónde salió lo consumido. Puro: se calcula una sola vez y todos usan el resultado. */

import { TOPE_KW, type Api, pasaPorLaEntrada } from '@electsun/contratos'
import type { VanDia } from './planta.ts'

export const CANTIDADES = ['pv', 'carga', 'importada', 'exportada', 'cargaBateria', 'descargaBateria'] as const
export type Cantidad = (typeof CANTIDADES)[number]

export interface Cubo {
  ts: Date
  pv: number | null
  carga: number | null
  red: number | null
  bateria: number | null
  soc: number | null
  contadores: Record<string, number>
  tension?: number | null
  generador?: number | null
}

export type Totales = Record<Cantidad, number | null>
/** `generador` y `sinOrigen` solo si los hay. */
export interface Origen { solar: number; bateria: number; red: number; generador?: number; sinOrigen?: number }
export interface Dia extends Totales { origen: Origen | null; cobertura: number; /** Si `carga` no viene de un contador del equipo. Nulo: no hay `carga`. */ cargaCalculada: boolean | null; /** De la calle a la batería, solo si el equipo lo cuenta. */ bateriaDeCalle: number | null; /** Lo que dio la planta eléctrica, si el equipo la mide. */ generador: number | null }

/** Con qué reglas se reparte: lo guardado con otra se vuelve a repartir. */
export const REGLA = 1
/** Si a la casa le falta por saber más de esta parte de lo que gastó, no se dice cuánto fue propio. */
const SIN_ORIGEN_MAX = 0.05

export const CUBO_MS = 5 * 60_000
const HORAS_CUBO = 5 / 60

const potencia: Record<Cantidad, (c: Cubo) => number | null> = {
  pv: (c) => c.pv,
  carga: (c) => c.carga,
  importada: (c) => (c.red === null ? null : Math.max(c.red, 0)),
  exportada: (c) => (c.red === null ? null : Math.max(-c.red, 0)),
  cargaBateria: (c) => (c.bateria === null ? null : Math.max(-c.bateria, 0)),
  descargaBateria: (c) => (c.bateria === null ? null : Math.max(c.bateria, 0)),
}

/**
 * De los paneles a la casa, hoy, según los WeCo XTS. Se guarda y no entra en ninguna cuenta: va pegado a «producido menos
 * vendido» y no se sabe si incluye lo que entró a la batería.
 */
export const SOL_A_CASA = 'crudo.energia.hoy.autoconsumoKwh'

/**
 * De la calle a la batería, hoy. Lo cuentan los LuxPower. No confundir con `crudo.energia.hoy.cargaCalle` de los WeCo, que
 * es lo consumido por lo conectado del lado de la calle.
 */
export const CALLE_A_BATERIA = 'crudo.energia.hoy.cargaAC'

/** Lo que se guarda como contador en cada tramo. */
export const esContador = (clave: string) => clave.startsWith('energia.') || clave === SOL_A_CASA || clave === CALLE_A_BATERIA

const redondear = (x: number) => Math.round(x * 1000) / 1000

/** Un contador «vuelve a cero» si cae a menos de la mitad; bajadas pequeñas son redondeo del equipo. */
const reinicio = (antes: number, ahora: number) => ahora < antes * 0.5 && antes - ahora > 0.2

interface Toma { t: number; v: number }

/**
 * Contador del día: suma lo acumulado en cada tramo entre reinicios. `previa` es el último valor visto antes del día:
 * el reloj del inversor puede ir atrasado o corrido, y a medianoche seguir contando lo de ayer.
 */
export function deContadorDiario(lecturas: Toma[], inicio: number, previa?: Toma): number | null {
  if (!lecturas.length) return null
  const primera = lecturas[0]!
  const arrastra = !!previa && primera.v >= previa.v && (primera.v === previa.v || primera.t - previa.t <= 2 * 3_600_000)
  let base = arrastra ? previa.v : 0
  let total = 0
  let pico = primera.v
  for (const { t, v } of lecturas.slice(1)) {
    if (reinicio(pico, v)) {
      // Sin saber de ayer, un reinicio en la primera hora es el reloj cerrando el día anterior: ese tramo no cuenta.
      if (previa || t - inicio > 3_600_000) total += pico - base
      base = 0
      pico = v
    } else pico = Math.max(pico, v)
  }
  return redondear(total + pico - base)
}

/** Contador acumulado de toda la vida: suma de subidas; tras un reinicio cuenta lo nuevo. */
export function deContadorTotal(lecturas: number[]): number | null {
  if (lecturas.length < 2) return null
  let total = 0
  let previo = lecturas[0]!
  for (const v of lecturas.slice(1)) {
    if (v >= previo) total += v - previo
    else if (reinicio(previo, v)) total += v
    else continue
    previo = v
  }
  return redondear(total)
}

/** Lo que marcaba a esa hora, repartiendo por igual lo que pasó entre dos lecturas. */
const enEl = (a: Toma, b: Toma, t: number) => (b.v < a.v || b.t === a.t ? a.v : a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t))

/** Lo que dura como mucho una noche sin leer. */
const NOCHE_MS = 16 * 3_600_000

/**
 * Lo de este día según un contador acumulado. Hace falta saber cuánto llevaba a medianoche: con un hueco mayor que una
 * noche y sin lectura cerca de las doce, repartirlo sería inventarlo.
 */
function delTotal(dia: Toma[], antes: Toma | undefined, despues: Toma | undefined, inicio: number, fin: number): number | null {
  if (!antes || !dia.length) return null
  if (dia[0]!.t - antes.t > NOCHE_MS && Math.min(inicio - antes.t, dia[0]!.t - inicio) > 3_600_000) return null
  const ultima = dia.at(-1)!
  return deContadorTotal([enEl(antes, dia[0]!, inicio), ...dia.map((x) => x.v), despues ? enEl(ultima, despues, fin) : ultima.v])
}

export interface Veces { suyo: number; sitio: number }

export interface Entorno {
  /** Cubos de las horas anteriores y posteriores: con ellos se cortan los contadores a medianoche. */
  antes?: Cubo[]
  despues?: Cubo[]
  conBateria?: boolean
  fin?: Date
  /** Momentos en que el inversor que contesta pasó a ser otro: ahí un contador no sigue al anterior. */
  relevos?: number[]
  /** Por cuánto se multiplica el tope según el tamaño: `suyo`, el del inversor que cuenta; `sitio`, el de todos, que es lo que pasa por la entrada. */
  veces?: Veces
}

/** Ninguna vivienda pasa del tope, ni un inversor del de su tamaño: un contador que sube más deprisa no está contando, es otro. */
const imposible = (a: Toma, b: Toma, veces: number) => b.v - a.v > (TOPE_KW * veces * (b.t - a.t)) / 3_600_000 + 1

/**
 * Parte la serie de un contador donde deja de ser el mismo: al cambiar el inversor o ante un salto que ningún equipo
 * puede haber contado. Lo que hubo entre un trozo y el siguiente no se sabe, y no se suma.
 */
function trozos(tomas: Toma[], relevos: number[], veces: number): Toma[][] {
  const deQuien = (t: number) => relevos.filter((r) => r < t + CUBO_MS).length
  const salida: Toma[][] = []
  for (const x of tomas) {
    const trozo = salida.at(-1), previa = trozo?.at(-1)
    if (previa && deQuien(previa.t) === deQuien(x.t) && !imposible(previa, x, veces)) trozo!.push(x)
    else salida.push([x])
  }
  return salida
}

/** La suma de lo que se sepa de cada trozo; nulo si de ninguno se sabe nada. */
const sumar = (partes: (number | null)[]) => {
  const v = partes.filter((x): x is number => x !== null)
  return v.length ? redondear(v.reduce((a, b) => a + b, 0)) : null
}

/** Si los tramos medidos cubren casi todo lo que ha pasado del día. Con huecos, sumar potencias miente. */
export const completo = (cubos: Cubo[], c: Cantidad, transcurridos: number) => cubos.filter((x) => potencia[c](x) !== null).length >= transcurridos * 0.9

/** Lo de este día según el contador del día o, si no lo hay, el acumulado. */
function contado(cubos: Cubo[], hoy: string, acumulado: string | null, inicio: number, o: Entorno): number | null {
  const tomas = (lista: Cubo[], clave: string) => lista.flatMap((x): Toma[] => { const v = x.contadores[clave]; return v === undefined ? [] : [{ t: x.ts.getTime(), v }] })
  const fin = o.fin?.getTime() ?? inicio + 86_400_000
  const porTrozos = (clave: string, lista: Cubo[], cuenta: (dia: Toma[], antes: Toma | undefined, despues: Toma | undefined, primero: boolean) => number | null) => {
    const partes = trozos(tomas(lista, clave), o.relevos ?? [], (pasaPorLaEntrada(clave) ? o.veces?.sitio : o.veces?.suyo) ?? 1).flatMap((trozo, i) => {
      const dia = trozo.filter((x) => x.t >= inicio && x.t < fin)
      if (!dia.length) return []
      const antes = trozo.filter((x) => x.t < inicio).at(-1)
      // Un equipo que empieza hoy trae en sus contadores lo que midió en otra parte: solo cuenta lo que suba aquí.
      if (i > 0 && !antes) return [deContadorTotal(dia.map((x) => x.v))]
      return [cuenta(dia, antes, trozo.find((x) => x.t >= fin), i === 0)]
    })
    return sumar(partes)
  }
  const todos = [...(o.antes ?? []), ...cubos, ...(o.despues ?? [])]
  // El contador del día es más fino (decimales) y no depende de haber visto el anterior.
  return porTrozos(hoy, todos, (dia, antes) => deContadorDiario(dia, inicio, antes))
    ?? (acumulado === null ? null : porTrozos(acumulado, todos, (dia, antes, despues) => delTotal(dia, antes, despues, inicio, fin)))
}

function integrar(cubos: Cubo[], c: Cantidad): number | null {
  const medidas = cubos.map(potencia[c]).filter((v): v is number => v !== null)
  return medidas.length ? redondear((medidas.reduce((s, w) => s + w, 0) * HORAS_CUBO) / 1000) : null
}

/** Lo que dio la planta eléctrica. Solo se conoce su potencia: con huecos no se suma. */
function delGenerador(cubos: Cubo[], transcurridos: number): number | null {
  const w = cubos.flatMap((c) => (typeof c.generador === 'number' ? [Math.max(c.generador, 0)] : []))
  return w.length && w.length >= transcurridos * 0.9 ? redondear((w.reduce((s, x) => s + x, 0) * HORAS_CUBO) / 1000) : null
}

/** Sin contador de consumo: sol + comprado − entregado, más lo que pusieron la batería y la planta. Si falta un término, no se sabe. */
export function balance(t: Totales, conBateria: boolean, generador: number | null): number | null {
  if (t.pv === null || t.importada === null || t.exportada === null) return null
  if (conBateria && (t.descargaBateria === null || t.cargaBateria === null)) return null
  return redondear(Math.max(0, t.pv + t.importada - t.exportada + (conBateria ? t.descargaBateria! - t.cargaBateria! : 0) + (generador ?? 0)))
}

/**
 * De dónde salió el consumo de un tramo, en W: primero sol, luego batería, luego la calle y luego la planta eléctrica, cada
 * una sin pasar de lo que dio. Lo que nadie dio queda sin origen. Sin medida de red ni de batería no se sabe.
 */
export function repartir(c: { pv: number | null; carga: number | null; red: number | null; bateria: number | null; generador?: number | null }): Origen | null {
  if (c.carga === null || (c.red === null && c.bateria === null)) return null
  let falta = Math.max(0, c.carga)
  const tomar = (dio: number | null | undefined) => { const x = Math.min(Math.max(dio ?? 0, 0), falta); falta -= x; return x }
  const solar = tomar(c.pv), bateria = tomar(c.bateria), red = tomar(c.red), generador = tomar(c.generador)
  return { solar, bateria, red, ...(generador > 0 && { generador }), ...(falta > 0 && { sinOrigen: falta }) }
}

const positivo = (x: number | null | undefined) => Math.max(x ?? 0, 0)

/**
 * Reparte el consumo cubo a cubo y lo ajusta a los totales del día. Ninguna fuente pasa de lo que contó: los paneles, de lo
 * producido; la calle, de lo comprado; la batería, de lo que dio. Lo que falte hasta el consumo queda sin origen.
 */
export function origenDe(cubos: Cubo[], t: Totales & { generador?: number | null }, entero = true, bateriaDeCalle: number | null = null): Origen | null {
  // Sin medida de red ni de batería no se sabe de dónde salió: no se le regala al sol.
  if (t.carga === null || (t.importada === null && t.descargaBateria === null)) return null
  const carga = t.carga
  // Lo comprado que el equipo contó hacia la batería no pudo usarlo la casa, salvo que nadie más pudiera darlo.
  const comprada = t.importada === null || bateriaDeCalle === null ? t.importada
    : Math.min(t.importada, Math.max(t.importada - bateriaDeCalle, carga - positivo(t.pv) - positivo(t.descargaBateria) - positivo(t.generador), 0))
  // El sol que no salió a la calle: lo entregado que la batería no pudo dar era de los paneles.
  const solEnCasa = positivo(positivo(t.pv) - positivo(positivo(t.exportada) - positivo(t.descargaBateria)))
  const cerrar = (x: { solar: number; bateria: number; red: number; generador: number }): Origen => {
    const r = { solar: redondear(x.solar), bateria: redondear(x.bateria), red: redondear(x.red) }, generador = redondear(x.generador)
    const sinOrigen = redondear(carga - r.solar - r.bateria - r.red - generador)
    return { ...r, ...(generador > 0 && { generador }), ...(sinOrigen > 0 && { sinOrigen }) }
  }
  let falta = carga
  const tomar = (dio: number) => { const x = Math.min(positivo(dio), falta); falta -= x; return x }
  if (!entero) {
    // Con huecos (de noche el de inyección duerme) el reparto por tramos le regalaría al sol lo comprado: mandan los totales.
    if (comprada === null) return null
    const red = tomar(comprada), bateria = tomar(t.descargaBateria ?? 0), generador = tomar(t.generador ?? 0)
    return cerrar({ red, bateria, generador, solar: tomar(solEnCasa) })
  }
  const parte = { solar: 0, bateria: 0, red: 0, generador: 0 }
  let nadie = 0
  for (const c of cubos) {
    // El día ya se sabe medido (arriba): un tramo suelto sin red ni batería cuenta como si no hubieran dado nada.
    const r = repartir({ ...c, red: c.red ?? 0 })
    if (!r) continue
    parte.solar += r.solar; parte.bateria += r.bateria; parte.red += r.red; parte.generador += r.generador ?? 0
    const resto = r.sinOrigen ?? 0
    // Lo que no cuadra en un tramo es, casi siempre, de la fuente que estaba dando: su contador del día le pone el tope.
    // Sin medida de la calle en ese tramo, también pudo ser ella. Y al sol, solo un desajuste pequeño.
    if (r.red > 0 || (c.red === null && positivo(comprada) > 0)) parte.red += resto
    else if (r.bateria > 0) parte.bateria += resto
    else if (r.generador) parte.generador += resto
    else if (r.solar >= 0.95 * Math.max(0, c.carga!)) parte.solar += resto
    else nadie += resto
  }
  const suma = parte.solar + parte.bateria + parte.red + parte.generador + nadie
  // Sin cubos de potencia solo quedan los totales: de la red, lo comprado; de batería, lo descargado.
  if (suma === 0 && carga > 0 && t.importada === null) return null
  // Lo que ningún contador dice queda en lo que sumen los tramos; sin tramos, en nada.
  const tope = { red: comprada ?? (suma > 0 ? Infinity : 0), bateria: t.descargaBateria ?? (suma > 0 ? Infinity : 0), generador: t.generador ?? (suma > 0 ? Infinity : 0), solar: positivo(t.pv) }
  const de = (k: keyof typeof parte) => tomar(Math.min(tope[k], suma > 0 ? (parte[k] / suma) * carga : Infinity))
  const x = { red: de('red'), bateria: de('bateria'), generador: de('generador'), solar: de('solar') }
  // Una fuente no llegó a su parte y otra contó haber dado de más: los tramos y los contadores no miden igual.
  if (suma > 0) {
    const deNadie = (nadie / suma) * carga
    const mas = (k: keyof typeof x, hay: number) => { const y = Math.min(positivo(hay - x[k]), positivo(falta - deNadie)); x[k] += y; falta -= y }
    mas('solar', solEnCasa); mas('bateria', t.descargaBateria ?? 0); mas('red', comprada ?? 0); mas('generador', t.generador ?? 0)
  }
  return cerrar(x)
}

/** `transcurridos`: tramos de 5 minutos del día que ya han pasado. */
export function resumirDia(cubos: Cubo[], inicio: Date, transcurridos: number, o: Entorno = {}): Dia {
  const conBateria = o.conBateria ?? cubos.some((c) => c.bateria !== null || c.contadores['energia.hoy.descargaBateria'] !== undefined)
  const t = Object.fromEntries(CANTIDADES.map((c) => [c, contado(cubos, `energia.hoy.${c}`, `energia.total.${c}`, inicio.getTime(), o)])) as Totales
  // Lo que ningún contador da se suma de las potencias, solo si no hay huecos. El sol es la excepción: de noche no hay.
  for (const c of CANTIDADES) if (c !== 'carga') t[c] ??= c === 'pv' || completo(cubos, c, transcurridos) ? integrar(cubos, c) : null
  const contada = t.carga !== null, bateriaDeCalle = contado(cubos, CALLE_A_BATERIA, null, inicio.getTime(), o)
  const generador = delGenerador(cubos, transcurridos)
  t.carga ??= balance(t, conBateria, generador) ?? (completo(cubos, 'carga', transcurridos) ? integrar(cubos, 'carga') : null)
  return { ...t, cargaCalculada: t.carga === null ? null : !contada, bateriaDeCalle, generador, origen: origenDe(cubos, { ...t, generador }, completo(cubos, 'carga', transcurridos), bateriaDeCalle), cobertura: transcurridos > 0 ? Math.min(1, cubos.length / transcurridos) : 0 }
}

/** Lo que se vuelve a repartir de un día guardado con otras reglas: sus totales mandan, y solo cambia el consumo si se calculó sin contar la planta. */
export function rehacer(d: Totales & { cargaCalculada: boolean | null; bateriaDeCalle: number | null }, cubos: Cubo[], transcurridos: number, conBateria: boolean) {
  const generador = delGenerador(cubos, transcurridos), t = Object.fromEntries(CANTIDADES.map((c) => [c, d[c]])) as Totales
  if (d.cargaCalculada && generador) t.carga = balance(t, conBateria, generador) ?? t.carga
  return { carga: t.carga, generador, origen: origenDe(cubos, { ...t, generador }, completo(cubos, 'carga', transcurridos), d.bateriaDeCalle) }
}

export interface DiaGuardado extends Totales { dia: string; origenSolar: number | null; origenBateria: number | null; origenRed: number | null; cobertura: number; cargaCalculada?: boolean | null; bateriaDeCalle?: number | null; generador?: number | null; origenGenerador?: number | null; /** De lo que la casa sacó de la batería, lo que había entrado de la calle o de la planta, y lo que no se sabe de dónde. Los pone `conMezcla`. */ bateriaAjena?: number; bateriaSinSaber?: number; /** Con varios inversores, los totales a los que les falta el de alguno: van nulos, y aquí lo que suman los demás. */ van?: VanDia | null; pvEstimado?: boolean | null; bateriaEstimada?: boolean | null; /** Solo hasta una hora: qué parte del día va contada. Sin decirlo, entero. */ parte?: number }

/** Lo que se guarda del reparto de un día. */
export const columnasDe = (o: Origen | null, generador: number | null) => ({
  origenSolar: o?.solar ?? null, origenBateria: o?.bateria ?? null, origenRed: o?.red ?? null, origenGenerador: o ? o.generador ?? (generador === null ? null : 0) : null, generador,
})

/** Sin saber de dónde salió una parte de lo gastado, no se dice cuánto fue propio ni cuánto se ahorró. */
export const faltaOrigen = (carga: number, sinOrigen: number) => sinOrigen > carga * SIN_ORIGEN_MAX

/**
 * Suma varios días ya consolidados. Un dato que ningún día tiene queda nulo. El día al que le faltó algún inversor suma lo que se
 * supo de él, y se dice cuántos son así; si es el único, no hay total.
 */
export function sumarTotales(dias: DiaGuardado[], tarifa: number | null) {
  const solo = dias.length === 1, incompletos = dias.filter((d) => d.van).length, van = solo && dias[0]!.van ? { ...dias[0]!.van } : null
  const suma = (k: keyof DiaGuardado) => {
    const v = dias.map((d) => d[k] ?? (solo ? null : d.van?.[k as keyof VanDia]?.valor)).filter((x): x is number => typeof x === 'number')
    return v.length ? redondear(v.reduce((a, b) => a + b, 0)) : null
  }
  const conOrigen = dias.filter((d) => d.origenRed !== null)
  const conCarga = (conOrigen.length ? conOrigen : dias).filter((d) => d.carga !== null)
  const origen = conOrigen.length
    ? (() => {
        const carga = redondear(conOrigen.reduce((s, d) => s + d.carga!, 0))
        const red = redondear(conOrigen.reduce((s, d) => s + d.origenRed!, 0))
        const bateria = redondear(conOrigen.reduce((s, d) => s + d.origenBateria!, 0))
        const solar = redondear(conOrigen.reduce((s, d) => s + (d.origenSolar ?? 0), 0)), generador = redondear(conOrigen.reduce((s, d) => s + (d.origenGenerador ?? 0), 0))
        return { carga, solar, bateria, red, generador, sinOrigen: redondear(Math.max(0, carga - solar - bateria - red - generador)) }
      })()
    : null
  // Lo de la batería solo es propio si le entró del sol: lo demás se compró, o no se sabe.
  const ajena = redondear(conOrigen.reduce((s, d) => s + (d.bateriaAjena ?? 0), 0)), dudosa = redondear(conOrigen.reduce((s, d) => s + (d.bateriaSinSaber ?? 0), 0))
  const sinSaber = origen ? redondear(origen.sinOrigen + dudosa) : 0
  const noSeSabe = !!origen && faltaOrigen(origen.carga, sinSaber), propio = origen && !noSeSabe ? redondear(Math.max(0, origen.solar + origen.bateria - ajena - dudosa)) : null
  return {
    totales: {
      pv: suma('pv'), carga: origen?.carga ?? suma('carga'), importada: suma('importada'), exportada: suma('exportada'),
      cargaBateria: suma('cargaBateria'), descargaBateria: suma('descargaBateria'),
      // Basta un día calculado, o del que no se sabe, para que la suma no sea una medida.
      cargaCalculada: conCarga.length ? conCarga.some((d) => d.cargaCalculada !== false) : null,
      autonomia: propio !== null && origen!.carga > 0 ? redondear(Math.min(1, Math.max(0, propio / origen!.carga))) : null,
      ahorroEstimado: propio !== null && tarifa !== null ? Math.round(propio * tarifa * 100) / 100 : null,
      ...(noSeSabe && { motivo: 'sin_origen' as const }),
      ...(van && { van }), ...(!van && incompletos > 0 && { diasIncompletos: incompletos }),
      ...(dias.some((d) => d.pvEstimado) && { pvEstimado: true }), ...(dias.some((d) => d.bateriaEstimada) && { bateriaEstimada: true }),
    },
    origenConsumo: origen ? { solar: origen.solar, bateria: origen.bateria, red: origen.red, ...(origen.generador > 0 && { generador: origen.generador }), ...(origen.sinOrigen > 0 && { sinOrigen: origen.sinOrigen }) } : null,
    /** De lo gastado: lo propio, lo que la batería devolvió de la calle o de la planta, y lo que no se sabe de dónde salió. */
    deCasa: origen ? { propio, deCalleEnBateria: ajena, sinSaber } : null,
  }
}

/** Lo que dieron los paneles esos días, con la misma regla que `sumarTotales`. */
export function pvDe(dias: Pick<DiaGuardado, 'pv' | 'van'>[]): { kwh: number | null; van?: Api.Van; diasIncompletos?: number } {
  if (dias.length === 1 && dias[0]!.van?.pv) return { kwh: null, van: dias[0]!.van.pv }
  const v = dias.map((d) => d.pv ?? d.van?.pv?.valor).filter((x): x is number => typeof x === 'number')
  const n = dias.length > 1 ? dias.filter((d) => d.van).length : 0
  return { kwh: v.length ? v.reduce((a, b) => a + b, 0) : null, ...(n && { diasIncompletos: n }) }
}

interface Hay { bateria: boolean; calle: boolean }

/** El reparto de un día en Wh enteros, para que las sumas cuadren exactas. Nulo si falta algo de lo que hizo el sol. */
function repartoDelDia(d: DiaGuardado, hay: Hay) {
  const exportada = hay.calle ? d.exportada : 0, cargada = hay.bateria ? d.cargaBateria : 0
  if (d.pv === null || d.origenSolar === null || exportada === null || cargada === null) return null
  const importada = d.importada ?? (hay.calle ? null : 0), descargada = hay.bateria ? d.descargaBateria : 0
  const wh = (kwh: number | null | undefined) => Math.round(Math.max(kwh ?? 0, 0) * 1000)
  const queda = { sol: wh(d.pv), calle: wh(importada), bateria: wh(descargada), generador: wh(d.generador) }
  const falta = { casa: wh(d.carga), bateria: wh(cargada), calle: wh(exportada) }
  const mover = (de: keyof typeof queda, a: keyof typeof falta, tope = Infinity) => {
    const y = Math.min(queda[de], falta[a], tope)
    queda[de] -= y
    falta[a] -= y
    return y
  }
  // Lo de la casa ya está repartido: aquí no se vuelve a decidir.
  const sol = { casa: mover('sol', 'casa', wh(d.origenSolar)), bateria: 0, calle: 0 }
  const calle = { casa: mover('calle', 'casa', wh(d.origenRed)), bateria: 0 }
  const bateria = { casa: mover('bateria', 'casa', wh(d.origenBateria)), calle: 0 }
  const generador = { casa: mover('generador', 'casa', wh(d.origenGenerador)), bateria: 0 }
  const contada = d.bateriaDeCalle ?? null
  if (contada !== null) calle.bateria = mover('calle', 'bateria', wh(contada))
  sol.calle = mover('sol', 'calle')
  sol.bateria = mover('sol', 'bateria')
  if (contada === null) calle.bateria = mover('calle', 'bateria')
  generador.bateria = mover('generador', 'bateria')
  bateria.calle = mover('bateria', 'calle')
  // A la batería le falta sol que se le apuntó a la calle, y ella dio de más: lo entregado salió de la batería.
  const cambio = Math.min(falta.bateria, queda.bateria, sol.calle)
  sol.calle -= cambio
  sol.bateria += cambio
  bateria.calle += cambio
  falta.bateria -= cambio
  queda.bateria -= cambio
  return {
    entero: importada !== null && descargada !== null,
    sol: { ...sol, resto: queda.sol }, calle: { ...calle, resto: queda.calle }, bateria: { ...bateria, resto: queda.bateria }, sinOrigen: falta,
    generador: typeof d.generador === 'number' ? { ...generador, resto: queda.generador } : null,
  }
}

type DelDia = NonNullable<ReturnType<typeof repartoDelDia>>
const sumarTramos = <K extends string>(filas: Record<K, number>[]) =>
  Object.fromEntries(Object.keys(filas[0]!).map((k) => [k, filas.reduce((s, f) => s + f[k as K], 0) / 1000])) as Record<K, number>

/**
 * Adónde fue lo producido. Lo que usó la casa sale del reparto del consumo; lo entregado y lo que entró a la batería, de sus
 * contadores, sin pasar de lo que había: de noche la batería también puede llenarse de la calle, y eso no es sol. Solo
 * cuentan los días con todo medido.
 */
export function destinoDe(dias: DiaGuardado[], hay: Hay) {
  const filas = dias.map((d) => repartoDelDia(d, hay)).filter((x): x is DelDia => x !== null)
  return filas.length ? sumarTramos(filas.map((x) => x.sol)) : null
}

/**
 * De dónde vino y adónde fue toda la energía. Cada origen suma lo que dio y cada destino lo que recibió, con lo que no
 * cuadra a la vista: `resto` si entró y no aparece, `sinOrigen` si salió y nadie lo dio. Los días sin todo medido no entran.
 */
export function repartoDe(dias: DiaGuardado[], hay: Hay) {
  const conAlgo = dias.filter((d) => CANTIDADES.some((c) => d[c] !== null))
  const filas = conAlgo.map((d) => repartoDelDia(d, hay)).filter((x): x is DelDia => x !== null && x.entero)
  if (!filas.length) return null
  const conPlanta = filas.flatMap((x) => (x.generador ? [x.generador] : []))
  return {
    sol: sumarTramos(filas.map((x) => x.sol)), calle: sumarTramos(filas.map((x) => x.calle)), bateria: sumarTramos(filas.map((x) => x.bateria)),
    sinOrigen: sumarTramos(filas.map((x) => x.sinOrigen)), diasFuera: conAlgo.length - filas.length,
    ...(conPlanta.length && { generador: sumarTramos(conPlanta) }),
  }
}

/** Cuántos días de cargas dicen de qué es lo que da la batería (ese y los de antes), y hasta cuándo se recuerda la última. */
const DIAS_MEZCLA = 3, DIAS_MEMORIA = 30
/** Cuánto antes del primer día que se pide hay que leer para que `conMezcla` diga siempre lo mismo de él. */
export const DIAS_ANTES = DIAS_MEMORIA + DIAS_MEZCLA

/** De qué se cargó la batería ese día, en kWh: del sol, de la calle o la planta, y de no se sabe. Nulo: no se leyó cuánto cargó, que no es cero. */
function cargaDe(d: DiaGuardado, hay: Hay): number[] | null {
  if (d.cargaBateria === null) return null
  if (!d.cargaBateria) return [0, 0, 0]
  const r = repartoDelDia(d, hay)
  return r ? [r.sol.bateria / 1000, (r.calle.bateria + (r.generador?.bateria ?? 0)) / 1000, r.sinOrigen.bateria / 1000] : [0, 0, positivo(d.cargaBateria)]
}

/**
 * De lo que la casa sacó de la batería, cuánto no es propio. La batería devuelve la mezcla de lo que le entró: la de ese día y
 * los dos de antes y, si en ellos no cargó, la de la última vez. Sin ninguna carga conocida, o si de alguno de esos días no se
 * sabe cuánto cargó (sin leer, o sin nada guardado), no se sabe de dónde salió.
 * `dias`: en orden, y con `DIAS_ANTES` por delante de los que se vayan a usar.
 */
export function conMezcla<T extends DiaGuardado>(dias: T[], hay: Hay): (T & DiaGuardado)[] {
  // Los reales y los de prueba no se mezclan.
  const deQue = (d: DiaGuardado) => (d as { origen?: unknown }).origen, numero = (d: DiaGuardado) => Date.parse(`${d.dia}T00:00:00Z`) / 86_400_000
  const cargas = new Map<unknown, { primero: number; de: Map<number, number[] | null> }>()
  for (const d of dias) {
    const n = numero(d), suyas = cargas.get(deQue(d)) ?? { primero: n, de: new Map() }
    suyas.de.set(n, cargaDe(d, hay))
    cargas.set(deQue(d), suyas)
  }
  return dias.map((d) => {
    const dio = d.origenBateria
    if (!dio) return d
    const { primero, de } = cargas.get(deQue(d))!, hoy = numero(d), entro = [0, 0, 0]
    // Hacia atrás hasta la última carga y, desde ella, los días de la mezcla. Antes del primero no hay nada que saber.
    for (let n = hoy, hasta = Math.max(primero, hoy - DIAS_MEMORIA), hubo = false; n >= hasta; n--) {
      const c = de.get(n)
      if (!c) return { ...d, bateriaSinSaber: redondear(dio) }
      if (!hubo && c.some((x) => x > 0)) { hubo = true; hasta = Math.max(primero, n - DIAS_MEZCLA + 1) }
      c.forEach((x, k) => { entro[k]! += x })
    }
    const todo = entro[0]! + entro[1]! + entro[2]!
    if (!todo) return { ...d, bateriaSinSaber: redondear(dio) }
    return { ...d, bateriaAjena: redondear((dio * entro[1]!) / todo), bateriaSinSaber: redondear((dio * entro[2]!) / todo) }
  })
}
