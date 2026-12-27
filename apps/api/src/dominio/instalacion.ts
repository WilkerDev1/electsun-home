/**
 * La instalación de una casa se rehace cada vez: lo que sale de la ficha con la plantilla y, encima, todo lo que alguien anotó, por la
 * hora en que lo hizo. Así da lo mismo en qué orden lleguen los cambios hechos sin señal, y repetir uno no lo cuenta dos veces.
 * Lo que no encuentra dónde ir no se pierde: sale aparte. Puro: ni base ni reloj.
 */
import type { Api } from '@electsun/contratos'
import { insertar, plantilla, quitar, revisar, type Cable, type Equipo, type Id, type Instalacion, type Pieza, type Servicio, type StringPV } from '@electsun/instalacion'

type SinSuyo<T> = T extends unknown ? Omit<T, 'id' | 'cuando'> : never
export type Que = SinSuyo<Api.CambioInstalacion>
export interface Hecho<Q = Que> { id: string; cuando: number; quien: string; cambio: Q }
export interface Como extends Omit<Api.ComoEs, 'tipo' | 'pinzaDe'> {}

export interface Partida {
  tipo: Api.ComoEs['tipo']
  /** Con el identificador de siempre: el del primero, si se fue cambiando por otros. */
  equipos: Equipo[]
  strings: StringPV[]
  conLink: boolean
  /** Lo que se sabe del voltaje, que se guarda en la ficha. */
  red: Pick<Servicio, 'voltaje' | 'fases'> | null
  /** El circuito anotado antes de que hubiera piezas. */
  circuito: readonly Api.TramoAnotado[]
  inicioDia: (dia: string) => number
}
export interface Rehecha {
  inst: Instalacion
  como: Como
  servicioAnotado: { quien: string; cuando: number } | null
  sueltos: { hecho: Hecho; porque: string }[]
  /** Los que otro deshizo. */
  deshechos: Set<string>
  /** Lo que decía antes cada anotación. */
  antes: Map<string, Record<string, unknown>>
}

/** El orden de los hechos: por su hora y, a la misma, siempre igual. */
export const enOrden = (a: { cuando: number; id: string }, b: { cuando: number; id: string }) => a.cuando - b.cuando || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Un `deshacer` también se puede deshacer: vale el último que habló. */
export function losDeshechos(hechos: Hecho[]): Set<string> {
  const fuera = new Set<string>()
  for (const h of hechos.filter((x) => x.cambio.que === 'deshacer').sort(enOrden).reverse()) if (h.cambio.que === 'deshacer' && !fuera.has(h.id)) fuera.add(h.cambio.cambio)
  return fuera
}

const NADIE: Como = { casa: null, generador: null, bypass: null, pinza: null }
const SIN_SERVICIO: Servicio = { voltaje: null, fases: null, amperios: null, medicionNeta: null }

/** La de partida: solo la plantilla, sin nada anotado. */
export const dePlantilla = (p: Partida, c: Como, servicio: Servicio | null = null): Instalacion => plantilla({
  tipo: p.tipo, casa: c.casa ?? undefined, generador: c.generador === 'no' ? null : c.generador, bypass: c.bypass ?? false, pinza: c.pinza,
  monitoreo: p.conLink, servicio, equipos: p.equipos, strings: p.strings,
})

/** El cable y la protección de un tramo del circuito de antes, en esta casa. Nulo si aquí no lo hay. */
export function sitioDe(inst: Instalacion, t: Pick<Api.TramoAnotado, 'tramo' | 'stringId'>): { cable: Id; protege: Id | null } | null {
  const hay = (id: Id) => (inst.piezas.some((p) => p.id === id) ? id : null)
  const llega = (a: Id) => inst.cables.find((c) => c.a === a), sale = (de: Id) => inst.cables.find((c) => c.de === de)
  const de = (c: Cable | undefined, protege: Id | null) => (c ? { cable: c.id, protege: protege && hay(protege) } : null)
  switch (t.tramo) {
    case 'string': return de(sale(`string:${t.stringId}`), `fusible:${t.stringId}`)
    case 'bateria': return de(sale('breaker-bateria'), 'breaker-bateria')
    case 'calle': return de(llega('principal'), 'principal')
    // En uno de solo inyección lo que sale del inversor va a su breaker.
    case 'salida': return hay('salida') ? de(llega('salida'), 'salida') : de(llega('breaker-inversor'), 'breaker-inversor')
    case 'casa': return de(llega('carga') ?? llega('casa'), null)
    case 'generador': return de(sale('generador'), 'breaker-generador')
    case 'datos': return de(sale('monitoreo'), null)
  }
}

/** Lo que el circuito de antes dice de cada pieza, como si se hubiera anotado aquí ese día. */
const delCircuito = (p: Partida, base: Instalacion): Hecho[] => p.circuito.flatMap((t): Hecho[] => {
  const sitio = sitioDe(base, t), x = { cuando: p.inicioDia(t.fecha), quien: t.anotadoPor ?? '' }, id = `circuito:${t.tramo}:${t.stringId ?? ''}`
  if (!sitio) return []
  return [
    ...(t.calibre !== null || t.tipo !== null ? [{ ...x, id: `${id}:cable`, cambio: { que: 'cable' as const, cable: sitio.cable, datos: { ...(t.calibre !== null && { calibre: t.calibre }), ...(t.tipo !== null && { tipo: t.tipo }) } } }] : []),
    ...(t.proteccionA !== null && sitio.protege ? [{ ...x, id: `${id}:pieza`, cambio: { que: 'pieza' as const, pieza: sitio.protege, datos: { amperios: t.proteccionA } } }] : []),
  ]
})

const DE_LA_FICHA = new Set(['equipo', 'quitar_equipo', 'string', 'quitar_string'])
const esDeFicha = (p: Pieza) => !!p.equipo || !!p.string || p.clase === 'monitoreo'
const clavesMal = (inst: Instalacion) => new Set(revisar(inst).map((x) => `${x.donde}|${x.que}`))

/** Pone y quita sin más. Nulo si lo que queda no se puede leer. */
export function armar(inst: Instalacion, x: { piezas: Pieza[]; cables: Cable[]; quita: Id[] }): Instalacion | null {
  const fuera = new Set(x.quita), mezcla = <T extends { id: Id }>(hay: T[], nuevas: T[]): T[] => {
    const N = new Map(nuevas.map((n) => [n.id, n])), quedan = hay.filter((h) => !fuera.has(h.id)).map((h) => { const n = N.get(h.id); N.delete(h.id); return n ? { ...h, ...n } : h })
    return [...quedan, ...N.values()]
  }
  const nueva: Instalacion = { ...inst, piezas: mezcla(inst.piezas, x.piezas), cables: mezcla(inst.cables, x.cables) }
  const antes = clavesMal(inst)
  return [...clavesMal(nueva)].some((m) => !antes.has(m)) ? null : nueva
}

export function rehacer(p: Partida, hechos: readonly Hecho[]): Rehecha {
  const todos = [...hechos].sort(enOrden), deshechos = losDeshechos(todos), antes = new Map<string, Record<string, unknown>>()
  const valen = todos.filter((h) => !deshechos.has(h.id) && h.cambio.que !== 'deshacer' && !DE_LA_FICHA.has(h.cambio.que))

  const como: Como = { ...NADIE }, servicio: Servicio = { ...SIN_SERVICIO }
  let servicioAnotado: Rehecha['servicioAnotado'] = null
  const mezclar = (h: Hecho, donde: object, datos: object) => {
    const previo: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(datos)) { previo[k] = (donde as Record<string, unknown>)[k] ?? null; (donde as Record<string, unknown>)[k] = v }
    antes.set(h.id, previo)
  }
  // Cómo es el sistema va antes que nada: de ello sale el dibujo sobre el que se pone lo demás.
  for (const h of valen) {
    if (h.cambio.que === 'como') { const { tipo: _, pinzaDe: _p, ...datos } = h.cambio.datos; mezclar(h, como, datos) }
    if (h.cambio.que === 'servicio') { mezclar(h, servicio, h.cambio.datos); servicioAnotado = { quien: h.quien, cuando: h.cuando } }
  }
  Object.assign(servicio, { voltaje: p.red?.voltaje ?? null, fases: p.red?.fases ?? null })
  const hayServicio = Object.values(servicio).some((v) => v !== null && v !== undefined)
  let inst = dePlantilla(p, como, hayServicio ? servicio : null)

  /** Cuándo se dijo cada campo: lo que se aplica tarde no pisa lo más nuevo. */
  const dicho = new Map<string, Hecho>()
  const anotar = <T extends Pieza | Cable>(lista: T[], clase: 'p' | 'c', id: Id, h: Hecho, datos: object): T[] | null => {
    const x = lista.find((y) => y.id === id)
    if (!x) return null
    const nuevo = { ...x } as Record<string, unknown>, previo: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(datos)) {
      const clave = `${clase}|${id}|${k}`, ya = dicho.get(clave)
      if (ya && enOrden(ya, h) > 0) continue
      previo[k] = nuevo[k] ?? null
      dicho.set(clave, h)
      if (v === null) delete nuevo[k]
      else nuevo[k] = v
    }
    antes.set(h.id, previo)
    if (!x.anotado || x.anotado.cuando <= h.cuando) nuevo.anotado = { quien: h.quien, cuando: h.cuando }
    return lista.map((y) => (y === x ? (nuevo as unknown as T) : y))
  }
  const firma = (h: Hecho) => ({ anotado: { quien: h.quien, cuando: h.cuando } })
  /** Nulo: hecho. Si no, por qué no se pudo, de momento. */
  const aplicar = (h: Hecho): string | null => {
    const c = h.cambio
    switch (c.que) {
      case 'pieza': { const piezas = anotar(inst.piezas, 'p', c.pieza, h, c.datos); if (!piezas) return 'Esa pieza no está en el dibujo.'; inst = { ...inst, piezas }; return null }
      case 'cable': { const cables = anotar(inst.cables, 'c', c.cable, h, c.datos); if (!cables) return 'Ese cable no está en el dibujo.'; inst = { ...inst, cables }; return null }
      case 'insertar': {
        if (!inst.cables.some((x) => x.id === c.cable)) return 'El cable donde iba no está en el dibujo.'
        if (inst.piezas.some((x) => x.id === c.pieza.id) || inst.cables.some((x) => x.id === c.nuevo)) return 'Ya hay otra con ese identificador.'
        const nueva = insertar(inst, c.cable, { ...limpia(c.pieza), ...firma(h) } as Pieza, c.nuevo)
        // Entre dos bornes, por ejemplo, no cabe cualquier pieza.
        const mal = clavesMal(inst); if ([...clavesMal(nueva)].some((m) => !mal.has(m))) return 'Ahí no puede ir.'
        inst = nueva; return null
      }
      case 'armar': {
        if (inst.piezas.some((x) => c.quita.includes(x.id) && esDeFicha(x))) return 'Lo de la ficha se quita en la ficha.'
        const nueva = armar(inst, { quita: c.quita, piezas: c.piezas.map((x) => ({ ...limpia(x), ...firma(h) }) as Pieza), cables: c.cables.map((x) => ({ ...limpia(x), ...firma(h) }) as Cable) })
        if (!nueva) return 'Con eso algún cable se queda sin una de sus dos piezas, o va al revés.'
        inst = nueva; return null
      }
      case 'quitar': {
        const x = inst.piezas.find((y) => y.id === c.pieza)
        if (!x) return 'Esa pieza no está en el dibujo.'
        if (esDeFicha(x)) return 'Lo de la ficha se quita en la ficha.'
        const nueva = quitar(inst, c.pieza)
        if (!nueva) return 'De ella cuelgan varios cables: antes hay que mover lo que cuelga.'
        inst = nueva; return null
      }
      default: return null
    }
  }
  // Una vuelta en orden y, mientras algo encuentre su sitio, otra con lo que quedó: un reloj atrasado no separa una pieza de lo que se anotó de ella.
  let esperan: { hecho: Hecho; porque: string }[] = [...delCircuito(p, inst), ...valen.filter((h) => h.cambio.que !== 'como' && h.cambio.que !== 'servicio')].sort(enOrden).map((hecho) => ({ hecho, porque: '' }))
  for (let n = -1; n !== esperan.length;) {
    n = esperan.length
    esperan = esperan.flatMap(({ hecho }) => { const porque = aplicar(hecho); return porque ? [{ hecho, porque }] : [] })
  }
  // Quitar lo que ya no está no le falta a nadie.
  const hay = new Set(inst.piezas.map((x) => x.id))
  return { inst, como, servicioAnotado, deshechos, antes, sueltos: esperan.filter(({ hecho: { cambio: c } }) => c.que !== 'quitar' || hay.has(c.pieza)) }
}
/** Un campo nulo es que no se sabe: no se guarda. */
const limpia = <T extends object>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined)) as T

/** De dónde sale el identificador de cada equipo en el dibujo: si se cambió por otro, el sitio es el mismo y sigue llamándose igual. */
export function raices(equipos: readonly { id: string; reemplazaA: string | null; retirado: Date | null; orden: number }[]): Map<string, string> {
  const E = new Map(equipos.map((e) => [e.id, e])), usadas = new Set<string>(), R = new Map<string, string>()
  for (const e of equipos.filter((x) => !x.retirado).sort((a, b) => a.orden - b.orden || (a.id < b.id ? -1 : 1))) {
    let raiz = e.id
    for (let x: typeof e | undefined = e, n = 0; x?.reemplazaA && n < 100; n++) { x = E.get(x.reemplazaA); if (!x?.retirado) break; raiz = x.id }
    if (usadas.has(raiz)) raiz = e.id
    usadas.add(raiz); R.set(e.id, raiz)
  }
  return R
}

const IGUAL = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const DEL_SITIO = new Set(['id', 'clase', 'equipo', 'string', 'inversor', 'anotado', 'de', 'a', 'puerto'])
/** Lo que alguien cambió de una vez en pantalla, dicho como cambios sueltos: así lo que llegue tarde de otro no se pierde. */
export function diferencia(antes: Instalacion, despues: { piezas: Pieza[]; cables: Cable[]; servicio: Servicio | null }): Que[] {
  const Q: Que[] = [], P = new Map(antes.piezas.map((x) => [x.id, x])), C = new Map(antes.cables.map((x) => [x.id, x]))
  const campos = (a: object, b: object) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !DEL_SITIO.has(k) && !IGUAL((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])).map((k) => [k, (b as Record<string, unknown>)[k] ?? null]))
  const sin = <T extends { anotado?: unknown }>({ anotado: _, ...x }: T) => x
  const piezas = despues.piezas.filter((x) => !P.has(x.id)).map(sin), cables = despues.cables.filter((x) => { const y = C.get(x.id); return !y || y.de !== x.de || y.a !== x.a || y.puerto !== x.puerto }).map(sin)
  const quedan = new Set([...despues.piezas, ...despues.cables].map((x) => x.id)), quita = [...P.keys(), ...C.keys()].filter((id) => !quedan.has(id))
  if (piezas.length || cables.length || quita.length) Q.push({ que: 'armar', piezas: piezas as never, cables, quita })
  for (const x of despues.piezas) { const y = P.get(x.id), datos = y && campos(y, x); if (datos && Object.keys(datos).length) Q.push({ que: 'pieza', pieza: x.id, datos }) }
  for (const x of despues.cables) { const y = C.get(x.id), datos = y && campos(y, x); if (datos && Object.keys(datos).length) Q.push({ que: 'cable', cable: x.id, datos }) }
  const s = campos(antes.servicio ?? SIN_SERVICIO, despues.servicio ?? SIN_SERVICIO)
  if ('voltaje' in s || 'fases' in s) Object.assign(s, { voltaje: despues.servicio?.voltaje ?? null, fases: despues.servicio?.fases ?? null })
  if (Object.keys(s).length) Q.push({ que: 'servicio', datos: s })
  return Q
}

// ── La red de la ficha, vista como el servicio de la instalación ──

const VOLTAJES = { '120/240': [240, 120], '120/208': [208, 120], '277/480': [480, 277] } as const
/** Solo si es claramente uno de los tres. A una de 127/220, o de 240 sin neutro, no se le pone otro nombre. */
export function servicioDe(red: Api.Acometida | null): Partida['red'] {
  if (!red) return null
  const cerca = (v: number | null, n: number) => v !== null && Math.abs(v - n) <= n * 0.04
  const voltaje = (Object.keys(VOLTAJES) as (keyof typeof VOLTAJES)[]).find((k) => cerca(red.tensionFasesV, VOLTAJES[k][0]) && cerca(red.tensionNeutroV, VOLTAJES[k][1])) ?? null
  return { voltaje, fases: red.fases }
}
export const acometidaDe = (s: { voltaje: keyof typeof VOLTAJES; fases: 1 | 3 }, antes: Api.Acometida | null): Api.EntradaAcometida =>
  ({ tensionFasesV: VOLTAJES[s.voltaje][0], tensionNeutroV: VOLTAJES[s.voltaje][1], fases: s.fases, frecuenciaHz: antes?.frecuenciaHz ?? 60 })
