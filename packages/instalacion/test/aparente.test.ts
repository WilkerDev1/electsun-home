/** Lo que pasa de verdad por el cable cuando hay motores: con la potencia aparente se sabe; con los vatios, solo lo menos que pasa. */
import { describe, expect, it } from 'vitest'
import { ahora, avisos, conAparente, holgado, lecturasDe, plantilla, type Instalacion, type Valores } from '../src/index.ts'
import { cadena, casa, con, corto, DEYE, delCatalogo, HI5, PANEL, servicio, TARDE, XTS } from './ayuda.ts'

const S = 1000, MIN = 60 * S
/** 600 y 960 W a 120 V. Las dos líneas llevan 800 var: 1000 y 1249,6 VA. Los amperios, como los da el que divide: 5 y 8. */
const linea = (n: number, W: number, VA?: number): Valores => ({ [`crudo.respaldo.${n}.potencia`]: W, [`crudo.respaldo.${n}.corriente`]: Math.round(W / 1.2) / 100, ...(VA && { [`crudo.respaldo.${n}.potenciaAparente`]: VA }) })
const lee = (W1: number, VA1?: number, W2 = 960, VA2 = VA1 && 1249.6): Valores => ({
  'respaldo.potencia': W1 + W2, 'respaldo.tension': 120, 'crudo.respaldo.2.tension': 120, 'red.tension': 240, 'red.potencia': 300, ...linea(1, W1, VA1), ...linea(2, W2, VA2),
})
const i = con(casa({ equipos: [delCatalogo('inv', XTS), delCatalogo('pan', PANEL, 20), delCatalogo('bat', HI5, 1)] }), 'salida', { amperios: 10, polos: 2 })
const de = (v: Valores, inst: Instalacion = i) => ahora(inst, lecturasDe(inst, v)), sale = (v: Valores) => de(v).piezas['salida']!
const una = (v: Valores) => conAparente([{ ts: 0, valores: v }])[0]!

describe('los amperios de una línea con motores', () => {
  it('son los VA entre el voltaje, y se dice lo que se supone', () => {
    const p = sale(una(lee(600, 1000)))
    expect(p.fases!.map(corto)).toEqual(['≈8.33', '≈10.41'])
    expect(p.corriente).toEqual({ valor: 10.41, tipo: 'estimado', supone: ['potencia_aparente'] })
    expect(p.alMenos).toBeUndefined()
  })
  it('sin VA, la misma cifra de siempre, pero es lo menos que pasa', () => {
    const p = sale(lee(600))
    expect([p.corriente, p.alMenos]).toEqual([{ valor: 8, tipo: 'medido' }, true])
    // Sin los amperios de cada línea salen de los vatios, y tampoco cuentan los motores.
    expect(sale({ 'respaldo.potencia': 1560, 'respaldo.tension': 120, 'red.tension': 240 })).toMatchObject({ corriente: { valor: 6.5, supone: ['fases_iguales', 'factor_potencia', 'reparto_fases'] }, alMenos: true })
  })
  it('si el inversor los mide, valen los suyos', () => {
    const p = sale(una({ ...lee(600, 1000), 'crudo.respaldo.1.corriente': 8.2, 'crudo.respaldo.2.corriente': 10.3 }))
    expect([p.corriente, p.alMenos]).toEqual([{ valor: 10.3, tipo: 'medido' }, undefined])
  })
  it('unos VA que no se sabe de cuándo son no se usan', () => {
    expect([sale(lee(600, 1000)).corriente, sale(lee(600, 1000)).alMenos]).toEqual([{ valor: 8, tipo: 'medido' }, true])
  })
  it('ni unos que son menos que los vatios', () => expect(sale(una(lee(600, 400, 960, 700))).corriente).toEqual({ valor: 8, tipo: 'medido' }))
  it('si solo se saben los de una línea, sigue siendo al menos', () => expect(sale(una({ ...lee(600), 'crudo.respaldo.1.potenciaAparente': 1000 }))).toMatchObject({ corriente: { valor: 8.33 }, alMenos: true }))
  it('con la línea casi sin vatios también cuenta lo que piden los motores', () => {
    const p = sale(una({ ...lee(600, 1000), ...linea(1, 0, 240) }))
    expect(p.fases!.map(corto)).toEqual(['≈2', '≈10.41'])
  })
})

describe('aguas arriba', () => {
  it('en la calle, donde también entra lo del inversor, es al menos', () => {
    const a = de(una(lee(600, 1000)))
    for (const id of ['medidor', 'calle']) expect([id, a.piezas[id]!.alMenos]).toEqual([id, true])
    const red = de({ ...una(lee(600, 1000)), 'crudo.red.1.potencia': 200, 'crudo.red.2.potencia': 100, 'crudo.red.1.corriente': 1.67, 'crudo.red.2.corriente': 0.83 }).cables
    expect(Object.values(red).filter((c) => c.corriente.valor === 1.67).every((c) => c.alMenos)).toBe(true)
  })
  it('donde se juntan dos inversores no se suman sus VA', () => {
    const n = plantilla({ tipo: 'hibrido', monitoreo: true, pinza: 'entrada', pinzaDe: 'i1', servicio: servicio(), equipos: [delCatalogo('i1', DEYE), delCatalogo('i2', DEYE), delCatalogo('pan', PANEL, 36)], strings: [1, 2].map((k) => ({ ...cadena(k, 1, 18), inversorId: `i${k}` })) })
    const v = una(lee(600, 1000)), a = ahora(n, lecturasDe(n, null, {}, { i1: v, i2: v }))
    expect(a.cables['inversor:i1>salidas']!.corriente).toMatchObject({ valor: 10.41 })
    expect(a.cables['inversor:i1>salidas']!.alMenos).toBeUndefined()
    // La línea 2 lleva 1920 W a 120 V. Los motores de cada uno pueden pedirla a destiempo: 20,8 A sería inventarlo.
    expect(a.piezas['salida']!).toMatchObject({ corriente: { valor: 16 }, alMenos: true })
  })
  it('lo que mide otro aparato en ese hilo no es «al menos»', () => {
    const p = ahora(i, { ...lecturasDe(i, lee(600)), salida: { '1.corriente': 9, '2.corriente': 11 } }).piezas['salida']!
    expect([p.corriente, p.alMenos]).toEqual([{ valor: 11, tipo: 'medido' }, undefined])
  })
  it('en un circuito entre dos fases de tres, o si los vatios salen de unos amperios, puede ser menos: no se promete', () => {
    const conAire = (x: Instalacion): Instalacion => ({ ...x, piezas: [...x.piezas, { id: 'b', clase: 'breaker', nombre: 'Aire', polos: 2 }, { id: 'aire', clase: 'carga', nombre: 'Aire' }], cables: [...x.cables, { id: 'c1', de: 'tablero-casa', a: 'b' }, { id: 'c2', de: 'b', a: 'aire' }] })
    const p = (x: Instalacion, id: string, b: Valores) => { const { corriente, alMenos } = ahora(conAire(x), { 'inversor:inv': { ...TARDE, 'respaldo.tension': x.servicio!.fases === 3 ? 208 : 240 }, b }).piezas[id]!; return [corriente.valor, alMenos] }
    expect(p(casa({ servicio: servicio({ voltaje: '120/208', fases: 3 }) }), 'b', { potencia: 2080 })).toEqual([10, undefined])
    expect(p(casa(), 'b', { potencia: 2400 })).toEqual([10, true])
    // El aire pide 7,5 A, 1800 W como mucho. Lo demás de la casa, lo que quede.
    expect(p(casa(), 'carga', { corriente: 7.5 })).toEqual([12.5, undefined])
  })
  it('si solo se supone dónde está la pinza, sus vatios no dicen si los amperios se miden', () => {
    const v = { ...TARDE, 'red.1.tension': 120, 'red.2.tension': 120, 'red.potencia': 800, 'crudo.red.1.potencia': 400, 'crudo.red.2.potencia': 400, 'crudo.red.1.corriente': 5, 'crudo.red.2.corriente': 5 }
    const llega = (pinza: 'inversor' | null) => { const x = casa({ pinza }), c = x.cables.find((y) => y.puerto === 'red')!, { corriente, alMenos } = ahora(x, lecturasDe(x, v)).cables[c.id]!; return [corriente.valor, alMenos] }
    expect([llega('inversor'), llega(null)]).toEqual([[5, undefined], [5, true]])
  })
  it('la corriente continua no lleva «al menos»', () => {
    const a = de({ ...TARDE })
    expect([a.piezas['breaker-bateria']!, a.piezas['string:s1']!].map((p) => [p.corriente.valor !== null, p.alMenos])).toEqual([[true, undefined], [true, undefined]])
  })
})

describe('los VA llegan de tarde en tarde', () => {
  /** Una vuelta cada 5 s; los VA, cada minuto. */
  const rato = (n: number, W: (k: number) => number, var1: (k: number) => number = () => 800, cada = 12) => conAparente(Array.from({ length: n }, (_, k) => ({ ts: k * 5 * S, valores: lee(W(k), k % cada ? undefined : Math.hypot(W(k), var1(k))) })))
  const A = (v: Valores) => { const p = sale(v); return { a: p.fases![0]!.valor!, menos: !!p.alMenos } }
  it('mientras la carga siga igual, la cifra no parpadea', () => {
    const L = rato(60, (k) => 600 + 40 * Math.sin(k * 2.4)).map(A)
    expect(L.some((x) => x.menos)).toBe(false)
    for (const x of L) expect(Math.abs(x.a - 8.33)).toBeLessThan(0.25)
  })
  it('si los vatios cambian, al menos; y no vuelve hasta los VA nuevos', () => {
    // El aire se apaga del segundo 15 al 25 y vuelve: sube y baja una vez, no con cada vuelta.
    const L = rato(13, (k) => (k >= 3 && k < 5 ? 100 : 600)).map(A)
    expect(L.map((x) => +x.menos).join('')).toBe('0001111111110')
    expect([L[3]!.a, L[6]!.a]).toEqual([0.83, 5])
  })
  it('un cambio pequeño los sigue: la parte de los motores se queda', () => {
    const L = rato(2, (k) => 600 + 60 * k)
    expect(sale(L[1]!).fases![0]).toEqual({ valor: 8.64, tipo: 'estimado', supone: ['potencia_aparente', 'aparente_de_antes'] })
  })
  it('a los seis minutos caducan', () => {
    const V = rato(74, () => 600, undefined, 1000)
    expect([V[72]!, V[73]!].map((v) => [v['crudo.respaldo.1.aparente.haceS'], A(v).menos])).toEqual([[360, false], [undefined, true]])
  })
  it('de una vuelta en una da lo mismo que todas juntas', () => {
    const V = Array.from({ length: 30 }, (_, k) => ({ ts: k * 5 * S, valores: lee(k > 20 ? 1500 : 600 + k, k % 12 ? undefined : 1000) }))
    let antes = una(V[0]!.valores)
    const L = [antes, ...V.slice(1).map((x, k) => (antes = conAparente([{ ts: V[k]!.ts, valores: antes }, x])[1]!))]
    expect(L).toEqual(conAparente(V))
  })
  it('una vuelta sin vatios no los usa ni los pierde', () => {
    const { 'crudo.respaldo.1.potencia': _, ...sin } = lee(600), L = conAparente([{ ts: 0, valores: lee(600, 1000) }, { ts: 5 * S, valores: sin }, { ts: 10 * S, valores: lee(600) }])
    expect(L.map((v) => v['crudo.respaldo.1.aparente.haceS'])).toEqual([0, undefined, 10])
  })
  it('si alguien los guardó y la carga ya es otra, no valen', () => {
    expect(sale({ ...una(lee(600, 1000)), ...linea(1, 100), 'respaldo.potencia': 1060 }).alMenos).toBe(true)
  })
})

describe('lo que se dice de un breaker', () => {
  it('con «al menos» no se puede decir que va bien', () => {
    const corta = { ...lee(600), ...linea(2, 600), 'respaldo.potencia': 1200 }
    expect(sale(corta).uso.valor).toBe(0.5)
    expect(holgado(sale(corta))).toBe(null)
    expect(holgado(sale(una(lee(300, 500, 300, 500))))).toBe(true)
    // Y que va mal, sí: pasa eso o más.
    expect(holgado(sale(lee(1080, undefined, 1080)))).toBe(false)
    expect(holgado(de({}).piezas['salida']!)).toBe(null)
  })
  const rato = (VA: (k: number) => number | undefined) => conAparente(Array.from({ length: 13 }, (_, k) => ({ ts: k * MIN, valores: lee(600, VA(k)) }))).map((v, k) => ({ ts: k * MIN, lecturas: lecturasDe(i, v) }))
  it('se avisa si se pasa con los VA, aunque con los vatios no lo parezca', () => {
    expect(avisos(i, rato(() => undefined)).filter((x) => x.donde === 'salida')).toEqual([])
    expect(avisos(i, rato((k) => (k % 3 ? undefined : 1000)))).toContainEqual(expect.objectContaining({ que: 'breaker_pasado', donde: 'salida', valor: 10.41, tipo: 'estimado' }))
  })
  it('con una sola lectura de VA no hay aviso: caduca antes', () => expect(avisos(i, rato((k) => (k === 6 ? 1000 : undefined))).filter((x) => x.donde === 'salida')).toEqual([]))
})
