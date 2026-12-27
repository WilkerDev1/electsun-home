/**
 * De la instalación entera a lo que cabe en un dibujo. Puro.
 * Las piezas con cuerpo (inversor, batería, medidor…) son tarjetas; las que van en medio de un cable (breaker, fusible, pinza…) son un símbolo
 * suyo, y las iguales que van en paralelo se juntan. Nada se pierde: cada tarjeta y cada hilo dicen qué piezas y qué cables llevan dentro.
 */
import type { Cable, Clase, Id, Instalacion, Pieza } from './motor.ts'

export interface Grupo { id: Id; clase: Clase; piezas: Pieza[]; /** Lo que cuelga de él sin ser parte del camino: protector y tierra. */ ramas: Pieza[]; /** Un punto donde se juntan cables, sin nada que enseñar. */ union: boolean }
export interface Hilo { id: Id; de: Id; a: Id; cables: Cable[]; /** En orden, de la fuente a la casa. Las que solo reparten, como la barra de las baterías, están pero no se dibujan. */ pasa: Grupo[]; ramas: Pieza[] }
export interface Esquema { grupos: Grupo[]; hilos: Hilo[] }

/** Van sobre su cable. */
export const EN_CABLE = new Set<Clase>(['breaker', 'fusible', 'seccionador', 'pinza'])
const CUELGAN = new Set<Clase>(['protector', 'tierra'])
/** De estas hay un solo grupo, y su nombre no depende de cuántas sean: mover «las baterías» sigue valiendo si se añade una. */
const JUNTAS = new Set<Clase>(['panel', 'inversor', 'bateria'])

export function esquema(inst: Instalacion): Esquema {
  const P = new Map(inst.piezas.map((p) => [p.id, p])), reales = inst.cables.filter((c) => P.has(c.de) && P.has(c.a) && c.de !== c.a), C = [...reales, ...sueltos(inst, reales)]
  const alguno = (id: Id) => C.filter((c) => c.de === id || c.a === id), otra = (c: Cable, id: Id) => (c.de === id ? c.a : c.de)
  /** Un tablero que solo reparte: tiene todo anotado y por él no se llega a una carga sin pasar por otro. */
  const reparte = (p: Pieza) => { if (p.clase !== 'tablero' || !p.completo) return false; const cola = [p.id], visto = new Set(cola); for (let x = cola.pop(); x; x = cola.pop()) for (const c of C) if (c.de === x && !visto.has(c.a)) { const q = P.get(c.a)!; if (q.clase === 'carga') return false; visto.add(c.a); if (EN_CABLE.has(q.clase)) cola.push(c.a) } return true }
  const cuelga = (p: Pieza) => CUELGAN.has(p.clase) && alguno(p.id).length < 2, fuera = new Set(inst.piezas.filter(cuelga).map((p) => p.id)), suelta = (p: Pieza) => EN_CABLE.has(p.clase) || p.clase === 'carga' || reparte(p)
  // Se empieza con todo lo parecido junto y se separa lo que no se conecta a lo mismo, hasta que nada cambia.
  let de = new Map(inst.piezas.filter((p) => !fuera.has(p.id)).map((p) => [p.id, JUNTAS.has(p.clase) || suelta(p) ? p.clase + (reparte(p) ? '|une' : '') : p.id]))
  for (let v = 0, n = 0; v < 40; v++) {
    const firma = new Map([...de].map(([id, g]) => { const p = P.get(id)!; if (!suelta(p)) return [id, g]; const lado = (f: (c: Cable) => Id | null) => [...new Set(C.map(f).filter((x) => x !== null && de.has(x)).map((x) => de.get(x!)!))].sort().join(','); return [id, `${g}(${lado((c) => (c.a === id ? c.de : null))}>${lado((c) => (c.de === id ? c.a : null))})`] }))
    const nombres = [...new Set(firma.values())]; de = new Map([...firma].map(([id, f]) => [id, suelta(P.get(id)!) ? `#${nombres.indexOf(f)}` : f])); if (nombres.length === n) break; n = nombres.length
  }
  const G = new Map<string, Grupo>()
  for (const p of inst.piezas) { const k = de.get(p.id); if (!k) continue; const g = G.get(k); if (g) g.piezas.push(p); else G.set(k, { id: JUNTAS.has(p.clase) ? p.clase : p.id, clase: p.clase, piezas: [p], ramas: [], union: reparte(p) }) }
  const suyo = (id: Id) => G.get(de.get(id)!)!
  for (const id of fuera) { const c = alguno(id)[0], h = c && de.has(otra(c, id)) ? suyo(otra(c, id)) : null; if (h) h.ramas.push(P.get(id)!) }
  // Un hilo por cada par de grupos unidos, con todos sus cables.
  let H: Hilo[] = []
  for (const c of C) { if (!de.has(c.de) || !de.has(c.a)) continue; const a = suyo(c.de), b = suyo(c.a); if (a === b) continue; const h = H.find((x) => x.de === a.id && x.a === b.id); if (h) h.cables.push(c); else H.push({ id: c.id, de: a.id, a: b.id, cables: [c], pasa: [], ramas: [] }) }
  // Lo que va en medio de un cable deja de ser un sitio y pasa a ser parte del hilo.
  let grupos = [...G.values()]
  for (const g of [...grupos]) {
    if (!EN_CABLE.has(g.clase) && !g.union) continue
    const llega = H.filter((h) => h.a === g.id), sale = H.filter((h) => h.de === g.id)
    if (llega.length !== 1 || sale.length !== 1 || llega[0]!.de === sale[0]!.a) continue
    const [x, y] = [llega[0]!, sale[0]!]
    H = H.flatMap((h) => (h === x ? [{ id: `${x.id}`, de: x.de, a: y.a, cables: [...x.cables, ...y.cables], pasa: [...x.pasa, g, ...y.pasa], ramas: [...x.ramas, ...g.ramas, ...y.ramas] }] : h === y ? [] : [h])); grupos = grupos.filter((q) => q !== g)
  }
  // Si lo que reparte tiene algo colgado, se dice en el hilo que le llega: un punto no se puede abrir.
  for (const g of grupos) if (g.union && g.ramas.length) { const h = H.find((q) => q.a === g.id) ?? H.find((q) => q.de === g.id); if (h) { h.ramas = [...h.ramas, ...g.ramas]; g.ramas = [] } }
  const de0 = new Set(reales); for (const h of H) h.cables = h.cables.filter((c) => de0.has(c))
  return { grupos, hilos: H }
}
/** Los strings que nadie ha dicho a qué inversor llegan. A uno de ellos llegan: el dibujo los une todos juntos, sin inventar a cuál, y el cable no se puede tocar porque no existe. */
function sueltos(inst: Instalacion, C: Cable[]): Cable[] {
  const inv = inst.piezas.find((p) => p.clase === 'inversor'); if (!inv) return []
  const sale = new Map(C.map((c) => [c.de, c.a])), P = new Map(inst.piezas.map((p) => [p.id, p]))
  return inst.piezas.filter((p) => p.clase === 'panel').flatMap((p) => { let x = p.id; for (let y = sale.get(x), n = 0; y !== undefined && n < 40; y = sale.get(x), n++) x = y; return P.get(x)!.clase === 'panel' || P.get(x)!.clase === 'fusible' ? [{ id: `suelto:${p.id}`, de: x, a: inv.id }] : [] })
}
/** De qué tarjeta o hilo es una pieza o un cable. */
export function dondeEsta(e: Esquema, id: Id): Id | null {
  return e.grupos.find((g) => g.id === id || g.piezas.some((p) => p.id === id) || g.ramas.some((p) => p.id === id))?.id ?? e.hilos.find((h) => h.id === id || h.cables.some((c) => c.id === id) || h.pasa.some((g) => g.piezas.some((p) => p.id === id)) || h.ramas.some((p) => p.id === id))?.id ?? null
}
