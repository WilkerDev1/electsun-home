import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { buscar, candidatos, LectorPerfil, Maestro, sigueSiendo } from '../src/index.ts'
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

describe('direcciones que no son de fábrica', () => {
  const otrosIds = Array.from({ length: 10 }, (_, i) => i + 1)
  it('van detrás de todo lo probable, sin cambiar su orden ni sus preguntas', () => {
    const base = candidatos({ perfiles: reales }), con = candidatos({ perfiles: reales, otrosIds })
    expect(con.slice(0, base.length)).toEqual(base)
    const extra = con.slice(base.length)
    expect(extra[0]).toMatchObject({ id: 2, ajustes: { baudios: 9600 }, dialecto: 'rtu' })
    expect(new Set(extra.map((c) => c.id))).toEqual(new Set(otrosIds.slice(1)))
    expect(extra.every((c) => c.dialecto === 'rtu' && c.sondas.length >= 1)).toBe(true)
  })
  it('por red se pregunta una vez por dirección, también por Luxpower: allí no hay trama suya', () => {
    const extra = candidatos({ perfiles: reales, otrosIds, red: true }, ['tcp']).filter((c) => c.id > 1)
    expect(extra).toHaveLength(9)
  })
  it('la dirección recordada se pregunta como las de fábrica, aunque el equipo calle ante un hueco', async () => {
    const solis = perfiles.find((p) => p.id === 'solis-s6-gr1p')!
    const e = new Esclavo({ registros: imitar(solis), id: 5, huecos: 'silencio' })
    const conocida = { ajustes: { baudios: 9600, paridad: 'N' as const, bitsParada: 1 as const }, id: 5, dialecto: 'rtu' as const }
    const r = await buscar(e.abridor(), { perfiles, conocida, baudios: [9600], esperaMs: 20 })
    expect(r.hallazgo).toMatchObject({ id: 5, perfil: { id: 'solis-s6-gr1p' } })
    expect(r.probadas).toBe(1)
    await r.hallazgo!.transporte.cerrar()
  }, 30_000)
  it('lo encuentra, y si luego contesta otro en la misma dirección se da cuenta', async () => {
    const deye = perfiles.find((p) => p.id === 'deye')!, solis = perfiles.find((p) => p.id === 'solis-s6-gr1p')!
    const e = new Esclavo({ registros: imitar(deye), id: 7 })
    // Sin Luxpower: este esclavo parte lo que le llega de ocho en ocho y su trama larga lo descuadra.
    const { hallazgo: h } = await buscar(e.abridor(), { perfiles: perfiles.filter((p) => !p.comunicacion.tramaPropia), otrosIds, baudios: [9600], esperaMs: 20 })
    expect(h).toMatchObject({ id: 7, perfil: { id: 'deye' }, serie: '2600000008' })
    const m = new Maestro(h!.transporte, { esperaMs: 20, pausaMs: 0, reintentos: 0 })
    try {
      expect(await sigueSiendo(m, 7, h!.perfil!, h!.serie)).toBe(true)
      e.o = { ...e.o, registros: imitar(solis) }
      expect(await sigueSiendo(m, 7, h!.perfil!, h!.serie)).toBe(false)
      // Callado no se sabe quién es: ni el mismo ni otro.
      e.o = { ...e.o, callaCada: 1 }
      expect(await sigueSiendo(m, 7, h!.perfil!, h!.serie)).toBeNull()
      expect(e.recibido.every((x) => x[1] === 3 || x[1] === 4)).toBe(true)
    } finally { await h!.transporte.cerrar() }
  }, 30_000)
})
