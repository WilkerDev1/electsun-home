/** La marca va pegada a los puntos de la foto, y el lápiz escribe con su presión. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cajaDe, claseDe, encuadra, FOTO, suave, tinta, tocado, type Toque } from '../src/lapiz.ts'
import { FLOTA } from '../src/datos/flota.ts'
import { hastaPunto } from '../src/datos/visitaDemo.ts'

const circulo: Toque[] = Array.from({ length: 40 }, (_, i) => [50 + 14 * Math.cos((i / 39) * 6.28), 40 + 14 * Math.sin((i / 39) * 6.28), 0.5])
test('la marca señala el mismo punto y no se deforma, se vea al tamaño que se vea', () => {
  const c = cajaDe([suave(circulo)])!
  for (const [w, h] of [[92, 64], [104, 72], [138, 104], [176, 120], [600, 170], [300, 420], [168, 168], [560, 420], [1000, 750]] as const) {
    const m = encuadra(w, h, c), cx = m.x + 50 * m.k, cy = m.y + 40 * m.k; assert.ok(Math.abs(m.w / m.h - FOTO.w / FOTO.h) < 1e-9, 'la foto se estira'); assert.ok(m.x + c.x * m.k >= -0.01 && m.x + c.X * m.k <= w + 0.01 && m.y + c.y * m.k >= -0.01 && m.y + c.Y * m.k <= h + 0.01, `${w} × ${h}: el recorte corta la marca`)
    // El centro del círculo cae sobre el punto (50, 40) de la foto, que es donde se dibujó.
    assert.ok(Math.abs((cx - m.x) / m.w - 0.5) < 1e-9 && Math.abs((cy - m.y) / m.h - 40 / 75) < 1e-9)
  }
})
test('sin marcas la foto llena su hueco y va centrada', () => { const m = encuadra(300, 100, null); assert.equal(m.w, 300); assert.equal(m.y, (100 - 225) / 2); const q = encuadra(100, 300, null); assert.equal(q.h, 300) })
test('apretar más hace el trazo más ancho', () => {
  const ancho = (p: number) => { const c = cajaDe([tinta(Array.from({ length: 12 }, (_, i) => [i * 5, 20, p] as Toque), 4)])!; return c.Y - c.y }
  assert.ok(ancho(0.9) > ancho(0.5) && ancho(0.5) > ancho(0.1)); assert.equal(claseDe(tinta(circulo, 4)), 'tinta'); assert.equal(claseDe(suave(circulo)), undefined); assert.equal(claseDe({ d: suave(circulo), fino: true }), 'fino')
})
test('el botón del lápiz borra el trazo que toca y no otro', () => { const L = [suave([[10, 10, 0.5], [20, 10, 0.5], [30, 10, 0.5]]), suave(circulo)]; assert.equal(tocado(L, 64, 40, 3), 1); assert.equal(tocado(L, 20, 11, 3), 0); assert.equal(tocado(L, 90, 70, 3), -1) })
test('las marcas de muestra caben en su foto', () => { for (const f of hastaPunto('t', FLOTA[0]!, 'Preventiva', 11.6, 'firma').fotos) if (f.marcas) { const c = cajaDe(f.marcas)!; assert.ok(c.x >= 0 && c.y >= 0 && c.X <= FOTO.w && c.Y <= FOTO.h) } })
