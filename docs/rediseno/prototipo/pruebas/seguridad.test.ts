/** Antes de abrir un conector, un fusible, un borne o la batería: cortar y comprobar el cero. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { REVISADO } from '../src/datos/corte.ts'
import { casoDe, casoEntero, casoInversor, publica } from '../src/datos/ficha.ts'
import { FLOTA } from '../src/datos/flota.ts'

const ABRE = /fusible|conector|mc4|borne|apriete|rs485/i, SEPARA = /fusible|mc4/i, MIRA = /sin tocar/i
for (const ahora of [7.5, 11.6, 17.65, 20.9]) for (const x of FLOTA) for (const averia of ['suya', 'inversor'] as const) {
  const P = (averia === 'suya' ? casoEntero(x, ahora) : casoInversor(x, ahora))?.pasos ?? []; if (!P.length) continue
  test(`${x.nombre}, ${averia === 'suya' ? 'lo suyo' : 'inversor parado'}, ${ahora} h`, () => {
    const corta = P.findIndex((p) => p.tipo === 'corta'), cero = P.findIndex((p) => p.tipo === 'cero' && /^0 V/.test(p.espera)), ultimo = P.findLastIndex((p) => p.tipo === 'corta')
    P.forEach((p, i) => {
      if (p.tipo !== 'mide') return
      if (ABRE.test(p.que) && !MIRA.test(p.que)) assert.ok(p.toca, `«${p.que}» se toca y no está marcado`)
      if (p.toca) assert.ok(corta >= 0 && cero > ultimo && i > cero, `«${p.que}» va antes de cortar y medir la tensión`)
      if (p.toca && SEPARA.test(p.que)) assert.ok(P.slice(0, i).some((q) => q.tipo === 'cero' && q.espera === '0 A' && q.en === p.en.replace('!', '')), `«${p.que}» se separa sin medir la corriente de ese string`)
      if (/V$/.test(p.espera) && +p.espera.split(' ')[0]!.replace(',', '') > 0) assert.ok(corta < 0 || i < corta || !p.toca, `«${p.que}» se mide con tensión y va con el corte`)
      const v = /^([\d,.]+) V/.exec(p.espera); if (v && +v[1]!.replace(',', '') >= 50) assert.ok(p.peligro, `«${p.que}» espera ${p.espera} y no avisa`)
    })
    // Cero amperios no es cero voltios: el corte siempre se comprueba con tensión.
    if (corta >= 0) assert.ok(cero > corta, 'hay corte sin medir la tensión')
    for (const q of P.filter((z) => z.tipo === 'cero')) assert.match(q.espera, /^0 (V(, tras .+)?|A)$/)
    assert.deepEqual(P.filter((p) => p.tipo === 'mide').map((p) => p.rot), P.filter((p) => p.tipo === 'mide').map((_, i) => String(i + 1)))
  })
}

// Sin la firma de un técnico no sale nada del corte: ni en la lista ni en el dibujo, que pintan los mismos pasos.
test('sin revisar, solo queda lo que se mira sin abrir nada', () => {
  assert.equal(REVISADO, null); let guardados = 0
  for (const ahora of [7.5, 11.6, 20.9]) for (const x of FLOTA) for (const todo of [casoEntero(x, ahora), casoInversor(x, ahora)]) {
    if (!todo) continue
    const c = publica(todo)
    for (const p of c.pasos) { assert.ok(p.mira && p.tipo === 'mide' && !p.toca && !p.peligro, `«${p.que}» no se mira sin abrir`); assert.doesNotMatch(p.que + p.espera, /candado|breaker|\bV$|\bA$|pinza|borne|tensión de/i) }
    assert.deepEqual(c.pasos.map((p) => [p.n, p.rot]), c.pasos.map((_, i) => [i + 1, String(i + 1)]))
    assert.equal(!!c.pendiente, c.pasos.length < todo.pasos.length); if (c.pendiente) guardados++
    if (c.pendiente) assert.ok(!c.lleva.some((q) => q.id === 'candado' || q.id === 'guantes'))
    assert.deepEqual(publica(todo, true), todo, 'revisado, sale entero')
  }
  assert.ok(guardados > 0); for (const x of FLOTA) assert.deepEqual(casoDe(x, 11.6)?.pasos, casoEntero(x, 11.6) ? publica(casoEntero(x, 11.6)!).pasos : undefined)
})
