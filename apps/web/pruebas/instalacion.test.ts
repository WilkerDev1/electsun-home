/** El dibujo de la instalación con lo que da el servidor: lo que nadie anotó se ve como falta, y del corte no sale nada mientras no esté revisado. */
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { ahora, faltas, lecturasDe } from '@electsun/instalacion'
import { REVISADO } from '../src/datos/corte.ts'
import { casoDeFicha, PASOS_REVISADOS } from '../src/fuentes/real/adaptar/caso.ts'
import { deLaFicha, leidaDe, valoresDe } from '../src/fuentes/real/adaptar/instalacion.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { monta, type Geos } from '../src/instalacion/montaje.ts'
import { juntaStrings, pinta, type Aparte, type Fila } from '../src/instalacion/pintura.ts'
import { ordena } from '../src/instalacion/orden.ts'
import { sinRedSupuesta } from '../src/instalacion/red.ts'
import { sumaDe } from '../src/instalacion/FichaPieza.tsx'
import { marcasDe } from '../src/instalacion/Pantalla.tsx'
import { enDibujo, enFicha } from '../src/instalacion/useInstalacion.tsx'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8')), ZONA = 'America/Santo_Domingo'
const ficha = (n: string) => Api.FichaSistema.parse(lee(`${n}-ficha`)), guardada = (n: string) => Api.InstalacionSistema.parse(lee(`${n}-instalacion`)), CASAS = ['naco', 'haina', 'gazcue']
const geos: Geos = (g) => (['inversor', 'bateria', 'calle', 'medidor', 'tablero', 'monitoreo', 'carga'].includes(g.clase) ? { prop: g.clase === 'carga' ? 1.6 : 0.7, anclas: {} } : null)

describe('lo guardado se dibuja', () => {
  it.each(CASAS)('%s: todas las piezas caben en las tres formas y ninguna se pisa', (n) => {
    const p = leidaDe(guardada(n), 400, ZONA), e = esquema(p.inst)
    for (const o of [ordena(p.inst, 'alta', {}, e), ordena(p.inst, 'ancha', {}, e), monta(p.inst, {}, geos, 1, e)]) {
      expect(o.tarjetas.length).toBe(e.grupos.filter((g) => g.union || !['breaker', 'fusible', 'seccionador', 'pinza', 'protector', 'tierra'].includes(g.clase)).length)
      for (const [i, a] of o.tarjetas.entries()) for (const b of o.tarjetas.slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${a.g.id} y ${b.g.id}`).toBe(false)
    }
  })
  it.each(CASAS)('%s: tocar un cable abre el cable, no el equipo del que sale', (n) => {
    const { inst } = leidaDe(guardada(n), 400, ZONA), { hilos } = esquema(inst)
    expect(hilos.some((h) => h.de === 'panel')).toBe(true)
    for (const h of hilos) expect(enFicha(h.id, inst), h.id).toBeNull()
  })
  it('lo que suman dos strings lleva «≈» si lo lleva uno, y sin suma no se inventa', () => {
    const medido = { valor: 400, tipo: 'medido' } as const, supuesto = { valor: 380, tipo: 'estimado', supone: ['factor_potencia'] } as const
    expect(sumaDe(0.8, [medido, medido])).toEqual({ valor: 800, tipo: 'calculado' })
    expect(sumaDe(0.78, [medido, { ...supuesto, supone: [...supuesto.supone] }])).toEqual({ valor: 780, tipo: 'estimado', supone: ['factor_potencia'] })
    expect(sumaDe(null, [medido, undefined])).toBeUndefined()
  })
  it('un circuito suelto no es otra casa', () => { const p = leidaDe(guardada('naco'), 400, ZONA), o = monta(p.inst, {}, geos); expect(o.tarjetas.filter((t) => t.m!.que === 'casa').map((t) => t.g.id)).toEqual(['carga']); expect(o.tarjetas.find((t) => t.g.id === 'aire')!.m!.que).toBe('carta') })
  it('con la borna de la batería a la izquierda, su breaker cabe en el lienzo', () => { const p = leidaDe(guardada('naco'), 400, ZONA), o = monta(p.inst, {}, (g) => (g.clase === 'bateria' ? { prop: 0.5, anclas: { inversor: [0, 0.1] } } : geos(g))), t = o.trazos.find((q) => q.h.de === 'bateria' || q.h.a === 'bateria')!; expect(t.simbolo![0]).toBeGreaterThanOrEqual(13) })
  it('sin Link, la pieza está para que se vea que falta', () => { const r = guardada('gazcue'), p = leidaDe({ ...r, piezas: r.piezas.filter((q) => q.clase !== 'monitoreo'), cables: r.cables.filter((c) => c.de !== 'monitoreo') }, 400, ZONA); expect(p.inst.piezas.find((q) => q.id === 'monitoreo')).toMatchObject({ clase: 'monitoreo', anotado: null }) })
  it('una lectura cambiada por otra ya no cuenta', () => { const r = guardada('naco'), [a, b] = r.medidor.lecturas; expect(leidaDe(r, 400, ZONA).lecturas).toHaveLength(2); expect(leidaDe({ ...r, medidor: { ...r.medidor, lecturas: [a!, { ...b!, cambiadaPor: a!.id }] } }, 400, ZONA).lecturas.map((l) => l.kwh)).toEqual([a!.kwh]) })
})
describe('un dibujo sin nada todavía', () => {
  // Al salir de la cuenta, o antes de que lleguen los datos, la ficha se pinta una vez vacía: eso tumbaba la pantalla.
  it('se monta sin pedir la foto de un inversor que no hay', () => { const vacia = { piezas: [], cables: [], equipos: [], strings: [] } as unknown as Parameters<typeof monta>[0]; for (const f of [() => monta(vacia, {}, (g) => (g.clase ? geos(g) : null)), () => ordena(vacia, 'alta', {})]) expect(f).not.toThrow() })
})

describe('lo que nadie anotó', () => {
  it.each(CASAS)('%s: desde la ficha sale la misma casa sin ningún amperaje ni calibre', (n) => {
    const p = deLaFicha(ficha(n)); expect(p.inst.piezas.filter((q) => ['breaker', 'fusible', 'tablero'].includes(q.clase) && (q.amperios || q.anotado))).toEqual([]); expect(p.inst.cables.filter((c) => c.calibre || c.anotado)).toEqual([])
    expect(p.inst.strings.map((s) => s.id)).toEqual(ficha(n).sistema.strings.map((s) => s.id)); expect(p.marca).toBeNull(); expect(faltas(p.inst, { conLectura: false }).length).toBeGreaterThan(0)
  })
  it('sin lectura no hay ni una cifra', () => { const p = leidaDe(guardada('naco'), 400, ZONA), a = ahora(p.inst, {}); expect(Object.values(a.piezas).filter((q) => q.potencia.valor !== null || q.corriente.valor !== null)).toEqual([]) })
  it('una hora pasada solo lleva lo que quedó guardado', () => {
    const v = valoresDe({ pv: 3, casa: null, bateria: null, calle: -1, sinLuz: false }, { strings: [{ mppt: 2, kw: 3, v: null, a: null }, { mppt: null, kw: 1, v: 1, a: 1 }], bateriaV: null, bateriaA: null, calleV: null })
    expect(v).toEqual({ 'pv.2.potencia': 3000, 'pv.potencia': 3000, 'red.potencia': -1000 }); expect(valoresDe({ pv: null, casa: 1, bateria: 1, calle: null, sinLuz: true }, { strings: [], bateriaV: 53, bateriaA: null, calleV: 240 })).toMatchObject({ 'red.potencia': 0, 'red.tension': 0 })
    expect(Object.keys(lecturasDe(leidaDe(guardada('naco'), 400, ZONA).inst, v))).toHaveLength(1)
  })
})
describe('lo que pasa por cada línea', () => {
  const m = { pv: 3, casa: 1, bateria: null, calle: -1, sinLuz: false }, nada = { strings: [], bateriaV: null, bateriaA: null, calleV: 240 }, L = { 'red.1.tension': 121, 'crudo.red.1.corriente': 5, 'crudo.red.1.potencia': -600, 'crudo.respaldo.1.corriente': 3 }
  it('a una hora pasada va lo que quedó guardado, y si no quedó, nada', () => { expect(valoresDe(m, nada, L)).toMatchObject(L); expect(Object.keys(valoresDe(m, nada)).filter((k) => /\d/.test(k))).toEqual([]) })
  it('sin luz, de la calle no va ninguna línea; del respaldo, sí', () => { const v = valoresDe({ ...m, sinLuz: true }, nada, L); expect(Object.keys(v).filter((k) => /red\.\d/.test(k))).toEqual([]); expect(v['crudo.respaldo.1.corriente']).toBe(3); expect(v['red.potencia']).toBe(0) })
})
describe('lo que es igual en todos los strings se dice una vez', () => {
  const de = (V: (number | null)[], mal: number[] = []): Fila[] => V.map((v, i) => ({ id: `${i}`, n: i + 1, nom: String(i + 1), paneles: 12, v, dec: 1, u: 'kW', mal: mal.includes(i) })), junta = (V: (number | null)[], mal?: number[]) => { const F = de(V, mal), q = juntaStrings(F, 'kw'); return [q.dice.map((c) => c.texto ?? c.v), F.filter(q.calla).map((f) => f.n)] }
  it('de noche, el cero de todos', () => expect(junta([0, 0.02, 0])).toEqual([[0], [1, 2, 3]]))
  it('de día, un string en cero entre otros que dan se ve', () => expect(junta([3, 0, 2])).toEqual([[], []]))
  it('a cuántos les falta la lectura; a uno solo se le ve su «—»', () => { expect(junta([3, null, null])).toEqual([['2 sin lectura'], [2, 3]]); expect(junta([null, null])).toEqual([['Sin lectura'], [1, 2]]); expect(junta([3, null])).toEqual([[], []]) })
  it('el que no da no se calla', () => expect(junta([0, 0, 0], [1])).toEqual([[0], [1, 3]]))
  it('con muchos va la suma, y solo si se han leído todos', () => { expect(junta(Array(20).fill(2))[0]).toEqual([40]); expect(junta([...Array<number>(19).fill(2), null])[0]).toEqual([]) })
})
describe('un sistema grande cabe en el mismo sitio', () => {
  const crece = (n: number) => { const p = leidaDe(guardada('haina'), 400, ZONA).inst, s0 = p.strings[0]!, cad = p.cables.find((c) => c.de === `string:${s0.id}`)!, strings = Array.from({ length: n }, (_, i) => ({ ...s0, id: `x${i}` })); return { ...p, strings, piezas: [...p.piezas.filter((q) => q.clase !== 'panel' && q.clase !== 'fusible'), ...strings.map((s) => ({ id: `string:${s.id}`, clase: 'panel' as const, nombre: s.id, string: s.id, anotado: null }))], cables: [...p.cables.filter((c) => !/^(string|fusible)/.test(c.de)), ...strings.map((s) => ({ ...cad, id: `string:${s.id}>`, de: `string:${s.id}`, a: p.piezas.find((q) => q.clase === 'seccionador')!.id }))] } }
  it('35 y 60 strings no lo hacen crecer en proporción', () => { const h = (n: number) => monta(crece(n), {}, geos).h; expect(h(35) / h(6)).toBeLessThan(1.5); expect(h(60) / h(6)).toBeLessThan(1.7) })
})
describe('los trazos', () => {
  const sinLink: Aparte = { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: null, marca: null, dan: null }
  it('solo la protección que nadie ha dicho que esté queda en duda, y el monitoreo sin Link no está', () => {
    const { inst } = deLaFicha(ficha('naco')), e = esquema(inst), P = pinta(inst, e, ahora(inst, {}), sinLink, 'kw', faltas(inst)), H = Object.values(P.h); expect(H.filter((h) => h.duda).length).toBeGreaterThan(0); expect(H.filter((h) => h.duda && !h.clase)).toEqual([])
    expect(Object.entries(P.t).filter(([, t]) => t.noEsta).map(([k]) => k)).toEqual(['monitoreo'])
    const con = { ...inst, piezas: inst.piezas.map((p) => ({ ...p, ...(['breaker', 'fusible', 'seccionador'].includes(p.clase) && { amperios: 40 }) })) }, Q = pinta(con, esquema(con), ahora(con, {}), sinLink, 'kw', []); expect(Object.values(Q.h).filter((h) => h.duda && ['breaker', 'fusible', 'seccionador'].includes(h.clase!))).toEqual([])
  })
})
describe('la corriente que se deduce', () => {
  it('sin la red anotada no se enseña; anotada, sí, y lo medido siempre', () => {
    const r = guardada('gazcue'), de = (servicio: typeof r.servicio) => { const { inst } = leidaDe({ ...r, servicio }, 400, ZONA); return sinRedSupuesta(ahora(inst, lecturasDe(inst, { 'red.potencia': 1200, 'inversor.potencia': 800, 'red.tension': 120, 'pv.potencia': 900, 'pv.1.potencia': 900, 'pv.1.corriente': 4 }))) }
    const A = (q: ReturnType<typeof de>) => Object.values(q.piezas).filter((x) => x.corriente.valor !== null && x.corriente.supone?.includes('servicio_120_240')).length
    expect(A(de(null))).toBe(0); expect(de(null).piezas['calle']!.corriente.valor).toBeNull(); expect(de(null).piezas['calle']!.potencia.valor).not.toBeNull(); expect(de(r.servicio).piezas['calle']!.corriente.valor).not.toBeNull()
    expect(Object.entries(de(null).piezas).some(([k, x]) => k.startsWith('string:') && x.corriente.valor === 4)).toBe(true)
  })
})
describe('unos amperios que son un mínimo', () => {
  it('en el dibujo llevan «≈» y su porqué; los vatios, no', () => {
    const { inst } = leidaDe(guardada('gazcue'), 400, ZONA), e = esquema(inst), a = ahora(inst, lecturasDe(inst, { 'red.potencia': 1200, 'inversor.potencia': 800, 'red.tension': 120, 'pv.potencia': 900, 'pv.1.potencia': 900 }))
    const con: Aparte = { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '' }, marca: null, dan: null }
    expect(a.piezas['calle']!.alMenos).toBe(true)
    expect(pinta(inst, e, a, con, 'a').t['calle']!.cifra).toMatchObject({ aprox: true, supone: expect.arrayContaining(['factor_potencia']) })
    expect(pinta(inst, e, a, con, 'kw').t['calle']!.cifra!.supone ?? []).not.toContain('factor_potencia')
  })
})
describe('las entradas del inversor y los strings del dibujo', () => {
  it('van y vuelven, también con dos strings en la misma entrada', () => {
    const { inst } = leidaDe(guardada('naco'), 400, ZONA), dos = { ...inst, strings: inst.strings.map((s, i) => ({ ...s, mppt: i < 2 ? 1 : 2 })) }, id = (i: number) => `string:${inst.strings[i]!.id}`
    expect([0, 1, 2].map((i) => enFicha(id(i), inst))).toEqual(['s0', 's1', 's2']); expect(enDibujo(inst, esquema(inst), 's2')).toBe(id(2))
    expect([0, 1, 2].map((i) => enFicha(id(i), dos))).toEqual(['s0', 's0', 's1']); expect(enDibujo(dos, esquema(dos), 's1')).toBe(id(2)); expect(enDibujo(inst, esquema(inst), 's9')).toBeNull()
  })
})
describe('el corte no sale mientras no esté revisado', () => {
  it('ni pasos, ni números en el dibujo, en ninguna casa', () => {
    if (REVISADO || PASOS_REVISADOS) return
    for (const n of ['naco', 'naco-falla', 'haina', 'gazcue', 'bavaro', 'maestros']) {
      const f = ficha(n), ms = Date.parse(f.ts), c = casoDeFicha(f, 400, ms, ZONA, 0.5); expect(c?.pasos ?? [], n).toEqual([])
      const inst = deLaFicha(f).inst, D = { inst, e: esquema(inst) }; expect(marcasDe({ caso: c, paso: 1 } as never, D as never) ?? [], n).toEqual([])
    }
    // La casa de la falla sí tiene caso: lo de arriba no pasa por no haber nada que mirar.
    const f = ficha('naco-falla'); expect(casoDeFicha(f, 400, Date.parse(f.ts), ZONA, 0.5)?.titulo).toBeTruthy()
  })
})
