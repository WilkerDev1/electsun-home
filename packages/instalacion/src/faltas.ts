/**
 * Qué falta por anotar y qué se gana. No hay una lista de importancia: se prueba a anotar cada cosa, con unas lecturas cualquiera, y se
 * cuenta lo que aparece. Lo primero es lo que más abre por cada dato que hay que ir a mirar.
 */
import { casa, deCable, dePieza, Momento, nominal } from './ahora.ts'
import { cableAnotado, hilos, protege } from './avisos.ts'
import { Grafo } from './grafo.ts'
import { veElMedidor } from './medidor.ts'
import { limitesDe } from './pasivo.ts'
import { insertar } from './plantilla.ts'
import type { Cable, Clase, Id, Instalacion, Lecturas, Pasa, PasaCable, Pieza, Servicio, Supuesto, Tecnica, Valores } from './tipos.ts'
import { equipoDe, leido, lector, pinzaDeEntrada, stringsSueltos } from './vista.ts'

export interface Falta {
  /** La pieza o el cable. `servicio`, lo de la calle. */
  donde: Id | 'servicio'
  /** Los campos que faltan ahí. `lectura`: anotar lo que marca el medidor. `monitoreo`: conectarlo. `pinza`: dónde va. */
  datos: string[]
  gana: string
  /** Lo que aparece o deja de ser una suposición: `cable.uso`, `medidor.marca`… */
  abre: string[]
}

const CAMPOS = ['potencia', 'tension', 'corriente', 'uso'] as const
/** Lo que resta suponer algo. Que dos aparatos cuenten lo mismo no se quita anotando nada, y lo anotado un día es mejor que nada. */
const resta = (S: readonly Supuesto[] = []) => S.reduce((s, x) => s + (x === 'cuentan_igual' ? 0 : x === 'como_se_anoto' ? 0.05 : 0.1), 0)
/** Las piezas, los cables y los hilos que se miran. */
interface Trozo { piezas: readonly Pieza[]; cables: readonly Cable[]; hilos: ReturnType<typeof hilos> }
/** Lo que se gana con una lectura del medidor. */
function delMedidor({ g, L }: Momento): [string, number][] {
  const medidor = g.de('medidor')[0], ve = medidor && Object.keys(L).length ? veElMedidor(g.inst) : 'sin_monitoreo'
  return medidor ? [...(typeof ve === 'string' ? [] : [[`${medidor.id}.marca`, 2 - resta(ve) - (g.inst.servicio?.medicionNeta == null ? 0.1 : 0)] as [string, number]]), [`${medidor.id}.comprado`, 0.3]] : []
}
/** Cada cosa que se sabe de ese trozo, y menos cuanto más se supone. */
function sabe({ m, conLectura, t }: { m: Momento; conLectura: boolean; t?: Trozo }): Map<string, number> {
  const { g, L } = m, { inst } = g, R = new Map<string, number>(), pon = (k: string, x: number) => R.set(k, x)
  const mira = (id: Id, p: Pasa | PasaCable) => {
    for (const c of CAMPOS) { const v = p[c]; if (v.valor !== null) pon(`${id}.${c}`, 1 - resta(v.supone)) }
    if ('caida' in p && p.caida.valor !== null) pon(`${id}.caida`, 0.5)
  }
  for (const p of t?.piezas ?? inst.piezas) mira(p.id, dePieza(m, p))
  for (const c of t?.cables ?? g.cables) mira(c.id, deCable(m, c))
  if (!t) {
    const total = casa(m, L)
    if (total.valor !== null) pon('casa', 2 - resta(total.supone))
    if (conLectura) for (const [k, x] of delMedidor(m)) pon(k, x)
  }
  // Sin monitoreo, lo que se gana es saber cuánto aguanta cada cosa y cuánto se compra.
  for (const [id, X] of Object.entries(limitesDe(g, t))) for (const x of X) pon(`${id}.limite.${x.que}`, 0.3)
  for (const h of t?.hilos ?? hilos(g)) if (protege(g, h)) for (const p of h.cortan) pon(`${p.id}.protege`, 1)
  return R
}

/** Unas lecturas cualquiera, con todo lo que un inversor así podría dar. */
function cualquiera(inst: Instalacion): Lecturas {
  // El voltaje, de una fase a neutro: así lo da la mayoría.
  const g = new Grafo(inst), I = g.de('inversor'), una = leido(g)
  if (!g.de('monitoreo').length) return {}
  if (I.length > 1) { const suya = lector(g); return Object.fromEntries(I.map((i, k) => [i.id, deUno(g, i, k, i === suya || g.de('pinza').some((p) => g.pegada(`${i.id}|red`, p.id)))])) }
  return una ? { [una.id]: deUno(g, una, 0, true) } : {}
}
/** `k`: para que no parezca que todos leen la misma batería. `calle`: si se sabe que lo que dice de ella es suyo. */
function deUno(g: Grafo, i: Pieza, k: number, calle: boolean): Valores {
  const [fn] = nominal(g.inst.servicio), v: Record<string, number> = {}
  const respaldo = g.en(`${i.id}|respaldo`).length > 0
  for (const u of g.bornes(i.id)) {
    const x = u.split('|')[1]!
    if (x.startsWith('pv.')) Object.assign(v, { [`${x}.tension`]: 350, [`${x}.corriente`]: 8, [`${x}.potencia`]: 2800 })
    if (x === 'bateria') Object.assign(v, { 'bateria.tension': 52, 'bateria.corriente': 20 + k, 'bateria.potencia': 52 * (20 + k) })
    if (x === 'red') v['red.tension'] = fn
    if (x === 'respaldo') Object.assign(v, { 'respaldo.tension': fn, 'respaldo.potencia': 2500, 'carga.potencia': 2500 })
    if (x === 'generador') Object.assign(v, { 'generador.tension': fn, 'generador.potencia': 900 })
  }
  v['inversor.potencia'] = 2300
  if (calle && (respaldo || g.de('pinza').length)) Object.assign(v, { 'red.potencia': 700, 'carga.potencia': 2500 })
  return v
}

const FICHA: Record<string, Tecnica> = {
  inversor: { tipo: 'inversor', potenciaKw: 8, mpptMinV: null, mpptMaxV: null, entradas: 2, tensionMaxV: null, corrientePorEntradaA: null },
  bateria: { tipo: 'bateria', capacidadKwh: 5, tensionV: 51.2, corrienteMaxA: 100 },
}
const DE_CUANTO = new Set<Clase>(['breaker', 'fusible', 'tablero', 'transferencia', 'medidor'])

export function faltas(inst: Instalacion, { conLectura = false }: { conLectura?: boolean } = {}): Falta[] {
  const g = new Grafo(inst), L = cualquiera(inst), m = new Momento(g, L), hoy = sabe({ m, conLectura }), conMarca = conLectura ? hoy : new Map([...hoy, ...delMedidor(m)]), varios = g.de('inversor').length > 1, i = leido(g), todas: (Falta & { peso: number; lleva: number })[] = []
  const vivo = Object.keys(L).length > 0, carga = vivo ? 'Ver qué tan cargado va' : 'Saber cuánto aguanta'
  const lleva = (id: Id): number => { const p = g.piezas.get(id), c = g.cables.find((x) => x.id === id); return Math.abs((p ? dePieza(m, p) : c ? deCable(m, c) : null)?.potencia.valor ?? 0) }
  const pon = (donde: Falta['donde'], datos: string[], gana: string, luego: Map<string, number>, base = hoy, siempre = false) => {
    const abre = [...luego].filter(([k, x]) => !k.startsWith('+') && x > (base.get(k) ?? 0) + 1e-9), peso = abre.reduce((s, [k, x]) => s + x - (base.get(k) ?? 0), 0) / Math.max(1, datos.length)
    if (abre.length || siempre) todas.push({ donde, datos, gana, abre: abre.map(([k]) => k), peso, lleva: lleva(donde) })
  }
  const prueba = (donde: Falta['donde'], datos: string[], gana: string, con: Instalacion, { lectura = conLectura, base = hoy } = {}) => pon(donde, datos, gana, sabe({ m: new Momento(new Grafo(con), cualquiera(con)), conLectura: lectura }), base)
  // Anotar de cuánto es algo no cambia lo que pasa por ningún sitio: basta con mirar otra vez esa pieza o ese hilo.
  const H = hilos(g), nada: Trozo = { piezas: [], cables: [], hilos: [] }, delHilo = (q: Pieza) => H.filter((h) => h.cortan.some((x) => x.id === q.id)).map((h) => ({ ...h, cortan: h.cortan.map((x) => (x.id === q.id ? q : x)) }))
  const deCerca = (donde: Id, datos: string[], gana: string, t: Trozo) => pon(donde, datos, gana, sabe({ m, conLectura, t }))
  const conPieza = (p: Pieza, x: Partial<Pieza>, f: (nueva: Pieza) => void) => { const nueva = { ...p, ...x }; g.piezas.set(p.id, nueva); try { f(nueva) } finally { g.piezas.set(p.id, p) } }
  const pieza = (p: Pieza, x: Partial<Pieza>): Instalacion => ({ ...inst, piezas: inst.piezas.map((y) => (y.id === p.id ? { ...y, ...x } : y)) })
  const servicio = (x: Partial<Servicio>): Instalacion => ({ ...inst, servicio: { voltaje: null, fases: null, amperios: null, medicionNeta: null, ...inst.servicio, ...x } })

  if (!varios && i && !g.de('monitoreo').length) prueba(i.id, ['monitoreo'], 'Ver en vivo lo que pasa por cada pieza', { ...inst, piezas: [...inst.piezas, { id: '+monitoreo', clase: 'monitoreo', nombre: 'Monitoreo' }], cables: [...inst.cables, { id: '+datos', de: '+monitoreo', a: i.id, puerto: 'datos' }] })
  if (!inst.servicio?.voltaje) prueba('servicio', ['voltaje', 'fases'], 'Que los amperios no dependan de suponer 120/240 V', servicio({ voltaje: '120/240', fases: 1 }))
  if (g.de('calle').length && !inst.servicio?.amperios) prueba('servicio', ['amperios'], vivo ? 'Ver qué tan cargada va la acometida' : 'Saber cuánto aguanta la acometida', servicio({ amperios: 200 }))
  if (g.de('medidor').length && inst.servicio?.medicionNeta == null) prueba('servicio', ['medicionNeta'], 'Saber cómo cuenta el medidor lo entregado', servicio({ medicionNeta: true }), { lectura: true, base: conMarca })
  if (varios && !g.de('monitoreo').length) { const I = g.de('inversor'); prueba(I[0]!.id, ['monitoreo'], 'Ver en vivo lo que pasa por cada pieza', { ...inst, piezas: [...inst.piezas, { id: '+monitoreo', clase: 'monitoreo', nombre: 'Monitoreo' }], cables: [...inst.cables, ...I.map((x) => ({ id: `+datos:${x.id}`, de: '+monitoreo', a: x.id, puerto: 'datos' as const }))] }) }
  if (varios && g.de('calle').length && !lector(g)) {
    const I = g.de('inversor'), ya = pinzaDeEntrada(g), sitio = g.cables.find((c) => g.piezas.get(c.de)!.clase === 'medidor'), gana = 'Saber lo que entra de la calle y lo que gasta la casa'
    // Da igual con cuál se pruebe: lo que abre es lo mismo.
    if (ya) prueba(ya.id, ['pinzaDe'], gana, pieza(ya, { inversor: I[0]!.id }))
    else if (sitio && !g.de('pinza').length && I.some((x) => !x.sinPinza)) prueba(I[0]!.id, ['pinza'], gana, insertar(inst, sitio.id, { id: '+pinza', clase: 'pinza', nombre: 'Pinza', inversor: I[0]!.id }, '+cable'))
  }
  // Si produce, cuenta en el total; pero no se sabe de qué strings ni si se lee entero.
  if (varios) for (const x of g.de('inversor')) if (!g.bornes(x.id).some((u) => u.includes('|pv.'))) pon(x.id, ['strings'], 'Saber lo que da cada string, si tiene', new Map(), hoy, true)
  for (const p of stringsSueltos(g)) {
    const s = g.serie(g.suyos(p.id)[0] ?? { id: '', de: p.id, a: p.id }), P = new Set(s.cables.flatMap((c) => [c.de, c.a]))
    pon(p.id, ['inversor'], 'Saber lo que da y de qué entrada es', new Map(Object.keys(L).length ? [...P, ...s.cables.map((c) => c.id)].flatMap((id) => ['potencia', 'tension', 'corriente'].map((k) => [`${id}.${k}`, 1] as const)) : []), hoy, true)
  }
  if (!varios && i && !i.sinPinza && !g.de('pinza').length && g.de('calle').length) {
    // Se prueban los dos sitios y cuenta el que más abre: aún no se sabe cuál es.
    const sitios = [g.en(`${i.id}|respaldo`).length ? g.en(`${i.id}|red`)[0] : undefined, g.cables.find((c) => g.piezas.get(c.de)!.clase === 'medidor')]
    for (const c of sitios) if (c) prueba(i.id, ['pinza'], 'Saber si su consumo es el de toda la casa y si se puede seguir el medidor', insertar(inst, c.id, { id: '+pinza', clase: 'pinza', nombre: 'Pinza' }, '+cable'))
  }
  for (const p of inst.piezas) {
    if (DE_CUANTO.has(p.clase) && !p.amperios) conPieza(p, { amperios: 100 }, (q) => deCerca(p.id, ['amperios'], p.clase === 'breaker' ? `${carga} y si protege su cable` : carga, { ...nada, piezas: [q], hilos: delHilo(q) }))
    if (p.clase === 'breaker' && !p.polos) conPieza(p, { polos: 2 }, () => {
      const C = new Set(g.suyos(p.id).flatMap((c) => g.serie(c).cables)), P = new Set([p.id, ...[...C].flatMap((c) => [c.de, c.a])])
      deCerca(p.id, ['polos'], 'Saber sus amperios', { ...nada, piezas: inst.piezas.filter((x) => P.has(x.id)).map((x) => g.piezas.get(x.id)!), cables: g.cables.filter((c) => C.has(c)) })
    })
    if (p.clase === 'medidor' && p.directo == null) prueba(p.id, ['directo'], 'Saber si cuelga algo antes del inversor, que él no vería', pieza(p, { directo: true }))
    if (p.clase === 'medidor' && !conLectura) pon(p.id, ['lectura'], vivo ? 'Seguir lo que debería marcar' : 'Saber cuánto se compra a la calle', conMarca)
    if (p.clase === 'transferencia' && p.posicion == null) { const c = g.pares.find((x) => x.pieza === p.id); if (c) prueba(p.id, ['posicion'], 'Saber si toma de la calle o del generador', pieza(p, { posicion: c.a.de })) }
    const e = equipoDe(g, p)
    if (e && !e.tecnica && FICHA[p.clase]) prueba(p.id, ['modelo'], 'Comparar lo que hace con lo que da su ficha', { ...inst, equipos: inst.equipos.map((x) => (x.id === e.id ? { ...x, tecnica: FICHA[p.clase]! } : x)) })
    if (['protector', 'tierra'].includes(p.clase) && !p.visto) pon(p.id, ['visto'], 'Saber cómo estaba la última vez', new Map(), hoy, true)
  }
  for (const c of g.cables) {
    // Los de la calle al medidor son de la distribuidora: ni se anotan ni se cambian.
    if (g.piezas.get(c.de)!.clase === 'calle') continue
    const lleno: Partial<Cable> = { calibre: c.calibre ?? '3/0 AWG', material: c.material ?? 'cobre', largoM: c.largoM ?? 10 }
    const datos = [...(cableAnotado(c) || c.aguantaA ? [] : ['calibre', 'material'].filter((k) => !c[k as 'calibre'])), ...(c.largoM ? [] : ['largoM'])]
    if (datos.length) deCerca(c.id, datos, datos.includes('calibre') || datos.includes('material') ? vivo ? `${carga} y cuánto voltaje pierde` : carga : 'Ver cuánto voltaje pierde', { ...nada, cables: [{ ...c, ...lleno }], hilos: H.filter((h) => h.cables.includes(c)).map((h) => ({ ...h, cables: h.cables.map((x) => (x === c ? { ...x, ...lleno } : x)) })) })
  }
  const orden = todas.sort((a, b) => b.peso - a.peso || b.lleva - a.lleva)
  return orden.filter((f, k) => orden.findIndex((x) => x.donde === f.donde && x.datos.join() === f.datos.join()) === k).map(({ peso: _, lleva: __, ...f }) => f)
}
