import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Api } from '@electsun/contratos'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Detalle, Dia } from '../src/detalle.ts'
import { arrancar, type Emulador } from '../src/emulador.ts'
import { escribirHistorico, historico } from '../src/historico.ts'
import { Operacion } from '../src/operacion.ts'
import { Planta } from '../src/planta.ts'
import { deFecha } from '../src/tiempo.ts'
import { config, PLANTAS } from './util.ts'

const datos = mkdtempSync(join(tmpdir(), 'emulador-'))
afterAll(() => rmSync(datos, { recursive: true }))
const haceDias = (n: number) => new Date(Date.now() - (n * 24 + 4) * 3_600_000).toISOString().slice(0, 10)
const recientes = PLANTAS.map((p) => ({ ...p, instalada: haceDias(20) }))
const ahora = () => Date.now() / 1000

describe('servidor', () => {
  let e: Emulador
  let url = ''
  beforeAll(async () => { e = await arrancar({ plantas: recientes, datos, puerto: 0 }); url = `http://127.0.0.1:${e.puerto}` }, 20_000)
  afterAll(() => e.parar())
  const lee = async <T>(ruta: string) => (await fetch(url + ruta)).json() as Promise<T>
  const manda = (ruta: string, x: unknown) => fetch(url + ruta, { method: 'POST', body: JSON.stringify(x) })

  it('lista las plantas y da el estado del contrato', async () => {
    expect((await lee<{ nombre: string }[]>('/plantas')).map((p) => p.nombre)).toEqual(PLANTAS.map((p) => p.nombre))
    const s = Api.EstadoEmulador.parse(await lee('/plantas/casa-hibrida'))
    expect(Math.abs(Date.parse(s.horaSimulada) - Date.now())).toBeLessThan(3000)
    expect(s).toMatchObject({ activo: true, velocidad: 1, pausado: false, fallas: [] })
  })

  it('aprieta en gzip lo que pesa, y lo deja igual a quien no lo pide', async () => {
    const pide = async (como: string) => {
      const r = await fetch(`${url}/plantas/casa-hibrida/perfil`, { headers: { 'accept-encoding': como } })
      return { como: r.headers.get('content-encoding'), texto: await r.text() }
    }
    const [con, sin] = [await pide('gzip, deflate'), await pide('identity')]
    expect(con.como).toBe('gzip')
    expect(sin.como).toBeNull()
    expect(con.texto).toBe(sin.texto)
  })

  it('rechaza lo que no entiende, sin tocar la planta', async () => {
    expect((await manda('/plantas/casa-hibrida', { velocidad: 9999 })).status).toBe(400)
    expect((await manda('/plantas/casa-hibrida', { escribir: 1 })).status).toBe(400)
    expect((await manda('/plantas/casa-hibrida', { hora: '2001-01-01T00:00:00Z' })).status).toBe(400)
    expect((await manda('/plantas/otra', {})).status).toBe(404)
    expect((await fetch(`${url}/nada`)).status).toBe(404)
    expect((await lee<{ plantas: object }>('/estado')).plantas).toHaveProperty('casa-deye.escrituras', 0)
  })

  it('corta la luz, salta de hora, se detiene y vuelve a la hora real', async () => {
    const ruta = '/plantas/casa-hibrida'
    const manana = `${haceDias(-1)}T16:00:00Z`
    await manda(ruta, { hora: manana, pausado: true, nubes: 0 })
    const d = await lee<Detalle>(`${ruta}/detalle`)
    expect(d.pausado).toBe(true)
    expect(d.horaReal).toBe(false)
    expect(Math.abs(Date.parse(d.hora) - Date.parse(manana))).toBeLessThan(5000)
    expect(d.sol.elevacion).toBeGreaterThan(30)
    expect(d.strings).toHaveLength(3)
    for (const s of d.strings) {
      expect(s.potencia).toBeGreaterThan(500)
      expect(s.ideal - s.perdidas.reduce((x, p) => x + p.w, 0)).toBeCloseTo(s.potencia, -1)
    }
    expect(d.casa.aparatos.reduce((s, a) => s + a.w, 0)).toBeCloseTo(d.casa.pide, 0)
    expect(Math.abs(d.errorBalance)).toBeLessThan(0.01)
    const dia = await lee<Dia>(`${ruta}/dia`)
    expect(dia.fecha).toBe(haceDias(-1))
    expect(dia.puntos.length).toBeGreaterThan(140)

    const s = Api.EstadoEmulador.parse(await (await manda(ruta, { redPresente: false, fallas: ['string_caido'] })).json())
    expect(s).toMatchObject({ redPresente: false, fallas: ['string_caido'], pausado: true })
    const f = await lee<Detalle>(`${ruta}/detalle`)
    expect(f.inversor.estado).toBe('aislado') // con sol y sin calle, un Luxpower publica 128
    expect(f.red.apagones[0]).toMatchObject({ hasta: null })
    expect(f.strings[2]!.perdidas.some((p) => p.motivo === 'string_caido')).toBe(true)

    const r = Api.EstadoEmulador.parse(await (await manda(ruta, { redPresente: true, fallas: [], hora: null })).json())
    expect(r).toMatchObject({ velocidad: 1, pausado: false, fallas: [] })
    expect(Math.abs(Date.parse(r.horaSimulada) - Date.now())).toBeLessThan(3000)
  })

  it('transmite el detalle cada segundo, y dos veces por segundo con el tiempo acelerado', async () => {
    const pedir = async (cuantos: number) => {
      const corte = new AbortController(), res = await fetch(`${url}/plantas/casa-deye/vivo`, { signal: corte.signal })
      expect(res.headers.get('content-type')).toBe('text/event-stream')
      let texto = ''
      const t0 = performance.now()
      for await (const x of res.body!) { texto += Buffer.from(x).toString(); if ((texto.match(/event: detalle/g) ?? []).length >= cuantos) break }
      const tardo = performance.now() - t0
      expect((JSON.parse(/data: (.*)/.exec(texto)![1]!) as Detalle).nombre).toBe('casa-deye')
      corte.abort()
      return tardo
    }
    expect(await pedir(2)).toBeLessThan(1600)
    await manda('/plantas/casa-deye', { velocidad: 600 })
    expect(await pedir(3)).toBeLessThan(1600)
    await manda('/plantas/casa-deye', { velocidad: 1 })
  })
})

describe('el tiempo de una planta', () => {
  const c = config('casa-deye', { instalada: haceDias(12) })

  it('a 3600x pasa una hora por segundo', () => {
    vi.useFakeTimers({ now: Date.now(), toFake: ['Date'] })
    try {
      const o = new Operacion(c, null)
      const t0 = o.planta.estado.t
      o.ajustar({ velocidad: 3600 })
      for (let i = 0; i < 10; i++) { vi.advanceTimersByTime(500); vi.setSystemTime(Date.now()); o.tic() }
      expect(Math.abs(o.planta.estado.t - t0 - 5 * 3600)).toBeLessThan(120)
    } finally { vi.useRealTimers() }
  })

  it('los totales nunca retroceden, ni al volver atrás', () => {
    const o = new Operacion(c, null)
    let antes = { ...o.planta.estado.total }
    for (const hora of [ahora() + 3 * 86400, ahora() - 5 * 86400, ahora() + 86400, null]) {
      o.ajustar({ hora })
      const { total } = o.planta.estado
      for (const k of ['pv', 'carga', 'importada', 'exportada'] as const) expect(total[k]).toBeGreaterThanOrEqual(antes[k])
      antes = { ...total }
    }
    expect(o.enHoraReal).toBe(true)
    expect(Math.abs(o.planta.estado.t - ahora())).toBeLessThan(3)
  })

  it('al ir atrás repite el mismo día que ya había vivido', () => {
    const o = new Operacion(c, null)
    // A mediodía en Santo Domingo: recién pasada la medianoche el día aún no tiene puntos.
    const t = Math.floor(ahora() / 86400 - 2) * 86400 + 16 * 3600
    o.ajustar({ hora: t, pausado: true })
    const primera = o.puntos.slice()
    o.ajustar({ hora: t + 86400 })
    o.ajustar({ hora: t })
    expect(primera.length).toBeGreaterThan(0)
    expect(o.puntos).toEqual(primera)
  })

  it('devolver la luz termina también un apagón natural', () => {
    const o = new Operacion({ ...c, apagonesPorDia: 4 }, null)
    let t = Math.floor(ahora()) + 60
    while (o.planta.apagonNatural(t) === null || o.planta.apagonNatural(t + 900) === null) t += 300
    o.ajustar({ hora: t + 300, pausado: true })
    expect(o.planta.foto.red.presente).toBe(false)
    o.ajustar({ redPresente: true })
    expect(o.planta.foto.red.presente).toBe(true)
  })

  it('guarda su estado y lo retoma', () => {
    const archivo = join(datos, 'prueba', 'x.json')
    const a = new Operacion(c, archivo)
    a.ajustar({ hora: ahora() + 5 * 86400 })
    a.guardar()
    const b = new Operacion(c, archivo)
    expect(Math.abs(b.planta.estado.t - ahora())).toBeLessThan(3)
    expect(b.planta.estado.total.pv).toBeGreaterThanOrEqual(a.planta.estado.total.pv)
    expect(b.puntos.length).toBeGreaterThan(0)
  })
})

describe('histórico', () => {
  const c = config('casa-hibrida', { instalada: '2026-03-01' })
  const hasta = deFecha('2026-04-10') + 12 * 3600
  const filas = [...historico(c, deFecha('2026-04-01'), hasta)]

  it('trae un punto cada cinco minutos y un cierre por día, siempre como emulado', () => {
    const puntos = filas.filter((f) => f.tipo === 'punto')
    const dias = filas.filter((f) => f.tipo === 'dia')
    expect(puntos).toHaveLength(9 * 288 + 145)
    expect(dias.map((d) => d.fecha)).toEqual(Array.from({ length: 10 }, (_, i) => `2026-04-${String(i + 1).padStart(2, '0')}`))
    expect(dias.map((d) => d.completo)).toEqual([...Array(9).fill(true), false])
    expect(filas.every((f) => f.origen === 'emulado')).toBe(true)
    for (let i = 1; i < puntos.length; i++) expect(Date.parse(puntos[i]!.ts!) - Date.parse(puntos[i - 1]!.ts!)).toBe(300_000)
  })

  it('guarda las dos temperaturas del inversor, la de dentro y la del disipador', () => {
    const puntos = filas.filter((f) => f.tipo === 'punto')
    expect(puntos.every((f) => Number.isFinite(f.valores['inversor.temperatura']) && Number.isFinite(f.valores['inversor.disipador.temperatura']))).toBe(true)
  })

  it('los puntos suman lo que dice el total del día, y los totales cuadran entre sí', () => {
    const dias = filas.filter((f) => f.tipo === 'dia')
    for (const [i, d] of dias.entries()) {
      if (!d.completo) continue
      const suma = filas.filter((f) => f.tipo === 'punto' && new Date(Date.parse(f.ts!) - 4 * 3_600_000 - 1).toISOString().startsWith(d.fecha!)).reduce((s, f) => s + Number(f.valores['pv.potencia']) / 12000, 0)
      expect(Math.abs(suma - Number(d.valores['energia.hoy.pv']))).toBeLessThan(0.05)
      const previo = dias[i - 1]
      if (previo) expect(Number(d.valores['energia.total.pv']) - Number(previo.valores['energia.total.pv'])).toBeCloseTo(Number(d.valores['energia.hoy.pv']), 2)
    }
  })

  it('termina donde el emulador en vivo empieza', () => {
    const p = new Planta(c)
    p.avanzar(hasta, 60)
    expect(filas.at(-1)!.valores['energia.total.pv']).toBeCloseTo(p.estado.total.pv, 3)
  })

  it('se escribe como JSONL', () => {
    const ruta = join(datos, 'h.jsonl')
    const n = escribirHistorico(c, hasta - 86400, hasta, ruta)
    const lineas = readFileSync(ruta, 'utf8').trim().split('\n')
    expect(lineas).toHaveLength(n)
    for (const l of lineas) JSON.parse(l)
  })
})
