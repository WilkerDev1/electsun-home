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
    const segundo = hallazgo!.puntajes.find((x) => x.perfil.marca !== p.marca && (x.perfil.hereda ?? x.perfil.id) !== (p.hereda ?? id))!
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

describe('la familia de Senergy', () => {
  const xts = perfiles.find((x) => x.id === 'weco-xts')!
  const quien = async (extra: Record<number, number>) => {
    const e = new Esclavo({ registros: { 3: { ...imitar(xts)[3]!, ...extra } }, funciones: [3] })
    const { hallazgo } = await buscar(e.abridor(), { perfiles, esperaMs: 40, baudios: [9600] })
    await hallazgo!.transporte.cerrar()
    return hallazgo!.perfil?.id ?? null
  }
  it('si no dice ser un XTS, vale la base y no el primero que empate', async () => {
    expect(await quien({})).toBe('weco-xts')
    expect(await quien({ 0x1a00: 0x5345, 0x1a01: 0x2038 })).toBe('senergy')
  }, 40_000)
  it('uno de solo red no se lee con el mapa de los híbridos: daría una batería al 0 %', async () => {
    expect(await quien({ 0x1a00: 0x5345, 0x1a5a: 0, 0x2000: 0, 0x2006: 0 })).toBeNull()
  }, 40_000)
})

describe('una entrada sin nada conectado', () => {
  const p = perfiles.find((x) => x.id === 'weco-xts')!
  const leer = async (extra: Record<number, number>) => {
    const t = await new Esclavo({ registros: { 3: { ...imitar(p)[3]!, ...extra } }, funciones: [3], maxRegistros: 40 }).abridor()({ baudios: 9600, paridad: 'N', bitsParada: 1 })
    return (await new LectorPerfil(new Maestro(t), p, 1).leer('rapida')).valores
  }
  it('sin tensión no da potencia aunque el equipo diga otra cosa, y no se suma a los paneles', async () => {
    expect(await leer({ 0x1018: 0, 0x1019: 0, 0x101b: 1580 })).toMatchObject({ 'pv.1.potencia': 2147.2, 'pv.3.tension': 0, 'pv.3.potencia': 0, 'pv.potencia': 2147.2 })
  })
  it('con tensión vale lo que diga', async () => {
    expect(await leer({ 0x1018: 2300, 0x1019: 69, 0x101b: 1580 })).toMatchObject({ 'pv.3.potencia': 158, 'pv.potencia': 2305.2 })
  })
})

describe('los VA de la casa', () => {
  const leer = async (p: (typeof perfiles)[number], falta: number[] = []) => {
    const h = Object.fromEntries(Object.entries(imitar(p)[3]!).filter(([d]) => !falta.includes(Number(d))))
    // Lo que no se nombra existe y da 0, menos lo que falta.
    for (let d = 0x1300; d < 0x1400; d++) if (!falta.includes(d)) h[d] ??= 0
    const e = new Esclavo({ registros: { 3: h }, funciones: [3], maxRegistros: 40, huecos: 'excepcion' })
    const l = new LectorPerfil(new Maestro(await e.abridor()({ baudios: 9600, paridad: 'N', bitsParada: 1 }), { reintentos: 0 }), p, 1)
    const v = await l.leer('rapida', 'lenta'), n = e.peticiones.length
    await l.leer('rapida', 'lenta')
    return { v: v.valores, casa: e.peticiones.slice(n).filter((x) => x.direccion >= 0x134c && x.direccion < 0x1400).map((x) => [x.direccion, x.cantidad]) }
  }
  const xts = perfiles.find((x) => x.id === 'weco-xts')!, base = perfiles.find((x) => x.id === 'senergy')!
  it('en el XTS salen con la casa, sin una pregunta más', async () => {
    const { v, casa } = await leer(xts)
    expect(v).toMatchObject({ 'crudo.respaldo.potenciaAparente': 552, 'crudo.respaldo.1.potenciaAparente': 230, 'crudo.respaldo.2.potenciaAparente': 322, 'carga.potencia': 460 })
    expect(casa).toEqual([[0x134e, 13], [0x1360, 36]])
  })
  it('a un pariente ni se le preguntan', async () => {
    const { v, casa } = await leer(base, [0x134e, 0x134f, 0x1380, 0x1381, 0x1382, 0x1383])
    expect([v['carga.potencia'], Object.keys(v).filter((k) => k.endsWith('potenciaAparente'))]).toEqual([460, []])
    expect(casa).toEqual([[0x1350, 11], [0x135b, 5], [0x1360, 10]])
  })
  it('un XTS que no los tenga pierde los VA y nada más', async () => {
    const { v } = await leer(xts, [0x134e, 0x134f, 0x1380, 0x1381, 0x1382, 0x1383])
    expect(v).toMatchObject({ 'carga.potencia': 460, 'respaldo.tension': 129, 'crudo.respaldo.1.corriente': 1.63, 'crudo.respaldo.2.corriente': 1.95, 'respaldo.frecuencia': 59.98, 'crudo.energia.hoy.respaldo': 0 })
    expect(Object.keys(v).filter((k) => k.endsWith('potenciaAparente'))).toEqual([])
  })
})

describe('lo que convierte el WeCo XTS', () => {
  const p = perfiles.find((x) => x.id === 'weco-xts')!
  const leer = async (calle: number, l1: number, l2: number) => {
    const h = imitar(p)[3]!, poner = (d: number, w: number) => { const x = (w * 10) >>> 0; h[d] = x >>> 16; h[d + 1] = x & 0xffff }
    poner(0x1037, calle); poner(0x1353, l1); poner(0x1359, l2)
    const t = await new Esclavo({ registros: { 3: h }, funciones: [3], maxRegistros: 40 }).abridor()({ baudios: 9600, paridad: 'N', bitsParada: 1 })
    return new LectorPerfil(new Maestro(t), p, 1).leer('rapida')
  }
  it('es lo que va a la calle más lo que sale por BACKUP; 0x1037 solo se queda en crudo', async () => {
    expect((await leer(4600, 240, 260)).valores).toMatchObject({ 'inversor.potencia': 5100, 'crudo.inversor.calle.potencia': 4600, 'respaldo.potencia': 500 })
    expect((await leer(160, 900, 700)).valores).toMatchObject({ 'inversor.potencia': 1760, 'crudo.inversor.calle.potencia': 160 })
  })
  it('con la casa en bypass los tres dan 0, y ese 0 no pasa por medida', async () => {
    const v = await leer(0, 0, 0)
    expect(v.valores).not.toHaveProperty(['inversor.potencia'])
    expect([v.ausentes.includes('inversor.potencia'), v.fallidas, v.motivos['inversor.potencia']]).toEqual([true, [], 'da 0: no se está midiendo'])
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

describe('el de la última vez', () => {
  it.each(perfiles.filter((p) => p.registros.some((r) => r.clave === 'identidad.serie')).map((p) => [p.id, p] as const))('%s: con la misma serie basta una pregunta; con otra, o si es de otra marca, se reconoce desde cero', async (id, p) => {
    const e = new Esclavo({ registros: imitar(p) }), a = (await buscar(e.abridor(), { perfiles, esperaMs: 40 })).hallazgo!
    const conocida = { ajustes: a.ajustes, id: a.id, dialecto: a.dialecto }, recordado = { perfil: id, serie: a.serie!, candidatos: a.puntajes.map((x) => ({ perfil: x.perfil.id, puntos: x.puntos })) }
    await a.transporte.cerrar()
    const otraVez = async () => { const n = e.peticiones.length, { hallazgo: h } = await buscar(e.abridor(), { perfiles, esperaMs: 40, conocida, recordado }); await h!.transporte.cerrar(); return { h: h!, preguntas: e.peticiones.length - n } }
    const mismo = await otraVez()
    expect(mismo).toMatchObject({ preguntas: 1, h: { perfil: { id }, serie: a.serie } })
    expect(mismo.h.puntajes.map((x) => [x.perfil.id, x.puntos])).toEqual(a.puntajes.map((x) => [x.perfil.id, x.puntos]))
    const r = p.registros.find((x) => x.clave === 'identidad.serie')!
    e.o.registros[r.funcion]![r.direccion + 1] = 0x3737
    const otro = await otraVez()
    expect(otro.h.perfil?.id).toBe(id)
    expect(otro.h.serie).not.toBe(a.serie)
    expect(otro.preguntas).toBeGreaterThan(5)
    const ajeno = perfiles.find((x) => x.marca !== p.marca && x.id === (id === 'deye' ? 'huawei-sun2000' : 'deye'))!
    e.o = { ...e.o, registros: imitar(ajeno) }
    expect((await otraVez()).h.perfil?.id).toBe(ajeno.id)
  }, 30_000)
})
