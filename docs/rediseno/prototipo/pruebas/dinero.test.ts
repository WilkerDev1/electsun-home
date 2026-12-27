import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anota, anotadoDe, caminoDe, deLaFactura, leePesos, todoAnotado, vistaDinero } from '../src/datos/dinero.ts'
import { dia, suma } from '../src/datos/modelo.ts'
import { autonomia, HOY, hoyDe, SISTEMAS } from '../src/datos/sistemas.ts'

const AHORA = 11.6, cerca = (a: number, b: number, t = 0.005) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} y ${b}`)
test('lee pesos como los escribe la gente', () => { for (const [t, v] of [['11.50', 11.5], ['11,50', 11.5], ['RD$ 11.5', 11.5], ['1,250,000', 1250000], ['792,000', 792000], ['4,600', 4600], ['', null], ['0', null], ['RD$', null], ['1.2.3', null]] as const) assert.equal(leePesos(t), v, t) })
test('el precio sale de la factura, y sin sus dos datos no sale', () => { assert.equal(deLaFactura(4600, 400), 11.5); assert.equal(deLaFactura(4600, null), null); assert.equal(deLaFactura(null, 400), null) })
for (const s of SISTEMAS) {
  const hoy = hoyDe(s, 'normal', AHORA), tarifa = { v: s.tarifa, quien: 'oficina' as const, nota: null, anotada: '4 ene' }, ve = (a: Parameters<typeof vistaDinero>[3]) => vistaDinero(s, hoy, AHORA, a)
  test(`${s.nombre}: sin tarifa no hay dinero en ningún sitio, pero sí energía`, () => { const d = ve({ tarifa: null, costo: s.costo }); assert.deepEqual([d.mes.ahorro, d.mes.calle, d.total.v, d.anual, d.recupera], [null, null, null, null, null]); assert.ok(d.meses.every((m) => m.ahorro === null && m.acumulado === null)); assert.ok(d.mes.propio > 0 && d.total.kwh > 0); assert.equal(caminoDe(d), null) })
  test(`${s.nombre}: sin costo hay ahorro, pero no se habla de recuperarlo`, () => { const d = ve({ tarifa, costo: null }); assert.ok(d.total.v! > 0); assert.deepEqual(d.recupera, { parte: null, falta: 'costo' }); assert.equal(caminoDe(d), null) })
  test(`${s.nombre}: los meses llevan a lo ahorrado y el camino termina en el costo`, () => { const d = ve({ tarifa, costo: s.costo }), c = caminoDe(d)!; cerca(d.meses.at(-1)!.acumulado!, d.total.v!); assert.equal(d.mes.ahorro, d.meses.at(-1)!.ahorro); for (let i = 1; i < d.meses.length; i++) assert.ok(d.meses[i]!.acumulado! >= d.meses[i - 1]!.acumulado!); assert.equal(c.costo, s.costo); for (let i = 1; i < c.medido.length; i++) assert.ok(c.medido[i]!.a >= c.medido[i - 1]!.a, 'el camino no va para atrás'); assert.ok(d.recupera && 'fecha' in d.recupera && (d.recupera.ya || c.fin > c.hoy)) })
  test(`${s.nombre}: el doble de precio, el doble de ahorro`, () => { const a = ve({ tarifa, costo: null }), b = ve({ tarifa: { ...tarifa, v: s.tarifa * 2 }, costo: null }); cerca(b.total.v!, a.total.v! * 2); cerca(b.mes.ahorro!, a.mes.ahorro! * 2) })
  test(`${s.nombre}: sin calle no se dice lo comprado`, () => assert.equal(ve({ tarifa, costo: null }).haycalle, s.tipo !== 'aislado'))
}
test('anotar cambia lo que lee el inicio, y deshacer lo deja como estaba', () => { const s = SISTEMAS[0]!, era = [s.tarifa, s.ahorrado, s.costo], v = anota(s, { tarifa: { v: 23, nota: 'De tu factura' } }); assert.deepEqual([anotadoDe(s).tarifa!.v, anotadoDe(s).tarifa!.quien, s.tarifa], [23, 'cliente', 23]); assert.equal(anotadoDe(s).costo, era[2]); v(); assert.deepEqual([s.tarifa, s.ahorrado, s.costo], era); assert.deepEqual(todoAnotado(), {}) })
test('una batería de respaldo no baja con luz, y entra cuando se va', () => { const s = SISTEMAS[0]!, p = { ...s.planta, respaldo: true }, a = dia(p, HOY), b = dia(p, HOY, { apagones: [{ dia: HOY, desde: 19, hasta: 22 }] }); assert.ok(a.soc.every((v) => v! >= 99.9)); assert.equal(suma(a.bateria.map((v) => Math.max(0, v ?? 0))), 0); assert.ok(b.soc.at(-1)! < 95 && b.bateria[Math.round(20 * 6)]! > 0); assert.ok(autonomia({ ...s, planta: p, usoBateria: 'respaldo' }, a, AHORA)! > 6) })
