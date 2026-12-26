/** Los avisos: los que tienen que salir y, sobre todo, los que no. */
import { describe, expect, it } from 'vitest'
import { aguantaCable, ahora, avisos, breakerPara, calibre, type Aviso, type Cable, type Instalacion, type Momento, type Valores } from '../src/index.ts'
import { ohmiosPorMetro } from '../src/norma.ts'
import { cable, cadena, casa, con, corto, delCatalogo, equipos, HI5, LXP, PANEL, servicio, SOLIS, TARDE, XTS } from './ayuda.ts'

const MIN = 60_000, T = Date.UTC(2026, 11, 1, 18)
/** Lo mismo cada 5 minutos durante ese rato, o según la hora. */
const rato = (minutos: number, L: Valores | ((m: number) => Valores), cada = 5): Momento[] =>
  Array.from({ length: Math.floor(minutos / cada) + 1 }, (_, k) => ({ ts: T + k * cada * MIN, lecturas: { 'inversor:inv': typeof L === 'function' ? L(k * cada) : L } }))
const que = (A: Aviso[]) => A.map((a) => `${a.que} ${a.donde}`)
const gasta = (W: number): Valores => ({ ...TARDE, 'carga.potencia': W, 'red.potencia': W - 4300 })
const c = (x: Partial<Cable>): Cable => ({ id: 'x', de: 'a', a: 'b', material: 'cobre', ...x })

describe('la tabla', () => {
  it('lee el calibre como lo escribe cada quien', () => {
    expect(['3/0 AWG', '3/0', '10 AWG', '#10', '2 x 3/0 AWG', '250 kcmil', '250 MCM', '6 mm²', '6 mm2', '2,5 mm²'].map((x) => calibre(x)?.tamano ?? calibre(x)?.mm2)).toEqual(['3/0', '3/0', '10', '10', '3/0', '250', '250', 6, 6, 2.5])
    expect(['', null, 'grueso', '250', '7 AWG', '3/0 mm²', '10 kcmil'].map((x) => calibre(x))).toEqual(Array(7).fill(null))
    // Secciones de la tabla 8 del NEC.
    expect(['14', '10', '1/0', '3/0', '4/0', '250 kcmil'].map((x) => Math.round(calibre(x)!.mm2 * 10) / 10)).toEqual([2.1, 5.3, 53.5, 85, 107.2, 126.7])
  })
  it('amperios de la columna de 75 °C, en tubo y al aire', () => {
    expect([aguantaCable(c({ calibre: '3/0 AWG' }))?.valor, aguantaCable(c({ calibre: '3/0 AWG', va: 'aire' }))?.valor, aguantaCable(c({ calibre: '4/0 AWG', material: 'aluminio' }))?.valor]).toEqual([200, 310, 180])
    expect(aguantaCable(c({ calibre: '2 x 3/0 AWG' }))?.valor).toBe(400)
    // Lo que dice la ficha de ese cable manda y no es una suposición. Sin material, no se sabe.
    expect(aguantaCable(c({ calibre: '10 AWG', aguantaA: 55 }))).toEqual({ valor: 55, tipo: 'calculado' })
    expect([aguantaCable(c({ calibre: '10 AWG', material: null })), aguantaCable(c({ calibre: '6 mm²' }))]).toEqual([null, null])
  })
  it('el breaker que protege cada cable', () => {
    expect((['14', '12', '10', '8', '6', '3/0', '4/0'] as const).map((x) => breakerPara(c({ calibre: x, va: 'tubo' })))).toEqual([15, 20, 30, 50, 70, 200, 250])
    // En los finos da igual por dónde vayan.
    expect(breakerPara(c({ calibre: '12', va: 'aire' }))).toBe(20)
  })
  it('la resistencia sale como en la tabla 8 del NEC, con un 3 % de margen', () => {
    // Ω por cada 1000 pies, cobre trenzado: 10 AWG 1.24, 6 AWG 0.491, 3/0 0.0766. Aluminio 4/0: 0.100.
    const pies = (x: Partial<Cable>) => ohmiosPorMetro(c(x))! * 304.8
    for (const [x, ohm] of [[{ calibre: '10' }, 1.24], [{ calibre: '6' }, 0.491], [{ calibre: '3/0' }, 0.0766], [{ calibre: '4/0', material: 'aluminio' }, 0.1]] as const) expect(Math.abs(pies(x) / ohm - 1)).toBeLessThan(0.03)
  })
})

describe('lo que lleva de más', () => {
  // 13 200 W a 240 V: 55 A.
  const i = con(casa(), 'salida', { amperios: 50 })
  it('avisa si el breaker lleva más de lo suyo un rato, y dice cuánto', () => {
    expect(avisos(i, rato(20, gasta(13200)))).toEqual([expect.objectContaining({ que: 'breaker_pasado', donde: 'salida', valor: 55, limite: 50, tipo: 'estimado', texto: 'Breaker de salida: lleva 55 A y es de 50' })])
    expect(avisos(i, rato(20, gasta(13200)))[0]!.fuente.url).toMatch(/^https/)
  })
  it('un arranque de motor no es un aviso, y una sola lectura tampoco', () => {
    expect(avisos(i, rato(20, (m) => gasta(m === 10 ? 13200 : 3000)))).toEqual([])
    expect(avisos(i, rato(0, gasta(13200)))).toEqual([])
    // Si entre dos lecturas no se sabe qué hubo, no se dice que duró.
    expect(avisos(i, rato(40, gasta(13200), 20))).toEqual([])
    expect(avisos(i, [])).toEqual([])
  })
  it('dos pinzas que solo dan amperios no se suman para acusar: pueden ir por fases distintas', () => {
    const b = con(con(casa(), 'salida', { amperios: 60 }), 'tablero-casa', { completo: true }), dos = { carga: { corriente: 40, tension: 240 }, b: { corriente: 40, tension: 240 } }
    const j = { ...b, piezas: [...b.piezas, { id: 'b', clase: 'breaker' as const, nombre: 'Anexo', polos: 2 as const }, { id: 'anexo', clase: 'carga' as const, nombre: 'Anexo' }], cables: [...b.cables, { id: 'x', de: 'tablero-casa', a: 'b' }, { id: 'y', de: 'b', a: 'anexo' }] }
    expect(corto(ahora(j, dos).piezas['salida']!.corriente)).toBe('≈80')
    expect(avisos(j, rato(20, {}).map(({ ts }) => ({ ts, lecturas: dos })))).toEqual([])
  })
  it('más del 80 % solo cuenta si dura tres horas', () => {
    // 10 800 W: 45 A en uno de 50, el 90 %.
    expect(que(avisos(i, rato(180, gasta(10800))))).toEqual(['carga_continua salida'])
    expect(avisos(i, rato(170, gasta(10800)))).toEqual([])
    expect(avisos(i, rato(180, (m) => gasta(m === 60 ? 9000 : 10800)))).toEqual([])
    // Marcado para trabajar siempre al 100 %.
    expect(avisos(con(i, 'salida', { al100: true }), rato(180, gasta(10800)))).toEqual([])
  })
  it('no avisa del 80 % en el breaker de la batería: depende del manual del inversor', () => {
    const L = { ...TARDE, 'bateria.corriente': 90, 'bateria.potencia': 4500 }, b = con(casa(), 'breaker-bateria', { amperios: 100 })
    expect(avisos(b, rato(180, L))).toEqual([])
    expect(que(avisos(b, rato(20, { ...L, 'bateria.corriente': 110 })))).toEqual(['breaker_pasado breaker-bateria'])
  })
  it('sin anotar de cuánto es no hay aviso, y sin lecturas tampoco', () => {
    expect(avisos(casa(), rato(180, gasta(60000)))).toEqual([])
    expect(avisos(i, rato(180, {}))).toEqual([])
  })
  it('un cable que lleva más de lo que aguanta', () => {
    // 6 AWG en tubo: 65 A. 16 800 W son 70.
    const t = (va: 'tubo' | null) => avisos(cable(casa(), 'salida>tablero-casa', { calibre: '6 AWG', material: 'cobre', va }), rato(20, gasta(16800)))
    expect(que(t('tubo'))).toEqual(['cable_pasado salida>tablero-casa'])
    // Sin decir por dónde va, se toma lo que más aguanta: 95 A al aire. Ante la duda no se acusa.
    expect(t(null)).toEqual([])
  })
  it('en 120/208 de dos polos se toma lo que lleva como poco', () => {
    // 10 400 W entre fases son 50 A; repartidos a neutro, 43,3. No se puede decir que pasa de 45.
    const x = con(casa({ servicio: servicio({ voltaje: '120/208', fases: 1 }) }), 'salida', { amperios: 45, polos: 2 }), L = { ...gasta(10400), 'respaldo.tension': 208, 'red.tension': 208 }
    expect(avisos(x, rato(20, L))).toEqual([])
    expect(que(avisos(con(x, 'salida', { amperios: 40 }), rato(20, L)))).toEqual(['breaker_pasado salida'])
  })
})

describe('un breaker que no protege su cable', () => {
  const prueba = (amperios: number, x: Partial<Cable>, i = casa()) => que(avisos(cable(con(i, 'salida', { amperios }), 'salida>tablero-casa', { material: 'cobre', va: 'tubo', ...x }), []))
  it('un breaker de 100 con un 8 AWG: no lo protege', () => {
    expect(avisos(cable(con(casa(), 'salida', { amperios: 100 }), 'salida>tablero-casa', { calibre: '8 AWG', material: 'cobre', va: 'tubo' }), [])).toEqual([
      expect.objectContaining({ que: 'breaker_no_protege', donde: 'salida', valor: 100, tipo: 'anotado', texto: 'Breaker de salida es de 100 A y su cable de 8 AWG pide 50 como mucho' }),
    ])
  })
  it('lo que la norma deja no se acusa', () => {
    // El siguiente tamaño: 6 AWG aguanta 65 y lleva uno de 70.
    expect(prueba(70, { calibre: '6 AWG' })).toEqual([])
    // 200 A con 2/0 de cobre o 4/0 de aluminio, como en cualquier casa: el 83 % de la vivienda.
    expect(prueba(200, { calibre: '2/0 AWG' })).toEqual([])
    expect(prueba(200, { calibre: '4/0 AWG', material: 'aluminio' })).toEqual([])
    // El mismo cable en un local de tres fases no tiene esa rebaja.
    expect(prueba(200, { calibre: '2/0 AWG' }, casa({ servicio: servicio({ voltaje: '120/208', fases: 3 }) }))).toEqual(['breaker_no_protege salida'])
    // Lo que pide el manual del WeCo: 300 A con 3/0 al aire.
    const w = cable(con(casa({ equipos: equipos(XTS, 2) }), 'breaker-bateria', { amperios: 300 }), 'breaker-bateria>inversor:inv', { calibre: '3/0 AWG', material: 'cobre' })
    expect(avisos(w, [])).toEqual([])
  })
  it('el circuito de un compresor puede llevar un breaker mayor; si se sabe que no es motor, no', () => {
    const i = (motor: boolean | null) => { const x = casa(); return { ...x, piezas: [...x.piezas, { id: 'b', clase: 'breaker', nombre: 'Aire', amperios: 40 }, { id: 'aire', clase: 'carga', nombre: 'Aire', motor }], cables: [...x.cables, { id: 'c1', de: 'tablero-casa', a: 'b' }, { id: 'c2', de: 'b', a: 'aire', calibre: '10 AWG', material: 'cobre' }] } as Instalacion }
    expect([i(true), i(null)].flatMap((x) => avisos(x, []))).toEqual([])
    expect(que(avisos(i(false), []))).toEqual(['breaker_no_protege b'])
  })
  it('el cable de un string no depende del fusible: no puede dar más que su cortocircuito', () => {
    expect(avisos(cable(con(casa(), 'fusible:s1', { amperios: 60 }), 'string:s1>fusible:s1', { calibre: '10 AWG', material: 'cobre' }), [])).toEqual([])
  })
})

describe('lo que admite cada entrada', () => {
  const con2 = (inversor: string, S = [cadena(1, 1), cadena(2, 2)]) => avisos(casa({ equipos: equipos(inversor, 2), strings: S }), [])
  // El panel de estas pruebas: 14,42 A en corto y 13,54 trabajando. Dos en paralelo, 28,8 y 27,1.
  it('dos strings en paralelo: caben en corto, pero la entrada no los aprovecha', () => {
    // En el XTS la entrada 1 aprovecha 30 y la 2, 22 (30 en corto).
    expect(con2(XTS, [cadena(1, 1), cadena(2, 1)])).toEqual([])
    expect(con2(XTS, [cadena(1, 2), cadena(2, 2)])).toEqual([expect.objectContaining({ que: 'entrada_corta', donde: 'string:s1', limite: 22, tipo: 'anotado', texto: 'String 1 y String 2: 27,1 A a pleno sol, y la entrada 2 aprovecha 22. Lo demás se pierde' })])
  })
  it('si pasan de los de cortocircuito que admite, es ese aviso y no el otro', () => {
    // La entrada 2 del Luxpower: 19 A en corto.
    expect(con2(LXP, [cadena(1, 2), cadena(2, 2)])).toEqual([expect.objectContaining({ que: 'entrada_corto', donde: 'string:s1', limite: 19 })])
  })
  it('un string por entrada cabe en todas', () => {
    expect([XTS, LXP].flatMap((x) => con2(x))).toEqual([])
  })
  it('sin manual ni ficha de esa entrada no se dice nada', () => {
    const e = [{ ...delCatalogo('inv', SOLIS), catalogoId: 'otro', tecnica: null }, delCatalogo('pan', PANEL, 20), delCatalogo('bat', HI5, 1)]
    expect(avisos(casa({ equipos: e, strings: [cadena(1, 1), cadena(2, 1), cadena(3, 1)] }), [])).toEqual([])
  })
})
