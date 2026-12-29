/** Las alturas de las hojas, el tramo de las gráficas, el detalle y los rótulos del diagrama. Del prototipo, con el detalle de la app de verdad en `finas.test.ts`. */
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { deMuestra } from '../src/fuentes/ficticia/datos/finas.ts'
import { chocan, rotula, type Caja, type Rotulo } from '../src/diagrama/coloca.ts'
import { acerca, alcance, cadaHora, corre, DIA, inicial, MINIMO, pasoFino, pellizca, trozo, valorEn } from '../src/graficas/ventana.ts'
import { destino, paradasDe } from '../src/ui/paradas.ts'

const cerca = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} y ${b}`)
test('una hoja no mide más que lo que lleva, y si todo cabe no tiene media altura', () => {
  assert.deepEqual(paradasDe({ pantalla: 844, contenido: 240 }), { alto: 240, media: null, baja: 240 })
  const l = paradasDe({ pantalla: 844, contenido: 2000 }); assert.equal(l.alto, Math.round(844 * 0.94)); assert.equal(l.alto - l.media!, 422)
  const f = paradasDe({ pantalla: 844, contenido: 2000, asoma: 92, techo: 72 }); assert.equal(f.alto, 772); assert.equal(f.baja, 680)
  // Acostado hay poco alto: la media no se queda en nada.
  const a = paradasDe({ pantalla: 390, contenido: 2000 }); assert.ok(a.media === null || a.alto - a.media >= 195)
})
test('al soltarla va a la más cercana; con un tirón, a la siguiente en esa dirección', () => {
  const p = { alto: 800, media: 400, baja: 800 }
  assert.equal(destino(390, 0, p), 400); assert.equal(destino(120, 0, p), 0); assert.equal(destino(640, 0, p), 800)
  assert.equal(destino(390, -900, p), 0); assert.equal(destino(410, 900, p), 800); assert.equal(destino(20, 900, p), 400); assert.equal(destino(20, 3000, p), 800)
  assert.equal(destino(30, 900, { alto: 240, media: null, baja: 240 }), 240)
})
test('pellizcar deja cada hora debajo de su dedo', () => {
  const [a, b] = pellizca([9, 12], [0.2, 0.8]); cerca(a + 0.2 * (b - a), 9); cerca(a + 0.8 * (b - a), 12)
  const r = pellizca([12, 9], [0.8, 0.2]); cerca(r[0], a); cerca(r[1], b)
  assert.deepEqual(pellizca([9, 12], [0.49, 0.51]), DIA)
  const m = pellizca([10, 10.02], [0.05, 0.95]); cerca(m[1] - m[0], MINIMO)
})
test('acercar no mueve la hora que se señala, y nada se sale del día', () => {
  const v = acerca(DIA, 4, 9); cerca((9 - v[0]) / (v[1] - v[0]), 9 / 24); assert.deepEqual(acerca(v, 1 / 100, 9), DIA)
  cerca(corre([20, 23], 9)[1], 24); cerca(corre([2, 5], -9)[0], 0); cerca(corre([20, 23], 9)[1] - corre([20, 23], 9)[0], 3)
})
test('recién puesto se abre en las horas que tiene; con el día lleno, en el día entero', () => {
  const v = Array.from({ length: 144 }, (_, i) => (i < 56 ? null : 1)), [a, b] = inicial(v, 11.6); assert.ok(a <= 56 / 6 && a > 8.5, `${a}`); assert.ok(b >= 11.6 && b < 12.6, `${b}`)
  assert.deepEqual(inicial(Array(144).fill(1), 11.6), DIA); assert.deepEqual(inicial(v, 20), DIA); assert.deepEqual(inicial(Array(144).fill(null), 11.6), DIA)
  const [c, d] = inicial(v, 9.4); assert.ok(d - c >= 0.75)
})
test('el eje se ajusta a lo que se ve, sin inflar un ruido', () => {
  assert.deepEqual(alcance([1, 5], [0, 10], false), [0, 10]); const [a, b] = alcance([240, 241], [200, 270], true); cerca(b - a, 7); assert.ok(a < 240 && b > 241)
  assert.equal(alcance([0.4, 3], [0, 10], true)[0], 0); assert.ok(alcance([0.01, 0.02], [0, 10], true)[0] >= 0)
  for (const w of [280, 400, 900]) for (const t of [0.25, 1, 3, 8, 24]) { const c = cadaHora([0, t], w); assert.ok((c / t) * w >= 46 || c === 6, `${t} h en ${w}: ${c}`) }
})
test('cuanto más cerca, lecturas más finas; nunca más de unos cientos', () => {
  assert.equal(pasoFino(DIA), null); for (const t of [0.25, 0.5, 0.8, 1, 2.5, 3, 6.9]) { const n = t / pasoFino([9, 9 + t])!; assert.ok(n > 100 && n <= 600, `${t} h: ${n}`) }
  const [a, b] = trozo([9.1, 10.4]); assert.ok(a <= 9.1 && b >= 10.4); assert.deepEqual(trozo([9.15, 10.45]), [a, b])
})
test('el detalle pasa por las mismas cifras y no rellena lo que no se leyó', () => {
  const v = Array.from({ length: 144 }, (_, i) => (i > 60 && i < 64 ? null : i / 10)), f = deMuestra({ sistema: 's0', ids: ['pv', 'nada'], desde: 9, hasta: 12, paso: 15 / 3600, dia: { pv: v }, ahora: 11.5 })
  assert.deepEqual(Object.keys(f), ['pv']); for (const h of [9, 9.5, 10]) cerca(valorEn(v, f.pv, h)!, v[Math.round(h * 6)]!, 1e-3)
  assert.equal(valorEn(v, f.pv, 10.4), null); assert.equal(valorEn(v, f.pv, 11.8), null); assert.ok(valorEn(v, f.pv, 11.4) !== null); cerca(valorEn(v, f.pv, 3)!, 1.8)
})
test('un rótulo se corre antes que tapar a otro, y el que sobra no sale', () => {
  const pieza: Caja = { x: 100, y: 100, w: 100, h: 100 }, L: Rotulo[] = [{ id: 'a', w: 60, h: 20, sitios: [[150, 220]] }, { id: 'b', w: 60, h: 20, sitios: [[150, 215], [150, 90], [150, 80]] }, { id: 'c', w: 60, h: 20, sobra: true, sitios: [[150, 222], [150, 150]] }], r = rotula(L, [pieza], 2)
  assert.deepEqual(r.b, [150, 80]); assert.equal(r.c, null); const c = (q: Rotulo) => ({ x: r[q.id]![0] - q.w / 2, y: r[q.id]![1] - q.h / 2, w: q.w, h: q.h }); assert.ok(!chocan(c(L[0]!), c(L[1]!)))
})
test('al irse el ratón se suelta; al levantar el dedo, se queda', async () => {
  const { sigue } = await import('../src/graficas/elige.ts'), hizo: string[] = [], g = sigue(() => hizo.push('lee'), () => hizo.push('deja')), e = (pointerType: string, buttons = 0) => ({ pointerType, buttons }) as never
  g.onPointerMove(e('touch', 1)); g.onPointerLeave(e('touch')); g.onPointerLeave(e('pen')); assert.deepEqual(hizo, ['lee'])
  g.onPointerMove(e('mouse')); g.onPointerLeave(e('mouse')); assert.deepEqual(hizo, ['lee', 'lee', 'deja'])
})
test('la hora que se deja puesta es de la raya, no de cada gráfica', async () => {
  const { puestaDe } = await import('../src/graficas/puesta.ts'), mirar = () => {}, otra = () => {}
  puestaDe(mirar).h = 13; assert.equal(puestaDe(mirar).h, 13); assert.equal(puestaDe(otra).h, null)
})
test('un clic en un carril deja la hora puesta, y al salir el ratón vuelve a ella', async () => {
  const { sigueHora } = await import('../src/graficas/elige.ts'), vio: (number | null)[] = [], g = sigueHora((e) => (e.clientX < 0 ? null : e.clientX), (h) => { vio.push(h) }), e = (clientX: number) => ({ pointerType: 'mouse', buttons: 0, button: 0, clientX }) as never
  g.onPointerMove(e(9)); g.onPointerLeave(e(9)); g.onPointerMove(e(13)); g.onPointerUp(e(13)); g.onPointerMove(e(16)); g.onPointerLeave(e(16))
  assert.deepEqual(vio, [9, null, 13, 13, 16, 13])
  // Sobre el nombre del carril no hay hora: ni se pierde la puesta al pasar ni al tocarlo.
  vio.length = 0; g.onPointerMove(e(-1)); g.onPointerUp(e(-1)); g.onPointerLeave(e(-1)); assert.deepEqual(vio, [13, 13, 13])
})
