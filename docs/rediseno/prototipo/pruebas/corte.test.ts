/** El corte: lo que abre un borne es la tensión de su sitio, y ningún atajo se la salta. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alAbrir, alCerrar, alPrevio, alProbar, alVolver, corteHecho, dondes, enCero, estadoCorte, esString, EN_VIVO, MANIOBRAS, minutosDe, planDe, quedaEspera, sitiosDe, stringDe, vivosDe, type Donde, type PlanCorte } from '../src/datos/corte.ts'
import { FLOTA, type Item } from '../src/datos/flota.ts'
import { camposDe, contesta, contextoDe, corteDePlantilla, correctivaDe, esperaCero, nuevo, pasosDe, preventivaDe, puestosDe, type PasoV, type Trabajo } from '../src/datos/visita.ts'
import { hastaPunto } from '../src/datos/visitaDemo.ts'

const MS = 1_800_000_000_000, MIN = 60e3
const casos: { x: Item; P: PasoV[]; n: string }[] = [...FLOTA.map((x) => ({ x, P: pasosDe(preventivaDe(x), contextoDe(x)), n: 'preventiva' })), ...FLOTA.filter((x) => x.estado !== 'bien').map((x) => ({ x, P: pasosDe(correctivaDe(x, 13), contextoDe(x)), n: 'correctiva' }))]
const conPlan = casos.flatMap((c) => { const k = corteDePlantilla(c.P)?.plan; return k ? [{ ...c, k }] : [] })
const toca = (P: PasoV[]) => P.flatMap((p) => p.campos).filter((c) => c.toca)
/** Todo abierto en `MS`, con los pasos previos. */
const abre = (t: Trabajo, k: PlanCorte) => k.abre.reduce((a, b) => alAbrir(a, k, b.id, true, 13, MS), k.previos.reduce((a, q) => alPrevio(a, q.id, true, 13), t))
const espera = (k: PlanCorte, t: Trabajo) => MS + ((k.espera?.min ?? t.esperaMin ?? 0) + 0.1) * MIN
const vivo = (t: Trabajo, ms: number, ok = true) => alProbar(t, { q: 'vivo', ok, h: 13, ms }), mide = (t: Trabajo, en: Donde, v: number, ms: number) => alProbar(t, { q: 'mide', en, v, h: 13, ms })
/** Bien hecho, salvo lo que se cambie: `v` por sitio; `antes` y `despues`, las pruebas del multímetro. */
const mido = (k: PlanCorte, o: { v?: Partial<Record<Donde, number | null>>; antes?: boolean; despues?: boolean; ms?: number } = {}) => {
  let t = abre({ ...nuevo('t'), esperaMin: k.espera && k.espera.min === null ? 7 : undefined }, k); const ms = o.ms ?? espera(k, t)
  if (o.antes !== false) t = vivo(t, ms); for (const d of dondes(k)) { const v = o.v && d in o.v ? o.v[d] : 0; if (v !== null) t = mide(t, d, v!, ms) } return o.despues === false ? t : vivo(t, ms)
}

test('cada campo que toca bornes dice en qué sitio, y ese sitio se abre y se mide', () => {
  for (const { x, P, n } of casos) for (const c of toca(P)) { const k = corteDePlantilla(P)!.plan!, S = sitiosDe(c.id, x); assert.ok(S.length, `${x.nombre}, ${n}: «${c.etiqueta}» no tiene sitio`); for (const s of S) { assert.ok(k.sitios.includes(s)); assert.ok(k.abre.some((a) => a.id === s), `${x.nombre}: ${s} se toca y no se abre`) } }
})
test('sin el cero de su sitio no se puede marcar ningún campo que toca, se entre por donde se entre', () => {
  for (const { x, P, k, n } of conPlan) for (const c of toca(P)) {
    const no = (t: Trabajo, por: string) => { const y = contesta(t, P, c.id, true); assert.equal(y.r[c.id], undefined, `${x.nombre}, ${n}, «${c.etiqueta}»: se pudo marcar ${por}`) }
    no(nuevo('t'), 'sin cortar'); no(abre(nuevo('t'), k), 'solo con abrir'); no(mido(k, { antes: false }), 'sin probar antes el multímetro'); no(mido(k, { despues: false }), 'sin probar después el multímetro')
    for (const d of esperaCero(c, P, nuevo('t'))) { no(mido(k, { v: { [d]: null } }), `sin medir ${d}`); no(mido(k, { v: { [d]: esString(d) ? 7.9 : 52 } }), `con tensión en ${d}`) }
    const t = mido(k); assert.deepEqual(esperaCero(c, P, t), []); assert.equal(contesta(t, P, c.id, true).r[c.id], true, `${x.nombre}: con todo bien no deja marcar «${c.etiqueta}»`)
    no(vivo(t, espera(k, t) + MIN, false), 'con el multímetro fallando después'); no(alCerrar(t, k.enciende[0]!.id, true, 14, MS), 'con un breaker ya cerrado'); no(alVolver({ ...t, sesion: 'a' }, 'b'), 'al volver de una pausa')
    no({ ...t, cerrado: { [k.enciende[0]!.id]: 14 } }, 'con un breaker cerrado y lo medido sin borrar'); if (k.previos.length) no({ ...t, previo: {} }, 'sin el paso previo y lo medido sin borrar')
    if (k.previos.length) no(alPrevio(mido(k), k.previos[0]!.id, false, 13), 'sin el paso previo de la marca')
  }
})
test('el cero de un sitio no abre lo de otro', () => {
  const { P, k } = conPlan.find((c) => c.x.nombre === 'Villa Naco')!, solo = (d: Donde) => mido(k, { v: Object.fromEntries(dondes(k).filter((q) => q !== d).map((q) => [q, null])) })
  const abiertos = (t: Trabajo) => toca(P).filter((c) => !esperaCero(c, P, t).length).map((c) => c.id)
  assert.deepEqual(abiertos(solo('bat')), ['bornes_ok']); assert.deepEqual(abiertos(solo('salida')), []); assert.deepEqual(abiertos(solo('dc')), [])
  // Con tensión en uno no se toca en ninguno.
  assert.deepEqual(abiertos(mido(k, { v: { dc: 380 } })), []); assert.equal(estadoCorte(k, mido(k, { v: { dc: 380 } }), espera(k, nuevo('t'))), 'vivo')
})
test('la corriente no abre nada por sí sola: es para separar un conector, y además de la tensión', () => {
  const { P, k, x } = conPlan.find((c) => c.x.nombre === 'Nave Haina' && c.n === 'correctiva')!; assert.deepEqual(k.strings, [2]); assert.deepEqual(k.sitios, ['dc'])
  for (const c of toca(P)) { assert.equal(stringDe(c.id), 2); assert.ok(esperaCero(c, P, mido(k, { v: { dc: null } })).includes('dc'), 'bastó con amperios'); assert.ok(esperaCero(c, P, mido(k, { v: { s2: null } })).includes('s2')) }
  for (const { k: q, x: y, n } of conPlan) assert.ok(!q.strings.length || (y === x && n === 'correctiva'), `${y.nombre}: pide corriente sin separar nada`)
})
test('no se piden sitios donde no hay nada que tocar', () => {
  for (const { x, P, k } of conPlan) assert.deepEqual([...new Set(toca(P).flatMap((c) => sitiosDe(c.id, x)))].sort(), [...k.sitios].sort())
  const de = (n: string) => casos.find((c) => c.x.nombre === n && c.n === 'correctiva')!; assert.deepEqual(corteDePlantilla(de('Colmado La Fe').P)!.plan!.abre.map((a) => a.id), ['calle']); assert.equal(corteDePlantilla(de('Casa Alma Rosa').P), undefined)
})
test('lo que se mide con tensión no va con el corte', () => {
  for (const { x, P } of casos) { const c = contextoDe(x), L = puestosDe(P, c, x); for (const h of P.flatMap((p) => camposDe(p, c)).filter((q) => EN_VIVO.has(q.campo.id))) { assert.ok(!h.campo.toca); assert.ok(h.campo.peligro); assert.ok(L.some((q) => q.V.some((v) => v.clave === h.clave)) && !L.some((q) => [...q.K, ...q.H].some((v) => v.clave === h.clave))) } }
})
test('la espera es la de cada modelo, y lo medido antes de tiempo no vale', () => {
  const de = (n: string) => conPlan.find((c) => c.x.nombre === n)!.k; assert.equal(de('Villa Naco').espera!.min, 5); assert.equal(de('Villa Cabrera').espera!.min, 15); assert.equal(de('Finca Jamao').espera!.min, null)
  for (const { k, x } of conPlan) {
    if (!k.espera) { assert.deepEqual(k.sitios, ['calle']); continue }
    if (k.espera.min === null) { const t = abre(nuevo('t'), k); assert.equal(quedaEspera(k, t, MS + 9e9), null, `${x.nombre}: se inventó la espera`); assert.equal(estadoCorte(k, t, MS + 9e9), 'espera'); assert.ok(!enCero(k, { ...mido(k), esperaMin: undefined }, k.sitios[0]!)) }
    else { assert.ok(k.fuente); const t = mido(k, { ms: MS + (k.espera.min - 0.1) * MIN }); for (const d of k.sitios) assert.ok(!enCero(k, t, d), `${x.nombre}: valió una medida hecha antes de tiempo`) }
  }
})
test('la etiqueta solo puede alargar la espera, nunca acortarla', () => {
  const W = conPlan.find((c) => c.x.nombre === 'Villa Cabrera')!.k; assert.equal(minutosDe(W, { ...nuevo('t'), esperaMin: 5 }), 15); assert.equal(minutosDe(W, { ...nuevo('t'), esperaMin: 20 }), 20); assert.equal(minutosDe(W, nuevo('t')), 15)
  const t = { ...mido(W, { ms: MS + 6 * MIN }), esperaMin: 5 }; for (const d of W.sitios) assert.ok(!enCero(W, t, d), 'valieron los 5 minutos de la etiqueta'); assert.ok(W.abre.some((a) => a.id === 'bat'), 'el corte es el completo, con la batería')
})
test('el orden y los pasos previos son los del manual de cada marca', () => {
  const de = (n: string) => conPlan.find((c) => c.x.nombre === n)!.k, L = de('Villa Naco'), W = de('Villa Cabrera')
  assert.deepEqual(L.abre.map((a) => a.id), ['calle', 'salida', 'dc', 'bat']); assert.deepEqual(L.enciende.map((a) => a.id), ['bat', 'dc', 'salida', 'calle']); assert.deepEqual(L.previos, [])
  assert.deepEqual(W.previos.map((q) => q.id), ['app']); assert.deepEqual(W.abre.map((a) => a.id).filter((q) => q !== 'salida'), ['calle', 'dc', 'bat']); assert.deepEqual(W.enciende.map((a) => a.id).filter((q) => q !== 'salida'), ['bat', 'calle', 'dc'])
  for (const m of MANIOBRAS) { assert.ok(m.fuente && m.min > 0); assert.deepEqual([...m.apaga].sort(), [...m.enciende].sort()) }
  for (const { k } of conPlan) assert.deepEqual(k.abre.map((a) => a.id).sort(), k.enciende.map((a) => a.id).sort())
})
test('salir de la visita con el corte hecho borra lo medido y no lo abierto', () => {
  const { k } = conPlan[0]!, t = { ...mido(k), sesion: 'a' }, ms = espera(k, t); assert.equal(estadoCorte(k, t, ms), 'cortado'); assert.equal(alVolver(t, 'a'), t)
  const y = alVolver(t, 'b'); assert.equal(estadoCorte(k, y, ms), 'mide'); assert.ok(y.otraVez); assert.deepEqual(y.abierto, t.abierto); assert.equal(y.abiertoMs, t.abiertoMs)
})
test('mover un breaker obliga a medir de nuevo y a volver a esperar', () => {
  const { k } = conPlan[0]!, t = mido(k), a = k.enciende[0]!.id, y = alCerrar(alCerrar(t, a, true, 14, MS + 99 * MIN), a, false, 14, MS + 100 * MIN); assert.equal(y.pruebas.length, 0); assert.equal(estadoCorte(k, y, MS + 101 * MIN), 'espera')
  assert.equal(estadoCorte(k, alCerrar(t, a, true, 14, MS), MS + 9e9), 'encendiendo')
})
test('nunca se dice que está todo cortado: los paneles con luz, la batería y la calle siguen vivos', () => {
  for (const { x, k } of conPlan) {
    const A = Object.fromEntries(k.abre.map((a) => [a.id, 13])), V = vivosDe(x, A, {}, 13), de = (c: string) => V.find((v) => v.cable === c)
    assert.equal(V.filter((v) => /^s\d/.test(v.cable)).length, contextoDe(x).string.length); assert.equal(vivosDe(x, A, {}, 21).filter((v) => /^s\d/.test(v.cable)).length, 0)
    if (x.planta.bateriaKwh) assert.ok(de('bateria')); if (x.tipo !== 'aislado') assert.ok(de('acometida') && de('calle')); if (k.sitios.includes('bat')) assert.equal(de('bateria')!.parte, 'fuente'); if (k.sitios.includes('calle')) assert.equal(de(x.tipo === 'aislado' ? 'generador' : 'calle')!.parte, 'fuente')
    // Lo que se va a tocar está siempre en un tramo apagado.
    if (k.sitios.includes('salida')) assert.ok(!de('casa') && !de('salida')); assert.ok(vivosDe(x, {}, {}, 13).length > V.length || V.some((v) => v.parte === 'fuente'))
  }
})
test('la demo no se salta el candado', () => {
  for (const { x, P, n, k } of conPlan) for (const punto of ['medias', 'cortado', 'firma'] as const) {
    const t = hastaPunto('t', x, n === 'correctiva' ? 'Correctiva' : 'Preventiva', 11.6, punto), e = estadoCorte(k, t, Date.now()); assert.equal(e, { medias: 'puesto', cortado: 'cortado', firma: 'encendido' }[punto], `${x.nombre}, ${punto}`)
    if (punto === 'medias') for (const c of toca(P)) assert.equal(t.r[c.id], undefined)
  }
  assert.equal(estadoCorte(conPlan[0]!.k, corteHecho(nuevo('t'), conPlan[0]!.k, 11, Date.now()), Date.now()), 'cortado'); assert.equal(planDe(['limpieza_hecha'], FLOTA[0]!), null)
})
