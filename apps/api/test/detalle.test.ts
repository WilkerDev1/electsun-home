/** Las curvas de cerca: las lecturas tal cual si caben, por tramos con su pico si no, y los huecos como huecos. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { purgar } from '../src/consultas/historia.ts'
import { curva, pasoPara, type Muestra } from '../src/dominio/curva.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const S = 1000, MIN = 60 * S, HORA = 60 * MIN, DIA = 24 * HORA

describe('una curva', () => {
  const cada = (seg: number, n: number, v: (i: number) => number | null = (i) => i, t0 = 0): Muestra[] => Array.from({ length: n }, (_, i) => ({ t: t0 + i * seg * S, v: v(i) }))
  const hacer = (m: Muestra[], hasta: number, x: Partial<Parameters<typeof curva>[1]> = {}) => curva(m, { desde: 0, hasta, rejilla: 0, tope: 400, ritmoS: 5, contador: false, ...x })

  it('si cabe, da cada lectura con su hora, aunque lleguen a destiempo', () => {
    // Leer cada 5 s nunca son 5 s justos: con una rejilla saldrían cortes que no hubo.
    const m = cada(5, 100).map((x, i) => ({ ...x, t: x.t + ((i * 7) % 3) * 200 }))
    const c = hacer(m, 500 * S)
    expect(c).toMatchObject({ agrupada: false, min: 0, max: 99 })
    expect(c.pasoS).toBeCloseTo(5, 0)
    expect(c.t).toEqual(m.map((x) => x.t / S))
    expect(c.valores).toEqual(m.map((x) => x.v))
    expect(c.minimos).toBeUndefined()
  })

  it('si no cabe, agrupa sin borrar el pico y sin pasar del tope', () => {
    const c = hacer(cada(5, 17_280, (i) => (i === 7000 ? 9000 : 100)), DIA)
    expect(c).toMatchObject({ agrupada: true, pasoS: 300, min: 100, max: 9000 })
    expect(c.t.length).toBeLessThanOrEqual(400)
    const i = c.maximos!.indexOf(9000)
    expect(c.t[i]).toBe(Math.floor(35_000 / 300) * 300)
    expect(c.valores[i]!).toBeLessThan(300)
    expect(c.minimos![i]).toBe(100)
    for (const tope of [20, 37, 400, 2000]) for (const ancho of [HORA, 7 * HORA, DIA]) expect(hacer(cada(5, ancho / 5000), ancho, { tope }).t.length, `${tope} en ${ancho / HORA} h`).toBeLessThanOrEqual(tope)
  })

  it('el paso va con lo ancho que se mira', () => {
    expect([10 * MIN, 30 * MIN, HORA, 3 * HORA, 6 * HORA, DIA, 2 * DIA].map((x) => pasoPara(x, 400))).toEqual([5, 5, 10, 30, 60, 300, 600])
  })

  it('un corte es un nulo; una lectura perdida, no', () => {
    const m = [...cada(5, 20), ...cada(5, 20, (i) => i, 105 * S), ...cada(5, 20, (i) => i, 400 * S)]
    const c = hacer(m, 500 * S)
    expect(c.valores.filter((v) => v === null)).toHaveLength(1)
    const i = c.valores.indexOf(null)
    expect([c.t[i - 1], c.t[i], c.t[i + 1]]).toEqual([200, 205, 400])

    // Agrupada, igual.
    const dia = cada(5, 17_280).filter((x) => x.t < 6 * HORA || x.t >= 8 * HORA)
    const g = hacer(dia, DIA)
    expect(g.valores.filter((v) => v === null)).toHaveLength(1)
    const j = g.valores.indexOf(null)
    expect([g.t[j], g.t[j + 1], g.minimos![j], g.maximos![j]]).toEqual([6 * 3600, 8 * 3600, null, null])
  })

  it('si a mitad se pasó a leer más despacio, eso no son cortes', () => {
    const c = hacer([...cada(10, 60), ...cada(120, 60, (i) => i, 700 * S)], 3 * HORA)
    expect(c.valores).not.toContain(null)
  })

  it('un contador se queda en lo último que marcaba y no lleva mínimo ni máximo', () => {
    const c = hacer(cada(5, 17_280), DIA, { contador: true })
    expect(c.valores[0]).toBe(59)
    expect(c.minimos).toBeUndefined()
  })

  it('sin datos no inventa nada', () => {
    const nada = { pasoS: null, agrupada: false, t: [], valores: [], min: null, max: null }
    expect(hacer([], DIA)).toEqual(nada)
    expect(hacer(cada(5, 9, () => null), DIA)).toEqual(nada)
  })

  it('al mover la ventana, los tramos caen en el mismo sitio', () => {
    const m = cada(5, 17_280, (i) => (i * 37) % 501)
    const de = (desde: number) => { const c = curva(m.filter((x) => x.t >= Math.floor(desde / (10 * MIN)) * 10 * MIN && x.t < desde + 20 * HORA), { desde, hasta: desde + 20 * HORA, rejilla: 0, tope: 200, ritmoS: 5, contador: false }); return new Map(c.t.map((s, i) => [s + desde / S, c.valores[i]])) }
    const a = de(HORA), b = de(HORA + 7 * MIN)
    // Quitando los de las orillas, que el borde corta.
    const comunes = [...b].slice(0, -2).filter(([s]) => a.has(s))
    expect(comunes.length).toBeGreaterThan(100)
    for (const [s, v] of comunes) expect(v, `${s}`).toBe(a.get(s))
  })
})

describe('/series/detalle', () => {
  let e: Entorno, cliente: string, admin: string
  const casa = idDemo('casa-hibrida')
  const pide = (q: string, token = cliente) => e.ok<Api.DetalleSeries>('GET', `/sistemas/${casa}/series/detalle?${q}`, { token })
  const estado = async (q: string) => (await e.pedir('GET', `/sistemas/${casa}/series/detalle?${q}`, { token: cliente })).estado
  let ahora: number
  const hace = (ms: number) => new Date(ahora - ms).toISOString()

  beforeAll(async () => {
    e = await crearEntorno()
    ;[cliente, admin] = [await e.entrar('cliente'), await e.entrar('administrador')]
    ahora = e.reloj.t
    await e.ctx.bd.delete(t.crudo)
    await e.ctx.bd.delete(t.cubos).where(eq(t.cubos.sistemaId, casa))
    await e.ctx.bd.update(t.ultimos).set({ origen: 'real' }).where(eq(t.ultimos.sistemaId, casa))
    // Doce horas cada 5 s, con un pico de una lectura, un apagón de diez minutos y la batería leída una vez por minuto.
    const filas = Array.from({ length: 12 * 720 }, (_, i) => ({
      sistemaId: casa, ts: new Date(ahora - 12 * HORA + i * 5 * S), origen: 'real' as const, fallidas: [],
      valores: {
        'pv.potencia': i === 4000 ? 7777 : 1000 + (i % 10), 'red.tension': i >= 7200 && i < 7320 ? 0 : 120, 'energia.hoy.pv': Math.round(i / 72) / 10, 'inversor.bus.tension': 380,
        ...(i % 12 === 0 ? { 'bateria.temperatura': 30 } : {}),
      } as Record<string, number>,
    }))
    for (let i = 0; i < filas.length; i += 2000) await e.ctx.bd.insert(t.crudo).values(filas.slice(i, i + 2000))
    // Y de cinco en cinco minutos, diez días.
    await e.ctx.bd.insert(t.cubos).values(Array.from({ length: 10 * 288 }, (_, i) => ({
      sistemaId: casa, ts: new Date(ahora - 10 * DIA + i * 5 * MIN), origen: 'real' as const, pv: 1000, tension: 120, medidas: { 'bateria.temperatura': 29 },
    })))
  }, 120_000)
  afterAll(() => e.cerrar())

  it('muy de cerca, cada lectura; más lejos, por tramos con el pico dentro', async () => {
    const cerca = await pide(`claves=pv.potencia&desde=${hace(20 * MIN)}`)
    expect(cerca).toMatchObject({ fuente: 'lecturas', origen: 'real', hasta: new Date(ahora).toISOString() })
    expect(cerca.series[0]).toMatchObject({ agrupada: false, pasoS: 5, motivo: null, etiqueta: 'Producción solar', unidad: 'W' })
    expect(cerca.series[0]!.t).toEqual(Array.from({ length: 240 }, (_, i) => i * 5))

    const lejos = (await pide(`claves=pv.potencia&desde=${hace(12 * HORA)}`)).series[0]!
    expect(lejos).toMatchObject({ agrupada: true, pasoS: 120, max: 7777 })
    expect(lejos.t.length).toBeLessThanOrEqual(400)
    expect(Math.max(...lejos.maximos!.map((x) => x ?? 0))).toBe(7777)
    expect(Math.max(...lejos.valores.map((x) => x ?? 0))).toBeLessThan(2000)
    expect((await pide(`claves=pv.potencia&desde=${hace(12 * HORA)}&puntos=50`)).series[0]!.t.length).toBeLessThanOrEqual(50)
  })

  it('lo que se lee más despacio no sale roto', async () => {
    const x = await pide(`claves=pv.potencia,bateria.temperatura&desde=${hace(20 * MIN)}`)
    expect(x.series.map((s) => [s.pasoS, s.t.length, s.valores.includes(null)])).toEqual([[5, 240, false], [60, 20, false]])
  })

  it('el apagón es un hueco en la tensión, no un cero', async () => {
    const [tension] = (await pide(`claves=red.tension&desde=${hace(2.1 * HORA)}&hasta=${hace(1.7 * HORA)}`)).series
    expect(tension!.min).toBe(120)
    expect(tension!.valores.filter((v) => v === null)).toHaveLength(1)
    const i = tension!.valores.indexOf(null)
    expect(tension!.t[i + 1]! - tension!.t[i - 1]!).toBeGreaterThanOrEqual(600)
  })

  it('dice hasta dónde se puede acercar, y antes de eso da las medias', async () => {
    const x = await pide(`claves=pv.potencia,bateria.temperatura&desde=${hace(6 * DIA)}&hasta=${hace(5 * DIA)}`)
    expect(x.fuente).toBe('tramos')
    expect(x.guardado).toEqual({ lecturas: { dias: 3, desde: hace(12 * HORA) }, tramos: { dias: 400, desde: hace(10 * DIA) } })
    expect(x.series.map((s) => [s.pasoS, s.t.length, s.agrupada])).toEqual([[300, 288, false], [300, 288, false]])
    // A caballo entre las dos, las medias en todo.
    expect((await pide(`claves=pv.potencia&desde=${hace(20 * HORA)}`)).fuente).toBe('tramos')
    expect((await pide(`claves=pv.potencia&desde=${hace(12 * HORA)}`)).fuente).toBe('lecturas')

    // Pasados los tres días de la primera hora, esa hora ya no se ofrece de cerca; la siguiente, sí.
    e.reloj.t = ahora + 3 * DIA - 11 * HORA
    await purgar(e.ctx)
    const [ida, queda] = [await pide(`claves=pv.potencia&desde=${hace(12 * HORA)}&hasta=${hace(11 * HORA)}`), await pide(`claves=pv.potencia&desde=${hace(11 * HORA)}&hasta=${hace(10 * HORA)}`)]
    e.reloj.t = ahora
    expect([ida.fuente, queda.fuente]).toEqual(['tramos', 'lecturas'])
    expect(queda.guardado.lecturas.desde).toBe(hace(11 * HORA))
  })

  it('cada cuenta ve lo suyo y lo imposible se rechaza', async () => {
    const q = `claves=inversor.bus.tension,algo.raro&desde=${hace(HORA)}`
    expect((await pide(q)).series.map((s) => [s.motivo, s.t.length])).toEqual([['sin_permiso', 0], ['sin_medida', 0]])
    expect((await pide(q, admin)).series[0]).toMatchObject({ motivo: null, min: 380, max: 380 })
    for (const mal of ['claves=pv.potencia', `desde=${hace(HORA)}`, `claves=pv.potencia&desde=${hace(3 * DIA)}`, `claves=pv.potencia&desde=${hace(HORA)}&hasta=${hace(2 * HORA)}`,
      `claves=pv.potencia&desde=${hace(-HORA)}`, `claves=pv.potencia&desde=${hace(HORA)}&puntos=9999`, `claves=a,b,c,d,e,f,g,h,i&desde=${hace(HORA)}`]) expect(await estado(mal), mal).toBe(400)
  })
})
