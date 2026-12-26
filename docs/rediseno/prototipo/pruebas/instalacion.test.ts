import assert from 'node:assert/strict'
import test from 'node:test'
import { ahora as calcula } from '../src/instalacion/motor.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import { casoDe, sucesosDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { balance, N } from '../src/datos/modelo.ts'
import { hoyDe, momentoDe, SISTEMAS } from '../src/datos/sistemas.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { lecturasDemo, perfilDemo } from '../src/instalacion/demo.ts'
import { anota, cambia, cierra, deshaz, guarda, historiaDe, instalacionDe, mete, mueve, ordenaSolo, rehaz, saca } from '../src/instalacion/perfil.ts'
import { pinta, type Aparte, type Lente } from '../src/instalacion/pintura.ts'

const AHORA = 11.6, villa = SISTEMAS[0]!, base = perfilDemo(villa), nada: Aparte = { soc: 60, tempInversor: 45, tempBateria: 30, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '4 s' }, marca: null, dan: null }
const pintaDe = (s = villa, l: Lente = 'kw', x: Partial<Aparte> = {}, p = perfilDemo(s), lee = true) => { const d = hoyDe(s, 'normal', AHORA), m = momentoDe(d, AHORA, AHORA, 'normal'), i = instalacionDe(p), e = esquema(i); return { P: pinta(i, e, calcula(i, lee ? lecturasDemo(s, circuito(s, d, AHORA, 'normal', m), m, i) : {}), { ...nada, ...x }, l), m, e } }

// ── Anotar, mover y deshacer ──
test('deshacer y rehacer vuelven a lo mismo, y un cambio nuevo borra lo rehecho', () => {
  historiaDe('t', () => base); const a = mueve(base, 'alta', { medidor: [2, 3] }), b = anota(a, 'medidor', { directo: false }, 'Ana', 1); guarda('t', a); guarda('t', b); const h = () => historiaDe('t', () => base)
  assert.equal(h().p, b); deshaz('t'); assert.equal(h().p, a); deshaz('t'); assert.equal(h().p, base); deshaz('t'); assert.equal(h().p, base); rehaz('t'); assert.equal(h().p, a); guarda('t', ordenaSolo(a, 'alta')); rehaz('t'); assert.deepEqual(h().p.disp.alta, {})
  cierra('t'); deshaz('t'); assert.deepEqual(h().p.disp.alta, {}, 'al salir de editar ya no se deshace')
})
test('lo que se mueve en el teléfono no mueve la pantalla ancha', () => { const p = mueve(base, 'alta', { medidor: [2, 3] }); assert.deepEqual(p.disp.ancha, {}); assert.deepEqual(p.disp.alta, { medidor: [2, 3] }) })
test('lo anotado sigue en su pieza al cambiar cómo es el sistema', () => {
  const p = anota(base, 'medidor', { amperios: 125 }, 'Ana', 1), q = cambia(p, { bypass: true }), i = instalacionDe(q); assert.equal(i.piezas.find((x) => x.id === 'medidor')?.amperios, 125); assert.ok(i.piezas.some((x) => x.clase === 'bypass')); assert.equal(instalacionDe(cambia(q, { bypass: false })).piezas.find((x) => x.id === 'medidor')?.anotado?.quien, 'Ana')
})
test('una pieza puesta en un cable queda en medio y se puede quitar', () => {
  const c = instalacionDe(base).cables.find((x) => x.a === 'carga')!, [p, id] = mete(base, c.id, { clase: 'seccionador', nombre: 'Seccionador', anotado: null }, 'x'), i = instalacionDe(p); assert.ok(i.cables.some((x) => x.de === c.de && x.a === id) && i.cables.some((x) => x.de === id && x.a === 'carga'))
  const q = saca(p, id)!; assert.equal(instalacionDe(q).piezas.some((x) => x.id === id), false); assert.deepEqual(instalacionDe(q).cables.map((x) => [x.de, x.a]), instalacionDe(base).cables.map((x) => [x.de, x.a]))
})

test('una pieza nueva antes de la casa no apaga lo que se leía', () => {
  const cable = instalacionDe(base).cables.find((x) => x.a === 'carga')!.id, [p] = mete(base, cable, { clase: 'seccionador', nombre: 'Seccionador', anotado: null }, 'y'), a = pintaDe(villa, 'kw', {}, base), b = pintaDe(villa, 'kw', {}, p); assert.equal(b.P.t.carga!.cifra?.v, a.P.t.carga!.cifra?.v); assert.ok(b.e.hilos.every((h) => b.P.h[h.id]!.color === 'nada' || b.P.h[h.id]!.kw !== null))
})

// ── Lo que se lee ──
test('sin lecturas no sale ninguna cifra inventada ni un cero', () => { for (const l of ['kw', 'v', 'a', 'c'] as Lente[]) for (const [id, t] of Object.entries(pintaDe(villa, l, { soc: null, tempInversor: null, tempBateria: null, marca: null }, undefined, false).P.t)) assert.ok(!t.cifra || t.cifra.v === null, `${id} en ${l}: ${t.cifra?.v}`) })
test('la potencia de la calle no lleva «≈» porque el medidor y el inversor cuenten igual', () => { const { P } = pintaDe(); assert.equal(P.t.calle!.cifra?.aprox ?? false, false); assert.notEqual(P.t.calle!.cifra?.v, null) })
test('sin Electsun Link se enseña lo que aguanta, marcado como tope', () => { const { P } = pintaDe(villa, 'a', { link: null }); assert.ok(Object.values(P.t).some((t) => t.cifra?.tope)); assert.ok(Object.values(P.t).every((t) => !t.cifra || t.cifra.v === null || t.cifra.tope)) })

// ── Suelto de la calle: hay luz y no se usa ──
const suelta = { ...villa, id: 'suelta', suelto: 0.185 }
test('suelto de la calle no es un corte: hay tensión, no pasa corriente y la casa sigue', () => {
  const d = hoyDe(suelta, 'normal', AHORA), m = momentoDe(d, AHORA, AHORA, 'normal'), i = Math.round(AHORA * 6), C = circuito(suelta, d, AHORA, 'normal', m); assert.ok(d.sinLuz.every((v) => !v)); assert.equal(m.suelto, true); assert.equal(m.sinLuz, false); assert.equal(m.calle, 0); assert.ok(m.casa! > 0.2)
  assert.ok(C.T.calle!.v! / 2 > 125 && C.T.calle!.v! / 2 < 135, `${C.T.calle!.v}`); assert.ok(C.T.calle!.hz! > 59 && C.T.calle!.hz! < 61); assert.equal(d.suelto!.slice(0, i - 1).some(Boolean), false); assert.equal(d.pv.length, N)
  const b = balance(d); assert.ok(Math.abs(b.sol + b.bateriaSale + b.calleCasa - b.casa - b.solBateria - b.solCalle - b.perdida) < 0.02)
})
test('el dibujo enseña la tensión y la frecuencia, y abre solo el tramo del inversor', () => {
  const { P, e } = pintaDe(suelta, 'kw', { suelto: { v: 260, hz: 60.04 } }, base), A = e.hilos.filter((h) => P.h[h.id]!.abierto); assert.equal(P.t.calle!.cifra?.v, 260); assert.equal(P.t.calle!.cifra?.u, 'V'); assert.equal(P.t.calle!.junto, '60 Hz'); assert.ok(!P.t.calle!.mal)
  assert.equal(A.length, 1); assert.ok([A[0]!.de, A[0]!.a].includes('inversor')); assert.ok(e.hilos.every((h) => !P.h[h.id]!.cortado))
})
test('qué revisar cuando está suelto: se lee, no se abre ni se corta nada', () => {
  const x = FLOTA[0]!, s = sistemaDe(x), antes = s.suelto; s.suelto = 0.185
  try { const c = casoDe(x, AHORA)!; assert.equal(c.titulo, 'Suelto de la calle'); assert.ok(c.pasos.length > 1); assert.ok(c.pasos.every((p) => p.tipo === 'mide' && !p.toca && !p.peligro)); assert.equal(c.lleva.length, 0); assert.ok(sucesosDe(x, AHORA).every((q) => !q.mal)); assert.equal(estadoDe(x), 'normal'); assert.ok(diaFlota(x, AHORA + 0.01).sinLuz.every((v) => !v)) } finally { s.suelto = antes }
})
