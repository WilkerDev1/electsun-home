import assert from 'node:assert/strict'
import { test } from 'node:test'
import { vistaCalle, vistaClima, vistaEnergia, type Periodo, type PeriodoC } from '../src/datos/secciones.ts'
import { hoyDe, SISTEMAS } from '../src/datos/sistemas.ts'

const cerca = (a: number, b: number, t = 0.01) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${a} y ${b}`), suma = (L: (number | null)[]) => L.reduce<number>((a, v) => a + (v ?? 0), 0), AHORA = 11.6
const PERIODOS: Periodo[] = ['dia', 'semana', 'mes', 'anio'], CORTES: PeriodoC[] = ['semana', 'mes', 'anio']
for (const s of SISTEMAS) {
  const hoy = hoyDe(s, 'normal', AHORA), calle = s.tipo !== 'aislado'
  test(`${s.nombre}: las barras suman las cifras de arriba`, () => { for (const p of PERIODOS) { const d = vistaEnergia(s, hoy, AHORA, 'normal', p, 0); cerca(suma(d.tramos.map((x) => x.pv)), d.total.pv!); cerca(suma(d.tramos.map((x) => x.casa)), d.total.casa!); for (const x of d.tramos) if (x.origen && x.casa !== null) cerca(x.origen.sol + x.origen.bateria + x.origen.calle, x.casa) } })
  test(`${s.nombre}: la semana son siete barras y el año doce`, () => { assert.equal(vistaEnergia(s, hoy, AHORA, 'normal', 'semana', 0).tramos.length, 7); assert.equal(vistaEnergia(s, hoy, AHORA, 'normal', 'anio', 0).tramos.length, 12) })
  test(`${s.nombre}: las horas que no han llegado van sin leer, no en cero`, () => { const d = vistaEnergia(s, hoy, AHORA, 'normal', 'dia', 0), h = d.calor.pv.filas.at(-1)!.horas; assert.ok(h[9] !== null); assert.equal(h[12], null); assert.equal(h[23], null) })
  test(`${s.nombre}: sin calle no hay comprado ni vendido`, () => { const d = vistaEnergia(s, hoy, AHORA, 'normal', 'mes', 0); assert.equal(d.calle, calle); assert.equal(d.total.comprado !== null, calle); assert.equal(d.total.vendido !== null, calle) })
  if (calle) {
    test(`${s.nombre}: los cortes cuadran con sus columnas y con lo que cubrió la batería`, () => { for (const p of CORTES) { const d = vistaCalle(s, hoy, AHORA, 'normal', p); assert.equal(suma(d.columnas.map((c) => c.cortes)), d.cuantos); cerca(suma(d.columnas.map((c) => c.min)) / 60, d.horas!, 0.02); if (d.cubrio) assert.equal(d.cubrio.si + d.cubrio.no + d.cubrio.noSeSabe, d.cuantos) } })
    test(`${s.nombre}: sin luz ahora, el corte sigue abierto y no hay tensión`, () => { const d = vistaCalle(s, hoyDe(s, 'sinluz', AHORA), AHORA, 'sinluz', 'mes'); assert.equal(d.ahora.estado, 'sinluz'); assert.ok(d.cortes[0]!.abierto); assert.ok(!d.ahora.v) })
    test(`${s.nombre}: sin lecturas no se dice que haya luz`, () => { const d = vistaCalle(s, hoyDe(s, 'sindatos', AHORA), AHORA, 'sindatos', 'mes'); assert.equal(d.ahora.estado, 'sindato'); assert.equal(d.ahora.v, null) })
    test(`${s.nombre}: suelto de la calle no es un corte`, () => { const a = vistaCalle(s, hoy, AHORA, 'normal', 'mes'), b = vistaCalle({ ...s, suelto: 0.185 }, hoy, AHORA, 'normal', 'mes'); assert.equal(b.ahora.estado, 'suelto'); assert.equal(b.cuantos, a.cuantos); assert.equal(b.horas, a.horas) })
  }
  test(`${s.nombre}: el techo va de siete días atrás a seis adelante, con su margen`, () => { const d = vistaClima(s, hoy, AHORA, 'normal', true); assert.equal(d.dias.filter((x) => x.en < 0).length, 7); assert.equal(d.dias.at(-1)!.en, 6); for (const x of d.dias) { if (x.en < 0) assert.ok(x.fue !== null && x.dicho !== null); if (x.en > 0) { assert.equal(x.fue, null); assert.ok(x.bajo! <= x.kwh! && x.kwh! <= x.alto!) } } assert.ok(d.horas.every((h) => h.kwh === null || h.kwh >= 0)) })
  test(`${s.nombre}: sin conexión, el clima dice de qué hora es`, () => { assert.equal(vistaClima(s, hoy, AHORA, 'normal', true).atrasado, null); assert.ok(vistaClima(s, hoy, AHORA, 'normal', false).atrasado) })
}
test('lo leído de la calle: hoy acaba a esta hora, y en el año no consta a qué horas', () => { const s = SISTEMAS[0]!, d = vistaCalle(s, hoyDe(s, 'normal', AHORA), AHORA, 'normal', 'mes'); assert.deepEqual(d.columnas.at(-1)!.leido, [{ desde: 0, hasta: AHORA }]); cerca(d.leido!, 100); const a = vistaCalle(s, hoyDe(s, 'normal', AHORA), AHORA, 'normal', 'anio'); assert.equal(a.leido, null); assert.ok(a.columnas.every((c) => c.leido === null)) })
