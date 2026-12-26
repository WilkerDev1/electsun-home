/** Totales de energía y de dónde salió lo consumido. Puro: se calcula una sola vez y todos usan el resultado. */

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
export interface Origen { solar: number; bateria: number; red: number }
export interface Dia extends Totales { origen: Origen | null; cobertura: number; /** Si `carga` no viene de un contador del equipo. Nulo: no hay `carga`. */ cargaCalculada: boolean | null; /** De la calle a la batería, solo si el equipo lo cuenta. */ bateriaDeCalle: number | null }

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

export interface Entorno {
  /** Cubos de las horas anteriores y posteriores: con ellos se cortan los contadores a medianoche. */
  antes?: Cubo[]
  despues?: Cubo[]
  conBateria?: boolean
  fin?: Date
  /** Momentos en que el inversor que contesta pasó a ser otro: ahí un contador no sigue al anterior. */
  relevos?: number[]
}

/** Ninguna vivienda pasa de aquí: un contador que sube más deprisa no está contando, es otro. */
const TOPE_KW = 100
const imposible = (a: Toma, b: Toma) => b.v - a.v > (TOPE_KW * (b.t - a.t)) / 3_600_000 + 1

/**
 * Parte la serie de un contador donde deja de ser el mismo: al cambiar el inversor o ante un salto que ningún equipo
 * puede haber contado. Lo que hubo entre un trozo y el siguiente no se sabe, y no se suma.
 */
function trozos(tomas: Toma[], relevos: number[]): Toma[][] {
  const deQuien = (t: number) => relevos.filter((r) => r < t + CUBO_MS).length
  const salida: Toma[][] = []
  for (const x of tomas) {
    const trozo = salida.at(-1), previa = trozo?.at(-1)
    if (previa && deQuien(previa.t) === deQuien(x.t) && !imposible(previa, x)) trozo!.push(x)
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
const completo = (cubos: Cubo[], c: Cantidad, transcurridos: number) => cubos.filter((x) => potencia[c](x) !== null).length >= transcurridos * 0.9

/** Lo de este día según el contador del día o, si no lo hay, el acumulado. */
function contado(cubos: Cubo[], hoy: string, acumulado: string | null, inicio: number, o: Entorno): number | null {
  const tomas = (lista: Cubo[], clave: string) => lista.flatMap((x): Toma[] => { const v = x.contadores[clave]; return v === undefined ? [] : [{ t: x.ts.getTime(), v }] })
  const fin = o.fin?.getTime() ?? inicio + 86_400_000
  const porTrozos = (clave: string, lista: Cubo[], cuenta: (dia: Toma[], antes: Toma | undefined, despues: Toma | undefined, primero: boolean) => number | null) => {
    const partes = trozos(tomas(lista, clave), o.relevos ?? []).flatMap((trozo, i) => {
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

/** Sin contador de consumo: sol + comprado − entregado, más lo que puso la batería. Si falta un término, no se sabe. */
function balance(t: Totales, conBateria: boolean): number | null {
  if (t.pv === null || t.importada === null || t.exportada === null) return null
  if (conBateria && (t.descargaBateria === null || t.cargaBateria === null)) return null
  return redondear(Math.max(0, t.pv + t.importada - t.exportada + (conBateria ? t.descargaBateria! - t.cargaBateria! : 0)))
}

/** De dónde salió el consumo de un tramo, en W: primero sol, luego batería, el resto de la red. Sin medida de red ni de batería no se sabe. */
export function repartir(c: { pv: number | null; carga: number | null; red: number | null; bateria: number | null }): Origen | null {
  if (c.carga === null || (c.red === null && c.bateria === null)) return null
  const carga = Math.max(0, c.carga), hayRed = (c.red ?? 0) > 0, hayBateria = (c.bateria ?? 0) > 0
  const solar = Math.min(Math.max(c.pv ?? 0, 0), carga)
  const bateria = Math.min(Math.max(c.bateria ?? 0, 0), carga - solar)
  const red = Math.min(Math.max(c.red ?? 0, 0), carga - solar - bateria)
  // Lo que sobra es desajuste de medida: sin red va a batería o sol, nunca a una red que no estaba.
  const resto = carga - solar - bateria - red
  return { solar: solar + (!hayRed && !hayBateria ? resto : 0), bateria: bateria + (!hayRed && hayBateria ? resto : 0), red: red + (hayRed ? resto : 0) }
}

/**
 * Reparte el consumo cubo a cubo (primero sol, luego batería, el resto de la red)
 * y lo ajusta a los totales del día, de modo que solar + batería + red = consumo.
 */
export function origenDe(cubos: Cubo[], t: Totales, entero = true, bateriaDeCalle: number | null = null): Origen | null {
  // Sin medida de red ni de batería no se sabe de dónde salió: no se le regala al sol.
  if (t.carga === null || (t.importada === null && t.descargaBateria === null)) return null
  // Lo comprado que el equipo contó hacia la batería no pudo usarlo la casa, salvo que nadie más pudiera darlo.
  const comprada = t.importada === null || bateriaDeCalle === null ? t.importada
    : Math.min(t.importada, Math.max(t.importada - bateriaDeCalle, t.carga - (t.pv ?? 0) - (t.descargaBateria ?? 0), 0))
  if (!entero) {
    // Con huecos (de noche el de inyección duerme) el reparto por tramos le regalaría al sol lo comprado: mandan los totales.
    if (comprada === null) return null
    const red = redondear(Math.min(t.carga, comprada))
    const bateria = redondear(Math.min(t.carga - red, t.descargaBateria ?? 0))
    return { red, bateria, solar: redondear(t.carga - red - bateria) }
  }
  let sol = 0, bat = 0, red = 0
  for (const c of cubos) {
    // El día ya se sabe medido (arriba): un tramo suelto sin red ni batería cuenta como si no hubieran dado nada.
    const r = repartir({ ...c, red: c.red ?? 0 })
    if (r) { sol += r.solar; bat += r.bateria; red += r.red }
  }
  const suma = sol + bat + red
  // Sin cubos de potencia solo quedan los totales: de la red, lo comprado; de batería, lo descargado.
  if (suma === 0 && t.carga > 0 && t.importada === null) return null
  const deRed = redondear(Math.min(t.carga, comprada ?? Infinity, suma > 0 ? (red / suma) * t.carga : Infinity))
  const deBat = redondear(Math.min(t.carga - deRed, t.descargaBateria ?? 0, suma > 0 ? (bat / suma) * t.carga : Infinity))
  return { red: deRed, bateria: deBat, solar: redondear(t.carga - deRed - deBat) }
}

/** `transcurridos`: tramos de 5 minutos del día que ya han pasado. */
export function resumirDia(cubos: Cubo[], inicio: Date, transcurridos: number, o: Entorno = {}): Dia {
  const conBateria = o.conBateria ?? cubos.some((c) => c.bateria !== null || c.contadores['energia.hoy.descargaBateria'] !== undefined)
  const t = Object.fromEntries(CANTIDADES.map((c) => [c, contado(cubos, `energia.hoy.${c}`, `energia.total.${c}`, inicio.getTime(), o)])) as Totales
  // Lo que ningún contador da se suma de las potencias, solo si no hay huecos. El sol es la excepción: de noche no hay.
  for (const c of CANTIDADES) if (c !== 'carga') t[c] ??= c === 'pv' || completo(cubos, c, transcurridos) ? integrar(cubos, c) : null
  const contada = t.carga !== null, bateriaDeCalle = contado(cubos, CALLE_A_BATERIA, null, inicio.getTime(), o)
  t.carga ??= balance(t, conBateria) ?? (completo(cubos, 'carga', transcurridos) ? integrar(cubos, 'carga') : null)
  return { ...t, cargaCalculada: t.carga === null ? null : !contada, bateriaDeCalle, origen: origenDe(cubos, t, completo(cubos, 'carga', transcurridos), bateriaDeCalle), cobertura: transcurridos > 0 ? Math.min(1, cubos.length / transcurridos) : 0 }
}

export interface DiaGuardado extends Totales { dia: string; origenSolar: number | null; origenBateria: number | null; origenRed: number | null; cobertura: number; cargaCalculada?: boolean | null; bateriaDeCalle?: number | null }

/** Suma varios días ya consolidados. Un dato que ningún día tiene queda nulo. */
export function sumarTotales(dias: DiaGuardado[], tarifa: number | null) {
  const suma = (k: keyof DiaGuardado) => {
    const v = dias.map((d) => d[k]).filter((x): x is number => typeof x === 'number')
    return v.length ? redondear(v.reduce((a, b) => a + b, 0)) : null
  }
  const conOrigen = dias.filter((d) => d.origenRed !== null)
  const conCarga = (conOrigen.length ? conOrigen : dias).filter((d) => d.carga !== null)
  const origen = conOrigen.length
    ? (() => {
        const carga = redondear(conOrigen.reduce((s, d) => s + d.carga!, 0))
        const red = redondear(conOrigen.reduce((s, d) => s + d.origenRed!, 0))
        const bateria = redondear(conOrigen.reduce((s, d) => s + d.origenBateria!, 0))
        return { carga, solar: redondear(carga - red - bateria), bateria, red }
      })()
    : null
  const propio = origen ? redondear(origen.solar + origen.bateria) : null
  return {
    totales: {
      pv: suma('pv'), carga: origen?.carga ?? suma('carga'), importada: suma('importada'), exportada: suma('exportada'),
      cargaBateria: suma('cargaBateria'), descargaBateria: suma('descargaBateria'),
      // Basta un día calculado, o del que no se sabe, para que la suma no sea una medida.
      cargaCalculada: conCarga.length ? conCarga.some((d) => d.cargaCalculada !== false) : null,
      autonomia: origen && origen.carga > 0 ? redondear(Math.min(1, Math.max(0, propio! / origen.carga))) : null,
      ahorroEstimado: propio !== null && tarifa !== null ? Math.round(propio * tarifa * 100) / 100 : null,
    },
    origenConsumo: origen ? { solar: origen.solar, bateria: origen.bateria, red: origen.red } : null,
  }
}

interface Hay { bateria: boolean; calle: boolean }

/** El reparto de un día en Wh enteros, para que las sumas cuadren exactas. Nulo si falta algo de lo que hizo el sol. */
function repartoDelDia(d: DiaGuardado, hay: Hay) {
  const exportada = hay.calle ? d.exportada : 0, cargada = hay.bateria ? d.cargaBateria : 0
  if (d.pv === null || d.origenSolar === null || exportada === null || cargada === null) return null
  const importada = d.importada ?? (hay.calle ? null : 0), descargada = hay.bateria ? d.descargaBateria : 0
  const wh = (kwh: number | null | undefined) => Math.round(Math.max(kwh ?? 0, 0) * 1000)
  const queda = { sol: wh(d.pv), calle: wh(importada), bateria: wh(descargada) }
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
  const contada = d.bateriaDeCalle ?? null
  if (contada !== null) calle.bateria = mover('calle', 'bateria', wh(contada))
  sol.calle = mover('sol', 'calle')
  sol.bateria = mover('sol', 'bateria')
  if (contada === null) calle.bateria = mover('calle', 'bateria')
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
  return {
    sol: sumarTramos(filas.map((x) => x.sol)), calle: sumarTramos(filas.map((x) => x.calle)), bateria: sumarTramos(filas.map((x) => x.bateria)),
    sinOrigen: sumarTramos(filas.map((x) => x.sinOrigen)), diasFuera: conAlgo.length - filas.length,
  }
}
