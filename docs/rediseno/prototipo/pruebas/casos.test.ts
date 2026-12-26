/** Lo que la demo de siempre no enseña: la red de la casa, las visitas cortas y lo que dice el inversor. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ajustesDe, extraDe, propiaDe } from '../src/datos/equipo.ts'
import { escaneoDe } from '../src/datos/escaneo.ts'
import { diaFlota, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { informeDe } from '../src/datos/informe.ts'
import { enColumnas, enRegla } from '../src/datos/jornada.ts'
import { balance } from '../src/datos/modelo.ts'
import { anular, lee, pagar, ponerComprobante, porCobrar } from '../src/datos/negocio.ts'
import { camposDe, contextoDe, nuevo, pasosDe, plantillaDe } from '../src/datos/visita.ts'
import { anotaRed, enElBreaker, rangoCalle, reconoce, redDe, SERVICIOS } from '../src/datos/red.ts'

test('la red se reconoce por lo que marcó el multímetro', () => {
  for (const q of SERVICIOS) { const m = Object.fromEntries(enElBreaker(q.s).map((p) => [p.par, p.nominal])); assert.equal(reconoce(m), q.s.fases === 1 && q.s.tensionFasesV === null ? null : q.id, `${q.nombre}: con 120 V al neutro pueden ser tres`) }
  assert.equal(reconoce({ ll: 224 }), null, 'entre 208 y 240 no se escoge por nadie')
  assert.equal(reconoce({}), null); assert.equal(reconoce({ ll: 12 }), null)
})
test('una red propuesta no juzga la tensión; confirmada, sí', () => {
  const x = FLOTA.find((q) => redDe(q)?.origen === 'propuesta')!; assert.equal(rangoCalle(redDe(x)), null); assert.equal(rangoCalle(null), null)
  const vuelve = anotaRed(x, SERVICIOS[0]!.s, 'Prueba'), r = rangoCalle(redDe(x)); assert.ok(r && r.bueno[0] < 240 && r.bueno[1] > 240); vuelve(); assert.equal(redDe(x)?.origen, 'propuesta')
})
test('dos visitas cortas y seguidas no se pisan, y ninguna se adelanta', () => {
  const L = [{ h: 9.5, fin: 9.67 }, { h: 9.75, fin: 9.92 }, { h: 15, fin: 16 }], r = enRegla(L, 1); assert.ok(r[1]!.h >= r[0]!.h + 1); r.forEach((q, i) => { assert.ok(q.h >= L[i]!.h); assert.equal(q.de, 1) }); assert.equal(r[2]!.h, 15)
})
test('dos a la misma hora van en columnas', () => {
  const C = enColumnas([{ h: 9, fin: 11 }, { h: 10, fin: 12 }, { h: 13, fin: 14 }]); assert.deepEqual(C, [{ col: 0, de: 2 }, { col: 1, de: 2 }, { col: 0, de: 1 }])
})
test('energía propia: partes entre 0 y 1, y sin lectura no hay hoy', () => {
  for (const x of FLOTA.slice(0, 12)) { const s = sistemaDe(x), b = balance(diaFlota(x, 11.6), 70); for (const p of propiaDe(s, b)) for (const v of [p.casa, p.sol]) assert.ok(v === null || (v >= -1e-6 && v <= 1 + 1e-6), `${x.nombre} ${p.t} ${v}`); assert.equal(propiaDe(s, b, true)[0]!.casa, null) }
})
test('lo que el equipo no da se queda sin valor, no en cero', () => {
  for (const x of FLOTA) { const s = sistemaDe(x), d = diaFlota(x, 11.6), S = escaneoDe(x, s, d, 11.6, 'normal'); assert.ok(S.some((q) => q.filas.some((f) => f.valor === null))); for (const q of S) { assert.ok(q.filas.length, q.titulo); for (const f of q.filas) assert.ok(f.valor === null || !/NaN|undefined|—/.test(f.valor), `${x.nombre} ${f.etiqueta} ${f.valor}`) }
    const vacio = { ...d, pv: d.pv.map(() => null) }; assert.equal(extraDe(s, vacio, 11.6, 'sindatos', 100).horas, null); const a = ajustesDe(s); assert.equal(a.red === null, s.tipo === 'aislado'); assert.equal(a.bateria === null, !s.planta.bateriaKwh) }
})
test('solo se anula lo pendiente, y lo anulado no se cobra ni suma', () => {
  const debe = porCobrar(lee().facturas), f = debe[0]!, hecha = lee().facturas.find((q) => q.pagada !== null)!
  assert.equal(anular(hecha.id, 'Duplicada'), null); assert.equal(anular(f.id, ' '), null)
  const vuelve = anular(f.id, 'Duplicada')!; assert.equal(porCobrar(lee().facturas).length, debe.length - 1); assert.equal(pagar(f.id, 0, 'efectivo'), null); vuelve(); assert.equal(porCobrar(lee().facturas).length, debe.length)
  ponerComprobante(f.id, ' E31 ')!; assert.equal(lee().facturas.find((q) => q.id === f.id)!.comprobante, 'E31')
})
test('el informe no da por buenos los paneles si un grupo da menos', () => {
  const x = FLOTA.find((q) => q.nombre === 'Casa Los Prados')!, c = contextoDe(x), P = pasosDe(plantillaDe(x, 'Preventiva', 9), c), claves = P.flatMap((p) => camposDe(p, c)).filter((h) => h.campo.id === 'string_corriente').map((h) => h.clave)
  const dice = (v: number[]) => informeDe({ t: { ...nuevo('v'), r: Object.fromEntries(claves.map((k, i) => [k, v[i] ?? v[0]!])) }, P, c, item: x, equipos: sistemaDe(x).equipos, tipo: 'Preventiva', fecha: '', tecnico: { nombre: '', ini: '' }, resumen: '', piezas: [], proxima: () => '' }).revisado.find((q) => q.id === 'strings')
  assert.ok(claves.length > 1); assert.equal(dice([10, 10])?.nota, 'bien'); assert.equal(dice([10, 6])?.nota, 'mal'); assert.match(dice([10, 6])!.dice, /El 2 da menos/)
})
