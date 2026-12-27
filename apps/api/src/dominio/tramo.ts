/** De las lecturas sueltas al último valor de cada clave y al resumen de cinco minutos. Puro. */
import { metricaDe, type Api } from '@electsun/contratos'
import { esContador } from './energia.ts'

type Origen = Api.Lectura['origen']
export interface Leida { ts: Date; origen: Origen; valores: Record<string, number | string>; fallidas: string[] }
export interface Ultimo extends Omit<Leida, 'valores'> { ritmo: number; valores: Record<string, [number | string, number]> }

/** Lo último de cada clave con esta lectura puesta. */
export function acumular(previo: Ultimo | undefined, { ts, origen, valores, fallidas }: Leida): Ultimo & { reciente: boolean } {
  const reciente = !previo || ts >= previo.ts
  // Al cambiar de origen no se mezcla: ni se arrastra lo anterior ni entra lo rezagado del otro.
  const otro = !!previo && previo.origen !== origen
  const acumulado = previo && !(otro && reciente) ? { ...previo.valores } : {}
  for (const [k, v] of Object.entries(otro && !reciente ? {} : valores)) {
    if (!acumulado[k] || acumulado[k][1] <= ts.getTime()) acumulado[k] = [v, ts.getTime()]
  }
  const intervalo = previo ? (ts.getTime() - previo.ts.getTime()) / 1000 : 0
  return {
    reciente,
    ts: reciente ? ts : previo.ts,
    origen: reciente ? origen : previo.origen,
    fallidas: reciente ? fallidas : previo.fallidas,
    // Un silencio largo no es un ritmo nuevo.
    ritmo: intervalo >= 1 && intervalo <= 300 ? Math.round(intervalo) : (previo?.ritmo ?? 10),
    valores: acumulado,
  }
}

/** La clave de cada columna del cubo. */
export const COLUMNAS = {
  'pv.potencia': 'pv', 'carga.potencia': 'carga', 'red.potencia': 'red', 'bateria.potencia': 'bateria', 'bateria.soc': 'soc',
  'generador.potencia': 'generador', 'red.tension': 'tension',
} as const

const POTENCIAS = { pv: 'pv.potencia', carga: 'carga.potencia', red: 'red.potencia', bateria: 'bateria.potencia', soc: 'bateria.soc', generador: 'generador.potencia' } as const

const redondo = (x: number) => Math.round(x * 10) / 10
/** Lo que ya tiene columna propia en el cubo. */
export const APARTE = new Set<string>([...Object.values(POTENCIAS), 'red.tension'])

/** El resumen de un tramo. `todas`: las suyas, en orden; al menos una. */
export function resumirTramo(todas: Pick<Leida, 'origen' | 'valores'>[]) {
  // Nunca se promedia una lectura real con una emulada.
  const { origen } = todas.at(-1)!
  const filas = todas.filter((f) => f.origen === origen)
  const de = (k: string) => filas.map((f) => f.valores[k]).filter((x): x is number => typeof x === 'number')
  const media = (k: string) => { const v = de(k); return v.length ? redondo(v.reduce((a, b) => a + b, 0) / v.length) : null }
  const contadores: Record<string, number> = {}
  for (const { valores } of filas) {
    for (const [k, v] of Object.entries(valores)) if (esContador(k) && typeof v === 'number') contadores[k] = v
  }
  const tensiones = de('red.tension').sort((a, b) => a - b)
  const medidas: Record<string, number> = {}
  for (const k of new Set(filas.flatMap((f) => Object.keys(f.valores)))) {
    const m = metricaDe(k)
    if (!m || APARTE.has(k) || k.startsWith('energia.')) continue
    const v = de(k)
    if (v.length) medidas[k] = Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(m.decimales + 1))
  }
  return {
    origen, contadores, medidas,
    pv: media(POTENCIAS.pv), carga: media(POTENCIAS.carga), red: media(POTENCIAS.red), bateria: media(POTENCIAS.bateria), soc: media(POTENCIAS.soc),
    generador: media(POTENCIAS.generador),
    // La mediana: dice si hubo luz en la mayor parte del tramo, sin valores a medias.
    tension: tensiones.length ? redondo(tensiones[Math.floor((tensiones.length - 1) / 2)]!) : null,
  }
}
