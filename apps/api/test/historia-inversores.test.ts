/** El día de cada inversor y de cada una de sus entradas, con los mismos tramos y huecos que el del sistema. */
import { randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idSitio, SITIOS } from '../src/datos/flota-demo.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, local, type Entorno } from './ayuda.ts'

const INV = 'eq-inv-huawei-sun2000-20ktl-m3', MIN = 60_000, ENTRADAS = [1, 2]
const norte = idSitio(SITIOS.find((s) => s.clave === 'norte')!)
let e: Entorno, admin: string, tecnico: string, cliente: string, panel: string
beforeAll(async () => {
  e = await crearEntorno({ flota: { detalle: 8, historia: 3 } })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 300_000)
afterAll(() => e.cerrar())

const pide = (s: string, q = '', token = admin) => e.ok<Api.HistoriaInversores>('GET', `/sistemas/${s}/historia/inversores${q}`, { token })
const delSistema = (s: string, fecha: string) => e.ok<Api.Historia>('GET', `/sistemas/${s}/historia?periodo=dia&fecha=${fecha}`, { token: admin })

/** Una nave de dos inversores, con dos entradas cada uno. */
async function nave() {
  const I = [randomUUID(), randomUUID()]
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: 'Cliente de prueba', correo: null, telefono: null }, nombre: 'Nave', tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id) => ({ id, catalogoId: INV, cantidad: 1 })), { catalogoId: panel, cantidad: 40 }],
    strings: I.flatMap((inversorId, i) => ENTRADAS.map((mppt) => ({ nombre: `S${i + 1}.${mppt}`, mppt, panelCatalogoId: panel, enSerie: 10, inversorId }))),
  } })
  return { id: r.sistema.id, I }
}
/** `A`: amperios de cada entrada; la que falta no se lee. */
const manda = (s: { id: string; I: string[] }, i: number, A: (number | undefined)[], mas: Record<string, number> = {}) => {
  const w = A.reduce<number>((x, a) => x + (a ?? 0) * 400, 0)
  return guardarLectura(e.ctx, s.id, new Date(e.reloj.t), 'emulado', {
    'pv.potencia': w, 'inversor.potencia': w - 100, 'red.potencia': -500,
    ...Object.fromEntries(A.flatMap((a, k) => (a === undefined ? [] : [[`pv.${k + 1}.tension`, 400], [`pv.${k + 1}.corriente`, a]]))), ...mas,
  }, [], { inversorId: s.I[i]! })
}

describe('una nave de dos inversores', () => {
  let s: Awaited<ReturnType<typeof nave>>
  const fecha = '2026-12-28'
  beforeAll(async () => {
    s = await nave()
    e.reloj.t = local(fecha, '09:00').getTime()
    // 9:00 los dos; 9:05 el segundo calla; 9:10 el primero no lee su segunda entrada; 9:15 marca cero.
    await manda(s, 0, [5, 4]); await manda(s, 1, [3, 2])
    e.reloj.t += 5 * MIN; await manda(s, 0, [6, 4])
    e.reloj.t += 5 * MIN; await manda(s, 0, [6, undefined]); await manda(s, 1, [3, 2])
    e.reloj.t += 5 * MIN; await manda(s, 0, [6, 0]); await manda(s, 1, [3, 2])
    e.reloj.t += 5 * MIN
  })
  const en = <T>(h: { ts: string[] }, curva: T[], hora: string) => curva[h.ts.indexOf(local(fecha, hora).toISOString())]

  it('tiene los instantes de la historia del sistema, y lo de cada uno en el suyo', async () => {
    const h = await pide(s.id, `?fecha=${fecha}&strings=true`), suya = await delSistema(s.id, fecha)
    expect(h.ts).toEqual(suya.puntos.map((p) => p.ts))
    expect(h).toMatchObject({ fecha, origen: 'emulado' })
    expect(h.inversores.map((i) => [i.id, i.nombre])).toEqual([[s.I[0], 'Inversor 1'], [s.I[1], 'Inversor 2']])
    const [a, b] = h.inversores
    expect([en(h, a!.pv, '09:00'), en(h, b!.pv, '09:00'), en(h, a!.salida!, '09:00')]).toEqual([3600, 2000, 3500])
    expect(a!.strings!.map((x) => [x.mppt, x.nombre, x.stringIds.length])).toEqual([[1, 'S1.1', 1], [2, 'S1.2', 1]])
    const [uno, dos] = a!.strings!
    expect([en(h, uno!.tensionV, '09:00'), en(h, uno!.corrienteA, '09:00'), en(h, uno!.potenciaW, '09:00')]).toEqual([400, 5, 2000])
    expect(en(h, b!.strings![1]!.potenciaW, '09:00')).toBe(800)
    // Lo de la planta es la suma de los dos.
    expect(suya.puntos.find((p) => p.ts === local(fecha, '09:00').toISOString())!.pv).toBe(5600)
  })

  it('lo que no se leyó es un hueco, y un cero leído es un cero', async () => {
    const h = await pide(s.id, `?fecha=${fecha}&strings=true`), [a, b] = h.inversores
    expect([en(h, a!.pv, '09:05'), en(h, b!.pv, '09:05'), en(h, b!.strings![0]!.potenciaW, '09:05'), en(h, b!.salida!, '09:05')]).toEqual([2 * 1200 + 1600, null, null, null])
    const segunda = a!.strings![1]!
    expect([en(h, segunda.potenciaW, '09:10'), en(h, segunda.tensionV, '09:10'), en(h, segunda.corrienteA, '09:10')]).toEqual([null, null, null])
    expect([en(h, segunda.potenciaW, '09:15'), en(h, segunda.corrienteA, '09:15')]).toEqual([0, 0])
    for (const x of [a!.pv, segunda.potenciaW]) expect([en(h, x, '03:00'), en(h, x, '23:00')]).toEqual([null, null])
  })

  it('sin `strings` van solo los inversores, y con `inversor`, solo ese', async () => {
    const h = await pide(s.id, `?fecha=${fecha}`)
    expect(h.inversores.every((i) => !('strings' in i))).toBe(true)
    const uno = await pide(s.id, `?fecha=${fecha}&inversor=${s.I[1]}&strings=true`)
    expect(uno.inversores.map((i) => [i.id, i.nombre, i.strings!.length])).toEqual([[s.I[1], 'Inversor 2', 2]])
    for (const q of [`?inversor=${randomUUID()}`, `?inversor=${(await e.ctx.bd.select().from(t.equipos).where(eq(t.equipos.sistemaId, norte))).find((x) => x.tipo === 'inversor')!.id}`]) {
      expect((await e.pedir('GET', `/sistemas/${s.id}/historia/inversores${q}`, { token: admin })).estado).toBe(404)
    }
  })

  it('un día sin nada llega entero en huecos y sin origen; sin `fecha`, es hoy', async () => {
    const h = await pide(s.id, '?fecha=2026-12-01&strings=true')
    expect(h.origen).toBeNull()
    expect(h.ts).toHaveLength(288)
    for (const i of h.inversores) {
      expect(i).not.toHaveProperty('salida')
      expect([...i.pv, ...i.strings!.flatMap((x) => [...x.potenciaW, ...x.tensionV, ...x.corrienteA])].every((v) => v === null)).toBe(true)
    }
    expect((await pide(s.id)).fecha).toBe(fecha)
  })

  it('lo ajeno no existe', async () => {
    for (const token of [cliente, tecnico]) expect((await e.pedir('GET', `/sistemas/${s.id}/historia/inversores`, { token })).estado).toBe(404)
  })
})

it('con un solo inversor, lo suyo es lo del sistema, también para su dueño y su técnico', async () => {
  const casa = idDemo('casa-hibrida'), fecha = '2026-12-25'
  e.reloj.t = local('2026-12-26', '12:00').getTime()
  const suya = await delSistema(casa, fecha)
  for (const token of [cliente, tecnico]) {
    const h = await pide(casa, `?fecha=${fecha}&strings=true`, token)
    expect(h.inversores).toHaveLength(1)
    expect(h.inversores[0]!.pv).toEqual(suya.puntos.map((p) => p.pv))
    expect(h.inversores[0]!.pv.some((v) => v !== null)).toBe(true)
    expect(h.inversores[0]!.strings!.length).toBeGreaterThan(0)
  }
})

it('la planta de 630 paneles: lo mismo que las series de cada uno, y sin pesar de más', async () => {
  const fecha = '2026-12-25'
  e.reloj.t = local('2026-12-26', '12:00').getTime()
  const pesa = async (q: string) => {
    const antes = performance.now(), r = await e.pedir('GET', `/sistemas/${norte}/historia/inversores?fecha=${fecha}${q}`, { token: admin })
    return { h: r.cuerpo as Api.HistoriaInversores, bytes: r.respuesta.body.length, gzip: gzipSync(r.respuesta.body).length, ms: Math.round(performance.now() - antes) }
  }
  const poco = await pesa(''), todo = await pesa('&strings=true'), uno = await pesa(`&strings=true&inversor=${poco.h.inversores[0]!.id}`)
  console.log(Object.fromEntries(Object.entries({ poco, todo, uno }).map(([k, { h: _, ...x }]) => [k, x])))
  expect(todo.h.inversores).toHaveLength(5)
  const strings = todo.h.inversores.flatMap((i) => i.strings!)
  expect(strings.flatMap((x) => x.stringIds)).toHaveLength(45)
  expect(strings.some((x) => x.potenciaW.some((v) => v !== null && v > 0))).toBe(true)
  expect(poco.bytes).toBeLessThan(25_000)
  expect(todo.bytes).toBeLessThan(400_000)
  const inversor = todo.h.inversores[1]!
  const series = await e.ok<Api.Series>('GET', `/sistemas/${norte}/series?claves=pv.potencia,pv.1.tension&inversor=${inversor.id}&desde=${fecha}&hasta=${fecha}`, { token: admin })
  expect(series.intervaloMin).toBe(5)
  expect(series.series[0]!.valores.some((v) => v !== null)).toBe(true)
  expect(inversor.pv.map((v) => v === null)).toEqual(series.series[0]!.valores.map((v) => v === null))
  expect(inversor.strings![0]!.tensionV.map((v) => v === null)).toEqual(series.series[1]!.valores.map((v) => v === null))
})
