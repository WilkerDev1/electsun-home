/** La rejilla de los paneles: pase lo que pase, nada se solapa, nada se sale y nada se pierde. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { acomoda, altoDe, COLS, mete, puestoHacia, puestoPara, sanea, tallaCerca, type Pieza, type Sitio } from '../src/panel/rejilla.ts'

let semilla = 7; const al = (n: number) => { semilla = (semilla * 48271) % 2147483647; return semilla % n }
const P = (id: string, w: number, h: number): Pieza => ({ id, w, h })
function limpia(S: Sitio[], n: number) {
  assert.equal(S.length, n); assert.equal(new Set(S.map((s) => s.id)).size, n)
  for (const a of S) { assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= COLS, `${a.id} se sale`); for (const b of S) if (a.id < b.id) assert.ok(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h, `${a.id} pisa ${b.id}`) }
  for (let y = 0; y < altoDe(S); y++) assert.ok(S.some((s) => s.y <= y && y < s.y + s.h), `fila ${y} vacía`)
}
test('Dos mil manejos al azar sin solapes ni filas vacías', () => {
  let L: Pieza[] = Array.from({ length: 14 }, (_, i) => P(`t${i}`, 3 + al(22), 2 + al(10))), n = 14
  for (let k = 0; k < 2000; k++) {
    const q = al(5), i = al(L.length), p = L[i]!
    if (q === 0) { const resto = L.filter((x) => x !== p); L = mete(resto, puestoPara(resto, p, { x: al(24), y: al(60) }, al(2) ? i : null), p) }
    else if (q === 1) L = L.map((x) => (x === p ? P(p.id, 3 + al(22), 2 + al(10)) : x))
    else if (q === 2 && L.length > 4) { L = L.filter((x) => x !== p); n-- }
    else if (q === 3 && L.length < 22) { L = [...L, P(`n${k}`, 3 + al(22), 2 + al(10))]; n++ }
    else { const j = puestoHacia(L, p.id, (['arriba', 'abajo', 'izquierda', 'derecha'] as const)[al(4)]!); if (j !== null) L = mete(L.filter((x) => x !== p), j, p) }
    limpia(acomoda(L), n)
  }
})
const TEC = [P('agenda', 5, 12), P('mapa', 11, 5), P('tabla', 11, 7), P('ficha', 8, 12)]
test('El inicio del técnico cae en su sitio y se puede dar la vuelta', () => {
  assert.deepEqual(acomoda(TEC).map((s) => [s.x, s.y]), [[0, 0], [5, 0], [5, 5], [16, 0]])
  const resto = TEC.slice(0, 3), i = puestoPara(resto, TEC[3]!, { x: 0, y: 0 }, 3), S = acomoda(mete(resto, i, TEC[3]!)); assert.equal(S.find((s) => s.id === 'ficha')!.x, 0); assert.equal(altoDe(S), 12)
})
test('Con las flechas se llega a cualquier lado y se para en el borde', () => {
  let L = TEC; for (let k = 0; k < 9; k++) { const i = puestoHacia(L, 'ficha', 'izquierda'); if (i === null) break; L = mete(L.filter((q) => q.id !== 'ficha'), i, TEC[3]!) }
  assert.equal(acomoda(L).find((s) => s.id === 'ficha')!.x, 0); assert.equal(puestoHacia(L, 'ficha', 'izquierda'), null)
})
test('La talla más parecida', () => assert.equal(tallaCerca([{ w: 5, h: 4 }, { w: 8, h: 6 }, { w: 24, h: 6 }], 9, 5), 1))
test('Lo guardado de una versión vieja no rompe nada', () => {
  const T = new Map([['a', [{ w: 5, h: 4 }]], ['b', [{ w: 5, h: 4 }, { w: 8, h: 4 }]]])
  assert.deepEqual(sanea([{ id: 'a', t: 3 }, { id: 'ya-no', t: 0 }, { id: 'b', t: 1 }, { id: 'b', t: 0 }, null], T), [{ id: 'a', t: 0 }, { id: 'b', t: 1 }]); assert.equal(sanea('x', T), null)
})
