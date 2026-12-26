/** Antes de abrir un conector, un fusible, un borne o la batería: cortar y comprobar el cero. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { casoDe } from '../src/datos/ficha.ts'
import { FLOTA } from '../src/datos/flota.ts'

const ABRE = /fusible|conector|mc4|borne|apriete|lavar|rs485/i, MIRA = /sin tocar/i
for (const ahora of [7.5, 11.6, 17.65, 20.9]) for (const x of FLOTA) {
  const P = casoDe(x, ahora)?.pasos ?? []; if (!P.length) continue
  test(`${x.nombre}, ${ahora} h`, () => {
    const corta = P.findIndex((p) => p.tipo === 'corta'), cero = P.findIndex((p) => p.tipo === 'cero')
    P.forEach((p, i) => {
      if (p.tipo !== 'mide') return
      if (ABRE.test(p.que) && !MIRA.test(p.que)) assert.ok(p.toca, `«${p.que}» se toca y no está marcado`)
      if (p.toca) assert.ok(corta >= 0 && cero > corta && i > cero, `«${p.que}» va antes de cortar y comprobar`)
      const v = /^([\d,.]+) V/.exec(p.espera); if (v && +v[1]!.replace(',', '') >= 50) assert.ok(p.peligro, `«${p.que}» espera ${p.espera} y no avisa`)
    })
    if (corta >= 0) { assert.ok(cero > corta, 'hay corte sin comprobación'); assert.match(P[cero]!.espera, /^0 [VA]$/) }
    assert.deepEqual(P.filter((p) => p.tipo === 'mide').map((p) => p.rot), P.filter((p) => p.tipo === 'mide').map((_, i) => String(i + 1)))
  })
}
