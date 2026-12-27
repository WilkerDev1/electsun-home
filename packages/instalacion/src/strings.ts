/** Los paneles en strings: cuánto voltaje dan en frío y cuántos por entrada admite el inversor, según las fichas. */
import type { Id, Tecnica } from './tipos.ts'

/** El catálogo no trae el coeficiente de Voc: se supone el típico de módulos de silicio, en % por grado. */
export const COEF_VOC = -0.27
/** La mañana más fría con la que se cuenta, en grados. */
export const T_FRIA = 10
/** Lo que da un string en vacío la mañana más fría. */
export const vocEnFrio = (voc: number, enSerie: number) => voc * enSerie * (1 + (COEF_VOC / 100) * (T_FRIA - 25))
/** Lo usual es un máximo de dos en la misma entrada. */
export const POR_ENTRADA = 2
/** Los paneles que admite un string en la API (`string` en `CambioInstalacion`). */
export const EN_SERIE_MAX = 30

const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
/** `120-500V` → [120, 500]. */
const rango = (texto: unknown): [number | null, number | null] => { const m = typeof texto === 'string' ? texto.match(/(\d+(?:\.\d+)?)\s*[-–~]\s*(\d+(?:\.\d+)?)/) : null; return m ? [Number(m[1]), Number(m[2])] : [null, null] }
/** Lo que admite cada entrada, en su orden. Nulo: la ficha no lo trae. */
const porEntrada = (lista: unknown, una: unknown, entradas: unknown): number[] | null => (Array.isArray(lista) ? (lista as number[]) : num(una) !== null && num(entradas) ? Array<number>(num(entradas)!).fill(num(una)!) : null)
type DeCatalogo = Extract<Tecnica, { tipo: 'panel' | 'bateria' }> | (Extract<Tecnica, { tipo: 'inversor' }> & { corrientesPorEntradaA: number[] | null })
/** Lo del fabricante en números, de una ficha del catálogo. Lo que la ficha no trae, nulo. */
export function deCatalogo(tipo: string, f: Readonly<Record<string, unknown>> | undefined): DeCatalogo | null {
  if (tipo === 'panel') return { tipo: 'panel', potenciaW: num(f?.powerW), vocV: num(f?.voc), iscA: num(f?.isc), vmpV: num(f?.vmp), impA: num(f?.imp) }
  if (tipo === 'inversor') {
    const [mpptMinV, mpptMaxV] = rango(f?.voltageMPPT), corrientes = f ? porEntrada(f.maxPvCurrentsA, f.maxPvCurrentPerMpptA, f.mpptCount) : null
    return { tipo: 'inversor', potenciaKw: num(f?.powerKW), mpptMinV, mpptMaxV, entradas: num(f?.mpptCount), tensionMaxV: num(f?.voc), corrientePorEntradaA: corrientes?.every((x) => x === corrientes[0]) ? corrientes[0]! : null, corrientesPorEntradaA: corrientes }
  }
  if (tipo === 'bateria') return { tipo: 'bateria', capacidadKwh: num(f?.capacityKWh), tensionV: num(f?.voltageV), corrienteMaxA: num(f?.maxDischargeCurrentA) ?? num(f?.maxChargeCurrentA) }
  return null
}

/** Una entrada de paneles de un inversor, con todo lo que hace falta para saber si un string cabe en ella. */
export interface Entrada { inversor: Id; mppt: number; minV: number; maxV: number; topeV: number; aguantaA: number; cortoA: number }
/** Las de un inversor según su ficha del catálogo. Nulo: falta algún dato y no se puede saber qué cabe. */
export function entradasDe(inversor: Id, f: Readonly<Record<string, unknown>> | undefined): Entrada[] | null {
  const t = deCatalogo('inversor', f); if (t?.tipo !== 'inversor' || !t.entradas || t.mpptMinV === null || t.mpptMaxV === null || t.tensionMaxV === null || t.corrientesPorEntradaA?.length !== t.entradas) return null
  const corto = porEntrada(f!.maxPvShortCircuitCurrentsA, f!.maxPvShortCircuitCurrentPerMpptA, f!.mpptCount), { mpptMinV: minV, mpptMaxV: maxV, tensionMaxV: topeV } = t
  if (corto?.length !== t.entradas) return null
  return t.corrientesPorEntradaA.map((aguantaA, k) => ({ inversor, mppt: k + 1, minV, maxV, topeV, aguantaA, cortoA: corto[k]! }))
}
export interface EnEntrada { inversor: Id; mppt: number; enSerie: number }
/** El panel, con lo que su ficha tiene que traer. */
export type PanelEnSerie = { vocV: number | null; vmpV: number | null; impA: number | null; iscA: number | null }
/** Por qué ese string no va en esa entrada, contando los que llevaría en paralelo. Nulo: cabe. */
function noCabe(p: { voc: number; vmp: number; imp: number; isc: number }, e: Entrada, enSerie: number, cuantos: number): string | null {
  const frio = vocEnFrio(p.voc, enSerie), trabaja = p.vmp * enSerie
  if (frio > e.maxV || frio > e.topeV) return 'voltaje en frío'
  if (trabaja < e.minV || trabaja > e.maxV) return 'rango de trabajo'
  if (cuantos * p.imp > e.aguantaA || cuantos * p.isc > e.cortoA) return 'corriente'
  return null
}
/**
 * De qué formas pueden estar puestos esos paneles, para escribir de un toque lo que ya hay montado. **No es un diseño ni una recomendación**:
 * dice lo que cabe según las fichas, y lo que hay lo dice quien lo mira. Todas pasan por voltaje en frío, por el rango de trabajo, por la
 * corriente de cada entrada y por cuántas entradas hay. Si a una ficha le falta un dato, no sale ninguna.
 * `entradas`: solo las que están libres. Los strings salen lo más parejos posible y repartidos entre los inversores.
 */
export function repartos(paneles: number, panel: PanelEnSerie | null, entradas: readonly Entrada[] | null, { tope = 4, enSerieMax = EN_SERIE_MAX }: { tope?: number; enSerieMax?: number } = {}): EnEntrada[][] {
  if (!panel || !entradas?.length || panel.vocV === null || panel.vmpV === null || panel.impA === null || panel.iscA === null || paneles < 1) return []
  const p = { voc: panel.vocV, vmp: panel.vmpV, imp: panel.impA, isc: panel.iscA }, R: { L: EnEntrada[]; raro: number }[] = [], cuantos = new Set(entradas.map((e) => e.inversor)).size
  // Una vuelta por todos los inversores antes de pasar a la segunda entrada de ninguno.
  const E = [...entradas].sort((a, b) => a.mppt - b.mppt), n = E.length
  for (let k = 1; k <= Math.min(paneles, n * POR_ENTRADA); k++) {
    const corto = Math.floor(paneles / k), largos = paneles % k, dobles = Math.max(0, k - n), solas = Math.min(k, n) - dobles
    if (corto + (largos ? 1 : 0) > enSerieMax) continue
    // Los dos de una misma entrada tienen que ser iguales: los largos van por parejas en las dobles, y lo que sobre, en las que llevan uno.
    let parejas = Math.min(dobles, Math.floor(largos / 2)); const sueltos = largos - parejas * 2; if (sueltos > solas) parejas = -1
    if (parejas < 0) continue
    const L = E.slice(0, dobles + solas).map((e, i) => ({ e, cuantos: i < dobles ? 2 : 1, enSerie: corto + ((i < dobles ? i < parejas : i - dobles < sueltos) ? 1 : 0) }))
    if (L.some((x) => x.enSerie < 1 || noCabe(p, x.e, x.enSerie, x.cuantos))) continue
    R.push({ raro: (k % cuantos ? 2 : 0) + (largos ? 1 : 0), L: L.flatMap((x) => Array.from({ length: x.cuantos }, () => ({ inversor: x.e.inversor, mppt: x.e.mppt, enSerie: x.enSerie }))) })
  }
  // Primero los que dan lo mismo en cada inversor y en cada string; a igualdad, los de menos strings.
  return R.sort((a, b) => a.raro - b.raro || a.L.length - b.L.length).slice(0, tope).map((x) => x.L)
}
