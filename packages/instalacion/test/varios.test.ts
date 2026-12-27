/** Varios inversores: cada pieza se lee del suyo, y lo que falta se dice. */
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { ahora, avisos, conPinzaDe, conTension, debeMarcar, faltas, insertar, lecturasDe, limites, plantilla, preguntas, queAbrir, vista, type Instalacion, type Modelo, type Valores } from '../src/index.ts'
import { cadena, con, corto, DEYE, delCatalogo, HI5, PANEL, servicio, SOLIS, TARDE, XTS } from './ayuda.ts'

const N = (n: number) => Array.from({ length: n }, (_, k) => k + 1)
/** `n` inversores, cada uno con sus strings, dos baterías entre todos y la pinza de la entrada en el primero. */
const nave = (n: number, x: Partial<Modelo> = {}, porCada = 1): Instalacion => plantilla({
  tipo: 'hibrido', monitoreo: true, pinza: 'entrada', pinzaDe: 'i1', servicio: servicio(),
  equipos: [...N(n).map((k) => delCatalogo(`i${k}`, DEYE)), delCatalogo('pan', PANEL, n * porCada * 18), delCatalogo('bat', HI5, 2)],
  strings: N(n * porCada).map((k) => ({ ...cadena(k, Math.ceil(k / n), 18), inversorId: `i${((k - 1) % n) + 1}` })), ...x,
})
const leen = (i: Instalacion, L: Record<string, Valores>) => ahora(i, lecturasDe(i, null, {}, L))
const todos = (n: number, sin: number[] = []) => Object.fromEntries(N(n).filter((k) => !sin.includes(k)).map((k) => [`i${k}`, { ...TARDE, 'bateria.corriente': -11 - k } as Valores]))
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
    const a = leen(nave(5), { ...todos(5), i2: { ...TARDE, 'pv.1.potencia': 2000, 'pv.1.corriente': 2000 / 350, 'bateria.corriente': -13, 'inversor.potencia': 2800 } })
    expect([W(a, 'string:s1'), W(a, 'string:s2'), W(a, 'seccionador:2')]).toEqual(['3500', '2000', '2000'])
    expect(a.planta).toEqual({ paneles: { valor: 23000, tipo: 'calculado' }, bateria: { valor: -3000, tipo: 'calculado' }, inversores: { leidos: 5, de: 5 } })
    expect(W(a, 'breaker-bateria')).toBe('=-3000')
    // La calle, solo la de la pinza: 500, no 2500. La casa, eso más lo que saca cada inversor.
    expect([W(a, 'calle'), corto(a.casa)]).toEqual(['≈500', '≈20500'])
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

describe('qué es de cada uno', () => {
  const dos = (a: Valores, b: Valores, x: Partial<Modelo> = {}) => leen(nave(2, x), { i1: a, i2: b })
  const BAT = { 'bateria.tension': 52.3, 'bateria.soc': 64, 'bateria.corriente': -30, 'bateria.potencia': -1569 }, UNO: Valores = { ...TARDE, ...BAT }
  it('uno sin strings anotados que produce cuenta, y se piden sus strings', () => {
    const i = nave(2, { strings: [{ ...cadena(1, 1), inversorId: 'i1' }] }), solo = { 'pv.1.potencia': 3500 }, nada = { 'red.tension': 240 }
    expect(leen(i, { i1: solo, i2: { 'pv.potencia': 900 } }).planta).toMatchObject({ paneles: { valor: 4400 }, inversores: { leidos: 2, de: 2 } })
    // Si no produce, no se espera nada de él. Si es el otro el que calla, los 900 no son el total.
    expect(leen(i, { i1: solo, i2: nada }).planta).toMatchObject({ paneles: { valor: 3500 }, inversores: { leidos: 2, de: 2 } })
    expect(leen(i, { i1: nada, i2: { 'pv.potencia': 900 } }).planta).toMatchObject({ paneles: { valor: null, van: { valor: 900, leidos: 1, de: 2 } }, inversores: { leidos: 1, de: 2 } })
    expect(faltas(i).filter((f) => f.datos.includes('strings')).map((f) => f.donde)).toEqual(['inversor:i2'])
    // Sin ninguno anotado, se esperan de los dos.
    expect(leen(nave(2, { strings: [] }), { i1: solo, i2: nada }).planta!.paneles).toMatchObject({ valor: null, van: { leidos: 1, de: 2 } })
  })
  it('la misma batería leída por dos se cuenta una vez, y es estimada', () => {
    const a = dos(UNO, UNO), una = { valor: -1569, tipo: 'estimado', supone: ['misma_bateria'] }
    expect(a.planta!.bateria).toEqual(una)
    expect(a.piezas['breaker-bateria']!.potencia).toEqual(una)
    expect(a.piezas['breaker-bateria']!.corriente).toMatchObject({ valor: 30, tipo: 'estimado' })
    // Lo que va a cada uno no lo dice nadie.
    expect([W(a, 'reparto>inversor:i1'), W(a, 'reparto>inversor:i2')]).toEqual(['bateria_compartida', 'bateria_compartida'])
    expect(corto(leen(nave(4), Object.fromEntries(N(4).map((k) => [`i${k}`, UNO]))).planta!.bateria)).toBe('≈-1569')
  })
  it('si algo no coincide, cada uno da lo suyo', () => {
    const bate = (x: Valores) => corto(dos(UNO, { ...UNO, ...x }).planta!.bateria)
    expect([bate({ 'bateria.corriente': -31 }), bate({ 'bateria.soc': 70 }), bate({ 'bateria.tension': 51 })]).toEqual(['=-3138', '=-3138', '=-3138'])
    // Tres en la misma: dos coinciden por azar y el tercero dice que cada uno mide su corriente.
    expect(corto(leen(nave(3), { i1: UNO, i2: UNO, i3: { ...UNO, 'bateria.corriente': -28, 'bateria.potencia': -1464 } }).planta!.bateria)).toBe('=-4602')
    // Y en dos bancos, leídos cada uno por dos, se cuentan los dos.
    const otro = { ...UNO, 'bateria.soc': 20, 'bateria.corriente': 10, 'bateria.potencia': 523 }
    expect(corto(leen(nave(4), { i1: UNO, i2: otro, i3: UNO, i4: otro }).planta!.bateria)).toBe('≈-1046')
  })
  it('sin el tanto por ciento no se sabe si es la misma: falta, con su porqué', () => {
    const { 'bateria.soc': _, ...sin } = UNO, a = dos(sin, UNO)
    expect([corto(a.planta!.bateria), W(a, 'breaker-bateria')]).toEqual(['bateria_compartida', 'bateria_compartida'])
    // Sin corriente da igual cuántas sean.
    expect(corto(dos({ 'bateria.potencia': 0 }, { 'bateria.potencia': 0 }).planta!.bateria)).toBe('=0')
  })
  it('el que declara los paneles de todos no los suma dos veces, y su salida no vale', () => {
    const suyo: Valores = { 'pv.1.tension': 350, 'pv.1.corriente': 10, 'inversor.potencia': 3400, 'red.potencia': 500 }, jefe = { ...suyo, 'pv.potencia': 7000, 'inversor.potencia': 6800 }
    const i = { equipos: [delCatalogo('i1', DEYE), delCatalogo('i2', DEYE), delCatalogo('pan', PANEL, 36)] }, a = dos(jefe, suyo, i)
    expect([corto(a.planta!.paneles), W(a, 'inversor:i1'), corto(a.casa)]).toEqual(['=7000', 'del_grupo', '≈7500'])
    expect(a.casa.valor !== null && a.casa.supone).toContain('sin_perdidas')
    // De noche no hay paneles que lo delaten: sí que saque lo que no le entra.
    const noche: Valores = { 'pv.1.tension': 0, 'pv.1.corriente': 0, 'bateria.potencia': 1000, 'bateria.tension': 52, 'bateria.corriente': 19, 'inversor.potencia': 950, 'red.potencia': 0 }
    const b = dos({ ...noche, 'inversor.potencia': 1900 }, { ...noche, 'bateria.corriente': 20 })
    expect([W(b, 'inversor:i1'), W(b, 'inversor:i2'), corto(b.casa)]).toEqual(['del_grupo', '950', '≈2000'])
    // Si le falta una entrada, lo que declara de más puede ser justo eso.
    expect(corto(leen(nave(2, {}, 2), { i1: { 'pv.potencia': 7000, 'pv.1.potencia': 3500 }, i2: { 'pv.potencia': 0 } }).planta!.paneles)).toBe('≈7000')
  })
  it('en inyección, el breaker del que cuenta lo de todos no lleva lo que él dice', () => {
    const suyo: Valores = { 'pv.1.tension': 350, 'pv.1.corriente': 10, 'inversor.potencia': 3400 }, a = dos({ ...suyo, 'pv.potencia': 7000, 'inversor.potencia': 6800 }, suyo, { tipo: 'inyeccion', equipos: [delCatalogo('i1', SOLIS), delCatalogo('i2', SOLIS), delCatalogo('pan', PANEL, 36)] })
    expect([W(a, 'breaker-inversor:1'), W(a, 'breaker-inversor:2')].map((x) => x.replace(/^=?-?/, ''))).toEqual(['del_grupo', '3400'])
  })
  it('con la planta eléctrica dando, sacar más de lo que dan sus paneles es normal', () => {
    const pasa: Valores = { ...UNO, 'inversor.potencia': 5300 }
    expect([W(dos({ ...pasa, 'generador.potencia': 2000 }, UNO), 'inversor:i1'), W(dos(pasa, UNO), 'inversor:i1')]).toEqual(['5300', 'del_grupo'])
  })
  it('declarar un poco más de lo que suman sus entradas no es contar lo de todos', () => {
    const paneles = (W: number) => corto(dos({ 'pv.1.potencia': 3500, 'pv.potencia': W }, { 'pv.potencia': 0 }).planta!.paneles)
    expect([paneles(3600), paneles(4300), paneles(4400)]).toEqual(['=3600', '=4300', '=3500'])
  })
  it('la casa sale de paneles, batería, planta y calle si una salida no vale', () => {
    const sana: Valores = { ...UNO, 'inversor.potencia': 3300 }, otra: Valores = { ...sana, 'bateria.corriente': -20, 'bateria.potencia': -1046, 'inversor.potencia': 3800 }, casa = (x: Valores) => { const c = dos(sana, x).casa; return [corto(c), c.valor !== null && !!c.supone?.includes('sin_perdidas')] }
    // 500 de la calle, 9800 de paneles y 2615 a la batería: 7685 si no se pierde nada.
    expect(casa(otra)).toEqual(['≈7600', false])
    expect(casa({ ...otra, 'inversor.potencia': null })).toEqual(['≈7685', true])
    // LuxPower da lo que saca sin signo. Con la misma cuenta que la API, no se usa ni cuando no toma nada.
    expect(casa({ ...otra, 'crudo.inversor.rectificada': 0 })).toEqual(['≈7685', true])
    expect(casa({ ...otra, 'generador.potencia': 2000 })).toEqual(['≈9685', true])
    expect(casa({ ...otra, 'generador.potencia': 0 })).toEqual(['≈7600', false])
    expect(casa({ ...otra, 'inversor.potencia': null, 'bateria.potencia': null, 'bateria.corriente': null })[0]).toBe('faltan_inversores')
  })
  it('un LuxPower que toma de la calle no saca cero', () => {
    const a = dos({ ...UNO, 'inversor.potencia': 0, 'crudo.inversor.rectificada': 1800 }, { ...UNO, 'inversor.potencia': 900, 'crudo.inversor.rectificada': 0 })
    expect([W(a, 'inversor:i1'), W(a, 'inversor:i2')]).toEqual(['salida_sin_signo', '900'])
  })
  it('sin calle, con la planta eléctrica por una transferencia, cuenta lo que ella da', () => {
    const i = nave(2, { tipo: 'aislado', generador: 'transferencia', pinza: null }), u = { ...UNO, 'inversor.potencia': null, 'red.potencia': null, 'carga.potencia': null }, v = { ...u, 'bateria.corriente': -20, 'bateria.potencia': -1046 }
    expect(corto(leen(i, { i1: u, i2: v }).casa)).toBe('sin_lectura')
    expect(corto(ahora(i, { ...lecturasDe(i, null, {}, { i1: u, i2: v }), 'breaker-generador': { potencia: 1000 } }).casa)).toBe('≈8185')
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
  const i = nave(20, {}, 3), L = lecturasDe(i, null, {}, Object.fromEntries(N(20).map((k) => [`i${k}`, { ...TARDE, 'bateria.corriente': -11 - k, 'pv.3.potencia': 100 }]))), dura = (f: () => unknown) => Math.min(...N(5).map(() => { const t = performance.now(); f(); return performance.now() - t }))
  expect(i.strings.reduce((s, x) => s + x.enSerie, 0)).toBe(1080)
  expect(corto(ahora(i, L).planta!.paneles)).toBe('=100000')
  // En la Legion va en unos 15 ms. El tope es holgado: la prueba también corre en máquinas cargadas.
  expect(dura(() => [ahora(i, L), limites(i), vista(i), avisos(i, [{ ts: 0, lecturas: L }])])).toBeLessThan(200)
})
