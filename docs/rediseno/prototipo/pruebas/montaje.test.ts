import assert from 'node:assert/strict'
import test from 'node:test'
import { insertar, plantilla, type Equipo, type Instalacion, type Modelo } from '../src/instalacion/motor.ts'
import type { Grupo } from '../src/instalacion/grupos.ts'
import { CON_FOTO, cuerposDe, monta, simbolosDe, tramos, type Geo, type Geos, type Tendido } from '../src/instalacion/montaje.ts'
import { conInversor, unoAUno } from '../src/instalacion/planta.ts'
import { cabe, choca, PASO, pisa, type Caja, type P } from '../src/instalacion/orden.ts'

/** Bornas como las de las fotos de verdad: abajo, al costado, arriba, a la izquierda y en medio de la cara. */
const INV: Geo[] = [
  { prop: 0.65, mm: 870, anclas: { bateria: [0.27, 0.98], paneles: [0.48, 0.97], calle: [0.97, 0.55], generador: [0.97, 0.71], casa: [0.97, 0.86] } },
  { prop: 0.63, mm: 607, anclas: { bateria: [0.23, 0.95], paneles: [0.41, 0.99], calle: [0.52, 0.94], casa: [0.61, 0.94], generador: [0.7, 0.94] } },
  { prop: 1.05, mm: 450, anclas: { paneles: [0.38, 0.98], calle: [0.81, 0.96], casa: [0.81, 0.96] } },
  { prop: 0.46, mm: 792, anclas: { bateria: [0.19, 0.88], paneles: [0.35, 0.86], calle: [0.69, 0.86], casa: [0.83, 0.86], generador: [0.69, 0.85] } },
]
const BAT: Geo[] = [{ prop: 0.56, mm: 900, anclas: { inversor: [1, 0.77] } }, { prop: 0.55, mm: 708, anclas: { inversor: [0.5, 0] } }, { prop: 0.5, mm: 1000, anclas: { inversor: [0, 0.13] } }, { prop: 0.67, mm: 785, anclas: { inversor: [0.24, 0.22] } }]
const OTRAS: Record<string, Geo> = { poste: { prop: 0.5, anclas: { casa: [0.99, 0.56] } }, medidor: { prop: 0.39, anclas: { calle: [0.41, 0], casa: [0.62, 0.92] } }, tablero: { prop: 0.75, anclas: { calle: [0.41, 0.99], casa: [0.77, 0.99] } }, generador: { prop: 1.31, anclas: { inversor: [0.86, 0.73] } }, 'electsun-link': { prop: 0.68, anclas: { inversor: [0.2, 1] } } }
const geos = (k: number): Geos => (g: Grupo) => (g.clase === 'inversor' ? INV[k % 4]! : g.clase === 'bateria' ? BAT[(k >> 1) % 4]! : g.clase === 'carga' ? { prop: 1.7, anclas: {} } : OTRAS[CON_FOTO[g.clase] ?? ''] ?? null)
const eq = (n: number, b: number): Equipo[] => [{ id: 'pan', tipo: 'panel', cantidad: 20 }, { id: 'inv', tipo: 'inversor', cantidad: n }, ...(b ? [{ id: 'bat', tipo: 'bateria', cantidad: b }] : [])].map((e) => ({ catalogoId: null, modelo: 'X', tecnica: null, ...e }) as Equipo)
const TIPOS: Pick<Modelo, 'tipo' | 'casa'>[] = [{ tipo: 'hibrido' }, { tipo: 'hibrido', casa: 'respaldo' }, { tipo: 'inyeccion' }, { tipo: 'aislado' }]
const modelos: Modelo[] = TIPOS.flatMap((t) => [null, 'inversor', 'red', 'transferencia'].flatMap((generador) => [false, true].flatMap((bypass) => [['inversor', 1, 1], ['entrada', 2, 3], ['no', 4, 7]].flatMap(([pinza, n, b]) => [1, 2, 3, 6, 9, 14].map((k) => ({ ...t, generador, bypass: bypass && t.tipo !== 'aislado', pinza, monitoreo: k !== 3, equipos: eq(n as number, t.tipo === 'inyeccion' ? 0 : (b as number)), strings: Array.from({ length: k }, (_, i) => ({ id: `s${i}`, mppt: i + 1, nombre: `String ${i + 1}`, panelId: 'pan', enSerie: 7 + ((k * 3 + i) % 12) })) }) as Modelo)))))
/** Con varios inversores, la mitad de las veces se sabe qué string es de cuál: van en fila, cada uno con su bloque. */
const arma = (m: Modelo, k = 0): Instalacion => { const equipos = unoAUno(m.equipos), n = equipos.filter((e) => e.tipo === 'inversor').length; return plantilla({ ...m, equipos, strings: conInversor(m.strings, equipos, k % 2 === 0 && m.strings.length >= n ? (j) => Math.floor((j * n) / m.strings.length) : null), pinzaDe: 'inv:1' }) }
const nombre = (m: Modelo, k: number) => `${m.tipo}/${m.casa ?? ''}/${m.generador}/${m.bypass ? 'bypass' : ''}/${m.equipos[1]!.cantidad}/${m.strings.length} con ${k}`
const centro = (a: { x: number; y: number; w: number; h: number }): Caja => ({ x: a.x - a.w / 2, y: a.y - a.h / 2, w: a.w, h: a.h })
function mal(o: Tendido, letra = 1): string[] {
  const R: string[] = [], S = simbolosDe(o, letra), C = cuerposDe(o), T = o.tarjetas
  T.forEach((a, i) => { if (a.x < 0 || a.y < 0 || a.x + a.w > o.w || a.y + a.h > o.h) R.push(`${a.g.id} se sale`); T.slice(0, i).forEach((b) => { if (choca(a, b)) R.push(`${a.g.id} tapa ${b.g.id}`) }) })
  // Un cable solo entra en la caja de lo que une.
  for (const t of o.trazos) for (const c of T) if (c.g.id !== t.h.de && c.g.id !== t.h.a && pisa(t.pts, { x: c.x + 1, y: c.y + 1, w: c.w - 2, h: c.h - 2 })) R.push(`${t.h.id} cruza ${c.g.id}`)
  for (const m of o.mazo) for (const c of T) if (!['panel', 'inversor'].includes(c.g.id) && pisa(m.pts, { x: c.x + 1, y: c.y + 1, w: c.w - 2, h: c.h - 2 })) R.push(`${m.id} cruza ${c.g.id}`)
  const P0 = T.find((t) => t.m?.que === 'strings' || t.m?.que === 'campo'), B = P0!.m!.bloques; for (const m of o.mazo) for (const [i, c] of (B ?? P0!.m!.cuerdas!).entries()) if ((B ? (B.length > 1 && c.id !== m.id) || (B.length === 1 && i > 0) : c.id !== m.id) && pisa(m.pts, { x: P0!.x + c.x + 1, y: P0!.y + c.y + 1, w: c.w - 2, h: c.h - 2 })) R.push(`${m.id} pasa sobre ${c.id}`)
  S.forEach((a, i) => { for (const c of C) if (choca(centro(a), c)) R.push(`el símbolo de ${a.id} tapa una pieza`); S.slice(0, i).forEach((b) => { if (choca(centro(a), centro(b))) R.push(`el símbolo de ${a.id} tapa el de ${b.id}`) }) })
  return R
}
const cerca = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.6

test('ordenado solo, nada tapa nada, con cualquier equipo', () => { const R: string[] = []; for (const [k, m] of modelos.entries()) for (const letra of [1, 1.35]) for (const q of mal(monta(arma(m, k), {}, geos(k), letra), letra)) R.push(`${nombre(m, k)} a ${letra}: ${q}`); assert.deepEqual(R, []) })
test('cada cable acaba en su borna, no en el borde de una caja', () => {
  const m = modelos.find((q) => q.tipo === 'hibrido' && !q.casa && !q.generador && !q.bypass && q.strings.length === 2)!, o = monta(plantilla(m), {}, geos(0)), en = (id: string, a: P): P => { const t = o.tarjetas.find((q) => q.g.id === id)!, u = t.m!.unidades[0]!; return [t.x + u.x + a[0] * u.w, t.y + u.y + a[1] * u.h] }, h = (de: string, a: string) => o.trazos.find((t) => t.h.de === de && t.h.a === a)!.pts
  assert.ok(cerca(h('medidor', 'inversor').at(-1)!, en('inversor', [0.97, 0.55]))); assert.ok(cerca(h('medidor', 'inversor')[0]!, en('medidor', [0.62, 0.92]))); assert.ok(cerca(h('inversor', 'tablero-casa')[0]!, en('inversor', [0.97, 0.86]))); assert.ok(cerca(h('inversor', 'tablero-casa').at(-1)!, en('tablero-casa', [0.41, 0.99]))); assert.ok(cerca(h('bateria', 'inversor')[0]!, en('bateria', [1, 0.77]))); assert.ok(cerca(h('bateria', 'inversor').at(-1)!, en('inversor', [0.27, 0.98]))); assert.ok(cerca(h('calle', 'medidor')[0]!, en('calle', [0.99, 0.56])))
  for (const q of o.mazo) assert.ok(Math.abs(q.pts.at(-1)![1] - en('inversor', [0.48, 0.97])[1]) < 1)
})
test('cada string llega con su propio cable y ninguno se cruza con otro antes del inversor', () => {
  for (const m of modelos.filter((q) => q.tipo === 'hibrido' && !q.casa && !q.generador && !q.bypass && q.strings.length <= 4)) {
    const o = monta(plantilla(m), {}, geos(1)), inv = o.tarjetas.find((t) => t.g.id === 'inversor')!; assert.equal(o.mazo.length, m.strings.length)
    const tr = o.mazo.map((q) => q.pts.slice(1).flatMap((b, i): [P, P][] => (b[1] <= inv.y + 1 && q.pts[i]![1] <= inv.y + 1 ? [[q.pts[i]!, b]] : [])))
    tr.forEach((A, i) => tr.slice(0, i).forEach((B, j) => { for (const [a, b] of A) for (const [c, d] of B) if (pisa([a, b], { x: Math.min(c[0], d[0]), y: Math.min(c[1], d[1]), w: Math.abs(c[0] - d[0]) || 0.01, h: Math.abs(c[1] - d[1]) || 0.01 })) assert.fail(`${m.strings.length} strings: ${o.mazo[i]!.id} y ${o.mazo[j]!.id}`) }))
  }
})
test('movido a mano, lo que se soltó donde cabe se queda ahí y nada tapa nada', () => {
  let r = 11; const azar = () => (r = (r * 16807) % 2147483647) / 2147483647
  for (let v = 0; v < 220; v++) {
    const k = Math.floor(azar() * modelos.length), m = modelos[k]!, i = arma(m, k), G = geos(v), o = monta(i, {}, G), L = o.tarjetas.filter((q) => !q.g.union), t = L[Math.floor(azar() * L.length)]!, x = Math.floor((azar() * (o.w - t.w)) / PASO), y = Math.floor((azar() * o.h) / PASO), z = monta(i, { [t.g.id]: [x, y] }, G), q = z.tarjetas.find((c) => c.g.id === t.g.id)!
    assert.deepEqual([q.x, q.y], [x * PASO, y * PASO], nombre(m, k)); assert.deepEqual(mal(z).filter((c) => !/símbolo|^s\d+ |^panel |string/.test(c)), [], `${nombre(m, k)} ${t.g.id} en ${x},${y}`)
  }
})
test('lo que se suelta encima de otro no cabe', () => { const o = monta(plantilla(modelos[0]!), {}, geos(0)), a = o.tarjetas.find((t) => t.g.id === 'inversor')!; assert.equal(cabe(o, 'bateria', a.x, a.y), false) })
test('el lienzo se llena: el dibujo de una casa normal llega a los cuatro lados', () => {
  const m = modelos.find((q) => q.tipo === 'hibrido' && !q.casa && !q.generador && !q.bypass && q.strings.length === 2)!, o = monta(plantilla({ ...m, equipos: eq(1, 2), strings: m.strings.map((s) => ({ ...s, enSerie: 10 })) } as Modelo), {}, geos(0)), C = cuerposDe(o), x0 = Math.min(...C.map((c) => c.x)), x1 = Math.max(...C.map((c) => c.x + c.w)), y1 = Math.max(...C.map((c) => c.y + c.h))
  assert.ok(x0 < 24 && x1 > o.w - 40 && y1 > o.h - 40, `${x0} ${x1}/${o.w} ${y1}/${o.h}`); assert.ok(o.w / o.h > 1.9 && o.w / o.h < 2.25, `${o.w / o.h}`)
  const inv = o.tarjetas.find((t) => t.g.id === 'inversor')!.m!.unidades[0]!; assert.ok(inv.h / o.h > 0.48, 'el inversor manda')
})
test('lo que pasa por dos cables seguidos se dice una vez', () => {
  const i: Instalacion = plantilla(modelos[0]!), o = monta(i, {}, geos(0)), T = tramos(o.e).map((L) => L.map((h) => h.a).sort()); assert.ok(T.some((L) => L.join() === 'inversor,medidor')); assert.ok(T.some((L) => L.join() === 'carga,tablero-casa')); assert.ok(!T.some((L) => L.includes('panel')))
  const j = insertar(i, 'tablero-casa>carga', { id: 'nuevo', clase: 'breaker', nombre: 'Uno más' }, 'nuevo>'); assert.deepEqual(mal(monta(j, {}, geos(0))), [])
})
