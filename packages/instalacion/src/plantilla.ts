/** De «cómo es el sistema» y sus equipos a una instalación dibujable. Nada de lo que pone está anotado: ni un amperaje ni un calibre. */
import { delManual, type Lleva } from './fabricante.ts'
import { Grafo } from './grafo.ts'
import type { Cable, Equipo, Fuente, Id, Instalacion, Pieza, Puerto, Servicio, StringPV } from './tipos.ts'
import { equipoDe, pinzaDeEntrada } from './vista.ts'

export interface Modelo {
  tipo: 'hibrido' | 'inyeccion' | 'aislado'
  /** En un híbrido, qué pasa por el inversor. Lo normal es toda la casa. */
  casa?: 'toda' | 'respaldo'
  /** Dónde se conecta: a su borne del inversor, al de la calle, o a una transferencia antes de todo. */
  generador?: 'inversor' | 'red' | 'transferencia' | null
  bypass?: boolean
  /** Dónde va la pinza del inversor. Nulo: nadie lo ha dicho. */
  pinza?: 'inversor' | 'entrada' | 'no' | null
  /** Con varios inversores y la pinza en la entrada, el equipo del que la lee. Nulo: no se sabe. */
  pinzaDe?: Id | null
  monitoreo?: boolean
  servicio?: Servicio | null
  equipos: Equipo[]
  strings: StringPV[]
}

export function plantilla(m: Modelo): Instalacion {
  const piezas: Pieza[] = [], cables: Cable[] = []
  const pon = (id: Id, clase: Pieza['clase'], nombre: string, mas: Partial<Pieza> = {}): Id => { piezas.push({ id, clase, nombre, anotado: null, ...mas }); return id }
  const une = (de: Id, a: Id, puerto?: Puerto) => cables.push({ id: `${de}>${a}${puerto?.startsWith('pv.') ? `:${puerto}` : ''}`, de, a, ...(puerto && { puerto }), anotado: null })
  /** Una pieza detrás de otra. */
  const fila = (...L: Id[]): Id => { L.slice(1).forEach((x, i) => une(L[i]!, x)); return L.at(-1)! }
  const suyos = (tipo: Equipo['tipo']) => m.equipos.filter((e) => e.tipo === tipo).flatMap((e) => Array.from({ length: e.cantidad }, () => e)).map((e, k, L) => {
    const x = L.length > 1 ? k + 1 : 0, iguales = L.filter((y) => y === e)
    return { e, id: `${tipo}:${e.id}${iguales.length > 1 ? `:${L.slice(0, k).filter((y) => y === e).length + 1}` : ''}`, n: x ? ` ${x}` : '', k: x ? `:${x}` : '' }
  })

  const inversores = suyos('inversor'), baterias = suyos('bateria'), varios = inversores.length > 1, respaldo = m.tipo !== 'inyeccion'
  /** La pieza de ese inversor, si se sabe cuál es: de una línea de cinco iguales no se sabe cuál de ellos. */
  const elDe = (equipo: Id | null | undefined) => { const L = varios ? inversores.filter((x) => x.e.id === equipo) : inversores; return L.length === 1 ? L[0]!.id : null }
  for (const { e, id, n } of inversores) pon(id, 'inversor', `Inversor${n}`, { equipo: e.id, ...(m.pinza === 'no' && { sinPinza: true }) })

  // La entrada: de la calle, o del generador si no la hay, hasta el inversor.
  let llega: Id | null = null
  if (m.tipo !== 'aislado') {
    llega = fila(pon('calle', 'calle', 'Red eléctrica'), pon('medidor', 'medidor', 'Medidor'), ...(m.pinza === 'entrada' ? [pon('pinza', 'pinza', 'Pinza')] : []), pon('principal', 'breaker', 'Breaker principal'))
    pon('protector', 'protector', 'Protector de sobretensión'); pon('tierra', 'tierra', 'Tierra')
  }
  let genera: Id | null = null
  if (m.generador) {
    genera = fila(pon('generador', 'generador', 'Generador'), pon('breaker-generador', 'breaker', 'Breaker del generador'))
    if (m.generador === 'transferencia') {
      pon('transferencia', 'transferencia', 'Transferencia')
      if (llega) une(llega, 'transferencia')
      llega = fila(genera, 'transferencia'); genera = null
    } else if (m.generador === 'red' && !llega) { llega = genera; genera = null }
  }
  const parte = m.tipo === 'hibrido' && m.casa === 'respaldo'
  /** Donde la entrada se reparte antes del inversor: el tablero de la casa, o una derivación sin nada más. */
  const reparte = m.tipo === 'inyeccion' || parte ? pon('tablero', 'tablero', respaldo ? 'Tablero principal' : 'Tablero')
    : llega && (varios || m.bypass) ? pon('entrada', 'tablero', 'Derivación', { completo: true }) : null
  if (reparte) { if (llega) une(llega, reparte); llega = reparte }
  if (reparte === 'tablero') une(reparte, pon('casa', 'carga', parte ? 'Resto del consumo' : 'Consumo', { resto: true }))

  // La salida: del inversor a la casa.
  let sale: Id | null = null
  if (respaldo) {
    if (varios) sale = pon('salidas', 'tablero', 'Salida de los inversores', { completo: true })
    let a = pon('salida', 'breaker', 'Breaker de salida')
    if (sale) une(sale, a); else sale = a
    if (m.bypass && llega) { pon('bypass', 'bypass', 'Bypass', { puesto: null }); une(a, 'bypass'); une(llega, 'bypass'); a = 'bypass' }
    fila(a, pon('tablero-casa', 'tablero', parte ? 'Tablero de respaldo' : 'Tablero'), pon('carga', 'carga', parte ? 'Lo de respaldo' : 'Consumo', { resto: true }))
  }
  for (const { id, n, k } of inversores) {
    if (respaldo) une(id, sale!, 'respaldo')
    if (!llega) continue
    if (m.tipo === 'inyeccion') { une(id, pon(`breaker-inversor${k}`, 'breaker', `Breaker del inversor${n}`), 'red'); une(`breaker-inversor${k}`, llega); continue }
    let de = llega
    if (varios || parte) de = fila(de, pon(`breaker-inversor${k}`, 'breaker', `Breaker del inversor${n}`))
    if (m.pinza === 'inversor') de = fila(de, pon(`pinza${k}`, 'pinza', `Pinza${n}`))
    une(de, id, 'red')
  }
  if (llega && m.tipo !== 'aislado') { const de = reparte ?? 'principal'; une(de, 'protector'); une(de, 'tierra') }

  const primero = inversores[0]?.id
  if (primero) {
    if (genera) une(genera, primero, 'generador')
    // Cada inversor con sus strings y su seccionador. El primero conserva el nombre de cuando era el único.
    for (const [x, { id, n }] of inversores.entries()) {
      const suyos = m.strings.filter((s) => elDe(s.inversorId) === id), corta = x ? `seccionador:${x + 1}` : 'seccionador'
      if (suyos.length) pon(corta, 'seccionador', `Seccionador de paneles${x ? n : ''}`)
      for (const s of suyos) { fila(pon(`string:${s.id}`, 'panel', s.nombre, { string: s.id }), pon(`fusible:${s.id}`, 'fusible', `Fusible de ${s.nombre}`)); une(`fusible:${s.id}`, corta, `pv.${s.mppt}`) }
      for (const mppt of new Set(suyos.map((s) => s.mppt))) une(corta, id, `pv.${mppt}`)
    }
    // De estos nadie ha dicho a cuál llegan: quedan sueltos, y `faltas` lo pide.
    for (const s of m.strings) if (!elDe(s.inversorId)) fila(pon(`string:${s.id}`, 'panel', s.nombre, { string: s.id }), pon(`fusible:${s.id}`, 'fusible', `Fusible de ${s.nombre}`))
  }
  if (baterias.length && primero) {
    const breaker = pon('breaker-bateria', 'breaker', 'Breaker de la batería'), barra = baterias.length > 1 ? fila(pon('barra', 'tablero', 'Barra de baterías', { completo: true }), breaker) && 'barra' : breaker
    for (const { e, id, n } of baterias) une(pon(id, 'bateria', `Batería${n}`, { equipo: e.id }), barra)
    if (varios) { const reparto = fila(breaker, pon('reparto', 'tablero', 'Reparto a los inversores', { completo: true })); for (const { id } of inversores) une(reparto, id, 'bateria') }
    else une(breaker, primero, 'bateria')
  }
  if (m.monitoreo && primero) { pon('monitoreo', 'monitoreo', 'Monitoreo', { equipo: m.equipos.find((e) => e.tipo === 'monitoreo')?.id }); for (const { id } of inversores) une('monitoreo', id, 'datos') }
  return conPinzaDe({ servicio: m.servicio ?? null, piezas, cables, equipos: m.equipos, strings: m.strings }, m.pinzaDe)
}
/** Pone en la pinza de la entrada la pieza del inversor que la lee, y en ninguna otra: `Pieza.inversor` sale siempre de `pinzaDe`. */
export function conPinzaDe(inst: Instalacion, equipo: Id | null | undefined): Instalacion {
  const g = new Grafo(inst), I = g.de('inversor'), suyos = I.filter((i) => equipo && i.equipo === equipo), pinza = I.length > 1 && suyos.length === 1 ? pinzaDeEntrada(g) : undefined
  return { ...inst, piezas: inst.piezas.map(({ inversor: _, ...p }) => (p.id === pinza?.id ? { ...p, inversor: suyos[0]!.id } : p)) }
}

/** Una transferencia dice de qué pieza toma: si la de al lado cambia, lo anotado la sigue. */
const toma = (p: Pieza, donde: Id | undefined, antes: Id | undefined, ahora: Id): Pieza => (p.id === donde && p.posicion && p.posicion === antes ? { ...p, posicion: ahora } : p)
/** Una pieza en medio de un cable. Los dos trozos conservan calibre, material y borne; el largo no: ya no se sabe el de ninguno. */
export function insertar(inst: Instalacion, cable: Id, pieza: Pieza, nuevo: Id): Instalacion {
  const c = inst.cables.find((x) => x.id === cable)
  return {
    ...inst, piezas: [...inst.piezas.map((p) => toma(p, c?.a, c?.de, pieza.id)), pieza],
    cables: inst.cables.flatMap((c) => (c.id !== cable ? [c] : [{ ...c, a: pieza.id, largoM: null }, { ...c, id: nuevo, de: pieza.id, largoM: null }])),
  }
}
/** Quitar una pieza: si estaba en medio de un cable, se vuelve a unir. Nulo si de ella cuelgan varios: antes hay que mover lo que cuelga. */
export function quitar(inst: Instalacion, id: Id): Instalacion | null {
  const C = inst.cables.filter((c) => c.de === id || c.a === id), llega = C.find((c) => c.a === id), sale = C.find((c) => c.de === id)
  const piezas = inst.piezas.filter((p) => p.id !== id), resto = inst.cables.filter((c) => !C.includes(c))
  if (C.length < 2) return { ...inst, piezas, cables: resto }
  if (C.length > 2 || !llega || !sale) return null
  const mismo = <K extends keyof Cable>(k: K) => (llega[k] === sale[k] ? llega[k] : null)
  const largoM = llega.largoM && sale.largoM ? llega.largoM + sale.largoM : null
  const unido: Cable = { ...llega, a: sale.a, puerto: llega.puerto ?? sale.puerto, calibre: mismo('calibre'), material: mismo('material'), porPolo: mismo('porPolo'), va: mismo('va'), aguantaA: mismo('aguantaA'), largoM }
  if (!unido.puerto) delete unido.puerto
  return { ...inst, piezas: piezas.map((p) => toma(p, sale.a, id, llega.de)), cables: inst.cables.flatMap((c) => (c === llega ? [unido] : c === sale ? [] : [c])) }
}

export interface Propuesta {
  inversor: Id
  lleva: Lleva
  /** La pieza de la plantilla que seguramente sea esa. Nula si no hay ninguna o el manual no dice en qué borne va. */
  pieza: Id | null
  fuente: Fuente
}
/** Lo que el manual dice que el inversor lleva dentro y nadie ha confirmado. No cuenta para nada hasta que alguien lo anote. */
export function propuestas(inst: Instalacion): Propuesta[] {
  const g = new Grafo(inst)
  return g.de('inversor').flatMap((i) => {
    const manual = delManual(equipoDe(g, i))
    return (manual?.dentro ?? []).flatMap((lleva): Propuesta[] => {
      const enBorne = g.bornes(i.id).filter((u) => lleva.puerto && u.split('|')[1]!.startsWith(lleva.puerto)).flatMap((u) => g.en(u)).flatMap((c) => g.serie(c).cables.flatMap((x) => [x.de, x.a])).map((x) => g.piezas.get(x)!)
      // Si el manual no dice en qué borne va, solo se reconoce por el tamaño.
      const suyas = (lleva.puerto ? enBorne : inst.piezas.filter((p) => p.amperios === lleva.amperios)).filter((p) => p.clase === lleva.clase)
      if (suyas.some((p) => p.dentro === i.id && p.anotado)) return []
      return [{ inversor: i.id, lleva, pieza: lleva.puerto ? suyas.find((p) => !p.anotado)?.id ?? null : null, fuente: manual!.fuente }]
    })
  })
}

/** Lo que hace que una instalación no se pueda leer. Vacío: está bien formada. No dice si le falta algo: para eso, `faltas`. */
export function revisar(inst: Instalacion): { donde: Id; que: string }[] {
  const P = new Map(inst.piezas.map((p) => [p.id, p])), mal: { donde: Id; que: string }[] = [], di = (donde: Id, que: string) => mal.push({ donde, que })
  const repetido = (L: { id: Id }[]) => L.filter((x, i) => L.findIndex((y) => y.id === x.id) !== i).forEach((x) => di(x.id, 'Ese identificador ya existe'))
  repetido(inst.piezas); repetido(inst.cables)
  if (inst.piezas.filter((p) => p.clase === 'calle').length > 1) di('calle', 'Hay más de una entrada de red')
  for (const c of inst.cables) {
    const de = P.get(c.de), a = P.get(c.a)
    if (!de || !a) { di(c.id, 'El cable no llega a ninguna pieza'); continue }
    if (de === a) di(c.id, 'El cable vuelve a la misma pieza')
    if (de.clase === 'inversor' && a.clase === 'inversor') di(c.id, 'Dos inversores se unen en un tablero, no con un cable')
    else if ((de.clase === 'inversor' || a.clase === 'inversor') && !c.puerto) di(c.id, 'Falta decir a qué borne del inversor va')
    if (['calle', 'panel', 'generador', 'bateria'].includes(a.clase) || de.clase === 'carga') di(c.id, 'El cable va al revés')
  }
  for (const p of inst.piezas) {
    if (p.string && !inst.strings.some((s) => s.id === p.string)) di(p.id, 'Ese string ya no está en la ficha')
    if (p.equipo && !inst.equipos.some((e) => e.id === p.equipo)) di(p.id, 'Ese equipo ya no está en la ficha')
  }
  return mal
}
