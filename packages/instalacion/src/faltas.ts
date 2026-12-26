/**
 * Qué falta por anotar y qué se gana. No hay una lista de importancia: se prueba a anotar cada cosa, con unas lecturas cualquiera, y se
 * cuenta lo que aparece. Lo primero es lo que más abre por cada dato que hay que ir a mirar.
 */
import { ahora, nominal } from './ahora.ts'
import { cableAnotado, hilos, protege } from './avisos.ts'
import { Grafo } from './grafo.ts'
import { veElMedidor } from './medidor.ts'
import { limites } from './pasivo.ts'
import { insertar } from './plantilla.ts'
import type { Cable, Clase, Id, Instalacion, Lecturas, Pieza, Servicio, Supuesto, Tecnica, Valores } from './tipos.ts'
import { equipoDe, leido } from './vista.ts'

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
/** Cada cosa que se sabe, y menos cuanto más se supone. */
function sabe(inst: Instalacion, L: Lecturas, conLectura: boolean): Map<string, number> {
  const a = ahora(inst, L), R = new Map<string, number>(), g = new Grafo(inst), pon = (k: string, x: number) => R.set(k, x)
  for (const grupo of [a.piezas, a.cables]) for (const [id, p] of Object.entries(grupo)) {
    for (const c of CAMPOS) { const v = p[c]; if (v.valor !== null) pon(`${id}.${c}`, 1 - resta(v.supone)) }
    if ('caida' in p && (p as { caida: { valor: number | null } }).caida.valor !== null) pon(`${id}.caida`, 0.5)
  }
  if (a.casa.valor !== null) pon('casa', 2 - resta(a.casa.supone))
  const ve = Object.keys(L).length ? veElMedidor(inst) : 'sin_monitoreo', m = g.de('medidor')[0]
  if (m && conLectura && typeof ve !== 'string') pon(`${m.id}.marca`, 2 - resta(ve) - (inst.servicio?.medicionNeta == null ? 0.1 : 0))
  // Sin monitoreo, lo que se gana es saber cuánto aguanta cada cosa y cuánto se compra.
  for (const [id, X] of Object.entries(limites(inst))) for (const x of X) pon(`${id}.limite.${x.que}`, 0.3)
  if (m && conLectura) pon(`${m.id}.comprado`, 0.3)
  for (const h of hilos(g)) if (protege(g, h)) for (const p of h.cortan) pon(`${p.id}.protege`, 1)
  return R
}

/** Unas lecturas cualquiera, con todo lo que un inversor así podría dar. */
function cualquiera(inst: Instalacion): Lecturas {
  // El voltaje, de una fase a neutro: así lo da la mayoría.
  const g = new Grafo(inst), i = leido(g), [fn] = nominal(inst.servicio), v: Record<string, number> = {}
  if (!i || !g.de('monitoreo').length) return {}
  const respaldo = g.en(`${i.id}|respaldo`).length > 0
  for (const u of g.bornes(i.id)) {
    const x = u.split('|')[1]!
    if (x.startsWith('pv.')) Object.assign(v, { [`${x}.tension`]: 350, [`${x}.corriente`]: 8, [`${x}.potencia`]: 2800 })
    if (x === 'bateria') Object.assign(v, { 'bateria.tension': 52, 'bateria.corriente': 20, 'bateria.potencia': 1040 })
    if (x === 'red') v['red.tension'] = fn
    if (x === 'respaldo') Object.assign(v, { 'respaldo.tension': fn, 'respaldo.potencia': 2500, 'carga.potencia': 2500 })
    if (x === 'generador') Object.assign(v, { 'generador.tension': fn, 'generador.potencia': 900 })
  }
  v['inversor.potencia'] = 2300
  if (respaldo || g.de('pinza').length) Object.assign(v, { 'red.potencia': 700, 'carga.potencia': 2500 })
  return { [i.id]: v satisfies Valores }
}

const FICHA: Record<string, Tecnica> = {
  inversor: { tipo: 'inversor', potenciaKw: 8, mpptMinV: null, mpptMaxV: null, entradas: 2, tensionMaxV: null, corrientePorEntradaA: null },
  bateria: { tipo: 'bateria', capacidadKwh: 5, tensionV: 51.2, corrienteMaxA: 100 },
}
const DE_CUANTO = new Set<Clase>(['breaker', 'fusible', 'tablero', 'transferencia', 'medidor'])

export function faltas(inst: Instalacion, { conLectura = false }: { conLectura?: boolean } = {}): Falta[] {
  const g = new Grafo(inst), L = cualquiera(inst), hoy = sabe(inst, L, conLectura), i = leido(g), todas: (Falta & { peso: number; lleva: number })[] = []
  const lleva = ahora(inst, L)
  const vivo = Object.keys(L).length > 0, carga = vivo ? 'Ver qué tan cargado va' : 'Saber cuánto aguanta'
  const prueba = (donde: Falta['donde'], datos: string[], gana: string, con: Instalacion, { siempre = false, lectura = conLectura, base = hoy } = {}) => {
    const luego = sabe(con, cualquiera(con), lectura), abre = [...luego].filter(([k, x]) => !k.startsWith('+') && x > (base.get(k) ?? 0) + 1e-9), peso = abre.reduce((s, [k, x]) => s + x - (base.get(k) ?? 0), 0) / Math.max(1, datos.length)
    if (abre.length || siempre) todas.push({ donde, datos, gana, abre: abre.map(([k]) => k), peso, lleva: Math.abs((lleva.piezas[donde] ?? lleva.cables[donde])?.potencia.valor ?? 0) })
  }
  const pieza = (p: Pieza, x: Partial<Pieza>): Instalacion => ({ ...inst, piezas: inst.piezas.map((y) => (y.id === p.id ? { ...y, ...x } : y)) })
  const servicio = (x: Partial<Servicio>): Instalacion => ({ ...inst, servicio: { voltaje: null, fases: null, amperios: null, medicionNeta: null, ...inst.servicio, ...x } })

  if (i && !g.de('monitoreo').length) prueba(i.id, ['monitoreo'], 'Ver en vivo lo que pasa por cada pieza', { ...inst, piezas: [...inst.piezas, { id: '+monitoreo', clase: 'monitoreo', nombre: 'Monitoreo' }], cables: [...inst.cables, { id: '+datos', de: '+monitoreo', a: i.id, puerto: 'datos' }] })
  if (!inst.servicio?.voltaje) prueba('servicio', ['voltaje', 'fases'], 'Que los amperios no dependan de suponer 120/240 V', servicio({ voltaje: '120/240', fases: 1 }))
  if (g.de('calle').length && !inst.servicio?.amperios) prueba('servicio', ['amperios'], vivo ? 'Ver qué tan cargada va la acometida' : 'Saber cuánto aguanta la acometida', servicio({ amperios: 200 }))
  if (g.de('medidor').length && inst.servicio?.medicionNeta == null) prueba('servicio', ['medicionNeta'], 'Saber cómo cuenta el medidor lo entregado', servicio({ medicionNeta: true }), { lectura: true, base: sabe(inst, L, true) })
  if (i && !i.sinPinza && !g.de('pinza').length && g.de('calle').length) {
    // Se prueban los dos sitios y cuenta el que más abre: aún no se sabe cuál es.
    const sitios = [g.en(`${i.id}|respaldo`).length ? g.en(`${i.id}|red`)[0] : undefined, g.cables.find((c) => g.piezas.get(c.de)!.clase === 'medidor')]
    for (const c of sitios) if (c) prueba(i.id, ['pinza'], 'Saber si su consumo es el de toda la casa y si se puede seguir el medidor', insertar(inst, c.id, { id: '+pinza', clase: 'pinza', nombre: 'Pinza' }, '+cable'))
  }
  for (const p of inst.piezas) {
    if (DE_CUANTO.has(p.clase) && !p.amperios) prueba(p.id, ['amperios'], p.clase === 'breaker' ? `${carga} y si protege su cable` : carga, pieza(p, { amperios: 100 }))
    if (p.clase === 'breaker' && !p.polos) prueba(p.id, ['polos'], 'Saber sus amperios', pieza(p, { polos: 2 }))
    if (p.clase === 'medidor' && p.directo == null) prueba(p.id, ['directo'], 'Saber si cuelga algo antes del inversor, que él no vería', pieza(p, { directo: true }))
    if (p.clase === 'medidor' && !conLectura) prueba(p.id, ['lectura'], vivo ? 'Seguir lo que debería marcar' : 'Saber cuánto se compra a la calle', inst, { lectura: true })
    if (p.clase === 'transferencia' && p.posicion == null) { const c = g.pares.find((x) => x.pieza === p.id); if (c) prueba(p.id, ['posicion'], 'Saber si toma de la calle o del generador', pieza(p, { posicion: c.a.de })) }
    const e = equipoDe(g, p)
    if (e && !e.tecnica && FICHA[p.clase]) prueba(p.id, ['modelo'], 'Comparar lo que hace con lo que da su ficha', { ...inst, equipos: inst.equipos.map((x) => (x.id === e.id ? { ...x, tecnica: FICHA[p.clase]! } : x)) })
    if (['protector', 'tierra'].includes(p.clase) && !p.visto) prueba(p.id, ['visto'], 'Saber cómo estaba la última vez', inst, { siempre: true })
  }
  for (const c of g.cables) {
    // Los de la calle al medidor son de la distribuidora: ni se anotan ni se cambian.
    if (g.piezas.get(c.de)!.clase === 'calle') continue
    const lleno: Partial<Cable> = { calibre: c.calibre ?? '3/0 AWG', material: c.material ?? 'cobre', largoM: c.largoM ?? 10 }
    const datos = [...(cableAnotado(c) || c.aguantaA ? [] : ['calibre', 'material'].filter((k) => !c[k as 'calibre'])), ...(c.largoM ? [] : ['largoM'])]
    if (datos.length) prueba(c.id, datos, datos.includes('calibre') || datos.includes('material') ? vivo ? `${carga} y cuánto voltaje pierde` : carga : 'Ver cuánto voltaje pierde', { ...inst, cables: inst.cables.map((x) => (x.id === c.id ? { ...x, ...lleno } : x)) })
  }
  const orden = todas.sort((a, b) => b.peso - a.peso || b.lleva - a.lleva)
  return orden.filter((f, k) => orden.findIndex((x) => x.donde === f.donde && x.datos.join() === f.datos.join()) === k).map(({ peso: _, lleva: __, ...f }) => f)
}
