/** Lo que no cuadra entre lo anotado y lo medido. Solo lo que sostiene una norma o el fabricante; ante la duda, no hay aviso. */
import { delManual } from './fabricante.ts'
import { CORTAN, Grafo } from './grafo.ts'
import { aguantaCable, breakerPara, calibre, NORMA } from './norma.ts'
import type { Cable, Fuente, Id, Instalacion, Instante, Lecturas, Pasa, Pieza, Supuesto, Valor } from './tipos.ts'
import { en, nominal, polosDe } from './ahora.ts'
import { equipoDe } from './vista.ts'

export interface Aviso {
  que: 'breaker_pasado' | 'cable_pasado' | 'carga_continua' | 'breaker_no_protege' | 'entrada_corto' | 'entrada_corta'
  /** La pieza o el cable. En los de entrada, el string. */
  donde: Id
  texto: string
  valor: number
  limite: number
  /** El tipo del valor comparado. `anotado`: sale de lo que alguien escribió, no de una lectura. */
  tipo: 'medido' | 'calculado' | 'estimado' | 'anotado'
  fuente: Fuente
}
export interface Momento { ts: Instante; lecturas: Lecturas }

const MINUTO = 60_000
/** Un arranque de motor pasa del límite unos segundos y no es nada: tiene que durar. */
const PASADO_MIN = 10
/** La definición de carga continua de la norma. */
const CONTINUA_MIN = 180
/** Entre dos lecturas separadas más de esto no se sabe qué hubo. */
const HUECO_MIN = 15
/** En la entrada de una vivienda, el cable puede ir al 83 % del breaker: NEC 310.15(B)(7), 310.12 desde 2020. */
const VIVIENDA = 0.83

/** Con esto los amperios pueden irse un poco, pero no se quedan cortos por los motores. */
const VALEN = new Set<Supuesto>(['potencia_aparente', 'aparente_de_antes'])
/** Si va sobrado, para poder decir «va bien». Nulo: no se sabe, porque puede pasar más de lo que se ve. */
export function holgado(p: Pasa, hasta = 0.8): boolean | null {
  if (p.uso.valor === null || p.corriente.valor === null) return null
  return p.uso.valor > hasta ? false : p.alMenos || p.corriente.supone?.some((s) => !VALEN.has(s)) ? null : true
}

/** Los hilos: cada uno, sus cables y lo que se puede abrir en medio. */
export function hilos(g: Grafo): { cables: Cable[]; cortan: Pieza[]; puntas: string[] }[] {
  const vistos = new Set<Id>()
  return g.cables.flatMap((c) => {
    if (vistos.has(c.id)) return []
    const s = g.serie(c); s.cables.forEach((x) => vistos.add(x.id))
    const veces = s.cables.flatMap((x) => [x.de, x.a]), cortan = [...new Set(veces)].map((p) => g.piezas.get(p)!).filter((p) => CORTAN.has(p.clase) && veces.filter((x) => x === p.id).length === 2)
    return [{ ...s, cortan }]
  })
}

/** Si el breaker de un hilo protege sus cables. Nulo: falta algún dato, o la norma deja que sea mayor. */
export function protege(g: Grafo, h: ReturnType<typeof hilos>[number]): { bien: boolean; breaker: Pieza; cable: Cable; amperios: number; limite: number } | null {
  const clases = h.puntas.map((u) => g.pieza(u).clase)
  // Un string no puede dar más que su cortocircuito: su cable no depende del fusible (690.9(A)).
  if (clases.includes('panel') || h.puntas.some((u) => /\|pv\./.test(u))) return null
  // Un compresor arranca con mucho más: su breaker puede ser mayor que el cable (240.4(G)).
  const carga = h.puntas.map((u) => g.pieza(u)).find((p) => p.clase === 'carga')
  if (carga && carga.motor !== false) return null
  const B = h.cortan.filter((p) => p.clase !== 'seccionador')
  if (!B.length || B.some((p) => !p.amperios)) return null
  const de = (p: Pieza) => p.amperios! * (p.cuantos ?? 1), breaker = B.reduce((a, b) => (de(b) < de(a) ? b : a)), amperios = de(breaker), s = g.inst.servicio
  const vivienda = s?.voltaje === '120/240' && polosDe(s) === 2 && !carga && !clases.includes('bateria') && amperios >= 100 && amperios <= 400
  let peor: ReturnType<typeof protege> = null
  for (const cable of h.cables) {
    const max = breakerPara(cable), a = aguantaCable(cable, cable.va ?? 'aire')
    if (max === null || !a) continue
    const bien = amperios <= max || (vivienda && a.valor >= VIVIENDA * amperios)
    if (!peor || max < peor.limite) peor = { bien, breaker, cable, amperios, limite: max }
  }
  return peor
}

/** `momentos`: lo leído en las últimas horas, el más reciente al final. Con uno solo no se sabe si algo dura. */
export function avisos(inst: Instalacion, momentos: readonly Momento[]): Aviso[] {
  const g = new Grafo(inst), A: Aviso[] = [], M = momentos.filter((m) => m.ts > momentos.at(-1)!.ts - (CONTINUA_MIN + HUECO_MIN) * MINUTO)
  // Cada momento se calcula cuando hace falta: si ahora mismo no se pasa nada, los de antes no se miran.
  const ya: ReturnType<typeof en>[] = [], momento = (k: number) => (ya[k] ??= en(g, M[k]!.lecturas)), ultimo = M.length ? momento(M.length - 1) : undefined
  const [fn, ff] = nominal(inst.servicio)
  const deCarga = new Set(hilos(g).filter((h) => h.puntas.some((u) => g.pieza(u).clase === 'carga' && !g.pieza(u).resto)).flatMap((h) => [...h.cables, ...h.cortan]).map((x) => x.id))
  /**
   * Lo que lleva como poco la fase más cargada. En el circuito de una carga entre dos fases de tres, lo que vaya a neutro pide menos. Los
   * vatios que salen de unos amperios son lo más que puede haber, no lo menos.
   */
  const comoPoco = (x: Valor, id: Id): number | null => (x.valor === null || (x.tipo === 'estimado' && x.supone?.includes('vatios_de_amperios')) ? null : x.tipo === 'medido' || !deCarga.has(id) ? x.valor : (x.valor * ff) / (2 * fn))
  /** El menor valor de los últimos minutos, si se sabe todo ese rato y nunca baja de `limite`. */
  const sostiene = (minutos: number, limite: number, de: (a: ReturnType<typeof en>) => number | null): number | null => {
    const fin = M.at(-1)?.ts
    if (fin === undefined) return null
    let menor = Infinity, antes = fin
    for (let k = M.length - 1; k >= 0; k--) {
      const { ts } = M[k]!, x = de(momento(k))
      if (x === null || x <= limite || antes - ts > HUECO_MIN * MINUTO) return null
      menor = Math.min(menor, x); antes = ts
      if (fin - ts >= minutos * MINUTO) return menor
    }
    return null
  }
  const tipo = (x: Valor) => (x.valor === null ? 'estimado' : x.tipo), n = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',')

  for (const p of inst.piezas) {
    if (!['breaker', 'fusible'].includes(p.clase) || !p.amperios) continue
    const max = p.amperios * (p.cuantos ?? 1), lee = (a: ReturnType<typeof en>) => comoPoco(a.piezas[p.id]!.corriente, p.id), suya = ultimo?.piezas[p.id]?.corriente
    const pasa = sostiene(PASADO_MIN, max, lee), bateria = g.suyos(p.id).some((c) => g.serie(c).puntas.some((u) => /\|bateria/.test(u) || g.pieza(u).clase === 'bateria'))
    const base = { donde: p.id, limite: max, tipo: suya ? tipo(suya) : 'estimado' as const }
    if (pasa !== null) { A.push({ ...base, que: 'breaker_pasado', valor: pasa, texto: `${p.nombre}: lleva ${n(pasa)} A y es de ${n(max)}`, fuente: NORMA.protege }); continue }
    // Para el de la batería no hay una regla clara de carga continua: depende del inversor y de su manual.
    const horas = p.al100 || bateria ? null : sostiene(CONTINUA_MIN, 0.8 * max, lee), solar = p.clase === 'fusible'
    if (horas !== null) A.push({ ...base, que: 'carga_continua', valor: horas, limite: 0.8 * max, texto: `${p.nombre}: tres horas por encima del 80 %`, fuente: solar ? NORMA.solar : NORMA.continua })
  }
  for (const c of g.cables) {
    const a = aguantaCable(c, c.va ?? 'aire'), pasa = a && sostiene(PASADO_MIN, a.valor, (m) => comoPoco(m.cables[c.id]!.corriente, c.id)), suya = ultimo?.cables[c.id]?.corriente
    if (a && pasa !== null) A.push({ que: 'cable_pasado', donde: c.id, valor: pasa, limite: a.valor, tipo: suya ? tipo(suya) : 'estimado', texto: `Cable de ${c.calibre}: lleva ${n(pasa)} A y aguanta ${n(a.valor)}`, fuente: c.va === 'tubo' ? NORMA.tubo : NORMA.aire })
  }
  for (const h of hilos(g)) {
    const r = protege(g, h)
    if (r && !r.bien) A.push({ que: 'breaker_no_protege', donde: r.breaker.id, valor: r.amperios, limite: r.limite, tipo: 'anotado', texto: `${r.breaker.nombre} es de ${n(r.amperios)} A y su cable de ${r.cable.calibre} pide ${n(r.limite)} como mucho`, fuente: NORMA.protege })
  }
  for (const i of g.de('inversor')) for (const u of g.bornes(i.id)) {
    const k = /\|pv\.(\d+)$/.exec(u)?.[1], e = equipoDe(g, i), manual = delManual(e), ficha = e?.tecnica?.tipo === 'inversor' ? e.tecnica.corrientePorEntradaA : null
    if (!k) continue
    const T = stringsDe(g, u).map((s) => inst.equipos.find((x) => x.id === inst.strings.find((y) => y.id === s.string)?.panelId)?.tecnica), suma = (de: 'iscA' | 'impA') => T.reduce<number | null>((s, t) => (s === null || t?.tipo !== 'panel' || t[de] === null ? null : s + t[de]), 0)
    const corto = suma('iscA'), imp = suma('impA'), maxCorto = manual?.cortoA[+k - 1] ?? null, max = manual?.entradaA[+k - 1] ?? ficha, S = stringsDe(g, u), fuente = manual?.fuente ?? { titulo: `Ficha del ${e?.modelo}` }
    if (!S.length) continue
    const base = { donde: S[0]!.id, tipo: 'anotado' as const, fuente }, quien = S.map((s) => s.nombre).join(' y ')
    if (corto !== null && maxCorto !== null && corto > maxCorto) A.push({ ...base, que: 'entrada_corto', valor: corto, limite: maxCorto, texto: `${quien}: hasta ${n(corto)} A en corto, y la entrada ${k} admite ${n(maxCorto)}` })
    else if (imp !== null && max !== null && imp > max) A.push({ ...base, que: 'entrada_corta', valor: imp, limite: max, texto: `${quien}: ${n(imp)} A a pleno sol, y la entrada ${k} aprovecha ${n(max)}. Lo demás se pierde` })
  }
  return A
}
/** Los strings que cuelgan de una entrada del inversor. */
export const stringsDe = (g: Grafo, u: string): Pieza[] => {
  const visto = new Set<string>([u]), cola = [u], S = new Map<Id, Pieza>()
  for (let x = cola.pop(); x; x = cola.pop()) for (const c of g.en(x)) for (const p of [c.de, c.a]) {
    const w = g.union(p, c), z = g.piezas.get(p)!
    if (z.clase === 'panel') S.set(p, z)
    if (!visto.has(w) && z.clase !== 'inversor') { visto.add(w); cola.push(w) }
  }
  return g.de('panel').filter((p) => S.has(p.id))
}
export const cableAnotado = (c: Cable) => calibre(c.calibre) !== null && !!c.material
