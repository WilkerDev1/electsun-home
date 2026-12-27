/** Las gráficas por periodo: el dominio del zoom, qué se pide al acercar, los días en línea y de qué está hecha una barra. */
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { balance } from '../src/datos/modelo.ts'
import { compuestoDe, diaDeHace, fuenteDias, nombreDe } from '../src/datos/periodos.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import { contadorDe, diaVacio } from '../src/fuentes/real/adaptar/dia.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'
import { linea } from '../src/graficas/comun.tsx'
import { Doble } from '../src/graficas/Doble.tsx'
import { compara, repartoCasa } from '../src/graficas/reparto.ts'
import { leidaEn, momento } from '../src/graficas/Seguida.tsx'
import { acerca, barraEn, barrasDe, corre, DIA, esDia, junta, MINIMO_DIAS, minimoBarras, pellizca, sujeta, todo, trozoDias, valorSuelto, type Fina } from '../src/graficas/ventana.ts'

const cerca = (a: number, b: number, e = 1e-6) => expect(Math.abs(a - b), `${a} y ${b}`).toBeLessThan(e)
const MES = 31 * 24

describe('el dominio del zoom', () => {
  it('un mes se acerca, se corre y se pellizca sin salirse, y el día sigue como estaba', () => {
    expect(esDia([0, MES], MES)).toBe(true); expect(esDia([0, 24], MES)).toBe(false); expect(todo(24)).toBe(DIA)
    const v = acerca([0, MES], 4, 600, MINIMO_DIAS, MES); cerca((600 - v[0]) / (v[1] - v[0]), 600 / MES); cerca(v[1] - v[0], MES / 4)
    cerca(corre([600, 700], 500, MES)[1], MES); expect(corre([10, 20], 500)).toEqual([14, 24])
    const p = pellizca([240, 264], [0.2, 0.8], MINIMO_DIAS, MES); cerca(p[0] + 0.2 * (p[1] - p[0]), 240); cerca(p[0] + 0.8 * (p[1] - p[0]), 264)
    expect(sujeta([700, 900], 3, MES)).toEqual([MES - 200, MES]); expect(sujeta([-5, 40])).toEqual([0, 24])
  })
  it('en barras se ven al menos tres, y con menos, todas', () => {
    expect(minimoBarras(31)).toBe(72); expect(minimoBarras(2)).toBe(48); cerca(acerca([0, MES], 1000, 300, minimoBarras(31), MES)[1] - acerca([0, MES], 1000, 300, minimoBarras(31), MES)[0], 72)
    expect(acerca([0, 48], 9, 10, minimoBarras(2), 48)).toEqual([0, 48])
    expect([0, 23.9, 24, 743.99, 900, -3].map((h) => barraEn(h, 31))).toEqual([0, 0, 1, 30, 30, 0])
    // La que asoma menos de la mitad no se nombra.
    expect(barrasDe([20, 100], 31)).toEqual([1, 3]); expect(barrasDe([0, MES], 31)).toEqual([0, 30])
  })
  it('de lejos no pide nada más; de cerca, un trozo fijo que cabe en lo que da el servidor', () => {
    expect(trozoDias([0, MES], MES)).toBeNull(); expect(trozoDias([0, 160], 192)).toBeNull(); expect(trozoDias([100, 240], MES)).toBeNull()
    for (const t of [3, 8, 12, 13, 24, 36, 40, 90, 130]) for (const a of [0, 7.3, 301.7, MES - t]) { const z = trozoDias([a, a + t], MES)!, [x, y] = z.de; expect(x).toBeLessThanOrEqual(a); expect(y).toBeGreaterThanOrEqual(a + t); expect(z.lecturas).toBe(t <= 12); expect(y - x).toBeLessThanOrEqual(t <= 12 ? 48 : t <= 36 ? 800 / 12 : 200) }
    // Moverse un poco no cambia lo que se pide.
    expect(trozoDias([303, 313], MES)).toEqual(trozoDias([303.8, 313.8], MES))
  })
})
describe('los días en línea', () => {
  const F = (t: number[], v: (number | null)[], x: Partial<Fina> = {}): Fina => ({ desde: t[0]!, hasta: t.at(-1)!, paso: t[1]! - t[0]!, t, v, ...x })
  it('junta lo grueso con lo fino, y un hueco sigue siendo un hueco', () => {
    const base = F([0.5, 1.5, 2.5, 3.5, 4.5, 5.5], [1, 1, 9, null, 1, 1]), j = junta(base, F([2, 2.25, 2.5, 2.75], [2, 3, null, 5]))
    expect(j.t).toEqual([0.5, 1.5, 2, 2.25, 2.5, 2.75, 3.5, 4.5, 5.5]); expect(j.v).toEqual([1, 1, 2, 3, null, 5, null, 1, 1])
    expect(junta(base, undefined)).toBe(base); expect(junta(base, F([2, 3], [], { v: [] }))).toBe(base)
    const d = linea(j.v, (i) => j.t![i]!, (v) => v); expect(d.match(/M/g)).toHaveLength(3); expect(valorSuelto(j, 3.6)).toBeNull(); expect(valorSuelto(j, 2.5)).toBeNull(); cerca(valorSuelto(j, 1)!, 1)
  })
  it('si el equipo calló en el borde del detalle, la línea no cruza hasta lo de fuera', () => {
    const h = [...Array(12).keys()].map((i) => i + 0.5), base = F(h, h.map((q) => (q > 1 && q < 6 ? null : 8)), { desde: 0, hasta: 12 }), fin = junta(base, F([0.1, 0.2], [5, 5], { desde: 0, hasta: 6, paso: 0.01 }))
    expect(valorSuelto(fin, 0.2)).toBe(5); for (const q of [0.5, 3, 5.9]) expect(valorSuelto(fin, q), String(q)).toBeNull(); expect(valorSuelto(fin, 7)).toBe(8); expect(linea(fin.v, (i) => fin.t![i]!, (v) => v).match(/M/g)).toHaveLength(2)
    const ini = junta(base, F([11.8, 11.9], [5, 5], { desde: 6, hasta: 12, paso: 0.01 })); expect(valorSuelto(ini, 9)).toBeNull(); expect(valorSuelto(ini, 11.85)).toBe(5)
    // Sin hueco no se corta: cada media cae en la mitad de su rato y el borde queda a medio paso.
    const j = junta(base, F([6.125, 6.375, 6.625, 6.875], [8, 8, 8, 8], { desde: 6, hasta: 7, paso: 0.25 })); expect(j.v.filter((q) => q === null)).toHaveLength(5); expect(valorSuelto(j, 7.2)).toBe(8)
  })
  it('antes de la primera lectura y después de la última no hay valor: la curva de un mes no se lee como la de un día', () => {
    const f = F([0.5, 1.5, 2.5], [null, 5, 10], { desde: 0, hasta: 3 }); expect(valorSuelto(f, 0.25)).toBeNull(); expect(valorSuelto(f, 1)).toBeNull(); cerca(valorSuelto(f, 2)!, 7.5); expect(valorSuelto(f, 2.9)).toBe(10); expect(valorSuelto(f, 3.2)).toBeNull(); expect(valorSuelto(f, 200)).toBeNull()
    const g = F([0.5, 1.5], [4, 6], { desde: 0, hasta: 2 }); expect(valorSuelto(g, 0.1)).toBe(4); expect(valorSuelto(F([40.5, 41.5], [4, 6], { desde: 0, hasta: 744 }), 3)).toBeNull(); expect(valorSuelto(F([40.5, 41.5], [4, 6], { desde: 0, hasta: 744 }), 300)).toBeNull(); expect(valorSuelto(F([0, 1], [], { t: [], v: [] }), 0.5)).toBeNull()
  })
  it('lo guardado va por fecha: al pasar la medianoche, «hace 7 días» es otro día', () => {
    const antes = diaDeHace(7); ponerAhora(hora.ms + 24 * 3.6e6); expect(diaDeHace(7)).toBe(antes + 1); expect(diaDeHace(8)).toBe(antes)
  })
  it('la raya dice el día y la hora, y nunca lee más allá de lo leído', () => {
    expect(momento(3 * 24 + 14 + 1 / 6, (i) => `día ${i}`)).toBe('día 3, 2:10\u00a0pm'); expect(leidaEn(null, [0, 192], 181)).toBe(181); expect(leidaEn(500, [0, 192], 181)).toBe(181); expect(leidaEn(30, [48, 72], 181)).toBe(72); expect(leidaEn(50, [48, 72], 181)).toBe(50)
  })
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
// Sábado 26 de diciembre, 6:23 pm.
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, FL = lee('cliente-flota') as Api.Flota
const flota = { ...FL, ts: FICHA.ts, alertas: [], sistemas: [{ ...FL.sistemas[0]!, id: ID, ultimaLectura: FICHA.lectura!.ts, estado: 'bien' }] } as unknown as Api.Flota
const reparto = { sol: { casa: 10, bateria: 12, calle: 20, resto: 2 }, calle: { casa: 5, bateria: 0, resto: 0 }, bateria: { casa: 9, calle: 0, resto: 1 }, sinOrigen: { casa: 1, bateria: 0, calle: 0 }, diasFuera: 0 }
const historia = (x: object = {}, t: object = {}) => ({ periodo: 'dia', desde: '2026-12-24T04:00:00.000Z', hasta: '2026-12-25T04:00:00.000Z', origen: 'emulado', unidad: 'W', cobertura: 1,
  puntos: Array.from({ length: 288 }, (_, i) => ({ ts: new Date(Date.parse('2026-12-24T04:00:00.000Z') + i * 3e5).toISOString(), pv: i > 90 && i < 200 ? 4000 : 0, carga: 1000, red: 0, bateria: 0, soc: 50, origen: null, sinLuzMin: 0 })),
  totales: { pv: 44, carga: 25, importada: 5, exportada: 20, cargaBateria: 12, descargaBateria: 10, cargaCalculada: true, autonomia: 0.8, ahorroEstimado: null, ...t }, origenConsumo: { solar: 10, bateria: 9, red: 5, sinOrigen: 1 }, repartoEnergia: reparto, ...x }) as unknown as Api.Historia
const pon = (fecha: string, h: Api.Historia, periodo: 'dia' | 'mes' = 'dia') => { poner('historia', { id: ID, consulta: { periodo, fecha } }, h); publicar() }
const de = (que: 'dia' | 'mes', k: number) => { const c = compuestoDe(SISTEMAS[0]!, 'normal', que, k); if (typeof c === 'string') throw new Error(c); return c }
let pedidas: { n: string; consulta: Record<string, string> }[] = [], contesta: (n: string, c: Record<string, string>) => unknown = () => new Promise(() => {})
beforeEach(() => { pedidas = []; contesta = () => new Promise(() => {}); arrancar({ pedir: (n: string, p: { consulta?: Record<string, string> }) => { pedidas.push({ n, consulta: p.consulta ?? {} }); return Promise.resolve(contesta(n, p.consulta ?? {})) }, escuchar: () => () => {} } as unknown as Fuente, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(FICHA.ts)); poner('fichaSistema', { id: ID }, FICHA); poner('flota', {}, flota); publicar() })
afterEach(() => parar())

describe('de qué está hecho un día', () => {
  it('sale de una sola petición, la de ese día, y las partes suman lo que gastó la casa', () => {
    expect(compuestoDe(SISTEMAS[0]!, 'normal', 'dia', 2)).toBe('cargando'); pon('2026-12-24', historia()); pedidas = []
    const c = de('dia', 2); expect([c.b!.sol, c.b!.casa, c.b!.solCalle, c.b!.solBateria]).toEqual([44, 25, 20, 12]); expect(c.calculada).toBe(true); expect([c.hasta, c.leido, c.faltan]).toEqual([null, null, 0]); expect(c.curvas!.hasta).toBe(144); expect(pedidas.filter((p) => p.n === 'historia')).toEqual([])
    const P = repartoCasa(c.b!, { bateria: true, calle: true }); expect(P.map((p) => [p.id, p.v])).toEqual([['sol', 10], ['bateria', 9], ['calle', 5], ['sin', 1]]); expect(P.reduce((a, p) => a + p.v!, 0)).toBe(25)
  })
  it('un sistema sin calle o sin batería no las nombra', () => {
    const b = balance({ ...diaVacio(), contador: contadorDe(historia()) }); expect(repartoCasa(b, { bateria: true, calle: false }).map((p) => p.id)).toEqual(['sol', 'bateria', 'sin']); expect(repartoCasa(b, { bateria: false, calle: true }).map((p) => p.id)).toEqual(['sol', 'calle', 'sin'])
    expect(repartoCasa({ ...b, casa: null }, { bateria: true, calle: true })).toEqual([])
  })
  it('a medias dice cuánto se leyó y no se compara; lo que nadie leyó no es cero', () => {
    pon('2026-12-24', historia({ cobertura: 0.62 })); const c = de('dia', 2); expect(c.leido).toBe(0.62); expect(compara({ pv: c.b!.sol, esperado: 44, leido: c.leido, van: false })).toEqual({ esperado: null, parte: null })
    expect(compara({ pv: 22, esperado: 44, leido: null, van: false })).toEqual({ esperado: 44, parte: 0.5 }); expect(compara({ pv: 22, esperado: 44, leido: null, van: true }).parte).toBeNull(); expect(compara({ pv: null, esperado: 44, leido: null, van: false }).parte).toBeNull()
    pon('2026-12-23', historia({ puntos: [], cobertura: 0, origenConsumo: null, repartoEnergia: null }, { pv: null, carga: null, importada: null, exportada: null, cargaBateria: null, descargaBateria: null })); expect(de('dia', 3).b).toBeNull(); expect(de('dia', 3).curvas).toBeNull()
  })
  it('con un inversor sin leer, los paneles llevan lo que sumaron los demás', () => {
    pon('2026-12-24', historia({}, { pv: null, van: { pv: { valor: 30, leidos: 1, de: 2 } } })); const b = de('dia', 2).b!; expect(b.sol).toBe(30); expect(b.van).toEqual({ v: 30, leidos: 1, de: 2 })
  })
  it('un mes trae sus días; el de ahora dice que va a medias', () => {
    pon('2026-11-01', historia({ periodo: 'mes', unidad: 'kWh', puntos: [{ ts: '2026-11-01T04:00:00.000Z', pv: 40, carga: 20, red: 0, bateria: 0, soc: null, origen: null, sinLuzMin: 0 }] }), 'mes')
    const m = de('mes', 1); expect(m.dias).toEqual([{ t: '1', pv: 40, casa: 20 }]); expect(m.curvas).toBeNull(); expect(m.hasta).toBeNull(); expect(nombreDe('mes', 1).largo).toBe('Noviembre')
    expect(nombreDe('dia', 2)).toEqual({ largo: 'Jueves 24 de diciembre', medio: 'jue 24', corto: '24' }); expect(nombreDe('dia', 0).medio).toBe('hoy')
  })
})
describe('las cifras de las barras', () => {
  const x = (id: string, m: object) => ({ id, t: id, largo: `Día ${id}`, pv: 44, casa: 25, origen: null, esperado: null, ...m }), dibuja = (d: Parameters<typeof Doble>[0]['d']) => renderToStaticMarkup(createElement(Doble, { d, alto: 300, sel: null, elegir: () => {}, calle: true, bateria: true })), cifras = (h: string) => [...h.matchAll(/cifra-b"[^>]*>([^<]*)</g)].map((q) => q[1])
  it('lo calculado lleva «≈», y lo que sumaron solo algunos inversores no se escribe como el total', () => {
    expect(cifras(dibuja([x('1', { calculada: true }), x('2', { calculada: false }), x('3', { van: { v: 44, leidos: 4, de: 5 } })]))).toEqual(['44', '≈25', '44', '25', '25'])
    expect(dibuja([x('1', { calculada: true }), x('2', {})])).not.toContain('≈—')
  })
})
describe('lo que se pide para dibujar un mes', () => {
  const T0 = '2026-11-26T04:00:00.000Z', serie = (clave: string, valores: (number | null)[]) => ({ clave, valores })
  it('una petición por cada ocho curvas, no una por día, y cada media en la mitad de su rato', async () => {
    contesta = (n, c) => n === 'series' ? { desde: T0, hasta: '2026-11-26T07:30:00.000Z', intervaloMin: 60, ts: [0, 1, 2, 3].map((i) => new Date(Date.parse(T0) + i * 36e5).toISOString()), series: c.claves!.split(',').map((k) => serie(k, [1000, null, 3000, 4000])) } : new Promise(() => {})
    pedidas = []; const f = await fuenteDias.pide({ sistema: ID, ids: ['pv', 'casa', 'bat', 'calle', 'soc'], k0: 30, desde: 0, hasta: MES, ahora: hora.h }); const S = pedidas.filter((p) => p.n === 'series')
    expect(S).toHaveLength(1); expect(S[0]!.consulta.desde).toBe(T0); expect(S[0]!.consulta.claves!.split(',').sort()).toEqual(['bateria.potencia', 'bateria.soc', 'carga.potencia', 'pv.potencia', 'red.potencia'])
    expect(f.pv!.v).toEqual([1, null, 3, 4]); expect(f.pv!.t).toEqual([0.5, 1.5, 2.5, 3.25]); expect(f.soc!.v[0]).toBe(1000)
  })
  it('el detalle se pide aunque del periodo entero no haya línea; si se sabe que no se leyó nada, no', async () => {
    const q = { sistema: ID, ids: ['hz'], k0: 30, desde: 700, hasta: 706, lecturas: true, ahora: hora.h }, vacia = (v: null[]) => ({ hz: { desde: 0, hasta: MES, paso: 1, t: v.map((_, i) => i), v } }), pide = (v: null[]) => { pedidas = []; void fuenteDias.pide({ ...q, base: vacia(v) }).catch(() => {}); return pedidas.filter((p) => p.n === 'detalleSeries').length }
    expect(pide([])).toBe(1); expect(pide([null, null])).toBe(0)
  })
  it('sin luz la frecuencia no baja a cero, y si solo quedan medias del día entero no hay línea', async () => {
    let min = 60; contesta = (n, c) => n === 'series' ? { desde: T0, hasta: '2026-11-26T09:00:00.000Z', intervaloMin: min, ts: [0, 1, 2, 3, 4].map((i) => new Date(Date.parse(T0) + i * 36e5).toISOString()), series: c.claves!.split(',').map((k) => serie(k, [60, 31, 0, 60, 60])) } : new Promise(() => {})
    const q = { sistema: ID, ids: ['hz'], k0: 30, desde: 0, hasta: MES, ahora: hora.h }; expect((await fuenteDias.pide(q)).hz!.v).toEqual([60, null, null, null, 60]); min = 1440; expect((await fuenteDias.pide(q)).hz!.v).toEqual([])
  })
})
