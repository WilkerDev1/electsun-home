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
}

export type Totales = Record<Cantidad, number | null>
export interface Origen { solar: number; bateria: number; red: number }
export interface Dia extends Totales { origen: Origen | null; cobertura: number }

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

const redondear = (x: number) => Math.round(x * 1000) / 1000

/** Un contador «vuelve a cero» si cae a menos de la mitad; bajadas pequeñas son redondeo del equipo. */
const reinicio = (antes: number, ahora: number) => ahora < antes * 0.5 && antes - ahora > 0.2

/** Contador del día: suma lo acumulado en cada tramo entre reinicios. */
export function deContadorDiario(lecturas: { t: number; v: number }[], inicio: number): number | null {
  if (!lecturas.length) return null
  let total = 0
  let pico = lecturas[0]!.v
  for (const { t, v } of lecturas.slice(1)) {
    if (reinicio(pico, v)) {
      // Un reinicio en la primera hora es el reloj del inversor cerrando el día anterior: ese tramo no cuenta.
      if (t - inicio > 3_600_000) total += pico
      pico = v
    } else pico = Math.max(pico, v)
  }
  return redondear(total + pico)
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

function total(cubos: Cubo[], c: Cantidad, inicio: number, previo: Cubo | undefined): number | null {
  const clave = `energia.total.${c}`
  const acumulado = (previo ? [previo, ...cubos] : cubos).map((x) => x.contadores[clave]).filter((v): v is number => v !== undefined)
  const porTotal = deContadorTotal(acumulado)
  const diario = deContadorDiario(
    cubos.flatMap((x) => { const v = x.contadores[`energia.hoy.${c}`]; return v === undefined ? [] : [{ t: x.ts.getTime(), v }] }),
    inicio,
  )
  // El contador del día es más fino (decimales) y no depende de la lectura anterior.
  if (diario !== null) return diario
  if (porTotal !== null) return porTotal
  const medidas = cubos.map(potencia[c]).filter((v): v is number => v !== null)
  if (!medidas.length) return null
  return redondear(medidas.reduce((s, w) => s + w, 0) * HORAS_CUBO / 1000)
}

/**
 * Reparte el consumo cubo a cubo (primero sol, luego batería, el resto de la red)
 * y lo ajusta a los totales del día, de modo que solar + batería + red = consumo.
 */
export function origenDe(cubos: Cubo[], t: Totales): Origen | null {
  // Sin medida de red ni de batería no se sabe de dónde salió: no se le regala al sol.
  if (t.carga === null || (t.importada === null && t.descargaBateria === null)) return null
  let sol = 0, bat = 0, red = 0
  for (const c of cubos) {
    if (c.carga === null) continue
    const solar = Math.min(Math.max(c.pv ?? 0, 0), c.carga)
    const bateria = Math.min(Math.max(c.bateria ?? 0, 0), c.carga - solar)
    let resto = c.carga - solar - bateria
    const deRed = Math.min(Math.max(c.red ?? 0, 0), resto)
    resto -= deRed
    // Lo que sobra es desajuste de medida: sin red va a batería o sol, nunca a una red que no estaba.
    red += deRed + ((c.red ?? 0) > 0 ? resto : 0)
    bat += bateria + ((c.red ?? 0) <= 0 && (c.bateria ?? 0) > 0 ? resto : 0)
    sol += solar + ((c.red ?? 0) <= 0 && (c.bateria ?? 0) <= 0 ? resto : 0)
  }
  const suma = sol + bat + red
  // Sin cubos de potencia solo quedan los totales: de la red, lo comprado; de batería, lo descargado.
  if (suma === 0 && t.carga > 0 && t.importada === null) return null
  const deRed = redondear(Math.min(t.carga, t.importada ?? Infinity, suma > 0 ? (red / suma) * t.carga : Infinity))
  const deBat = redondear(Math.min(t.carga - deRed, t.descargaBateria ?? 0, suma > 0 ? (bat / suma) * t.carga : Infinity))
  return { red: deRed, bateria: deBat, solar: redondear(t.carga - deRed - deBat) }
}

/** `previo` es el último cubo anterior al día, para los contadores acumulados. `esperados`: cubos que ya deberían existir. */
export function resumirDia(cubos: Cubo[], inicio: Date, esperados: number, previo?: Cubo): Dia {
  const t = Object.fromEntries(CANTIDADES.map((c) => [c, total(cubos, c, inicio.getTime(), previo)])) as Totales
  return { ...t, origen: origenDe(cubos, t), cobertura: esperados > 0 ? Math.min(1, cubos.length / esperados) : 0 }
}

export interface DiaGuardado extends Totales { dia: string; origenSolar: number | null; origenBateria: number | null; origenRed: number | null; cobertura: number }

/** Suma varios días ya consolidados. Un dato que ningún día tiene queda nulo. */
export function sumarTotales(dias: DiaGuardado[], tarifa: number | null) {
  const suma = (k: keyof DiaGuardado) => {
    const v = dias.map((d) => d[k]).filter((x): x is number => typeof x === 'number')
    return v.length ? redondear(v.reduce((a, b) => a + b, 0)) : null
  }
  const conOrigen = dias.filter((d) => d.origenRed !== null)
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
      autonomia: origen && origen.carga > 0 ? redondear(Math.min(1, Math.max(0, propio! / origen.carga))) : null,
      ahorroEstimado: propio !== null && tarifa !== null ? Math.round(propio * tarifa * 100) / 100 : null,
    },
    origenConsumo: origen ? { solar: origen.solar, bateria: origen.bateria, red: origen.red } : null,
  }
}
