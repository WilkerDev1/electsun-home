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

const dos = (d: number, x: number): [number, number][] => { const n = Math.max(0, Math.round(x)); return [[d, (n >>> 16) & 0xffff], [d + 1, n & 0xffff]] }
/**
 * Lo que contestó el 26-dic-2026 a las 3:21 pm, palabra por palabra. Va por dirección y no por clave: así está aunque el perfil aún no lo
 * cuente, y si lo cuenta dice lo mismo.
 */
export function palabrasXts(p: Planta): Map<number, number> {
  const { foto: f, estado: e, ficha } = p, { hoy, total } = e.publicado ?? e
  const m = new Map<number, number>([
    ...dos(0x1023, Math.floor((e.t - deFecha(p.config.instalada)) / 3600)), [0x104c, Math.floor(total.pv * 1000) % 1000], [0x1a5a, 3],
    // Todo lo que sale por BACKUP, que aquí es la casa entera.
    ...dos(0x1360, hoy.carga * 100), ...dos(0x1362, total.carga * 100),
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
