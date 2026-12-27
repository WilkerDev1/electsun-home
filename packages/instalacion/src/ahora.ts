/** Lo que pasa por cada pieza y cada cable, con lo que se lee en un momento. */
import { aparenteDe } from './aparente.ts'
import { CORTAN, ELIGEN, Grafo, resolver, tomas, type Bornes, type Flujo, type Par } from './grafo.ts'
import { aguantaCable, ohmiosPorMetro } from './norma.ts'
import type { Ahora, Cable, Con, Id, Instalacion, Lecturas, Pasa, PasaCable, Pieza, Planta, Porque, Servicio, Supuesto, Valor, Valores, Van } from './tipos.ts'
import { cuenta, falta, igual, medido, mejor, num, redondo } from './valor.ts'
import { cuentaSuya, deCadaUno, type Suyo } from './varios.ts'
import { conectados, enLaEntrada, equipoDe, leido, lector, pinzaDeEntrada, stringsSueltos, tieneRespaldo, verCon, type Vista } from './vista.ts'

/** Por debajo, no hay luz. */
const SIN_LUZ = 50
/** Menos que esto es ruido del aparato, no energía que va a algún sitio. */
const QUIETO_W = 5
const FASES = [1, 2, 3] as const
const RAIZ3 = Math.sqrt(3)

// ── Voltaje ──
const NOMINAL = { '120/240': [120, 240], '120/208': [120, 208], '277/480': [277, 480] } as const
export const nominal = (s: Servicio | null) => NOMINAL[s?.voltaje ?? '120/240']
/** Cuántas fases llegan a la casa. En 120/240 lo normal son las dos de siempre; en los demás, tres. */
export const polosDe = (s: Servicio | null): 2 | 3 => (s?.fases ? (s.fases === 3 ? 3 : 2) : !s?.voltaje || s.voltaje === '120/240' ? 2 : 3)

/** Entre fases (en continua, entre polos) y de fase a neutro. */
interface Voltaje { ff: Con; fn: Con; fase: (Con | null)[]; propio?: boolean }
const continua = (v: Con): Voltaje => ({ ff: v, fn: v, fase: [] })
const suponiendo = (V: Voltaje, S: Supuesto[]): Voltaje => { const como = (y: Con) => (S.length ? cuenta(y.valor, [y], S) : y); return { ...V, ff: como(V.ff), fn: como(V.fn), fase: V.fase.map((y) => y && como(y)) } }
/** El de una fase cualquiera: si no se midió esa, se supone como las demás. */
const unaFase = (V: Voltaje): Con => (V.propio || V.fn.valor < SIN_LUZ ? V.fn : cuenta(V.fn.valor, [V.fn], ['fases_iguales']))

/** Cada marca da el voltaje a su manera: de una fase, de las dos o entre ellas. Se sabe cuál es por lo que marca. */
function alterna(s: Servicio | null, v: Valores, base: string): Voltaje | null {
  const lee = (x: string) => num(v[base + x]), una = lee('tension'), F = FASES.map((k) => lee(`${k}.tension`)), todas = [una, ...F].filter((x) => x !== null)
  if (!todas.length) return null
  if (todas.every((x) => x < SIN_LUZ)) { const cero = medido(una ?? Math.max(...todas)); return { ff: cero, fn: cero, fase: [] } }
  const [fn0, ff0] = nominal(s), S: Supuesto[] = s?.voltaje ? [] : ['servicio_120_240'], corte = Math.sqrt(fn0 * ff0)
  const media = (X: number[]) => X.reduce((a, b) => a + b, 0) / X.length, con = (X: number[]) => (S.length ? cuenta(media(X), [], S) : X.every((x) => x === X[0]) ? medido(X[0]!) : cuenta(media(X), []))
  const entre = (una !== null && una > corte ? [una] : F.filter((x) => x !== null && x > corte)) as number[]
  const sueltas = F.filter((x) => x !== null && x >= SIN_LUZ && x <= corte) as number[], neutro = sueltas.length ? sueltas : una !== null && una <= corte ? [una] : []
  const ff = entre.length ? con(entre)
    : sueltas.length >= polosDe(s) ? cuenta(ff0 === 2 * fn0 ? media(sueltas) * 2 : media(sueltas) * RAIZ3, [], S)
    : cuenta(neutro[0]! * (ff0 / fn0), [], ['fases_iguales', ...S])
  return { ff, fn: neutro.length ? con(neutro) : cuenta(ff.valor * (fn0 / ff0), [ff], ['fases_iguales', ...S]), fase: F.map((x) => (x !== null && x >= SIN_LUZ && x <= corte ? con([x]) : null)) }
}

/** El de cada línea del inversor a neutro. Si de una no lo dice, el de las otras. */
function porLinea(s: Servicio | null, v: Valores, x: string): (Con | null)[] {
  const [fn, ff] = nominal(s), corte = Math.sqrt(fn * ff), V = alterna(s, v, `${x}.`), otra = V && V.ff.valor >= SIN_LUZ ? unaFase({ ...V, propio: false }) : null
  return FASES.map((k) => { const y = num(v[`${x}.${k}.tension`]) ?? num(v[`crudo.${x}.${k}.tension`]) ?? (k === 1 ? num(v[`${x}.tension`]) : null); return y !== null && y >= SIN_LUZ && y <= corte ? medido(y) : otra })
}

// ── Amperios ──
/** `alMenos`: pasa eso o más. */
interface Corriente { a: Con | Porque; fases: Con[] | null; alMenos?: boolean }
/** Una por fase, en su sitio. */
type Fases = (Con | undefined)[]
/** Los polos de un cable y si van a una carga que se anotó aparte, que puede ser de una fase o de dos. Nulo: nadie dijo de cuántos. */
interface Linea { polos: number | null; circuito: boolean; supone: Supuesto[] }
/**
 * De vatios a amperios. En alterna siempre se supone algo: que no hay motores pidiendo de más y, sin medir cada fase, que van a la par.
 * Las dos suposiciones se quedan cortas, nunca se pasan: la fase más cargada lleva esto o más. Solo un circuito entre dos fases de tres
 * puede llevar menos, si parte de lo suyo va a neutro.
 */
function amperios(w: Con | null, V: Voltaje | null, { polos: dichos, circuito, supone }: Linea, s: Servicio | null, porFase: Fases = [], leidas: Fases = [], unica?: Con, cortas = false): Corriente {
  const mayor = (X: Con[]) => X.reduce((a, b) => (b.valor > a.valor ? b : a)), polos = dichos ?? 0
  /** Las que hay, si están todas las que tiene que haber. */
  const todas = (X: Fases) => (polos && X.slice(0, polos).every((x) => x) && X.length ? X.filter((x) => x !== undefined) : null), A = todas(leidas), W = todas(porFase)
  // Sin luz y sin vatios no pasa nada: eso vale más que un cero que llega suponiendo algo.
  const sola = mejor(unica, unica || A ? (w?.valor === 0 && V && V.ff.valor < SIN_LUZ ? cuenta(0, [w]) : null) : null)
  if (A) {
    const F = A.map((x) => ({ ...x, valor: Math.abs(x.valor) })), de = F.length < 3 ? supone : []
    // Cuál es la más cargada depende de todas: si una se supone, la mayor también.
    const suya = de.length || F.some((x) => x.supone) ? cuenta(mayor(F).valor, F, de) : mayor(F)
    const a = mejor(suya, sola)!
    // Si lo que se midió aquí no es lo que dicen unas fases supuestas, esas fases son de otra cifra.
    return { a, fases: suya.supone && Math.abs(a.valor - suya.valor) > 0.05 + 0.02 * a.valor ? null : F, alMenos: cortas && a === suya && F.some((x) => !x.supone?.includes('potencia_aparente')) }
  }
  if (sola) return { a: sola, fases: null }
  if (!polos) return { a: 'falta_polos', fases: null }
  if (!w || !V) return { a: 'sin_lectura', fases: null }
  if (V.ff.valor < SIN_LUZ) return { a: w.valor === 0 ? cuenta(0, [w]) : 'luz_o_breaker', fases: null }
  // Entre dos fases de tres puede ser menos, y si los vatios salieron de unos amperios, también.
  const alMenos = !w.supone?.includes('vatios_de_amperios') && !(circuito && polos === 2 && nominal(s)[1] !== 2 * nominal(s)[0])
  if (polos > 1 && W) {
    const F = W.map((x, k) => { const v = V.fase[k] ?? unaFase(V); return cuenta(Math.abs(x.valor) / v.valor, [x, v], ['factor_potencia', ...supone]) })
    return { a: mayor(F), fases: F, alMenos }
  }
  const [v, veces] = divide(V, polos, circuito, s)
  return { a: cuenta(Math.abs(w.valor) / (v.valor * veces), [w, v], polos === 1 ? ['factor_potencia'] : ['factor_potencia', 'reparto_fases', ...supone]), fases: null, alMenos }
}
/** Entre qué se dividen los vatios. En dos fases de tres, lo que va a neutro da menos amperios que lo que va entre ellas: se toma eso. */
function divide(V: Voltaje, polos: number, circuito: boolean, s: Servicio | null): [Con, number] {
  const [fn, ff] = nominal(s)
  return polos === 1 ? [unaFase(V), 1] : polos === 3 ? [V.ff, RAIZ3] : circuito || ff === 2 * fn ? [V.ff, 1] : [unaFase(V), 2]
}

// ── Lo leído, puesto en su sitio ──
export class Momento {
  readonly g: Grafo
  readonly L: Lecturas
  readonly w: Flujo = new Map()
  /** Amperios de continua. */
  readonly a: Flujo = new Map()
  readonly wFase: Flujo[] = FASES.map(() => new Map())
  readonly aFase: Flujo[] = FASES.map(() => new Map())
  /** Amperios de alterna de quien da una sola cifra: la de la fase más cargada. */
  readonly aSola: Flujo = new Map()
  /** Los cables con amperios de un inversor que quizá solo divide sus vatios entre el voltaje: no cuentan lo que piden de más los motores. */
  readonly cortas: Flujo = new Map()
  readonly v = new Map<Id, Voltaje>()
  /** Cables detrás de algo que puede estar abierto, con cero voltios delante. */
  readonly tapados = new Set<Id>()
  readonly dc = new Set<Id>()
  /** Lo que se colocó suponiendo algo: va después, para no estropear lo seguro. */
  readonly #luego: [Id, Con][] = []
  readonly #luegoFase: [Id, Con][][] = FASES.map(() => [])
  readonly #bornes: Bornes = new Map()
  readonly #bornesA: Bornes = new Map()
  readonly #bornesFase: Bornes[] = FASES.map(() => new Map())
  readonly #bornesAFase: Bornes[] = FASES.map(() => new Map())
  readonly #bornesCortos: Bornes = new Map()
  /** Lo que ve el inversor que se lee. */
  readonly ve: Vista
  readonly lee: Pieza | undefined
  readonly varios: boolean
  /** Los que tienen monitoreo, aunque ahora no digan nada. */
  readonly conectados: Set<Pieza>
  /** Las entradas de los strings que nadie ha dicho de qué inversor son. */
  readonly sueltos: Set<string>
  /** La pinza de la entrada y, con varios inversores, el que la lee. */
  readonly deEntrada: Pieza | undefined
  readonly lector: Pieza | undefined
  /** Los cables a los que les falta lo de algún inversor, con lo que suman los demás si dice algo. */
  readonly parcial = new Map<Id, Van | null>()
  /** Los cables de los inversores que no se leen. */
  readonly callan = new Set<Id>()
  /** Con varios, qué es suyo de lo que dice cada uno. */
  readonly cada: ReadonlyMap<Id, Suyo>
  /** Los bornes de los que alguien da una cifra que no es la suya, o no se sabe si lo es. */
  readonly #dudan = new Map<string, Porque>()
  readonly #cuentan = { dc: { leidos: 0, de: 0 }, ac: { leidos: 0, de: 0 } }
  /** De dónde toman ahora el bypass y la transferencia, si se sabe o se supone. */
  readonly pares: Par[]
  /** Por donde se supone que no pasa nada porque la pieza toma de otro sitio: vale para la cuenta, no para enseñar un cero que nadie leyó. */
  #ocultos = new Set<Id>()

  constructor(g: Grafo, L: Lecturas) {
    this.g = g; this.L = L; this.lee = leido(g); this.varios = g.de('inversor').length > 1; this.conectados = new Set(conectados(g))
    this.ve = verCon(g, this.lee); this.deEntrada = pinzaDeEntrada(g); this.lector = this.varios ? lector(g) : this.lee
    this.sueltos = new Set(stringsSueltos(g).map((p) => `pv.${g.inst.strings.find((s) => s.id === p.string)?.mppt}`))
    this.cada = this.varios ? deCadaUno(g, L, this.sueltos) : new Map()
    this.#continua()
    this.#propias()
    for (const i of this.g.de('inversor')) if (L[i.id]) this.#inversor(i, L[i.id]!)
    // Una primera vuelta sin contar con ellos, para ver por cuál de sus entradas pasa corriente.
    const fijos = g.pares.filter((x) => !ELIGEN.has(g.piezas.get(x.pieza)!.clase)), f = new Map(this.w)
    if (fijos.length < g.pares.length) resolver(g, f, this.#bornes, fijos, { luego: this.#luego })
    this.pares = tomas(g, f)
    this.#voltajes()
    this.#resolver()
  }

  /** Lo que hay entre los paneles o la batería y el inversor. */
  #continua(): void {
    const { g } = this, cola = g.uniones().filter((u) => /\|(pv\.|bateria)/.test(u) || ['panel', 'bateria'].includes(g.pieza(u).clase)), visto = new Set(cola)
    for (let u = cola.pop(); u; u = cola.pop()) for (const c of g.en(u)) {
      this.dc.add(c.id)
      const q = g.otra(c, g.pieza(u).id), s = g.union(q, c)
      if (!visto.has(s) && g.piezas.get(q)!.clase !== 'inversor') { visto.add(s); cola.push(s) }
    }
  }
  /** El cable que manda en una pieza: por el que le llega o, si es de donde sale o junta varios, el que sale. Nulo si no hay uno solo. */
  suyo(p: Pieza): Cable | null {
    const C = this.g.suyos(p.id), llega = C.filter((c) => c.a === p.id), sale = C.filter((c) => c.de === p.id)
    if (llega.length > 1 && sale.length === 1 && (p.completo || ELIGEN.has(p.clase))) return sale[0]!
    return llega.length === 1 ? llega[0]! : !llega.length && C.length === 1 ? C[0]! : null
  }
  #propias(): void {
    for (const p of this.g.inst.piezas) {
      const v = this.L[p.id], c = v && p.clase !== 'inversor' ? this.suyo(p) : null
      if (!v || !c) continue
      const W = num(v['potencia']), A = num(v['corriente']), V = num(v['tension'])
      if (W !== null) this.w.set(c.id, medido(W))
      else if (this.dc.has(c.id) && A !== null && V !== null) this.#luego.unshift([c.id, cuenta(A * V, [])])
      if (A !== null) (this.dc.has(c.id) ? this.a : this.aSola).set(c.id, medido(A))
      FASES.forEach((k, i) => {
        const w = num(v[`${k}.potencia`]), a = num(v[`${k}.corriente`])
        if (w !== null) this.wFase[i]!.set(c.id, medido(w))
        if (a !== null) this.aFase[i]!.set(c.id, medido(a))
      })
    }
  }

  /** Lo que significa cada número del inversor depende de cómo esté conectada la casa. */
  #inversor(i: Pieza, v: Valores): void {
    const { g } = this, suyo = this.cada.get(i.id), borne = (x: string) => `${i.id}|${x}`, hay = (x: string) => g.en(borne(x)).length > 0
    const lee = (k: string) => { const n = num(v[k]); return n === null ? null : medido(n) }
    for (const u of g.bornes(i.id)) {
      const x = u.split('|')[1]!, S: Supuesto[] = this.sueltos.has(x) ? ['entrada_sola'] : [], es = (y: Con) => (S.length ? cuenta(y.valor, [y], S) : y)
      if (!x.startsWith('pv.') && x !== 'bateria') continue
      const V = lee(`${x}.tension`), A = lee(`${x}.corriente`), W = lee(`${x}.potencia`) ?? (V && A ? cuenta(V.valor * A.valor, []) : null)
      if (x === 'bateria' && suyo && (typeof suyo.bateria === 'string' || suyo.bateria?.supone?.includes('misma_bateria'))) {
        this.#dudan.set(u, 'bateria_compartida')
        // La cuenta sale bien donde se juntan: uno la lleva entera y los demás, nada. En el cable de cada uno no se enseña.
        if (typeof suyo.bateria !== 'string') { this.#bornes.set(u, suyo.bateria); if (A) this.#bornesA.set(u, cuenta(suyo.repite ? 0 : A.valor, [A], ['misma_bateria'])) }
        continue
      }
      if (W) this.#bornes.set(u, es(W))
      if (A) this.#bornesA.set(u, es(A))
    }
    const generador = lee('generador.potencia')
    if (generador) this.#bornes.set(borne('generador'), generador)

    const comprobada = (x: Con | null) => (x && suyo ? cuentaSuya(x, suyo.paneles) : x)
    const red = lee('red.potencia'), carga = comprobada(lee('carga.potencia')), salida = lee('inversor.potencia'), leeRespaldo = comprobada(lee('respaldo.potencia'))
    const { varios } = this, { fuera } = this.ve, pegada = g.de('pinza').find((x) => g.pegada(borne('red'), x.id)), pinza = pegada ?? (varios && this.lector !== i ? undefined : this.deEntrada)
    const conRespaldo = tieneRespaldo(g, i), vRed = alterna(g.inst.servicio, v, 'red.')?.ff.valor ?? null
    const fases = (base: string, total: Con): Fases | null => {
      const F = FASES.map((k) => num(v[`crudo.${base}.${k}.potencia`])), s = F.reduce<number>((a, b) => a + (b ?? 0), 0)
      // El signo de los datos crudos cambia de una marca a otra: vale el que cuadra con el total. Si no se distingue, no se usan.
      const signo = Math.abs(s) < QUIETO_W ? 0 : Math.abs(s - total.valor) < 1 + 0.02 * Math.abs(s) ? 1 : Math.abs(s + total.valor) < 1 + 0.02 * Math.abs(s) ? -1 : 0
      return signo ? F.map((x) => (x === null ? undefined : medido(x * signo))) : null
    }
    const enFases = (donde: Flujo[], id: string, F: Fases | null, signo = 1) => F?.forEach((x, k) => { if (x) donde[k]!.set(id, igual(x, signo)) })
    /**
     * La pinza decide qué son «red» y «consumo». A su lado, son lo que entra y lo que sale del inversor. En la entrada de la casa cuentan
     * también lo que cuelgue en medio. Si nadie dijo dónde va, se toma lo normal. Nulo: su consumo no es lo que sale por el respaldo.
     * Con varios inversores no se supone nada: varios pueden estar diciendo la misma calle.
     */
    const cerca: Supuesto[] | null = !g.de('calle').length || i.sinPinza || pegada ? []
      : varios ? null
      : !pinza ? ['pinza_en_inversor']
      : fuera.length || g.inst.piezas.some((x) => ELIGEN.has(x.clase)) || g.de('medidor').some((m) => m.directo === false) ? null : ['nada_antes']
    const p = pinza && this.suyo(pinza)
    if (p && red) {
      if (!this.w.has(p.id)) this.w.set(p.id, red)
      enFases(this.wFase, p.id, fases('red', red))
    } else if (red && hay('red') && conRespaldo && (cerca || !varios)) {
      this.#pon('red', i, red, cerca ?? [], fases('red', red))
    } else if (red && !conRespaldo && !i.sinPinza && !varios) {
      // En uno de solo inyección ese número solo puede venir de una pinza en la entrada, aunque nadie la haya anotado.
      for (const m of g.de('medidor')) for (const c of g.suyos(m.id)) if (c.de === m.id) this.#supon(c.id, red, ['pinza_en_entrada'], fases('red', red))
    }
    if (!conRespaldo && salida && hay('red')) {
      if (suyo && typeof suyo.sale === 'string') this.#dudan.set(borne('red'), suyo.sale)
      else this.#bornes.set(borne('red'), igual(suyo?.sale as Con | undefined ?? salida, -1))
    }
    // Un cero suelto no es de fiar: hay equipos que lo dan mientras esa línea lleva vatios. Vale si sus vatios también se leyeron y son cero, y
    // otra línea sí marca. Los de la calle los da la pinza: son los de este borne si está donde se supone.
    const enAmperios = (x: string, S: Supuesto[] = []) => {
      const A = FASES.map((k) => lee(`crudo.${x}.${k}.corriente`)), marca = A.some((a) => a?.valor), V = porLinea(g.inst.servicio, v, x)
      // Si en alguna línea hay más amperios que vatios entre voltios, los mide de verdad. Si no, hay equipos que hacen esa división. Suponiendo
      // dónde está la pinza no se sabe si esos vatios son de este borne.
      const mide = !S.length && A.some((a, n) => { const w = num(v[`crudo.${x}.${FASES[n]}.potencia`]), y = V[n]; return a && w !== null && y?.tipo === 'medido' && Math.abs(a.valor) * y.valor > Math.abs(w) * 1.02 + 3 })
      if (!mide) this.#bornesCortos.set(borne(x), medido(1))
      A.forEach((a, n) => {
        const s = x === 'respaldo' && !mide ? aparenteDe(v, FASES[n]!) : null, y = V[n]
        if (s && y) { this.#bornesAFase[n]!.set(borne(x), cuenta(s.va / y.valor, [y], s.antes ? ['potencia_aparente', 'aparente_de_antes'] : ['potencia_aparente'])); return }
        if (a && (a.valor || (marca && num(v[`crudo.${x}.${FASES[n]}.potencia`]) === 0))) this.#bornesAFase[n]!.set(borne(x), a.valor || !S.length ? a : cuenta(0, [a], S))
      })
    }
    if (hay('red') && cerca) enAmperios('red', cerca)
    if (!conRespaldo) return
    // El que cuenta los paneles de todos también cuenta lo que sale de todos.
    if (suyo?.grupo) { this.#dudan.set(borne('respaldo'), 'del_grupo'); return }
    enAmperios('respaldo')
    // Con luz, muchos dan un cero en el respaldo aunque estén alimentando la casa: ese cero no es una lectura.
    const respaldo = leeRespaldo && (leeRespaldo.valor > 0 || !hay('red') || (vRed !== null && vRed < SIN_LUZ)) ? leeRespaldo : null
    const suya = respaldo ?? (cerca && carga), S = respaldo ? [] : cerca ?? []
    if (!suya) return
    const F = fases('respaldo', suya) ?? (carga?.valor === suya.valor ? fases('carga', suya) : null)
    this.#pon('respaldo', i, igual(suya, -1), S, F?.map((x) => x && igual(x, -1)))
  }
  /** Lo que entra por un borne. Si hay que suponer algo se coloca después de lo seguro, en su cable. */
  #pon(x: string, i: Pieza, entra: Con, S: Supuesto[], F?: Fases | null): void {
    const u = `${i.id}|${x}`, C = this.g.en(u)
    if (!S.length) { this.#bornes.set(u, entra); F?.forEach((y, k) => { if (y) this.#bornesFase[k]!.set(u, y) }) }
    else if (C.length === 1) this.#supon(C[0]!.id, entra, S, F, C[0]!.a === i.id ? 1 : -1)
  }
  #supon(c: Id, w: Con, S: Supuesto[], F?: Fases | null, signo = 1): void {
    this.#luego.push([c, cuenta(w.valor * signo || 0, [w], S)])
    F?.forEach((y, k) => { if (y) this.#luegoFase[k]!.push([c, cuenta(y.valor * signo || 0, [y], S)]) })
  }

  #voltajes(): void {
    const { g } = this, s = g.inst.servicio, semillas: [Cable, Voltaje][] = [], vale = (V: Voltaje) => 4 * +(V.ff.tipo === 'medido') + 2 * +(V.ff.tipo === 'calculado') - (V.ff.supone?.length ?? 0)
    for (const p of g.inst.piezas) {
      const v = this.L[p.id], c = v && p.clase !== 'inversor' ? this.suyo(p) : null, V = v && num(v['tension'])
      const suyo = v && c && (this.dc.has(c.id) ? (V === null || V === undefined ? null : continua(medido(V))) : alterna(s, v, ''))
      if (!c || !suyo) continue
      // Cada aparato manda en su hilo, aunque a los vecinos les llegue uno mejor.
      for (const x of suyo.ff.valor < SIN_LUZ ? [c] : g.serie(c).cables) if (!this.v.has(x.id)) { const V = { ...suyo, propio: true }; this.v.set(x.id, V); semillas.push([x, V]) }
    }
    const comoCalle: [Cable, Voltaje][] = []
    for (const i of g.de('inversor')) for (const u of this.L[i.id] ? g.bornes(i.id) : []) {
      const v = this.L[i.id]!, x = u.split('|')[1]!, V = num(v[`${x}.tension`]), calle = x === 'respaldo' ? alterna(s, v, 'red.') : null
      let suyo = x.startsWith('pv.') || x === 'bateria' ? (V === null ? null : continua(medido(V))) : alterna(s, v, `${x}.`)
      // Con luz, el inversor le pasa a la casa lo que le llega. El cero del respaldo es de algunas marcas, no de la casa.
      if (x === 'respaldo' && suyo && suyo.ff.valor < SIN_LUZ && g.en(`${i.id}|red`).length && !(calle && calle.ff.valor < SIN_LUZ)) suyo = null
      if (suyo) for (const c of g.en(u)) semillas.push([c, suyo])
      else if (calle && calle.ff.valor >= SIN_LUZ) for (const c of g.en(u)) comoCalle.push([c, suponiendo(calle, ['salida_como_calle'])])
    }
    // Primero lo seguro, y de lo seguro lo mejor; después, lo que cruza una pieza de la que no se sabe la posición y lo que se supone.
    for (const [c, V] of semillas.sort((a, b) => vale(b[1]) - vale(a[1]))) this.#inunda(c, V, false)
    const cruza = () => [...this.v].map(([id, V]) => [g.cables.find((c) => c.id === id)!, V] as const).sort((a, b) => vale(b[1]) - vale(a[1])).forEach(([c, V]) => this.#inunda(c, V, true))
    cruza()
    for (const [c, V] of comoCalle) if (!this.v.has(c.id)) this.#inunda(c, V, true)
  }
  /** Lleva un voltaje a todo lo que está unido a ese cable. `supone`: también al otro lado de una transferencia o un bypass sin mirar. */
  #inunda(c0: Cable, V0: Voltaje, supone: boolean): void {
    const { g } = this, cola: [Cable, Voltaje][] = [[c0, V0]]
    if (!this.v.has(c0.id)) this.v.set(c0.id, V0)
    for (let x = cola.pop(); x; x = cola.pop()) {
      const [c, V] = x, cero = V.ff.valor < (this.dc.has(c.id) ? 10 : SIN_LUZ)
      for (const p of [c.de, c.a]) {
        const u = g.union(p, c), clase = g.pieza(u).clase, elige = ELIGEN.has(clase), par = this.pares.find((y) => y.pieza === p), S = (elige && par?.supone) || []
        if (['inversor', 'transformador'].includes(clase) || (elige && !par) || (S.length && !supone)) continue
        const sigue = elige ? (par!.a === c ? [par!.b] : par!.b === c ? [par!.a] : []) : g.en(u).filter((y) => y !== c)
        // Sin voltaje, detrás de un breaker no se sabe: o se fue la luz, o está abierto.
        if (cero && (CORTAN.has(clase) || elige)) { for (const y of sigue) this.#tapar(y, u); continue }
        for (const y of sigue) if (!this.v.has(y.id)) { const W = suponiendo({ ...V, propio: V.propio && clase !== 'tablero' }, S); this.v.set(y.id, W); cola.push([y, W]) }
      }
    }
  }
  #tapar(c: Cable, desde: string): void {
    if (this.v.has(c.id) || this.tapados.has(c.id)) return
    this.tapados.add(c.id)
    for (const p of [c.de, c.a]) { const u = this.g.union(p, c); if (u !== desde && this.g.pieza(u).clase !== 'inversor') for (const x of this.g.en(u)) this.#tapar(x, u) }
  }

  #resolver(): void {
    const { g, pares } = this, leido = new Map(this.w), luego = [...this.#luego, ...this.#porAmperios()]
    this.#ocultos = resolver(g, this.w, this.#bornes, pares, { luego })
    if (this.varios) this.#parciales(leido, luego)
    resolver(g, this.a, this.#bornesA, pares)
    this.wFase.forEach((f, k) => resolver(g, f, this.#bornesFase[k]!, pares, { luego: this.#luegoFase[k]!, vatios: this.w }))
    const midieron = this.aFase.map((f) => [...f.keys()])
    // Los amperios de alterna no se suman en un cruce: solo valen a lo largo del mismo hilo.
    this.aFase.forEach((f, k) => resolver(g, f, this.#bornesAFase[k]!, pares, { soloSerie: true, vatios: this.w }))
    // Los mismos cables a los que llegan esos amperios, salvo donde los mide otro aparato.
    for (const f of midieron) for (const c of f) this.cortas.set(c, medido(0))
    if (this.#bornesCortos.size) resolver(g, this.cortas, this.#bornesCortos, pares, { soloSerie: true, vatios: this.w })
    resolver(g, this.aSola, new Map(), pares, { soloSerie: true, vatios: this.w })
    for (const u of this.#dudan.keys()) if (this.#bornes.has(u)) for (const c of g.en(u)) for (const y of g.serie(c).cables) { this.w.delete(y.id); this.a.delete(y.id) }
  }
  /**
   * Lo que falta por culpa de un inversor que no se lee, y lo que suman los demás: la misma cuenta, con el suyo a cero. No es lo que lleva ese
   * cable, así que va aparte.
   */
  #parciales(f: Flujo, luego: [Id, Con][]): void {
    const { g } = this, bornes = new Map(this.#bornes)
    for (const i of g.de('inversor')) for (const x of ['bateria', tieneRespaldo(g, i) ? 'respaldo' : 'red']) {
      const u = `${i.id}|${x}`, C = g.en(u), n = this.#cuentan[x === 'bateria' ? 'dc' : 'ac']
      // Si uno da una cifra que no es la suya, los demás no son una parte de nada.
      if (!C.length || (this.#dudan.has(u) && !bornes.has(u))) continue
      n.de++
      if (C.every((c) => this.w.has(c.id))) { n.leidos++; continue }
      bornes.set(u, medido(0))
      for (const c of C) for (const y of g.serie(c).cables) this.callan.add(y.id)
    }
    if (!this.callan.size) return
    resolver(g, f, bornes, this.pares, { luego })
    for (const c of g.cables) {
      const x = f.get(c.id), n = this.#cuentan[this.dc.has(c.id) ? 'dc' : 'ac']
      if (!x || this.w.has(c.id) || this.callan.has(c.id) || !n.leidos) continue
      // La parte de cada batería de una suma incompleta no dice nada.
      this.parcial.set(c.id, x.supone?.includes('baterias_iguales') ? null : { valor: x.valor, ...n })
    }
  }
  /** Una pinza suelta que solo da amperios, en un circuito que solo gasta: sus vatios, más o menos. */
  #porAmperios(): [Id, Con][] {
    return this.g.inst.piezas.flatMap((p): [Id, Con][] => {
      const c = this.L[p.id] && p.clase !== 'inversor' ? this.suyo(p) : null, V = c && this.v.get(c.id), A = c && this.aSola.get(c.id), l = c && this.linea(c)
      if (!c || !V || !A || !l?.polos || !this.g.serie(c).puntas.some((u) => this.g.pieza(u).clase === 'carga')) return []
      const [v, veces] = divide(V, l.polos, l.circuito, this.g.inst.servicio)
      return [[c.id, cuenta(A.valor * v.valor * veces, [A, v], ['vatios_de_amperios', ...l.supone])]]
    })
  }

  /** Lo que diga alguna pieza de ese hilo; si no, los del servicio. El circuito de una carga anotada puede ser de uno o de dos: hay que decirlo. */
  linea(c: Cable): Linea {
    const { g } = this, s = g.inst.servicio, P = [...new Set(g.serie(c).cables.flatMap((x) => [x.de, x.a]))].map((x) => g.piezas.get(x)!)
    const dicho = P.find((p) => p.polos && CORTAN.has(p.clase))?.polos, circuito = P.some((p) => p.clase === 'carga' && !p.resto) && P.some((p) => p.clase === 'tablero')
    return { ...this.entrada(), circuito, ...(dicho ? { polos: dicho, supone: [] } : circuito && { polos: null }) }
  }
  /** Lo que llega a la casa entera. */
  entrada(): Linea { const s = this.g.inst.servicio; return { polos: polosDe(s), circuito: false, supone: s?.fases || s?.voltaje ? [] : ['servicio_120_240'] } }

  /** Por qué falta y, si es por un inversor que no se lee, lo que suman los demás. */
  no(c: Cable): Valor {
    const van = this.parcial.get(c.id), v = falta(van === undefined ? this.porque(c) : 'faltan_inversores')
    return van && v.valor === null ? { ...v, van } : v
  }
  /** Lo mismo en un tablero al que le llegan varios: lo que entra por los que se saben. */
  noEn(p: Pieza, hace: Cable[]): Valor {
    const sin = hace.filter((c) => !this.w.has(c.id)), n = this.#cuentan[hace[0] && this.dc.has(hace[0].id) ? 'dc' : 'ac'], de = (c: Cable) => this.w.get(c.id)?.valor ?? this.parcial.get(c.id)?.valor ?? 0
    if (!sin.length || !n.leidos || !sin.every((c) => this.callan.has(c.id) || this.parcial.has(c.id))) return falta(this.porque(sin[0] ?? hace[0] ?? this.g.suyos(p.id)[0]!))
    return { valor: null, motivo: 'incompleto', porque: 'faltan_inversores', van: { valor: hace.reduce((s, c) => s + Math.max(0, de(c) * (c.a === p.id ? 1 : -1)), 0), ...n } }
  }
  /** Si acaba en un borne del que no se sabe lo suyo, o donde se junta con otros. */
  #duda(puntas: readonly string[]): Porque | undefined {
    for (const [u, porque] of this.#dudan) if (puntas.includes(u) || (!u.endsWith('|red') && this.g.en(u).some((c) => this.g.serie(c).puntas.some((x) => puntas.includes(x))))) return porque
    return undefined
  }
  porque(c: Cable): Porque {
    const { g, lee } = this, s = g.serie(c, true), i = s.puntas.map((u) => g.pieza(u)).find((p) => p.clase === 'inversor')
    if (!Object.keys(this.L).length) return g.de('monitoreo').length ? 'sin_lectura' : 'sin_monitoreo'
    if (i && !this.L[i.id]) return i === lee || this.conectados.has(i) ? 'sin_lectura' : 'sin_monitoreo'
    if (this.#ocultos.has(c.id)) return 'no_lo_ve'
    const duda = this.#duda(s.puntas)
    if (duda) return duda
    // Un string del que nadie ha dicho a qué inversor llega.
    if (this.varios && this.dc.has(c.id) && !i && s.puntas.some((u) => g.pieza(u).clase === 'panel') && this.sueltos.size) return 'falta_inversor'
    if (this.dc.has(c.id)) return s.puntas.some((u) => /\|pv\./.test(u) && g.en(u).length > 1) ? 'comparten_entrada' : 'sin_lectura'
    if (i && s.puntas.some((u) => /\|(respaldo|generador)$/.test(u))) return 'sin_lectura'
    for (const b of g.de('bypass')) {
      const toma = this.pares.find((x) => x.pieza === b.id), llega = g.alcanza([b.id])
      if ((!toma || (b.puesto && toma.supone!.includes('como_se_anoto'))) && llega.has(c.de) && llega.has(c.a)) return toma ? 'bypass_puesto' : 'quizas_bypass'
    }
    const dePinza: Porque = this.varios && this.deEntrada ? 'falta_pinza_de' : 'falta_pinza'
    if (this.varios && i) return this.ve.medidor === null ? dePinza : 'no_lo_ve'
    if (this.ve.consumo === null && s.puntas.some((u) => g.pieza(u).clase === 'carga')) return dePinza
    if (!s.puntas.some((u) => ['calle', 'medidor'].includes(g.pieza(u).clase) || u.endsWith('|red'))) return 'no_lo_ve'
    if (this.ve.medidor) return 'sin_lectura'
    return g.de('medidor').some((m) => m.directo === false) ? 'cuelga_antes' : (lee || this.varios) && this.ve.medidor === null ? dePinza : 'no_lo_ve'
  }

  /** Todo lo de un hilo, visto con los polos y el tope de quien pregunta. */
  pasa(c: Cable, l: Linea, tope: Con | Porque): Pasa {
    const { polos } = l
    const suyos = this.#ocultos.has(c.id) ? undefined : this.w.get(c.id)
    // Una carga no da corriente: si la resta sale negativa, algo de lo supuesto no era así.
    const w = suyos && !(suyos.valor < 0 && this.g.piezas.get(c.a)!.clase === 'carga') ? suyos : null, V = this.v.get(c.id) ?? null, dc = this.dc.has(c.id), suma = this.no(c), no = suma.valor === null ? falta(suma.porque) : suma
    const A = this.a.get(c.id), propia = mejor(A && { ...A, valor: Math.abs(A.valor) }, dc && w && V && V.ff.valor > 0 ? cuenta(Math.abs(w.valor) / V.ff.valor, [w, V.ff]) : null)
    const sola = this.aSola.get(c.id), { a, fases, alMenos }: Corriente = dc
      ? { a: propia ?? 'sin_lectura', fases: null }
      : amperios(w, V, l, this.g.inst.servicio, this.wFase.map((f) => f.get(c.id)), this.aFase.map((f) => f.get(c.id)), sola && igual(sola, Math.sign(sola.valor)), !!this.cortas.get(c.id)?.valor)
    const corriente: Valor = typeof a !== 'string' ? a : !w || a === 'sin_lectura' ? no : falta(a)
    const v = V && (polos === 1 ? unaFase(V) : polos === null && !dc && V.ff.valor >= SIN_LUZ ? falta('falta_polos') : V.ff), x = w?.valor ?? (dc && A ? A.valor : null)
    return {
      potencia: w ?? suma,
      tension: v ?? (this.tapados.has(c.id) ? falta('luz_o_breaker') : no),
      corriente, fases, ...(alMenos && corriente.valor !== null && { alMenos: true as const }),
      sentido: x === null ? null : Math.abs(x) < (w ? QUIETO_W : 0.1) ? 'quieto' : x > 0 ? 'ida' : 'vuelta',
      uso: typeof tope === 'string' ? falta(tope) : corriente.valor === null ? corriente : cuenta(corriente.valor / tope.valor, [corriente, tope]),
      viva: V ? V.ff.valor >= (dc ? 10 : SIN_LUZ) : null,
    }
  }
}

const NADA = (porque: Porque, tope: Porque = 'no_aplica'): Pasa => ({ potencia: falta(porque), tension: falta(porque), corriente: falta(porque), fases: null, sentido: null, uso: falta(tope), viva: null })
const limpia = (p: Pasa): Pasa => ({ ...p, potencia: redondo(p.potencia, 1), tension: redondo(p.tension, 1), corriente: redondo(p.corriente), fases: p.fases?.map((x) => redondo(x)) ?? null, uso: redondo(p.uso, 3) })
const COMPARAN = new Set(['breaker', 'fusible', 'seccionador', 'tablero', 'medidor', 'transferencia'])

/** De cuánto es una pieza: lo anotado o, en la batería, lo de su ficha. */
export function tope(g: Grafo, p: Pieza): Con | Porque {
  if (p.clase === 'calle') return g.inst.servicio?.amperios ? cuenta(g.inst.servicio.amperios, []) : 'falta_amperios'
  if (p.clase === 'bateria') { const t = equipoDe(g, p)?.tecnica; return t?.tipo === 'bateria' && t.corrienteMaxA ? cuenta(t.corrienteMaxA, []) : 'no_aplica' }
  return !COMPARAN.has(p.clase) ? 'no_aplica' : p.amperios ? cuenta(p.amperios * (p.cuantos ?? 1), []) : 'falta_amperios'
}

/** Con lo leído en un momento, qué se puede decir de cada pieza y de cada cable. Sin lecturas, `{}`: todo sale ausente, con su porqué. */
export const ahora = (inst: Instalacion, lecturas: Lecturas): Ahora & { casa: Valor } => en(new Grafo(inst), lecturas)
/** Lo mismo con el grafo ya hecho, para mirar muchos momentos seguidos. */
export function en(g: Grafo, lecturas: Lecturas): Ahora & { casa: Valor } {
  const m = new Momento(g, lecturas), { inst } = g, piezas: Ahora['piezas'] = {}, cables: Ahora['cables'] = {}
  for (const c of g.cables) cables[c.id] = deCable(m, c)
  for (const c of inst.cables) cables[c.id] ??= { ...NADA('no_aplica'), caidaV: falta('no_aplica'), caida: falta('no_aplica') }
  for (const p of inst.piezas) piezas[p.id] = dePieza(m, p)
  return { piezas, cables, casa: redondo(casa(m, lecturas), 1), ...(m.varios && { planta: planta(m) }) }
}
export function deCable(m: Momento, c: Cable): PasaCable {
  const l = m.linea(c), { polos } = l, p = m.pasa(c, l, aguantaCable(c) ?? 'falta_cable'), ohmios = ohmiosPorMetro(c)
  let caidaV: Valor = falta('falta_largo'), caida = caidaV
  if (ohmios && c.largoM) {
    caidaV = p.corriente.valor === null ? p.corriente : cuenta(p.corriente.valor * ohmios * c.largoM * (polos === 3 && !m.dc.has(c.id) ? RAIZ3 : 2), [p.corriente], ['cable_caliente'])
    caida = caidaV.valor === null ? caidaV : p.tension.valor ? cuenta(caidaV.valor / p.tension.valor, [caidaV, p.tension]) : p.tension.valor === null ? p.tension : falta('luz_o_breaker')
  }
  return { ...limpia(p), caidaV: redondo(caidaV), caida: redondo(caida, 4) }
}
export function dePieza(m: Momento, p: Pieza): Pasa {
  const { g, L } = m, c = m.suyo(p), C = g.suyos(p.id), t = tope(g, p), vacia = Object.keys(L).length ? 'no_aplica' : g.de('monitoreo').length ? 'sin_lectura' : 'sin_monitoreo'
  if (p.clase === 'inversor') {
    const W = num(L[p.id]?.['inversor.potencia']), e = equipoDe(g, p)?.tecnica, kw = e?.tipo === 'inversor' ? e.potenciaKw : null, suya = m.cada.get(p.id)?.sale, w = W === null || typeof suya === 'string' ? null : suya ?? medido(W)
    const no: Porque = typeof suya === 'string' ? suya : L[p.id] || p === m.lee || m.conectados.has(p) ? (g.de('monitoreo').length || L[p.id] ? 'sin_lectura' : 'sin_monitoreo') : 'sin_monitoreo'
    return limpia({ ...NADA('no_aplica'), potencia: w ?? falta(no), uso: !kw ? falta('no_aplica') : w ? cuenta(Math.abs(w.valor) / (kw * 1000), [w]) : falta(no) })
  }
  if (!C.length) return NADA('no_aplica')
  if (c) return limpia(m.pasa(c, m.linea(c), t))
  if (p.clase === 'tablero') return limpia(barra(m, p, C, t))
  // Un seccionador de varios polos: cada uno lleva lo suyo, y solo la suma de vatios dice algo.
  const W = C.filter((x) => x.a === p.id).map((x) => m.w.get(x.id))
  return limpia({ ...NADA(vacia), potencia: W.length && W.every((x) => x !== undefined) ? cuenta(W.reduce((s, x) => s + x!.valor, 0), W as Con[]) : falta(m.porque(C[0]!)), uso: falta('no_aplica') })
}
/** Lo que suman los paneles y las baterías de todos los inversores. Si falta uno no hay total: solo lo que van sumando los demás. */
function planta(m: Momento): Planta {
  const { g, L } = m, I = g.de('inversor')
  const total = (P: Pieza[], de: (p: Pieza) => Con | null): Valor => {
    const X = P.map(de), hay = X.filter((x) => x !== null), suma = hay.reduce((s, x) => s + x.valor, 0)
    if (!P.length) return falta('no_aplica')
    if (hay.length === P.length) return redondo(P.length === 1 ? hay[0]! : cuenta(suma, hay), 1)
    return hay.length ? redondo({ valor: null, motivo: 'incompleto', porque: 'faltan_inversores', van: { valor: suma, leidos: hay.length, de: P.length } }, 1) : falta(g.de('monitoreo').length || Object.keys(L).length ? 'sin_lectura' : 'sin_monitoreo')
  }
  const da = (k: 'paneles' | 'bateria') => (p: Pieza) => { const x = m.cada.get(p.id)![k]; return typeof x === 'string' ? null : x }, C = [...m.cada.values()]
  return {
    // De uno sin strings anotados no se espera nada; pero si produce, cuenta.
    paneles: total(I.filter((p) => m.cada.get(p.id)!.conPaneles || da('paneles')(p)), da('paneles')),
    bateria: C.some((x) => typeof x.bateria === 'string') ? falta('bateria_compartida') : total(I.filter((p) => g.en(`${p.id}|bateria`).length || da('bateria')(p)?.valor), da('bateria')),
    // Leído es que contesta y se saben sus paneles.
    inversores: { leidos: I.filter((i) => { const x = m.cada.get(i.id)!; return dice(L, i.id) && (!x.conPaneles || x.paneles) }).length, de: I.length },
  }
}

/** Un tablero al que le llega por varios sitios: lo que entra por todos. Lo que va solo a cargas no entra, así que no hace falta saberlo. */
function barra(m: Momento, p: Pieza, C: Cable[], t: Con | Porque): Pasa {
  const { g } = m, gasta = (c: Cable) => [...g.alcanza([g.otra(c, p.id)], (x) => x === p)].every((x) => !['calle', 'generador', 'inversor', 'bateria', 'panel'].includes(g.piezas.get(x)!.clase))
  const hace = C.filter((c) => !gasta(c)), sabe = hace.map((c) => m.w.get(c.id)), v = C.map((c) => m.v.get(c.id)).find((x) => x), viva = v ? v.ff.valor >= SIN_LUZ : null
  if (!hace.length || sabe.some((x) => !x)) return { ...NADA(m.porque(hace[0] ?? C[0]!), typeof t === 'string' ? t : m.porque(hace[0] ?? C[0]!)), ...(m.varios && { potencia: m.noEn(p, hace) }), tension: v?.ff ?? falta('sin_lectura'), viva }
  const w = cuenta(hace.reduce((s, c, k) => s + Math.max(0, sabe[k]!.valor * (c.a === p.id ? 1 : -1)), 0), sabe as Con[])
  const { a } = amperios(w, v ?? null, m.entrada(), g.inst.servicio), corriente = typeof a === 'string' ? falta(a) : a
  return {
    potencia: w, tension: v?.ff ?? falta('sin_lectura'), corriente, fases: null, sentido: w.valor < QUIETO_W ? 'quieto' : 'ida', viva,
    uso: typeof t === 'string' ? falta(t) : corriente.valor === null ? corriente : cuenta(corriente.valor / t.valor, [corriente, t]),
  }
}

/** Si ese inversor dijo algo. */
const dice = (L: Lecturas, i: Id): boolean => Object.values(L[i] ?? {}).some((x) => num(x) !== null)
/** Lo que gasta la casa entera: la suma de sus cargas o, si el inversor la ve toda, lo que él dice. */
/**
 * Con varios, lo que gasta la casa: lo que entra por la pinza más lo que saca cada inversor. Si alguno no da una salida que valga, más lo de
 * paneles, batería y planta eléctrica; ahí va dentro lo que se pierde en los inversores.
 */
function entreTodos(m: Momento, supone: Supuesto[]): Con | Porque | null {
  const { g, L } = m, I = g.de('inversor'), P = planta(m), por = (x: Cable | null) => (x ? m.w.get(x.id) : undefined)
  if (!I.some((i) => dice(L, i.id))) return null
  if (P.inversores.leidos < P.inversores.de) return 'faltan_inversores'
  // Una planta eléctrica que no va a su borne ocupa el sitio de la calle. Con las dos, `casa` ya miró que la transferencia tome de la calle.
  const suelta = g.de('generador').filter((x) => ![...g.alcanza([x.id])].some((y) => (g.piezas.get(y)!.clase === 'transferencia' && g.de('calle').length) || (g.piezas.get(y)!.clase === 'inversor' && g.en(`${y}|generador`).length)))
  type Parte = Con | Porque
  const leida = (x: Con | undefined): Parte => x ?? 'sin_lectura', de = (v: Valor): Parte[] => (v.valor !== null ? [v] : v.porque === 'no_aplica' ? [] : [v.porque])
  const calle: Parte[] = !g.de('calle').length ? [] : [m.lector ? leida(por(m.suyo(m.deEntrada!))) : m.deEntrada ? 'falta_pinza_de' : 'falta_pinza']
  const fiable = I.every((i) => m.cada.get(i.id)!.suma)
  const genera = I.flatMap((i): Parte[] => { const x = num(L[i.id]?.['generador.potencia']); return x !== null ? [medido(x)] : g.en(`${i.id}|generador`).length ? ['sin_lectura'] : [] })
  const X: Parte[] = [...calle, ...suelta.map((x) => leida(por(m.suyo(x)))), ...(fiable ? I.map((i) => leida(m.cada.get(i.id)!.sale as Con)) : [...de(P.paneles), ...de(P.bateria), ...genera])]
  const no = X.find((x) => typeof x === 'string'), hay = X.filter((x) => typeof x !== 'string')
  return no ?? cuenta(Math.max(0, hay.reduce((s, x) => s + x.valor, 0)), hay, fiable ? supone : [...supone, 'sin_perdidas'])
}
export function casa(m: Momento, L: Lecturas): Valor {
  const { g, lee, ve } = m, C = g.de('carga').map((p) => m.suyo(p)), W = C.map((c) => c && m.w.get(c.id)), v = lee && L[lee.id], n = v ? num(v['carga.potencia']) : null
  // Lo que cuelgue antes del inversor o del primer tablero también es de la casa, y nadie lo ve.
  const M = g.de('medidor'), S: Supuesto[] = M.some((x) => !x.directo) ? ['nada_antes'] : [], suma = (X: (Con | null | undefined)[]) => (X.length && X.every((x) => x) ? (X.length === 1 ? X[0]! : cuenta(X.reduce((s, x) => s + x!.valor, 0), X as Con[])) : null)
  if (M.some((x) => x.directo === false)) return falta(v || (m.varios && g.de('inversor').some((i) => L[i.id])) ? 'cuelga_antes' : g.de('monitoreo').length ? 'sin_lectura' : 'sin_monitoreo')
  const abiertos = g.uniones().some((u) => g.abierto(g.pieza(u).id) && !m.dc.has(g.en(u)[0]!.id)), bypass = g.de('bypass').flatMap((b) => g.suyos(b.id).filter((c) => c.de === b.id))
  // La pinza de la entrada no ve lo que da un generador: si se ve que toma de él, su cuenta no vale.
  const T = g.pares.filter((x) => g.piezas.get(x.pieza)!.clase === 'transferencia').map((x) => m.pares.find((y) => y.pieza === x.pieza && y.a === x.a)), deCalle = T.every((x) => x), transferencia = T.flatMap((x) => x?.supone ?? [])
  const entera = m.varios && deCalle ? entreTodos(m, transferencia) : null
  const sabe = mejor(
    abiertos ? null : suma(W),
    // Toda la casa sale por el inversor.
    ve.fuera.length ? null : suma((bypass.length ? bypass : g.de('inversor').flatMap((i) => g.en(`${i.id}|respaldo`))).map((c) => m.w.get(c.id))),
    // Lo que el inversor llama consumo, con la pinza en la entrada.
    v && n !== null && deCalle && !m.varios && m.deEntrada ? (transferencia.length ? cuenta(n, [], transferencia) : medido(n)) : null,
    entera && typeof entera !== 'string' ? entera : null,
  )
  if (sabe) return S.length ? cuenta(sabe.valor, [sabe], S) : sabe
  if (m.varios && deCalle) {
    if (typeof entera === 'string') return falta(entera)
  }
  const sin = C.find((c, k) => c && !W[k])
  return sin ? m.no(sin) : falta(v ? 'no_lo_ve' : g.de('monitoreo').length ? 'sin_lectura' : 'sin_monitoreo')
}

/** Lo leído por el monitoreo, puesto en el inversor al que está conectado. Con varios, `porInversor` trae lo de cada uno, por su equipo. */
export function lecturasDe(inst: Instalacion, valores: Valores | null, otras: Lecturas = {}, porInversor?: Readonly<Record<Id, Valores>> | null): Lecturas {
  const g = new Grafo(inst), i = leido(g), I = g.de('inversor')
  // El que calla va vacío. Y si una línea de la ficha son varios iguales, no se sabe de cuál es lo leído.
  if (porInversor && I.length > 1) return { ...otras, ...Object.fromEntries(I.map((p) => [p.id, (p.equipo && I.filter((x) => x.equipo === p.equipo).length === 1 && porInversor[p.equipo]) || {}])) }
  return valores && i ? { ...otras, [i.id]: valores } : otras
}
