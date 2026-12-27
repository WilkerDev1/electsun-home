import assert from 'node:assert/strict'
import test from 'node:test'
import { avisoDe, avisoTexto, conHora, desdeCuando, hechosDe, historialDe } from '../src/datos/ficha.ts'
import { diaFlota, FLOTA, PLANTAS, sistemaDe, type Item } from '../src/datos/flota.ts'
import { DESDE_MUDO, plantaDe, porUrgencia } from '../src/datos/plantas.ts'
import { deInversor, momentoDe, mudosDe } from '../src/datos/sistemas.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import { filasMapa, TOPE_FILAS } from '../src/graficas/filas.ts'
import { lasPeores, resume, TOPE_LINEAS } from '../src/graficas/muchos.ts'
import type { Linea } from '../src/graficas/Traza.tsx'
import { lecturasDemo, perfilDemo } from '../src/instalacion/demo.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { CON_FOTO, monta, type Geos } from '../src/instalacion/montaje.ts'
import { ahora as calcula, type Equipo, type StringPV } from '../src/instalacion/motor.ts'
import { instalacionDe } from '../src/instalacion/perfil.ts'
import { pinta } from '../src/instalacion/pintura.ts'
import { CIFRAS, conInversor, escalonDe, soloInversor, suyosDe, unoAUno } from '../src/instalacion/planta.ts'

const H = 11.6, planta = (id: string) => PLANTAS.find((x) => x.id === id)!
const geos: Geos = (g) => ({ prop: g.clase === 'carga' ? 1.7 : CON_FOTO[g.clase] ? 0.7 : 1, anclas: {} })
function todo(x: Item, h = H) {
  const s = sistemaDe(x), d = diaFlota(x, h), m = momentoDe(d, h, h, 'normal'), C = circuito(s, d, h, 'normal', m), inst = instalacionDe(perfilDemo(s)), e = esquema(inst), a = calcula(inst, lecturasDemo(s, C, m, inst, h)), D = deInversor(s), n = D ? s.equipos.find((q) => q.id === 'inversor')!.cantidad : 1
  return { s, inst, e, a, C, P: pinta(inst, e, a, { soc: null, tempInversor: 40, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '4 s' }, marca: null, dan: null }, 'kw'), pl: plantaDe(C.strings.map((t) => ({ id: t.id, nombre: t.nombre, paneles: t.string!.n, kw: t.kw, v: t.v, a: t.a })), D ?? C.strings.map(() => 0), n, mudosDe(s, h)) }
}
const linea = (id: string, f: number, corte = 99): Linea => ({ id, nombre: id, color: '', v: Array.from({ length: 24 }, (_, i) => (i > corte ? null : i > 6 && i < 18 ? 10 * f : 0)) })

test('el dibujo sube de escalón según lo que hay, y nunca reparte por su cuenta', () => {
  assert.deepEqual([[2, 1, true], [4, 1, true], [6, 1, true], [12, 2, true], [35, 5, true], [60, 12, true], [100, 20, true], [12, 3, false]].map(([n, k, sabe]) => escalonDe(n as number, k as number, sabe as boolean)), ['paneles', 'paneles', 'bloque', 'columnas', 'columnas', 'cuadricula', 'cuadricula', 'bloque'])
})
test('una línea de cinco inversores son cinco equipos, y cada string cae en una entrada del suyo', () => {
  const E = unoAUno([{ id: 'pan', tipo: 'panel', cantidad: 60 }, { id: 'inv', tipo: 'inversor', cantidad: 5 }].map((e) => ({ catalogoId: null, modelo: 'X', tecnica: null, ...e }) as Equipo)), S = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, mppt: i + 1, nombre: `${i}`, panelId: 'pan', enSerie: 6 }) as StringPV)
  assert.deepEqual(E.map((e) => [e.id, e.cantidad]), [['pan', 60], ['inv:1', 1], ['inv:2', 1], ['inv:3', 1], ['inv:4', 1], ['inv:5', 1]])
  assert.deepEqual(conInversor(S, E, (i) => i >> 1).map((s) => [s.inversorId, s.mppt]).slice(0, 4), [['inv:1', 1], ['inv:1', 2], ['inv:2', 1], ['inv:2', 2]]); assert.ok(conInversor(S, E, null).every((s) => s.inversorId === null))
})
test('siguiendo los cables, cada inversor encuentra los suyos; con uno suelto no se supone nada', () => {
  for (const x of PLANTAS) { const { inst, s } = todo(x), Q = suyosDe(inst), e = x.especial!; if (e.sinReparto) { assert.equal(Q, null, x.id); continue } if (e.strings.length < 2) continue; assert.deepEqual(Q!.map((q) => q.strings.length), e.strings.map((q) => q.length), x.id); const uno = soloInversor(inst, Q![1]!.inv); assert.equal(uno.piezas.filter((p) => p.clase === 'panel').length, e.strings[1]!.length); assert.equal(uno.piezas.filter((p) => p.clase === 'inversor').length, 1); assert.ok(s) }
  const { inst } = todo(planta('s216')); assert.equal(suyosDe({ ...inst, cables: inst.cables.filter((c) => c.de !== inst.piezas.find((p) => p.clase === 'panel')!.id) }), null)
})
test('el inversor que no se lee se dice, y ninguna suma lo cuenta como cero', () => {
  for (const id of ['s630', 's1080']) {
    const { a, pl, P, C } = todo(planta(id)), n = pl.inversores.length, mudo = planta(id).especial!.sinLeer![0]!
    assert.equal(pl.leidos, n - 1); assert.equal(pl.inversores[mudo]!.kw, null); assert.ok(pl.inversores[mudo]!.strings.every((q) => q.kw === null && q.nota === 'sin'))
    assert.deepEqual(a.planta!.inversores, { leidos: n - 1, de: n }); assert.equal(a.planta!.paneles.valor, null); assert.equal(a.planta!.paneles.van!.leidos, n - 1)
    assert.equal(P.t.inversor!.partes![mudo]!.cifra.v, null); assert.ok(C.strings.some((t) => t.kw === null))
  }
  assert.equal(todo(planta('s630'), DESDE_MUDO - 0.5).pl.leidos, 5, 'antes de callarse sí se leía')
})
test('sin saber de quién es cada string, el total de la planta sí se sabe y el de cada uno no', () => {
  const { P, a } = todo(planta('s203')); assert.ok(a.planta!.paneles.valor! > 50_000); assert.ok(P.t.panel!.cifra!.v! > 50); assert.ok(P.t.panel!.filas!.every((q) => q.v === null)); assert.equal(P.t.inversor!.partes, undefined)
})
test('un string flojo se encuentra entre cien, y su inversor sale el primero de la lista', () => {
  for (const [id, malo] of [['s630', 's17'], ['s1080', 's42'], ['s1800', 's31'], ['s216', 's8']] as const) { const { pl, s } = todo(planta(id)), D = deInversor(s)!; assert.ok(pl.mal.some((q) => q.id === malo), id); assert.ok(pl.mal.length <= 2, `${id}: ${pl.mal.length}`); if (id === 's1800' || id === 's216') assert.equal(porUrgencia(pl.inversores)[0]!.k, D[+malo.slice(1)]) }
  assert.equal(todo(planta('s1800'), 21).pl.mal.length, 0, 'de noche nadie está flojo')
})
test('de 12 a 1,800 paneles el dibujo no pasa de 800 elementos ni de siete cifras de una vez', () => {
  for (const x of [...FLOTA.slice(0, 12), ...PLANTAS]) {
    const { inst, e, P } = todo(x), o = monta(inst, {}, geos, 1, e), strings = o.tarjetas.reduce((n, t) => n + (t.m?.bloques ? t.m.bloques.reduce((q, b) => q + b.cuerdas.length, 0) : t.m?.cuerdas?.length ?? 0), 0), fotos = o.tarjetas.reduce((n, t) => n + (t.m?.unidades.length ?? 0), 0), solos = strings <= 4 ? inst.strings.reduce((n, s) => n + s.enSerie, 0) : 0
    assert.ok(o.tarjetas.length + o.trazos.length * 4 + strings * 2 + fotos + solos < 800, x.nombre); assert.equal(new Set(o.tarjetas.map((t) => t.g.id)).size, o.tarjetas.length)
    assert.equal(strings, inst.strings.length, `${x.nombre}: ni un string de menos`); if ((P.t.inversor?.partes?.length ?? 0) > 1) assert.ok(P.t.inversor!.partes!.length <= CIFRAS || escalonDe(inst.strings.length, P.t.inversor!.partes!.length, true) === 'cuadricula')
  }
})
test('con muchos strings, la gráfica es franja, media, los que se salen y el elegido', () => {
  const L = Array.from({ length: 35 }, (_, i) => linea(`s${i}`, i === 4 ? 0 : i === 9 ? 0.5 : i === 20 ? 0.6 : i === 21 ? 0.7 : 1, i === 30 ? 10 : 99))
  assert.deepEqual(lasPeores(L).map((l) => l.id), ['s4', 's9', 's20']); assert.ok(!lasPeores(L, 9).some((l) => l.id === 's30'), 'dejar de leerse no es rendir menos')
  const R = resume(L, 'Strings', 's2'); assert.ok(R.length <= 7, `${R.length}`); for (const id of ['s4', 's9', 's20', 's2']) assert.ok(R.some((l) => l.id === id), id); assert.ok(R.some((l) => l.hasta))
  assert.equal(resume(L.slice(0, TOPE_LINEAS), 'Strings').length, TOPE_LINEAS); assert.equal(lasPeores(Array.from({ length: 20 }, (_, i) => linea(`s${i}`, 1 + i / 100))).length, 0, 'si van parejos no se señala a nadie')
})
test('el mapa de calor no pasa de doce filas; con más, una por inversor que se abre', () => {
  const N = (n: number) => Array.from({ length: n }, (_, i) => `${i}`), de = N(35).map((_, i) => Math.floor(i / 7)), peso = (js: number[]) => (js.includes(17) ? 9 : js[0]! / 100)
  assert.equal(filasMapa(N(8), null, null, false, peso).F.length, 8); assert.equal(filasMapa(N(35), de, null, false, peso).F.length, 5); assert.equal(filasMapa(N(35), de, 2, false, peso).F.length, 12)
  const M = filasMapa(N(35), null, null, false, peso); assert.equal(M.F.length, TOPE_FILAS); assert.equal(M.hay, 35); assert.ok(M.F.some((q) => q.id === 's17')); assert.equal(filasMapa(N(35), null, null, true, peso).F.length, 35)
})
test('ningún aviso sale sin su hora y sin lo que dura', () => {
  const bien = /^(Hoy|Ayer|\d{1,2} [a-z]{3}( \d{4})?), \d{1,2}:\d\d\s[ap]m, (lleva|duró) (menos de 1 min|\d+ (min|días?|h( \d+)?))$/u, T = [...FLOTA, ...PLANTAS]
  let n = 0; for (const x of T) { const a = avisoDe(x, H); if (x.estado !== 'bien' && !x.sinLink) { assert.match(avisoTexto(x, H), bien, x.nombre); assert.ok(a!.horas > 0); n++ } else assert.equal(a, null) }
  assert.ok(n > 6)
  for (const x of T) for (const q of hechosDe(x, H)) if (q.que === 'aviso') { assert.ok(q.cuando && q.lapso, `${x.nombre}: ${q.titulo}`); assert.match(`${q.cuando}, ${q.lapso!.replace('sigue abierto, ', '')}`, bien); assert.equal(q.quien, '') }
  const x = T.find((q) => avisoDe(q, H))!; assert.equal(hechosDe(x, H)[0]!.id, 'abierto'); assert.equal(historialDe(x).some((q) => q.id === 'abierto'), false)
})
test('las horas se dicen como se dicen', () => {
  assert.equal(conHora(0, 17.27).replace(/\s/g, ' '), 'Hoy, 5:16 pm'); assert.equal(conHora(1, 19.34).replace(/\s/g, ' '), 'Ayer, 7:20 pm'); assert.equal(conHora(19, 15).replace(/\s/g, ' '), '24 dic, 3:00 pm')
  assert.deepEqual(['5:16 pm', '1:05 pm', '24 dic, 3:00 pm', 'Ayer, 7:20 pm'].map(desdeCuando), ['desde las 5:16 pm', 'desde la 1:05 pm', 'desde el 24 dic, 3:00 pm', 'desde ayer, 7:20 pm'])
})
