/** El sol que hubo de verdad: cómo se trae, cómo se reparte entre los puntos y a quién se le aplica. Aquí nada sale a internet. */
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { eq } from 'drizzle-orm'
import * as t from '../src/bd/esquema.ts'
import { leerSol, traerSol } from '../src/clima/nasa.ts'
import { leerConfig } from '../src/config.ts'
import { rehacerSaludes } from '../src/consultas/salud.ts'
import { irradianciaMedia, LATITUDES, LONGITUDES } from '../src/dominio/irradiancia.ts'
import { esperadoDia, type SolReal } from '../src/dominio/produccion.ts'
import { rangoDias } from '../src/dominio/tiempo.ts'
import { crearServidor } from '../src/servidor.ts'
import { consultas, crearEntorno, local, type Entorno } from './ayuda.ts'

const SD = { latitud: 18.47, longitud: -69.93 }
const HOY = '2026-12-26'

describe('el sol de un sitio', () => {
  const dic = (latitud: number, longitud: number) => irradianciaMedia(12, latitud, longitud)
  it('en un punto de la rejilla, el suyo; entre dos, el medio; en el centro, el de los cuatro', () => {
    const [a, b, c, d] = [dic(18.5, -70.5), dic(18.5, -69.5), dic(19.5, -70.5), dic(19.5, -69.5)]
    expect(a).toBeCloseTo(4.38, 2)
    expect(dic(18.5, -70)).toBeCloseTo((a + b) / 2, 10)
    expect(dic(19, -70.5)).toBeCloseTo((a + c) / 2, 10)
    expect(dic(19, -70)).toBeCloseTo((a + b + c + d) / 4, 10)
  })
  it('fuera de la rejilla vale el borde, y cruzar una raya no salta', () => {
    expect(dic(25, -60)).toBe(dic(19.5, -68.5))
    expect(dic(10, -80)).toBe(dic(17.5, -72.5))
    expect(dic(18.58, -68.4)).toBeCloseTo(dic(18.58, -68.5), 10)
    for (const [x, y] of [[18.4999, 18.5001], [17.4999, 17.5001]]) expect(Math.abs(dic(x!, -70) - dic(y!, -70))).toBeLessThan(0.001)
    expect(Math.abs(dic(18.2, -70.4999) - dic(18.2, -70.5001))).toBeLessThan(0.001)
  })
  it('en Santo Domingo no se mueve más de un 3 % de lo que había', () => {
    const antes = [4.62, 5.43, 6.0, 6.22, 6.02, 5.97, 6.06, 5.82, 5.63, 5.05, 4.62, 4.4]
    for (const [i, v] of antes.entries()) expect(Math.abs(irradianciaMedia(i + 1, 18.47, -69.93) / v - 1), `mes ${i + 1}`).toBeLessThan(0.03)
  })
})

const puntos = () => LATITUDES.flatMap((latitud) => LONGITUDES.map((longitud) => ({ latitud, longitud })))
const respuesta = (dias: Record<string, number | string>, cuales = puntos()) => ({
  type: 'FeatureCollection',
  features: cuales.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.longitud, p.latitud, 0] }, properties: { parameter: { ALLSKY_SFC_SW_DWN: dias } } })),
})

describe('lo que contesta NASA', () => {
  const leer = (cuerpo: unknown) => leerSol(cuerpo, '2026-12-01', '2026-12-20')
  it('guarda los días buenos de cada punto', () => {
    const filas = leer(respuesta({ 20261201: 5.1, 20261202: 4.2 }))
    expect(filas).toHaveLength(30)
    expect(filas[0]).toEqual({ dia: '2026-12-01', latitud: 17.5, longitud: -72.5, kwh: 5.1 })
  })
  it('lo que no se sabe (-999), lo imposible y lo que no se pidió no se guarda', () => {
    const filas = leer(respuesta({ 20261201: -999, 20261202: 11, 20261203: -1, 20261204: 0, 20261205: '5', 20261130: 5, 20261221: 5, ANN: 5, 20261206: 10 }, [puntos()[0]!]))
    expect(filas.map((f) => f.dia)).toEqual(['2026-12-06'])
  })
  it('basura no es una respuesta', () => {
    for (const x of [null, 'hola', {}, { features: 'no' }, { features: [] }, { features: [{}] }, respuesta({ 20261201: 5 }, [{ latitud: 51.5, longitud: 0 }])]) {
      expect(() => leer(x), JSON.stringify(x)).toThrow()
    }
  })
})

/** Una NASA de mentira en esta máquina. `modo` cambia cómo contesta. */
async function nasaFalsa() {
  const pedidos: { url: URL; cabeceras: IncomingHttpHeaders }[] = []
  const estado = { modo: 'bien' as 'bien' | 'cortada' | 'basura' | 'caida' | 'colgada' | 'medias', valor: (_dia: string): number => 5 }
  const s = createServer((req, res) => {
    const url = new URL(req.url!, 'http://x')
    pedidos.push({ url, cabeceras: req.headers })
    if (estado.modo === 'colgada') return
    if (estado.modo === 'caida') return void res.writeHead(503).end('no')
    const iso = (x: string) => `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`
    const dias = Object.fromEntries(rangoDias(iso(url.searchParams.get('start')!), iso(url.searchParams.get('end')!)).map((d) => [d.replaceAll('-', ''), estado.valor(d)]))
    const cuerpo = estado.modo === 'basura' ? '<html>mantenimiento</html>' : JSON.stringify(respuesta(dias, estado.modo === 'medias' ? puntos().slice(0, 4) : puntos()))
    res.writeHead(200, { 'content-type': 'application/json' }).end(estado.modo === 'cortada' ? cuerpo.slice(0, cuerpo.length / 2) : cuerpo)
  })
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
  return {
    pedidos, estado, url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/power`,
    cerrar: () => new Promise<void>((ok) => { s.closeAllConnections(); s.close(() => ok()) }),
  }
}

describe('el traído', () => {
  let e: Entorno, nasa: Awaited<ReturnType<typeof nasaFalsa>>
  const con = (mas: Partial<Entorno['config']> = {}) => ({ ...e.ctx, config: { ...e.ctx.config, solTraer: true, solUrl: nasa.url, solEsperaMs: 500, ...mas } })
  const guardado = () => e.ctx.bd.select().from(t.solDias)
  const del = async (dia: string) => (await guardado()).filter((f) => f.dia === dia)
  beforeAll(async () => {
    e = await crearEntorno({ sembrar: false, ahora: local(HOY, '12:00').toISOString() })
    nasa = await nasaFalsa()
  })
  afterAll(async () => { await nasa.cerrar(); await e.cerrar() })
  beforeEach(async () => {
    await e.ctx.bd.delete(t.solDias)
    nasa.pedidos.length = 0
    Object.assign(nasa.estado, { modo: 'bien', valor: () => 5 })
  })

  it('con la tabla vacía pide 400 días en dos veces, con la caja fija y sin decir quién es', async () => {
    expect(await traerSol(con())).toBe(400 * 15)
    expect(nasa.pedidos.map((p) => [p.url.searchParams.get('start'), p.url.searchParams.get('end')])).toEqual([['20251122', '20261122'], ['20261123', '20261226']])
    for (const p of nasa.pedidos) {
      expect(Object.fromEntries(p.url.searchParams)).toMatchObject({ parameters: 'ALLSKY_SFC_SW_DWN', community: 'RE', 'latitude-min': '17', 'latitude-max': '20', 'longitude-min': '-72.5', 'longitude-max': '-68', format: 'JSON' })
      expect([...p.url.searchParams.keys()]).toHaveLength(9)
      expect(p.cabeceras['user-agent']).toBe('node')
      expect(p.cabeceras).not.toHaveProperty('authorization')
      expect(p.cabeceras).not.toHaveProperty('referer')
    }
  })
  it('después, solo los últimos 45: lo corregido se pisa y lo que ahora no se sabe se queda como estaba', async () => {
    await traerSol(con())
    nasa.pedidos.length = 0
    nasa.estado.valor = (d) => (d === '2026-12-20' ? -999 : 3)
    expect(await traerSol(con())).toBe(45 * 15)
    expect(nasa.pedidos.map((p) => p.url.searchParams.get('start'))).toEqual(['20261111'])
    expect((await del('2026-12-19'))[0]!.kwh).toBe(3)
    expect((await del('2026-12-20'))[0]!.kwh).toBe(5)
    expect((await del('2026-11-10'))[0]!.kwh).toBe(5)
  })
  it('si estuvo apagado más de 45 días, pide desde donde se quedó', async () => {
    await e.ctx.bd.insert(t.solDias).values({ dia: '2026-08-01', latitud: 17.5, longitud: -72.5, kwh: 5 })
    await traerSol(con())
    expect(nasa.pedidos.map((p) => p.url.searchParams.get('start'))).toEqual(['20260801'])
  })
  it('a medias: se guardan los puntos que vengan, y donde falte uno de los que pesan no se sabe', async () => {
    nasa.estado.modo = 'medias'
    await traerSol(con())
    expect(await del('2026-12-01')).toHaveLength(4)
  })
  it.each(['cortada', 'basura', 'caida', 'colgada'] as const)('%s: falla sin guardar nada y sin tocar lo que había', async (modo) => {
    await e.ctx.bd.insert(t.solDias).values({ dia: '2026-12-01', latitud: 17.5, longitud: -72.5, kwh: 4 })
    nasa.estado.modo = modo
    await expect(traerSol(con())).rejects.toThrow()
    expect(await guardado()).toEqual([{ dia: '2026-12-01', latitud: 17.5, longitud: -72.5, kwh: 4 }])
  })
  it('apagado no pide nada, y las pruebas vienen apagadas', async () => {
    expect(e.config.solTraer).toBe(false)
    expect(leerConfig({ SOL_REAL: '0' }).solTraer).toBe(false)
    expect(leerConfig({}).solTraer).toBe(true)
    expect(await traerSol(con({ solTraer: false }))).toBe(0)
    expect(nasa.pedidos).toEqual([])
  })

  const arrancar = async (url: string) => {
    const carpeta = mkdtempSync(join(tmpdir(), 'electsun-sol-'))
    const s = await crearServidor({ ...leerConfig({ DATOS_DIR: carpeta, MQTT_PUERTO: '0', SOL_URL: url, SOL_ESPERA_MS: '60000', EMULADOR_URL: 'http://127.0.0.1:9' }), databaseUrl: undefined }, { bdEnMemoria: true })
    return { ...s, async fin() { await s.cerrar(); await rm(carpeta, { recursive: true, force: true }) } }
  }
  it('el servidor lo pide al arrancar, sin esperarlo, y se cierra aunque siga colgado', async () => {
    nasa.estado.modo = 'colgada'
    const s = await arrancar(nasa.url)
    await expect.poll(() => nasa.pedidos.length).toBe(1)
    const antes = Date.now()
    await s.fin()
    expect(Date.now() - antes).toBeLessThan(10_000)
  })
  it('y si contesta, queda guardado', async () => {
    const s = await arrancar(nasa.url)
    await expect.poll(async () => (await s.ctx.bd.select().from(t.solDias)).length, { timeout: 15_000 }).toBe(400 * 15)
    await s.fin()
  })
})

describe('a quién se le aplica', () => {
  let e: Entorno, admin: string
  const INVERSOR = 'eq-inv-luxpower-sna-us-6k', BATERIA = 'eq-bat-hinaess-16k', P595 = 'eq-mod-cs-595'
  const PANELES = { grupos: [{ kwp: 3.57, azimut: 180, inclinacion: 10 }, { kwp: 3.57, azimut: 180, inclinacion: 10 }], zona: SD }
  const suma = (dias: string[], de: (dia: string) => number) => dias.reduce((a, d) => a + de(d), 0)
  /** Lo que de verdad dio cada día, haya llegado ya su sol o no. */
  const dio = (factor: number, parte: number) => (dia: string) => esperadoDia(dia, PANELES, () => media(dia) * factor) * parte
  const contra = (sol: SolReal | null) => (dia: string) => esperadoDia(dia, PANELES, sol)
  /** Los últimos 30 días; el sol llega con cinco de atraso. */
  const DIAS = rangoDias('2026-11-26', '2026-12-25'), CON_SOL = DIAS.slice(0, 25)
  const media = (dia: string) => irradianciaMedia(Number(dia.slice(5, 7)), SD.latitud, SD.longitud)
  const solDe = (factor: number): SolReal => (_a, _o, dia) => (CON_SOL.includes(dia) ? media(dia) * factor : null)

  const ponerSol = async (factor: number) => {
    await e.ctx.bd.delete(t.solDias)
    await e.ctx.bd.insert(t.solDias).values(CON_SOL.flatMap((dia) => puntos().map((p) => ({ dia, ...p, kwh: irradianciaMedia(Number(dia.slice(5, 7)), p.latitud, p.longitud) * factor }))))
  }
  /** Un sistema que cada día dio `parte` de lo que tocaba con el tiempo que hizo, haya llegado ya su sol o no. */
  async function sistema(nombre: string, origen: 'real' | 'emulado', factor: number, parte: number) {
    const strings = [1, 2].map((m) => ({ mppt: m, nombre: `String ${m}`, panelCatalogoId: P595, enSerie: 6, azimut: 180, inclinacion: 10 }))
    const id = (await e.ok('POST', '/sistemas', { token: admin, cuerpo: {
      cliente: { nombre: `Cliente ${nombre}`, correo: null, telefono: null }, nombre, tipo: 'hibrido', sector: 'Sector de prueba', ...SD,
      equipos: [{ catalogoId: INVERSOR, cantidad: 1 }, { catalogoId: BATERIA, cantidad: 1 }], strings,
    } })).sistema.id as string
    await e.ctx.bd.update(t.sistemas).set({ instalado: '2026-01-10' }).where(eq(t.sistemas.id, id))
    await e.ctx.bd.insert(t.ultimos).values({ sistemaId: id, ts: new Date(e.reloj.t), origen, ritmo: 5, fallidas: [], valores: {} })
    await e.ctx.bd.insert(t.diarios).values(DIAS.map((dia) => ({ sistemaId: id, dia, origen, cobertura: 1, pv: dio(factor, parte)(dia) })))
    return id
  }
  const salud = async (id: string) => (await e.ok<Api.Salud>('GET', `/sistemas/${id}/salud`, { token: admin })).componentes.find((c) => c.clave === 'produccion')!
  const todo = async (id: string) => ({
    salud: await salud(id),
    flota: (await e.ok<Api.Flota>('GET', '/flota', { token: admin })).sistemas.find((s) => s.id === id)!.rendimiento,
    tabla: (await e.ok<Api.RendimientoFlota>('GET', '/flota/rendimiento?dias=15', { token: admin })).sistemas.find((s) => s.sistemaId === id)!,
    mes: await e.ok<Api.Rendimiento>('GET', `/sistemas/${id}/rendimiento?periodo=mes`, { token: admin }),
    anio: await e.ok<Api.Rendimiento>('GET', `/sistemas/${id}/rendimiento?periodo=anio&corridos=true`, { token: admin }),
    hoy: (await e.ok<Api.FichaSistema>('GET', `/sistemas/${id}/ficha`, { token: admin })).hoy.esperadoKwh.valor,
    casos: (await e.ok<Api.FichaSistema>('GET', `/sistemas/${id}/ficha`, { token: admin })).casos.map((c) => c.clave),
  })

  beforeAll(async () => {
    e = await crearEntorno({ ahora: local(HOY, '12:00').toISOString() })
    admin = await e.entrar('administrador')
  })
  afterAll(() => e.cerrar())
  beforeEach(() => e.ctx.bd.delete(t.solDias))

  it('un mes lluvioso con los paneles sanos da 100, y antes parecía una falla', async () => {
    const id = await sistema('Lluvioso', 'real', 0.65, 1)
    const pct = (dias: string[], sol: SolReal | null) => suma(dias, dio(0.65, 1)) / suma(dias, contra(sol))
    const semana = DIAS.slice(-7)
    const sin = await todo(id)
    expect(sin.salud.puntaje).toBeLessThan(50)
    expect(sin.salud.explicacion).toBe(`Produce el ${Math.round(pct(DIAS, null) * 100)} % de lo esperado.`)
    expect(sin.casos).toContain('produccion_baja')

    await ponerSol(0.65)
    const con = await todo(id)
    // Los cinco días que aún no tienen sol se miden con el promedio: por eso no es un 100 % clavado.
    expect(con.salud.puntaje).toBe(100)
    expect(con.salud.explicacion).toBe(`Produce el ${Math.round(pct(DIAS, solDe(0.65)) * 100)} % de lo que daba el sol de estos días.`)
    expect(con.casos).not.toContain('produccion_baja')
    // De la última semana solo dos días tienen ya sol.
    expect(sin.flota.valor).toBeCloseTo(pct(semana, null), 2)
    expect(con.flota.valor).toBeCloseTo(pct(semana, solDe(0.65)), 2)
    expect(con.flota.valor).toBeGreaterThan(sin.flota.valor! + 0.05)
    const i = con.tabla.rinde.length - 8
    expect(con.tabla.rinde[i]).toBeCloseTo(1, 2)
    expect(sin.tabla.rinde[i]).toBeLessThan(0.7)
    // El último aún no tiene sol: con el promedio, como antes.
    expect(con.tabla.esperadoKwh.at(-1)).toBe(sin.tabla.esperadoKwh.at(-1))
    expect(con.mes.frenteALoEsperado.valor).toBeGreaterThan(sin.mes.frenteALoEsperado.valor! + 0.2)
    const punto = (r: Api.Rendimiento, f: string) => r.puntos.find((p) => p.fecha === f)!.esperadoKwh!
    expect(punto(con.mes, '2026-12-10')).toBeCloseTo(esperadoDia('2026-12-10', PANELES, solDe(0.65)), 1)
    // Hoy y lo que viene, igual que antes.
    for (const f of [HOY, '2026-12-31']) expect(punto(con.mes, f)).toBe(punto(sin.mes, f))
    expect(con.hoy).toBe(sin.hoy)

    // Del mes de ahora en el año: los días pasados con su sol y lo que va de hoy.
    const diciembre = con.anio.puntos.at(-1)!, pasados = rangoDias('2026-12-01', '2026-12-25')
    expect(diciembre.fecha).toBe('2026-12-01')
    expect(diciembre.esperadoAlDiaKwh).toBeCloseTo(pasados.reduce((a, d) => a + esperadoDia(d, PANELES, solDe(0.65)), 0) + esperadoDia(HOY, PANELES) / 2, 1)
    expect(diciembre.esperadoAlDiaKwh).toBeLessThan(sin.anio.puntos.at(-1)!.esperadoAlDiaKwh!)
    // Noviembre está cerrado, pero empezó a leerse el 26: cuenta de ahí en adelante, con el sol de esos días y no con un trozo del mes.
    const noviembre = con.anio.puntos.at(-2)!
    expect(noviembre.esperadoAlDiaKwh).toBeCloseTo(suma(rangoDias('2026-11-26', '2026-11-30'), contra(solDe(0.65))), 1)
    expect(noviembre.esperadoAlDiaKwh).toBeLessThan((noviembre.esperadoKwh! * 5) / 30 - 1)
    expect(con.anio.puntos.filter((p) => p.esperadoAlDiaKwh !== undefined)).toHaveLength(2)
    expect(con.mes.puntos.some((p) => p.esperadoAlDiaKwh !== undefined)).toBe(false)
  })

  it('un mes soleado ya no tapa unos paneles flojos', async () => {
    const id = await sistema('Flojo', 'real', 1.3, 0.72)
    const sin = await todo(id)
    expect(sin.salud.puntaje).toBe(100)
    expect(sin.casos).not.toContain('produccion_baja')
    await ponerSol(1.3)
    const con = await todo(id)
    expect(con.salud.puntaje).toBeLessThan(75)
    expect(con.casos).toContain('produccion_baja')
  })

  it('con menos de 20 días de sol se sigue diciendo «lo esperado»', async () => {
    const id = await sistema('Poco sol', 'real', 1, 1)
    await ponerSol(1)
    await e.ctx.bd.delete(t.solDias).where(eq(t.solDias.dia, CON_SOL[0]!))
    expect((await salud(id)).explicacion).toMatch(/de lo que daba el sol/)
    for (const dia of CON_SOL.slice(1, 6)) await e.ctx.bd.delete(t.solDias).where(eq(t.solDias.dia, dia))
    expect((await salud(id)).explicacion).toMatch(/de lo esperado\.$/)
  })

  it('a lo emulado, que tiene su propio cielo, no le cambia nada', async () => {
    const id = await sistema('Emulado', 'emulado', 1, 1)
    const sin = await todo(id)
    await ponerSol(0.4)
    expect(await todo(id)).toEqual(sin)
  })

  it('la salud de hoy se rehace sola cuando llega el sol, y la de otros días no se reescribe', async () => {
    const id = await sistema('Ronda', 'real', 0.6, 1)
    await e.ctx.bd.insert(t.saludes).values({ sistemaId: id, dia: '2026-12-20', puntaje: 41 })
    const notas = async () => Object.fromEntries((await e.ctx.bd.select().from(t.saludes).where(eq(t.saludes.sistemaId, id))).map((f) => [f.dia, f.puntaje]))
    await rehacerSaludes(e.ctx, true)
    const antes = (await notas())[HOY]!
    await ponerSol(0.6)
    await rehacerSaludes(e.ctx, true)
    const despues = await notas()
    expect(despues[HOY]).toBeGreaterThan(antes)
    expect(despues['2026-12-20']).toBe(41)
  })

  it('el sol se lee una vez por petición, sean cuantos sean', async () => {
    const pedir = [() => e.ok('GET', '/flota', { token: admin }), () => e.ok('GET', '/flota/rendimiento?dias=15', { token: admin })]
    const reales = (await e.ctx.bd.select({ id: t.ultimos.sistemaId }).from(t.ultimos).where(eq(t.ultimos.origen, 'real'))).map((x) => x.id)
    expect(reales.length).toBeGreaterThan(2)
    for (const p of pedir) await p()
    const con = [] as number[], uno = [] as number[], sin = [] as number[]
    for (const p of pedir) con.push(await consultas(e, p))
    for (const id of reales.slice(1)) await e.ctx.bd.update(t.ultimos).set({ origen: 'emulado' }).where(eq(t.ultimos.sistemaId, id))
    for (const p of pedir) await p()
    for (const p of pedir) uno.push(await consultas(e, p))
    await e.ctx.bd.update(t.ultimos).set({ origen: 'emulado' }).where(eq(t.ultimos.sistemaId, reales[0]!))
    for (const p of pedir) await p()
    for (const p of pedir) sin.push(await consultas(e, p))
    expect(con).toEqual(uno)
    expect(uno).toEqual(sin.map((n) => n + 1))
  })
})
