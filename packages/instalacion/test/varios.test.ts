/** Varios inversores: cada pieza se lee del suyo, y lo que falta se dice. */
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { ahora, avisos, conPinzaDe, conTension, debeMarcar, faltas, insertar, lecturasDe, limites, plantilla, preguntas, queAbrir, vista, type Instalacion, type Modelo, type Valores } from '../src/index.ts'
import { cadena, con, corto, DEYE, delCatalogo, HI5, PANEL, servicio, TARDE, XTS } from './ayuda.ts'

const N = (n: number) => Array.from({ length: n }, (_, k) => k + 1)
/** `n` inversores, cada uno con sus strings, dos baterías entre todos y la pinza de la entrada en el primero. */
const nave = (n: number, x: Partial<Modelo> = {}, porCada = 1): Instalacion => plantilla({
  tipo: 'hibrido', monitoreo: true, pinza: 'entrada', pinzaDe: 'i1', servicio: servicio(),
  equipos: [...N(n).map((k) => delCatalogo(`i${k}`, DEYE)), delCatalogo('pan', PANEL, n * porCada * 18), delCatalogo('bat', HI5, 2)],
  strings: N(n * porCada).map((k) => ({ ...cadena(k, Math.ceil(k / n), 18), inversorId: `i${((k - 1) % n) + 1}` })), ...x,
})
const leen = (i: Instalacion, L: Record<string, Valores>) => ahora(i, lecturasDe(i, null, {}, L))
const todos = (n: number, sin: number[] = []) => Object.fromEntries(N(n).filter((k) => !sin.includes(k)).map((k) => [`i${k}`, TARDE as Valores]))
const W = (a: ReturnType<typeof ahora>, id: string) => corto((a.piezas[id] ?? a.cables[id]!).potencia)

describe('cada cosa cuelga de su inversor', () => {
  it('cada string, por su seccionador; el del primero conserva el nombre', () => {
    const hay = new Set(nave(3).cables.map((c) => c.id))
    for (const x of ['fusible:s1>seccionador:pv.1', 'seccionador>inversor:i1:pv.1', 'fusible:s2>seccionador:2:pv.1', 'seccionador:2>inversor:i2:pv.1', 'seccionador:3>inversor:i3:pv.1', 'inversor:i2>salidas', 'inversor:i3>salidas']) expect(hay).toContain(x)
  })
  it('el que no tiene inversor queda suelto, y es lo que falta', () => {
    const i = nave(3, { strings: [{ ...cadena(1, 1), inversorId: 'i1' }, cadena(2, 1), { ...cadena(3, 2), inversorId: 'otro' }] })
    expect(i.cables.filter((c) => ['fusible:s2', 'fusible:s3'].includes(c.de))).toEqual([])
    expect(faltas(i).filter((f) => f.datos.includes('inversor')).map((f) => f.donde)).toEqual(['string:s2', 'string:s3'])
    const a = leen(i, todos(3))
    expect(W(a, 'string:s2')).toBe('falta_inversor')
    // El primero solo tiene ese string anotado, pero el suelto podría ir a su misma entrada. En la 2 no hay ninguno del que decirlo.
    expect(a.piezas['string:s1']!.potencia).toEqual({ valor: 3500, tipo: 'estimado', supone: ['entrada_sola'] })
    // El total de los paneles no depende de eso: lo da cada inversor.
    expect(corto(a.planta!.paneles)).toBe('=14700')
  })
  it('con uno suelto en una entrada que ese inversor no dice, lo suyo no es todo', () => {
    const i = nave(2, { strings: [{ ...cadena(1, 1), inversorId: 'i1' }, { ...cadena(2, 1), inversorId: 'i2' }, cadena(3, 2)] }), sin = { 'pv.1.potencia': 1000 }
    expect(leen(i, { i1: sin, i2: { ...sin, 'pv.2.potencia': 500 } }).planta!.paneles).toMatchObject({ valor: null, van: { valor: 1500, leidos: 1, de: 2 } })
    expect(leen(i, { i1: { ...sin, 'pv.2.potencia': 0 }, i2: { ...sin, 'pv.2.potencia': 500 } }).planta!.paneles).toMatchObject({ valor: 2500 })
  })
  it('una línea de varios iguales no dice de cuál es: ni el string, ni la pinza, ni lo leído', () => {
    const i = nave(1, { equipos: [delCatalogo('i1', DEYE, 3), delCatalogo('pan', PANEL, 18)] })
    expect(i.cables.some((c) => c.de === 'fusible:s1')).toBe(false)
    expect(i.piezas.find((p) => p.id === 'pinza')!.inversor).toBe(undefined)
    expect(lecturasDe(i, null, {}, { i1: TARDE })).toEqual({ 'inversor:i1:1': {}, 'inversor:i1:2': {}, 'inversor:i1:3': {} })
  })
  it('la pinza dice lo mismo que `pinzaDe`, venga de donde venga', () => {
    const i = nave(3, { pinzaDe: 'i2' }), quien = (x: Instalacion) => x.piezas.filter((p) => 'inversor' in p).map((p) => [p.id, p.inversor])
    expect(quien(i)).toEqual([['pinza', 'inversor:i2']])
    // Cambiarlo después es lo mismo que haberlo dicho al empezar, también si la pieza traía otra cosa.
    for (const de of ['i1', 'i3', null, 'otro']) expect(conPinzaDe(i, de)).toEqual(nave(3, { pinzaDe: de }))
    expect(quien(conPinzaDe(con(i, 'pinza', { inversor: 'inversor:i3' }), 'i2'))).toEqual([['pinza', 'inversor:i2']])
    // Una pinza que alguien puso a mano en la entrada también es esa. La de al lado de un inversor, no.
    const sin = nave(3, { pinza: null, pinzaDe: null }), puesta = insertar(sin, 'medidor>principal', { id: 'mia', clase: 'pinza', nombre: 'Pinza' }, 'otro-trozo')
    expect(quien(conPinzaDe(puesta, 'i2'))).toEqual([['mia', 'inversor:i2']])
    expect(quien(nave(3, { pinza: 'inversor', pinzaDe: 'i2' }))).toEqual([])
    expect(quien(nave(1))).toEqual([])
  })
  it('con uno solo, no hace falta decirlo', () => {
    const uno = nave(1), sin = nave(1, { pinzaDe: null, strings: [cadena(1, 1, 18)] })
    expect(uno).toEqual({ ...sin, strings: uno.strings })
    expect(leen(uno, todos(1)).planta).toBe(undefined)
  })
})

describe('se lee cada uno del suyo', () => {
  it('cinco que se leen: paneles y batería se suman', () => {
    const a = leen(nave(5), { ...todos(5), i2: { ...TARDE, 'pv.1.potencia': 2000 } })
    expect([W(a, 'string:s1'), W(a, 'string:s2'), W(a, 'seccionador:2')]).toEqual(['3500', '2000', '2000'])
    expect(a.planta).toEqual({ paneles: { valor: 23000, tipo: 'calculado' }, bateria: { valor: -3000, tipo: 'calculado' }, inversores: { leidos: 5, de: 5 } })
    expect(W(a, 'breaker-bateria')).toBe('=-3000')
    // La calle, solo la de la pinza: 500, no 2500. La casa, eso más lo que pone cada inversor.
    expect([W(a, 'calle'), corto(a.casa)]).toEqual(['≈500', '≈22000'])
  })
  it('si calla uno no hay total: «4 de 5», con lo que van sumando', () => {
    const a = leen(nave(5), todos(5, [3])), van = { valor: null, motivo: 'incompleto', porque: 'faltan_inversores', van: { valor: -2400, leidos: 4, de: 5 } }
    expect(a.planta).toEqual({ paneles: { ...van, van: { ...van.van, valor: 19600 } }, bateria: van, inversores: { leidos: 4, de: 5 } })
    expect(a.piezas['breaker-bateria']!.potencia).toEqual(van)
    expect([W(a, 'inversor:i3'), W(a, 'string:s3'), corto(a.casa), W(a, 'calle')]).toEqual(['sin_lectura', 'sin_lectura', 'faltan_inversores', '≈500'])
    // Los amperios no van con esa cuenta: los vatios a medias no son una corriente.
    expect(a.piezas['breaker-bateria']!.corriente).toEqual({ valor: null, motivo: 'incompleto', porque: 'faltan_inversores' })
  })
  it('un cero leído sí cuenta; si callan todos, no hay ni parte', () => {
    const i = nave(2), cero = { 'pv.1.potencia': 0, 'pv.2.potencia': 0, 'bateria.potencia': 0 }
    expect(leen(i, { i1: cero, i2: cero }).planta!.paneles).toMatchObject({ valor: 0 })
    expect(leen(i, {}).planta).toEqual({ paneles: { valor: null, motivo: 'sin_datos', porque: 'sin_lectura' }, bateria: { valor: null, motivo: 'sin_datos', porque: 'sin_lectura' }, inversores: { leidos: 0, de: 2 } })
  })
  it('sin saber de quién es la pinza, de la calle no se dice nada, aunque todos digan algo', () => {
    const i = nave(5, { pinzaDe: null }), a = leen(i, todos(5))
    expect([W(a, 'calle'), W(a, 'medidor'), corto(a.casa)]).toEqual(['falta_pinza_de', 'falta_pinza_de', 'falta_pinza_de'])
    expect(corto(debeMarcar(i, [{ ts: 0, kwh: 1 }], [], 9e7).marca)).toBe('falta_pinza_de')
    expect(vista(i).medidor).toBe(null)
    expect(faltas(i).find((f) => f.donde === 'pinza')).toMatchObject({ datos: ['pinzaDe'] })
  })
  it('si calla el de la pinza, los demás no hablan por él', () => {
    expect(W(leen(nave(5), todos(5, [1])), 'calle')).toBe('sin_lectura')
    expect(W(leen(nave(5, { pinzaDe: 'i3' }), { ...todos(5), i3: { ...TARDE, 'red.potencia': 777 } }), 'calle')).toBe('≈777')
  })
  it('la salida de cada uno se suma en la derivación', () => {
    const i = nave(3, { equipos: [...N(3).map((k) => delCatalogo(`i${k}`, XTS)), delCatalogo('pan', PANEL, 54)] }), da = (n: number): Valores => ({ 'respaldo.potencia': n })
    expect(W(leen(i, { i1: da(1000), i2: da(200), i3: da(30) }), 'salida')).toBe('=1230')
    expect(leen(i, { i1: da(1000), i3: da(30) }).piezas['salida']!.potencia).toMatchObject({ valor: null, van: { valor: 1030, leidos: 2, de: 3 } })
  })
  it('el bypass solo se pregunta si todos dan cero', () => {
    const i = nave(3, { bypass: true, pinza: 'inversor' }), cero = { ...TARDE, 'carga.potencia': 0, 'respaldo.potencia': 0 }
    const dice = (L: Record<string, Valores>) => preguntas(i, lecturasDe(i, null, {}, L)).length
    expect([dice({ i1: cero, i2: cero, i3: cero }), dice({ i1: cero, i2: cero, i3: { ...TARDE, 'respaldo.potencia': 900 } }), dice({ i1: cero, i2: cero })]).toEqual([1, 0, 0])
  })
})

it('un string suelto puede dar tensión a cualquier inversor', () => {
  const i = nave(3, { strings: [{ ...cadena(1, 1), inversorId: 'i1' }, { ...cadena(2, 1), inversorId: 'i2' }, cadena(3, 1)] })
  const abiertos = ['principal', 'salida', 'breaker-bateria', 'seccionador', 'seccionador:2']
  expect(conTension(i, { abiertos, esperado: true }).piezas['inversor:i3']).toEqual({ tension: true, porque: 'puede', fuentes: ['string:s3'] })
  expect(conTension(i, { abiertos: [...abiertos, 'fusible:s3'], esperado: true }).piezas['inversor:i3']!.tension).toBe(false)
  for (const x of N(3)) expect(queAbrir(i, `inversor:i${x}`).abre).toContain('fusible:s3')
  expect(queAbrir(i, 'inversor:i2').siempre).toEqual([])
})

it('aguanta 1.080 paneles, 60 strings y 20 inversores', () => {
  const i = nave(20, {}, 3), L = lecturasDe(i, null, {}, Object.fromEntries(N(20).map((k) => [`i${k}`, { ...TARDE, 'pv.3.potencia': 100 }]))), dura = (f: () => unknown) => Math.min(...N(5).map(() => { const t = performance.now(); f(); return performance.now() - t }))
  expect(i.strings.reduce((s, x) => s + x.enSerie, 0)).toBe(1080)
  expect(corto(ahora(i, L).planta!.paneles)).toBe('=100000')
  // En la Legion va en unos 15 ms. El tope es holgado: la prueba también corre en máquinas cargadas.
  expect(dura(() => [ahora(i, L), limites(i), vista(i), avisos(i, [{ ts: 0, lecturas: L }])])).toBeLessThan(200)
})
