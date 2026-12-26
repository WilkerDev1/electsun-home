/** La visita: el corte va antes de tocar, nunca se pide un cero inventado y no se envía a medias. `npm run pruebas` */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FLOTA } from '../src/datos/flota.ts'
import { avance, bloqueado, borradorDe, camposDe, conLectura, contextoDe, corteEn, correctivaDe, deLaLectura, esMala, faltaEn, faltantes, leerInversor, nuevo, pasosDe, plantillaDe, preventivaDe, type Trabajo } from '../src/datos/visita.ts'

const casos = [...FLOTA.map((x) => ({ x, p: preventivaDe(x), n: 'preventiva' })), ...FLOTA.filter((x) => x.estado !== 'bien').map((x) => ({ x, p: correctivaDe(x, 13), n: 'correctiva' }))]
const cortado = (t: Trabajo, abre: { id: string }[]): Trabajo => ({ ...t, abierto: Object.fromEntries(abre.map((a) => [a.id, 13])), cero: 0 })

test('lo que toca bornes va después de cortar y antes de encender', () => {
  for (const { x, p, n } of casos) {
    const P = pasosDe(p, contextoDe(x)), iC = P.findIndex((q) => q.clase === 'corta'), iE = P.findIndex((q) => q.clase === 'enciende'), toca = P.map((q, i) => (q.campos.some((c) => c.toca) ? i : -1)).filter((i) => i >= 0)
    assert.ok(iC > 0 && iE > iC, `${x.nombre}, ${n}: falta el corte`); assert.ok(toca.length, `${x.nombre}: nada que tocar`)
    for (const i of toca) { assert.ok(i > iC && i < iE, `${x.nombre}, ${n}: «${P[i]!.titulo}» fuera del corte`); assert.ok(P[i]!.campos.every((c) => c.toca), `${x.nombre}: mezcla lo que toca y lo que no`) }
    assert.ok(P[iC]!.abre!.length && P[iC]!.cero, `${x.nombre}: qué se abre y qué se mide`)
  }
})
test('sin el cero comprobado no se entra a lo que toca bornes', () => {
  for (const { x, p } of casos) {
    const P = pasosDe(p, contextoDe(x)), k = P.find((q) => q.clase === 'corta')!, z = P.find((q) => q.campos.some((c) => c.toca))!, t = nuevo('t')
    assert.ok(bloqueado(z, P, t)); const abierto = { ...t, abierto: Object.fromEntries(k.abre!.map((a) => [a.id, 13])) }
    assert.ok(bloqueado(z, P, abierto), 'abrir no basta'); assert.ok(bloqueado(z, P, { ...abierto, cero: 3.2 }), 'con corriente no se pasa'); assert.equal(corteEn(k, { ...abierto, cero: 3.2 }), 'vivo'); assert.ok(!bloqueado(z, P, cortado(t, k.abre!)))
  }
})
test('no se envía con el sistema cortado, salvo diciéndolo', () => {
  const x = FLOTA[4]!, c = contextoDe(x), P = pasosDe(correctivaDe(x, 13), c), k = P.find((q) => q.clase === 'corta')!, e = P.find((q) => q.clase === 'enciende')!, t = cortado(nuevo('t'), k.abre!)
  assert.equal(faltaEn(e, c, t, k).length, 1); assert.equal(faltaEn(e, c, { ...t, apagado: 'Falta un panel' }, k).length, 0); assert.equal(faltaEn(e, c, { ...t, cerrado: Object.fromEntries(k.abre!.map((a) => [a.id, 14])) }, k).length, 0)
})
test('toda medida obligatoria admite «No se pudo medir» y un cero escrito vale', () => {
  for (const { x, p } of casos) { const c = contextoDe(x); for (const h of pasosDe(p, c).flatMap((q) => camposDe(q, c))) if (h.campo.obligatorio && ['numero', 'medicion_inversor'].includes(h.campo.tipo)) {
    const falta = (v: Trabajo['r'][string]) => faltaEn(h.paso, c, { ...nuevo('t'), r: { [h.clave]: v } }).some((f) => f.texto === h.etiqueta)
    assert.ok(falta(null)); assert.ok(!falta({ noMedido: 'Sin acceso' })); assert.ok(!falta(0)); assert.ok(!esMala(h.campo, { noMedido: 'Sin acceso' }))
  } }
})
test('una respuesta mala pide decir qué pasa y su foto', () => {
  const x = FLOTA[5]!, c = contextoDe(x), P = pasosDe(preventivaDe(x), c), p = P.find((q) => q.campos.some((k) => k.id === 'sin_danos'))!, t = { ...nuevo('t'), r: { sin_danos: false } }, F = faltaEn(p, c, t).filter((f) => f.clave === 'sin_danos')
  assert.equal(F.length, 2); const bien: Trabajo = { ...t, hallazgos: [{ id: 'h', campo: 'sin_danos', tipo: 'danio_fisico', severidad: 'media', titulo: 'Hay paneles dañados', nota: '', eq: 'paneles', queda: 'pendiente' }], fotos: [{ id: 'f', campo: 'sin_danos', h: 13, n: 0 }] }
  assert.equal(faltaEn(p, c, bien).filter((f) => f.clave === 'sin_danos').length, 0)
})
test('volver a leer no pisa lo escrito a mano ni inventa', () => {
  const x = FLOTA[1]!, c = contextoDe(x), P = pasosDe(preventivaDe(x), c), a = leerInversor(x, 11)!, b = leerInversor(x, 13)!; let t = conLectura(nuevo('t'), P, c, a)
  assert.ok(t.del.includes('potencia_fv')); assert.equal(t.r.potencia_fv, a.valores['pv.potencia']); assert.equal(t.r.string_voc, undefined)
  t = { ...t, r: { ...t.r, energia_hoy: 99 }, del: t.del.filter((q) => q !== 'energia_hoy') }; t = conLectura(t, P, c, b); assert.equal(t.r.energia_hoy, 99); assert.equal(t.r.potencia_fv, b.valores['pv.potencia']); assert.equal(t.lecturas.length, 2)
  // Dos baterías y una sola lectura: no se adivina cuál es cuál. Sin Link, no hay lectura.
  assert.ok(P.flatMap((p) => camposDe(p, c)).filter((h) => h.campo.repetirPor === 'bateria' && h.campo.metrica).every((h) => deLaLectura(h, c, b) === null)); assert.equal(leerInversor(FLOTA[3]!, 13), null)
  // De noche un cero de los strings no dice nada: no se escribe.
  assert.ok(!Object.keys(leerInversor(x, 21)!.valores).some((k) => /^pv\.\d/.test(k)))
})
test('el avance empieza en 0 y termina en 1', () => {
  for (const { x, p } of casos) {
    const c = contextoDe(x), P = pasosDe(p, c), k = P.find((q) => q.clase === 'corta')!; assert.equal(avance(P, c, nuevo('t')), 0)
    let t: Trabajo = { ...cortado(nuevo('t'), k.abre!), cerrado: Object.fromEntries(k.abre!.map((a) => [a.id, 14])) }
    for (const h of P.flatMap((q) => camposDe(q, c))) { const v = h.campo; if (v.tipo === 'foto') t = { ...t, fotos: [...t.fotos, { id: h.clave, campo: h.clave, h: 13, n: 0 }] }; else t = { ...t, r: { ...t.r, [h.clave]: v.tipo === 'si_no' ? true : v.tipo === 'opcion' ? v.opciones!.find((o) => !v.fallaCon?.includes(o.valor))!.valor : v.tipo === 'texto' ? 'x' : ((v.min ?? 0) + (v.max ?? (v.min ?? 0) + 10)) / 2 } } }
    assert.deepEqual(faltantes(P, c, t), [], x.nombre); assert.equal(avance(P, c, t), 1)
  }
})
test('el borrador para el cliente solo dice lo anotado', () => {
  const x = FLOTA[4]!, t = nuevo('t'); assert.equal(borradorDe(x, t, true), '')
  const y = borradorDe(x, { ...t, r: { causa: 'conector_mc4', hecho: 'cambie_el_conector', queda_operando: true }, lecturas: [leerInversor(x, 13)!, leerInversor(x, 13, true)!] }, true)
  assert.match(y, /^Un conector de los paneles estaba quemado\. Se cambió el conector\. Los paneles pasaron de [\d.]+ a [\d.]+ kW\. Tu sistema queda funcionando\.$/)
  assert.equal(plantillaDe(x, 'Correctiva', 13).titulo, 'String 3 sin corriente'); assert.equal(plantillaDe(FLOTA[5]!, 'Correctiva', 13).id, 'preventivo-residencial')
})
