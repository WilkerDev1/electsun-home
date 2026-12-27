/**
 * Lo que se vio en un WeCo XTS de verdad y su ficha no cuenta. Las medidas están en `docs/investigacion/weco-xts-bitacora.md`;
 * lo que allí no está medido se dice aquí como supuesto.
 */
import { azar } from './azar.ts'
import type { Modo } from './config.ts'
import type { Aparato, Consumos } from './consumo.ts'
import type { Contadores, Planta } from './planta.ts'
import { deFecha } from './tiempo.ts'

/** Los contadores de energía se ponen al día a cada tanto. Medido en lo producido y lo vendido; en los demás, supuesto. */
export const SALTO_S = 300
export const MODO_TRABAJO: Record<Modo, number> = { auto: 0, horario: 2, bateria: 3 }

/** Parte de cada uno que cuelga de la línea 1: los de 240 V y lo que hay por toda la casa, mitad y mitad. El reparto es supuesto. */
const LINEA_1: Record<Aparato, number> = { siempre: 0.45, luces: 0.5, abanicos: 0.5, aires: 0.5, bomba: 0.5, calentador: 0.5, nevera: 1, cocina: 1, lavadora: 1, television: 1, plancha: 0 }
export function porLinea(aparatos: Consumos, total: number): [number, number] {
  let pide = 0, l1 = 0
  for (const [k, w] of Object.entries(aparatos) as [Aparato, number][]) { pide += w; l1 += w * LINEA_1[k] }
  const parte = pide > 0 ? l1 / pide : 0.5
  return [total * parte, total * (1 - parte)]
}

/**
 * La tercera entrada está libre: 0 V y 0 A, pero a ratos marca vatios. En 489 vueltas lo hizo en 34 de las 147 en que el sol subía y casi
 * nunca al bajar, entre 2 y 1.145 W: es lo que sobra de restar medidas de distinto momento.
 */
export const restosPv3 = (semilla: number, t: number, sube: number): number =>
  sube > 0.5 && azar(semilla, 720, Math.floor(t)) < 0.23 ? Math.min(1145, Math.max(2, sube * (1 + 2 * azar(semilla, 721, Math.floor(t))))) : 0

/** Los registros que este equipo llena a su manera. */
export function comoXts(p: Planta, pon: (clave: string, x: number | undefined) => void): void {
  const { foto: f, config: c, estado: e } = p
  const { l1, l2, presente, frecuencia } = f.red, v1 = f.respaldoV / 2, v2 = f.respaldoV > 0 ? v1 - 0.6 : 0
  const amperios = (w: number, v: number) => (v > 0 ? w / v : 0)

  if (f.pv.length < 3) {
    pon('pv.3.tension', 0); pon('pv.3.corriente', 0); pon('pv.3.potencia', restosPv3(c.semilla, e.t, f.pvSube))
  }
  pon('crudo.pv.potenciaTotal', f.pvW)

  // La casa cuelga de la salida BACKUP, haya calle o no. Lo de antes del inversor solo lo mediría una pinza que no está puesta.
  const casa = porLinea(f.aparatos, f.respaldoW)
  casa.forEach((w, i) => { pon(`crudo.respaldo.${i + 1}.potencia`, w); pon(`crudo.respaldo.${i + 1}.corriente`, amperios(w, i ? v2 : v1)) })
  pon('crudo.respaldo.2.tension', v2)
  pon('respaldo.potencia', f.respaldoW)
  pon('respaldo.frecuencia', f.respaldoV > 0 ? (e.conectado && presente ? frecuencia : 60) : 0)
  pon('crudo.carga.calle.potencia', 0)

  // La calle no la mide: es una resta entre la casa y lo que dan paneles y batería, como si convertir no costara nada.
  const calcula = e.conectado && presente, bat = f.pila?.p ?? 0
  const salida = [0.51, 0.49].map((k) => f.inversorW * k), dc = f.pvW + bat
  const calle = casa.map((w, i) => (calcula ? w - dc * (i ? 0.49 : 0.51) : presente && !f.respaldoAislado ? w : 0))
  calle.forEach((w, i) => { pon(`crudo.red.${i + 1}.potencia`, w); pon(`crudo.red.${i + 1}.corriente`, amperios(w, i ? l2 : l1)) })
  pon('crudo.red.3.potencia', 0)
  pon('red.potencia', calle[0]! + calle[1]!)

  // Lo que de verdad entrega por la calle, con sus pérdidas. Negativo al comprar.
  const entrega = presente ? -f.redW || 0 : 0
  pon('crudo.inversor.calle.potencia', entrega)
  pon('inversor.potencia', entrega + f.respaldoW)
  pon('carga.potencia', f.respaldoW)
  const vs = presente && e.conectado ? [l1, l2] : [v1, v2]
  salida.forEach((w, i) => { pon(`crudo.inversor.${i + 1}.tension`, vs[i]!); pon(`crudo.inversor.${i + 1}.potencia`, w); pon(`crudo.inversor.${i + 1}.corriente`, amperios(Math.abs(w), vs[i]!)) })
  pon('crudo.inversor.frecuencia', vs[0]! > 0 ? (presente && e.conectado ? frecuencia : 60) : 0)

  // Los kWh de siempre van enteros; los decimales, en otro registro.
  pon('energia.total.pv', Math.floor((e.publicado ?? e).total.pv))

  pon('config.modoTrabajo', MODO_TRABAJO[f.modo])
  if (f.modo !== 'auto' && p.ficha) {
    // De la calle también carga. Cuánto y hasta dónde es supuesto: a lo que admita, y llena.
    pon('config.cargaRed.activa', 1)
    pon('config.cargaRed.potencia', Math.round(Math.min(p.ficha.iCarga * 51.2, p.nominal)))
    pon('config.cargaRed.soc', 100)
  }
}

type Balance = Pick<Contadores, 'pv' | 'exportada' | 'carga' | 'importada'>
/** Autoconsumo y autosuficiencia, en %: sin decimales, que el equipo los quita. Sin sol, o sin gastar, un 0 (supuesto). */
export function aprovechado({ pv, exportada, carga, importada }: Balance): [number, number] {
  const parte = (fuera: number, de: number) => (de > 0 ? Math.floor(100 * Math.max(0, Math.min(1, 1 - fuera / de))) : 0)
  return [parte(exportada, pv), parte(importada, carga)]
}
const menos = (a: Balance, b: Balance | undefined): Balance => (b ? { pv: a.pv - b.pv, exportada: a.exportada - b.exportada, carga: a.carga - b.carga, importada: a.importada - b.importada } : a)

/** Protecciones de la calle, tal como las tenía el real: IEEE 1547, de fase a neutro. Solo se leen; la planta no se gobierna con ellas. */
const PROTECCIONES: readonly (readonly [number, number])[] = [
  [0x5101, 18], [0x510e, 1], [0x5104, 110], [0x5019, 20], [0x5029, 20],
  [0x5004, 1404], [0x5008, 13000], [0x5025, 0], [0x500c, 1440], [0x5010, 160],
  [0x5005, 756], [0x5009, 21000], [0x5026, 0], [0x500d, 600], [0x5011, 2000],
  [0x5021, 6020], [0x5022, 6270], [0x5081, 5980], [0x5082, 5730],
  [0x511d, 0], [0x501e, 1308], [0x5063, 1056], [0x5064, 1320], [0x5065, 0],
  [0x5030, 1], [0x5031, 1000], [0x5033, 5], [0x501b, 100], [0x5106, 0], [0x5107, 1800],
]
/** Lo que contestó en los que nadie sabe leer todavía. Las mismas palabras, sin darles sentido: de aquí no se saca nada. */
const SIN_INTERPRETAR: readonly (readonly [number, number])[] = [
  [0x211b, 20], [0x214a, 90], [0x5002, 7000], [0x5003, 4000], [0x5006, 160], [0x5007, 160], [0x5117, 0], [0x5118, 0],
  // Con la batería quieta.
  [0x209c, 532], [0x209d, 0xffff], [0x209e, 65476], [0x209f, 0xffff], [0x20a0, 65217],
]

/** Lo que cada línea de BACKUP llevaba de reactiva sin motores grandes, en var. */
const REACTIVA = [95, 240] as const
/** Var por cada W de un motor. El de los aires sale de una sola lectura: 607 var de más con unos 700 W de más. El de la bomba es supuesto. */
const MOTOR: Partial<Record<Aparato, number>> = { aires: 0.86, bomba: 0.86 }
/** Los VA de cada línea. */
export function aparente(aparatos: Consumos, total: number): [number, number] {
  const pide = Object.values(aparatos).reduce((a, b) => a + b, 0), parte = pide > 0 ? total / pide : 0
  const q = (i: 0 | 1) => {
    let x: number = REACTIVA[i]
    for (const [k, porW] of Object.entries(MOTOR) as [Aparato, number][]) x += (aparatos[k] ?? 0) * parte * porW * (i ? 1 - LINEA_1[k] : LINEA_1[k])
    return x
  }
  const [a, b] = porLinea(aparatos, total)
  return [a > 0 ? Math.hypot(a, q(0)) : 0, b > 0 ? Math.hypot(b, q(1)) : 0]
}

const dos = (d: number, x: number): [number, number][] => { const n = Math.max(0, Math.round(x)); return [[d, (n >>> 16) & 0xffff], [d + 1, n & 0xffff]] }
/**
 * Lo que contestó el 26-dic-2026 a las 3:21 pm, palabra por palabra. Va por dirección y no por clave: así está aunque el perfil aún no lo
 * cuente, y si lo cuenta dice lo mismo.
 */
export function palabrasXts(p: Planta): Map<number, number> {
  const { foto: f, estado: e, ficha } = p, { hoy, total } = e.publicado ?? e, va = aparente(f.aparatos, f.respaldoW)
  const m = new Map<number, number>([
    ...dos(0x1023, Math.floor((e.t - deFecha(p.config.instalada)) / 3600)), [0x104c, Math.floor(total.pv * 1000) % 1000], [0x1a5a, 3],
    // Todo lo que sale por BACKUP, que aquí es la casa entera.
    ...dos(0x1360, hoy.carga * 100), ...dos(0x1362, total.carga * 100),
    [0x1025, 0], [0x1026, Math.floor(hoy.pv)],
    // De los paneles a la casa, ahora, siempre y hoy; y qué parte es.
    ...dos(0x1364, Math.min(f.pvW, f.respaldoW) * 10), ...dos(0x1366, Math.max(0, total.pv - total.exportada) * 100), ...dos(0x1368, Math.max(0, hoy.pv - hoy.exportada) * 100),
    ...va.flatMap((x, i) => dos(0x1380 + 2 * i, x * 10)), ...dos(0x134e, (va[0] + va[1]) * 10),
    ...[hoy, menos(total, e.alEmpezar?.mes), menos(total, e.alEmpezar?.anio), total].flatMap((x, i) => aprovechado(x).map((n, j): [number, number] => [0x2160 + 2 * i + j, n])),
    // Repetidos: la calle medida otra vez del lado de las cargas, y las dos frecuencias.
    [0x1323, Math.round(f.red.l1 * 10)], [0x1324, Math.round(f.red.l2 * 10)], [0x1339, f.red.presente ? Math.round(f.red.frecuencia * 100) : 0],
    [0x100a, f.respaldoV > 0 || (f.red.presente && e.conectado) ? Math.round((f.red.presente && e.conectado ? f.red.frecuencia : 60) * 100) : 0], [0x1a45, 6000],
    ...(p.config.inversor.corrienteMpptA ?? []).slice(0, 3).map((a, i): [number, number] => [0x1a3e + i, Math.round(a * 100)]),
    [0x5000, p.config.inversor.comprobacionS], [0x5001, p.config.inversor.comprobacionS], ...PROTECCIONES, ...SIN_INTERPRETAR,
  ])
  if (!ficha || !f.pila || !e.bateria || f.bateriaMuda) return m
  const c = Math.abs(f.pila.i) / ficha.ah, t = e.bateria.temperatura, grados = (x: number) => Math.round(x) & 0xffff
  for (const [d, x] of [
    [0x2017, Math.round(f.pila.celdaMax * 1000)], [0x2019, Math.round(f.pila.celdaMin * 1000)],
    // Cuál es cuál se supone por el orden: en el real daban las tres lo mismo.
    [0x201b, grados(t)], [0x201c, grados(t + 5 * c)], [0x201e, grados(t - 2 * c)],
    [0x202d, 0xaaaa], [0x202e, 0x02aa], [0x2030, 584], [0x2031, 475],
    [0x2033, Math.min(0xffff, Math.round(f.limites.carga / f.pila.v * 100))], [0x2035, 20000],
  ] as const) m.set(d, x)
  return m
}

/** Lo que enseñan los contadores: lo que llevaban en la última marca. */
export const enMarca = (hoy: Contadores, total: Contadores) => structuredClone({ hoy, total })
