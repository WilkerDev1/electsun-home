import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { buscar, LectorPerfil, Maestro } from '../src/index.ts'
import { Esclavo } from './esclavo.ts'
import { imitar } from './imitadores.ts'

const reales = cargarPerfiles()
/** Mismos mapas y pruebas, sin las pausas de cortesía que piden los equipos: aquí el esclavo está en memoria. */
const perfiles = reales.map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 0, esperaMs: 50 } }))
const paridades = ['N', 'E', 'O'] as const

describe.concurrent.each(perfiles.map((p) => [p.id, p] as const))('un %s de mentira', (id, p) => {
  const casos = [0, 1, 2].flatMap((v) => (['excepcion', 'cero', 'silencio'] as const).map((h) => [v, h] as const))
  it.each(casos)('se reconoce entre todos (variante %i, huecos: %s)', async (v, huecos) => {
    const e = new Esclavo({ registros: imitar(p, v), huecos, funciones: huecos === 'cero' ? [3, 4] : p.comunicacion.funciones })
    const { hallazgo } = await buscar(e.abridor(), { perfiles, esperaMs: 40 })
    expect([hallazgo?.perfil?.id, hallazgo?.explicacion]).toEqual([id, expect.any(String)])
    const segundo = hallazgo!.puntajes.find((x) => x.perfil.marca !== p.marca)!
    expect(segundo.puntos).toBeLessThan(segundo.perfil.identificacion.umbral)
    await hallazgo!.transporte.cerrar()
  }, 40_000)

  it.each(p.comunicacion.baudios)('encuentra su velocidad: %i', async (baudios) => {
    const e = new Esclavo({ registros: imitar(p), ajustes: { baudios, paridad: 'N', bitsParada: 1 } })
    const { hallazgo } = await buscar(e.abridor(), { perfiles, esperaMs: 40 })
    expect(hallazgo).toMatchObject({ perfil: { id }, ajustes: { baudios, paridad: 'N' } })
  }, 40_000)

  it('si le cambiaron velocidad, paridad e ID, lo encuentra el barrido largo', async () => {
    const e = new Esclavo({ registros: imitar(p), id: 3, ajustes: { baudios: 38400, paridad: 'E', bitsParada: 1 } })
    expect((await buscar(e.abridor(), { perfiles, esperaMs: 15, ids: [1, 3], baudios: [9600, 19200] })).hallazgo).toBeNull()
    const r = await buscar(e.abridor(), { perfiles, esperaMs: 15, exhaustiva: true, ids: [1, 3], baudios: [9600, 38400] })
    expect(r.hallazgo).toMatchObject({ perfil: { id }, id: 3, ajustes: { baudios: 38400, paridad: 'E' } })
    expect(r.pistas.length).toBeGreaterThan(0)
  }, 60_000)

  it('lee valores creíbles con su perfil', async () => {
    const e = new Esclavo({ registros: imitar(p), funciones: p.comunicacion.funciones, maxRegistros: p.comunicacion.maxRegistros })
    const t = await e.abridor()({ baudios: 9600, paridad: 'N', bitsParada: 1 })
    const v = await new LectorPerfil(new Maestro(t), p, 1).leer('rapida', 'lenta', 'unica')
    expect(v.fallidas).toEqual([])
    expect(v.valores['pv.1.tension']).toBe(352)
    if (p.tipoSistema === 'hibrido') expect(v.valores).toMatchObject({ 'bateria.soc': 78, 'bateria.tension': expect.closeTo(53.2, 1) })
    expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
  })
})

it('un Luxpower que solo entiende su variante también aparece', async () => {
  const e = new Esclavo({ registros: imitar(perfiles.find((p) => p.id === 'luxpower-lxp')!), dialecto: 'lux', serie: 'AB12345678', ajustes: { baudios: 19200, paridad: 'N', bitsParada: 1 } })
  const { hallazgo } = await buscar(e.abridor(), { perfiles, esperaMs: 40 })
  expect(hallazgo).toMatchObject({ dialecto: 'lux', id: 0, perfil: { id: 'luxpower-lxp' }, ajustes: { baudios: 19200 } })
}, 40_000)

it.each([['todo ceros', () => 0], ['ruido fijo', () => 0x1234], ['contador', (d: number) => d & 0xffff]] as const)('un equipo desconocido no se bautiza: %s', async (_, f) => {
  const mapa = new Proxy({}, { get: (_, d) => f(Number(d)) }) as Record<number, number>
  const { hallazgo } = await buscar(new Esclavo({ registros: { 3: mapa, 4: mapa } }).abridor(), { perfiles, esperaMs: 40 })
  expect(hallazgo?.perfil ?? null).toBeNull()
  expect(hallazgo?.explicacion).toContain('no lo conozco')
})
