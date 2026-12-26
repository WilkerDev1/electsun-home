/** Lo que va encima del diagrama no tapa una pieza, una cifra ni otra marca, y sus hilos no se cruzan. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chocan, coloca, type Caja, type Pide, type Punto } from '../src/diagrama/coloca.ts'

const caja = (q: Pide, at: Punto): Caja => ({ x: at[0] - q.w / 2, y: at[1] - q.h / 2, w: q.w, h: q.h })
const piezas: Caja[] = [{ x: 100, y: 100, w: 160, h: 200 }, { x: 300, y: 80, w: 90, h: 140 }, { x: 120, y: 330, w: 120, h: 30 }]
const pide = (n: number): Pide[] => Array.from({ length: n }, (_, i) => ({ id: `${i}`, ancla: [130 + (i % 3) * 50, 130 + Math.floor(i / 3) * 60] as Punto, w: 36, h: 36 }))
test('ninguna marca tapa una pieza ni a otra, aunque señalen lo mismo', () => {
  const L = pide(9), r = coloca(L, piezas, [], 500, 460)
  L.forEach((q, i) => { const c = caja(q, r[q.id]!.at); assert.ok(!piezas.some((p) => chocan(c, p)), `${q.id} tapa una pieza`); assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 500 && c.y + c.h <= 460, `${q.id} se sale`); for (const o of L.slice(0, i)) assert.ok(!chocan(c, caja(o, r[o.id]!.at)), `${q.id} tapa a ${o.id}`); assert.deepEqual(r[q.id]!.ancla, q.ancla) })
})
test('con sitio al lado, se queda al lado; y dos hilos no se cruzan', () => {
  assert.deepEqual(coloca([{ id: 'a', ancla: [450, 400], w: 30, h: 30 }], piezas, [], 500, 460).a!.at, [450, 400])
  const L: Pide[] = [{ id: 'a', ancla: [180, 290], w: 36, h: 36 }, { id: 'b', ancla: [180, 110], w: 36, h: 36 }], r = coloca(L, piezas, [], 500, 460), d = (x: string, y: string) => Math.hypot(r[x]!.at[0] - r[y]!.ancla[0], r[x]!.at[1] - r[y]!.ancla[1])
  assert.ok(d('a', 'a') + d('b', 'b') <= d('a', 'b') + d('b', 'a'))
})
test('la etiqueta de una pieza le queda más cerca a ella que a cualquier otra, y usa lo que sobra a los lados', () => {
  const bat = piezas[0]!, hueco = (a: Caja, b: Caja) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h)), paneles: Caja = { x: 100, y: 50, w: 160, h: 30 }, P = [...piezas, paneles]
  const q: Pide = { id: 'v', ancla: [100, 200], otras: [[180, 300]], w: 96, h: 30, suya: bat }
  for (const borde of [0, 60]) { const c = caja(q, coloca([q], P, [], 500, 460, 5, borde).v!.at); assert.ok(P.every((p) => p === bat || hueco(c, bat) <= hueco(c, p)), `con ${borde} de borde parece de otra`); if (borde) assert.ok(c.x < 0, 'no usa el lado libre') }
})
