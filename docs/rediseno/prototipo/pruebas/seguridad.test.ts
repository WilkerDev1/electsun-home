/** Antes de abrir un conector, un fusible, un borne o la batería: cortar y comprobar el cero. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { casoDe, casoInversor } from '../src/datos/ficha.ts'
import { FLOTA } from '../src/datos/flota.ts'

const ABRE = /fusible|conector|mc4|borne|apriete|rs485/i, SEPARA = /fusible|mc4/i, MIRA = /sin tocar/i
for (const ahora of [7.5, 11.6, 17.65, 20.9]) for (const x of FLOTA) for (const averia of ['suya', 'inversor'] as const) {
  const P = (averia === 'suya' ? casoDe(x, ahora) : casoInversor(x, ahora))?.pasos ?? []; if (!P.length) continue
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
