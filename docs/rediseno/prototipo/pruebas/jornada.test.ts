import assert from 'node:assert/strict'
import test from 'node:test'
import { FLOTA } from '../src/datos/flota.ts'
import { alrededor, enPalabras, enPunto, MANANA, TARDE } from '../src/datos/dicho.ts'
import { aprox, efectos, jornadaDe, tocaDe, type VisitaDia } from '../src/datos/jornada.ts'

const BASE = { lat: 18.486, lon: -69.931 }
const V: VisitaDia[] = [[1, 9.5, 1.25], [4, 13, 2], [3, 15.5, 1]].map(([i, h, dura], k) => ({ id: `j${k}`, item: FLOTA[i!]!, tipo: 'Correctiva', motivo: '', dura: dura!, dicho: alrededor(h!), confirmada: true, lleva: [] }))

test('la hora sale del orden y de lo marcado, nunca antes de que empiece lo que se le dijo al cliente', () => {
  const D = jornadaDe(V, { j0: { llego: 9.5, termino: 10.75 } }, 11.6, BASE)
  assert.equal(D[0]!.estado, 'hecha'); assert.equal(D[0]!.h, 9.5); assert.ok(D[0]!.real)
  assert.ok(D[1]!.h >= 12 && D[1]!.h < 13); assert.ok(!D[1]!.real); assert.ok(D[2]!.h >= D[1]!.fin); assert.equal(tocaDe(D)!.id, 'j1')
})
test('si una visita se alarga, las de detrás se corren solas', () => {
  const T = { j0: { llego: 9.5, termino: 10.75 }, j1: { llego: 13.2 } }, a = jornadaDe(V, T, 14, BASE), b = jornadaDe(V, { ...T, j1: { llego: 13.2, extra: 3 } }, 14, BASE)
  assert.ok(b[2]!.h > a[2]!.h + 2); assert.ok(b[2]!.tarde > 1); assert.deepEqual(b[2]!.dicho, { desde: 14.5, hasta: 16.5 }, 'lo dicho no cambia solo')
  const E = efectos(a, b); assert.equal(E.length, 1); assert.ok(E[0]!.rompe)
})
test('con «no había nadie», la siguiente se adelanta y la parada no ocupa sitio', () => {
  const T = { j0: { llego: 9.5, termino: 10.75 }, j1: { salio: 12.8, llego: 13.1 } }, a = jornadaDe(V, T, 13.2, BASE), b = jornadaDe(V, { ...T, j1: { ...T.j1, problema: { caso: 'nadie' as const, h: 13.2, detalle: '' } } }, 13.2, BASE)
  assert.equal(b.find((p) => p.id === 'j1')!.estado, 'no'); assert.equal(b.at(-1)!.h, 14.5, 'no se adelanta a lo que se le dijo'); assert.equal(tocaDe(b)!.id, 'j2')
  const sin = V.map((v) => ({ ...v, dicho: null })), c = jornadaDe(sin, { ...T, j1: { ...T.j1, problema: { caso: 'nadie' as const, h: 13.2, detalle: '' } } }, 13.2, BASE); assert.ok(c.at(-1)!.h < 14, 'con solo el día, sí se adelanta')
})
test('los mismos hechos en otro orden dan el mismo día', () => {
  const H = { j0: { llego: 9.5, termino: 10.75 }, j2: { llego: 11, termino: 12 } }, a = jornadaDe(V, H, 12.1, BASE), b = jornadaDe([V[2]!, V[0]!, V[1]!], H, 12.1, BASE)
  assert.deepEqual(a.map((p) => [p.id, aprox(p.h)]), b.map((p) => [p.id, aprox(p.h)]))
})
test('una visita abierta nunca «termina» en el pasado', () => { const D = jornadaDe(V, { j0: { llego: 8 } }, 11, BASE); assert.ok(D[0]!.fin > 11) })
test('«≈ 3:30 pm» vale de 2:30 a 4:30: dentro no se avisa a nadie, y pasado se cuenta desde el final', () => {
  const con = (extra: number) => jornadaDe(V, { j0: { llego: 9.5, termino: 10.75 }, j1: { llego: 13.2, extra } }, 14, BASE)[2]!, bien = con(0.8), mal = con(2)
  assert.ok(bien.h > 15.5 && bien.h <= 16.5); assert.equal(bien.tarde, 0); assert.ok(Math.abs(mal.tarde - (mal.h - 16.5)) < 0.002)
})
test('con solo el día nadie llega tarde', () => { const D = jornadaDe(V.map((v) => ({ ...v, dicho: null })), { j0: { llego: 9.5, extra: 6 } }, 11, BASE); assert.ok(D.every((p) => p.tarde === 0)); assert.ok(D[2]!.noCabe) })
test('lo que se le dice al cliente se escribe igual que en la agenda', () => {
  assert.deepEqual([alrededor(10), alrededor(10.1), alrededor(14.5), enPunto(13), enPunto(10), enPunto(10.5), MANANA, TARDE, { desde: 8, hasta: 11 }].map((t) => enPalabras(t).replaceAll('\u00a0', ' ')), ['≈ 10 am', '≈ 10 am', '≈ 2:30 pm', 'a la 1 pm', 'a las 10 am', 'a las 10:30 am', 'por la mañana', 'por la tarde', 'de 8 am a 11 am'])
})
