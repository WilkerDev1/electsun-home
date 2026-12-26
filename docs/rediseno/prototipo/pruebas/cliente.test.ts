import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ahorroDe, calleCliente, climaCliente, energiaDe, relojCasa } from '../src/datos/cliente.ts'
import { balance } from '../src/datos/modelo.ts'
import { diaPasado, hoyDe, SISTEMAS } from '../src/datos/sistemas.ts'

const cerca = (a: number, b: number, t = 0.01) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} y ${b}`)
for (const s of SISTEMAS) {
  const hoy = hoyDe(s, 'normal', 11.6)
  test(`${s.nombre}: lo que entra es lo que sale, en cada periodo`, () => { for (const p of ['dia', 'semana', 'mes', 'anio'] as const) { const { total: b } = energiaDe(s, hoy, 11.6, p, 0, 600); cerca(b.sol + b.bateriaSale + b.calleCasa, b.casa + b.solBateria + b.solCalle + b.perdida, 0.005) } })
  test(`${s.nombre}: un mes suma lo mismo que sus días, y el año, que sus meses`, () => { const m = energiaDe(s, hoy, 11.6, 'mes', 1, 600), a = energiaDe(s, hoy, 11.6, 'anio', 0, 600); assert.equal(m.tramos.length, 31); cerca(m.total.sol, a.tramos.find((x) => x.k === 1)!.b.sol); cerca(a.total.sol, a.tramos.reduce((q, x) => q + x.b.sol, 0)) })
  test(`${s.nombre}: no enseña nada de antes de encenderlo`, () => { const a = energiaDe(s, hoy, 11.6, 'anio', 0, 70); assert.equal(a.tramos.length, 3, 'noviembre, diciembre y enero'); assert.equal(energiaDe(s, hoy, 11.6, 'mes', 1, 70).hayAntes, true); assert.equal(energiaDe(s, hoy, 11.6, 'mes', 2, 70).hayAntes, false) })
  test(`${s.nombre}: el reloj de la casa suma lo de cada fuente`, () => { for (const h of relojCasa(s)) cerca(h.kw, h.sol + h.bateria + h.calle); const d = balance(diaPasado(s, 1)); assert.ok(d.casa > 0) })
  test(`${s.nombre}: el mejor rato es de los que sobra sol`, () => { const c = climaCliente(s, hoy, 11.6); for (const [i, r] of c.rato.entries()) if (r) { assert.ok(r.kw > 0.6); assert.ok(i > 0 || r.desde >= 11.6) } })
}
test('sin tarifa no hay ni un peso, y sin costo no hay fecha', () => { const s = SISTEMAS[0]!, a = ahorroDe(s, 393, null, 792_000); assert.equal(a.acumulado, null); assert.equal(a.mes.ahorro, null); assert.equal(a.camino.length, 0); assert.equal(a.recupera, null); const b = ahorroDe(s, 393, 11.5, null); assert.ok(b.acumulado! > 0); assert.equal(b.parte, null); assert.equal(b.recupera, null) })
test('con otra tarifa, el ahorro cambia en la misma proporción y la fecha se adelanta', () => { const s = SISTEMAS[0]!, a = ahorroDe(s, 393, 11.5, 792_000), b = ahorroDe(s, 393, 23, 792_000); cerca(b.acumulado!, a.acumulado! * 2); assert.ok(b.recupera!.k > a.recupera!.k); assert.ok(!a.recupera!.ya) })
test('la finca aislada no tiene calle', () => { const s = SISTEMAS[2]!, c = calleCliente(s, hoyDe(s, 'normal', 11.6), 11.6, 'normal', s.tarifa); assert.equal(c.cortes.length, 0); cerca(c.comprado, 0) })
test('en un apagón, el corte sigue abierto y no hay tensión', () => { const s = SISTEMAS[0]!, c = calleCliente(s, hoyDe(s, 'sinluz', 11.6), 11.6, 'sinluz', s.tarifa); assert.ok(c.cortes.at(-1)!.abierto); assert.equal(c.tension.ahora, 0); assert.ok(c.conLuz > 0.9 && c.conLuz < 1) })
