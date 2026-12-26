import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  abridorGrabacion, abrirModbusTcp, abrirSerie, AJUSTES, buscarRespuesta, conCrc, construirPeticion, crc16, Grabador, leerGrabacion, Maestro, Separador, volcar, type Volcado,
} from '../src/index.ts'
import { Esclavo, esclavoEnPty, type OpcionesEsclavo, type ParPty, parPty } from './esclavo.ts'

const registros = { 3: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [i, i * 11])), 4: Object.fromEntries(Array.from({ length: 125 }, (_, i) => [i, 1000 + i])) }
const maestro = async (o: Partial<OpcionesEsclavo>, m = {}) => {
  const e = new Esclavo({ registros, ...o })
  const t = await e.abridor()(AJUSTES)
  return { e, t, m: new Maestro(t, { esperaMs: 60, pausaMs: 0, ...m }) }
}
const c = { id: 1, funcion: 4 as const, direccion: 0, cantidad: 10 }
const esperado = Array.from({ length: 10 }, (_, i) => 1000 + i)

describe('tramas', () => {
  it('CRC16 de la norma', () => {
    expect(crc16(Buffer.from('123456789'))).toBe(0x4b37)
    expect(construirPeticion({ id: 0x11, funcion: 3, direccion: 0x6b, cantidad: 3 }).toString('hex')).toBe('1103006b00037687')
  })
  it('no toma por buena una respuesta de otro ID, otra función u otro largo', () => {
    const r = conCrc(Buffer.from([1, 4, 2, 0, 9]))
    const p = { id: 1, funcion: 4 as const, direccion: 0, cantidad: 1 }
    expect(buscarRespuesta(r, p)).toMatchObject({ tipo: 'datos', palabras: [9] })
    for (const x of [{ id: 2 }, { funcion: 3 as const }, { cantidad: 2 }]) expect(buscarRespuesta(r, { ...p, ...x })).toBeNull()
  })
})

describe('trama propia de Luxpower', () => {
  it('coincide byte a byte con los ejemplos del informe', () => {
    const p = { id: 0, funcion: 4 as const, direccion: 5, cantidad: 1, dialecto: 'lux' as const }
    expect(construirPeticion(p).toString('hex').toUpperCase()).toBe('00040000000000000000000005000100BBAF')
    expect(construirPeticion({ ...p, id: 1, serie: 'XX00000000' }).toString('hex').toUpperCase()).toBe('0104585830303030303030300500010061E2')
    const r = Buffer.from('010458583030303030303030050002 55626D51'.replace(' ', ''), 'hex')
    expect(buscarRespuesta(r, p)).toMatchObject({ tipo: 'datos', palabras: [0x6255], serie: 'XX00000000' })
  })
})

describe('bus con averías', () => {
  it.each<[string, Partial<OpcionesEsclavo>]>([
    ['limpio', {}], ['ruido', { ruido: true }], ['eco del adaptador', { eco: true }], ['en trozos', { trozos: 3 }], ['lento', { retrasoMs: 40 }],
    ['todo junto', { ruido: true, eco: true, trozos: 5, retrasoMs: 10 }], ['pierde un byte a veces', { pierdeCada: 2 }], ['calla a veces', { callaCada: 2 }],
    ['variante Luxpower', { dialecto: 'lux', serie: 'AAAA000000' }], ['Modbus TCP', { dialecto: 'tcp' }],
  ])('%s', async (_, o) => {
    const { m } = await maestro(o, { dialecto: o.dialecto ?? 'rtu' })
    for (let i = 0; i < 6; i++) expect(await m.leer(c)).toEqual(esperado)
  })
  it('distingue silencio, eco, ruido y excepción', async () => {
    const fallo = async (o: Partial<OpcionesEsclavo>, x = {}) => (await maestro(o, { reintentos: 0 })).m.leer({ ...c, ...x }).then(() => 'bien', (e) => e.fallo)
    expect(await fallo({ id: 2 })).toBe('silencio')
    expect(await fallo({ id: 2, eco: true })).toBe('eco')
    expect(await fallo({ pierdeCada: 1 })).toBe('ruido')
    expect(await fallo({}, { direccion: 500 })).toBe('excepcion')
  })
  it('una respuesta que llega tarde no se confunde con la de la pregunta siguiente', async () => {
    const { m, e } = await maestro({ retrasoMs: 70 }, { reintentos: 0, esperaMs: 50 })
    m.transporte.ajustes!.baudios = 1e9
    await expect(m.leer(c)).rejects.toThrow('Sin respuesta')
    e.o.retrasoMs = 0
    expect(await m.leer({ ...c, direccion: 20 })).toEqual(esperado.map((x) => x + 20))
  })
  it('hace cola: nunca hay dos preguntas a la vez', async () => {
    const { m, e } = await maestro({ retrasoMs: 5 }, { pausaMs: 10 })
    await Promise.all([1, 2, 3, 4].map((d) => m.leer({ ...c, direccion: d })))
    expect(e.peticiones.map((p) => p.direccion)).toEqual([1, 2, 3, 4])
    for (let i = 1; i < 4; i++) expect(e.peticiones[i]!.t - e.peticiones[i - 1]!.t).toBeGreaterThanOrEqual(14)
  })
})

describe('puerto serie de verdad (pty)', () => {
  let par: ParPty, carpeta: string
  beforeAll(async () => { par = await parPty(); carpeta = mkdtempSync(join(tmpdir(), 'electsun-')) })
  afterAll(() => { par.cerrar(); rmSync(carpeta, { recursive: true, force: true }) })

  it('entrega la respuesta en cuanto llega, sin agotar la espera', async () => {
    const e = new Esclavo({ registros, retrasoMs: 5 })
    const s = await esclavoEnPty(e, par.esclavo)
    const t = await abrirSerie(par.maestro)
    const m = new Maestro(t, { esperaMs: 1500, pausaMs: 0 })
    const t0 = performance.now()
    for (let i = 0; i < 10; i++) expect(await m.leer(c)).toEqual(esperado)
    expect(performance.now() - t0).toBeLessThan(700)
    await t.cerrar(); await s.cerrar()
  })
  it('graba y reproduce sin el equipo, y reabre a otra velocidad', async () => {
    const e = new Esclavo({ registros, ruido: true, trozos: 7 })
    const s = await esclavoEnPty(e, par.esclavo)
    const archivo = join(carpeta, 'bus.jsonl')
    const g = new Grabador(archivo)
    let t = await abrirSerie(par.maestro, AJUSTES, { grabador: g })
    expect(await new Maestro(t, { pausaMs: 5 }).leer(c)).toEqual(esperado)
    await t.cerrar()
    t = await abrirSerie(par.maestro, { baudios: 19200, paridad: 'N', bitsParada: 1 }, { grabador: g })
    await expect(new Maestro(t, { pausaMs: 5 }).leer({ ...c, direccion: 900 })).rejects.toThrow('no existe')
    await t.cerrar(); g.cerrar(); await s.cerrar()

    const abrir = abridorGrabacion(leerGrabacion(archivo))
    expect(await new Maestro(await abrir(AJUSTES)).leer(c)).toEqual(esperado)
    await expect(new Maestro(await abrir(AJUSTES)).leer({ ...c, direccion: 900 })).rejects.toThrow('Sin respuesta')
    await expect(new Maestro(await abrir({ ...AJUSTES, baudios: 19200 })).leer({ ...c, direccion: 900 })).rejects.toThrow('no existe')
  })
  it('avisa cuando el puerto desaparece', async () => {
    const otro = await parPty()
    const t = await abrirSerie(otro.maestro)
    const cerrado = new Promise((ok) => t.alCerrar(ok))
    const pregunta = new Maestro(t, { esperaMs: 5000 }).leer(c)
    otro.cerrar()
    await expect(pregunta).rejects.toMatchObject({ fallo: 'cerrado' })
    await cerrado
    expect(t.abierto).toBe(false)
  })
})

describe('por red', () => {
  it('Modbus TCP', async () => {
    const e = new Esclavo({ registros, dialecto: 'tcp' })
    const srv = createServer((s) => e.atender(s))
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
    const t = await abrirModbusTcp('127.0.0.1', (srv.address() as { port: number }).port)
    const m = new Maestro(t)
    expect(m.dialecto).toBe('tcp')
    expect(await m.leer(c)).toEqual(esperado)
    await t.cerrar(); srv.close()
  })
})

describe('escuchar un bus ajeno', () => {
  const p = construirPeticion({ id: 1, funcion: 3, direccion: 500, cantidad: 2 })
  const r = conCrc(Buffer.from([1, 3, 4, 0, 1, 0, 2]))
  const w = conCrc(Buffer.from([1, 6, 0, 9, 0, 5]))
  it('separa preguntas, respuestas, escrituras y ruido, lleguen como lleguen', () => {
    const todo = Buffer.concat([Buffer.from([0xaa, 0xbb]), p, r, w, Buffer.from('~22014A42E00201FD28\r')])
    for (const k of [1, 3, 100]) {
      const s = new Separador()
      const t = []
      for (let i = 0; i < todo.length; i += k) t.push(...s.meter(todo.subarray(i, i + k)))
      t.push(...s.meter(new Uint8Array(), true))
      expect(t.map((x) => x.tipo)).toEqual(['desconocida', 'pregunta', 'respuesta', 'escritura', 'pylontech'])
      expect(t[2]).toMatchObject({ palabras: [1, 2], direccion: 500 })
      expect(t.map((x) => x.hex).join('')).toBe(todo.toString('hex'))
    }
  })
  it('reconoce la variante Luxpower', () => {
    const t = new Separador().meter(construirPeticion({ id: 1, funcion: 4, direccion: 40, cantidad: 40, dialecto: 'lux' }))
    expect(t).toMatchObject([{ tipo: 'pregunta', formato: 'lux', direccion: 40, cantidad: 40 }])
  })
})

describe('volcado', () => {
  const nuevo = (): Volcado => ({ esquema: 1, ts: '', puerto: '', baudios: 9600, paridad: 'N', id: 1, dialecto: 'rtu', perfil: null, registros: {}, huecos: [], completo: false })
  const mapa = { 3: Object.fromEntries([...Array(35).keys(), 100, 101].map((d) => [d, d + 1])), 4: { 7: 5 } }
  it.each(['excepcion', 'silencio'] as const)('salva lo que hay entre huecos (%s) y no inventa', async (huecos) => {
    const { m } = await maestro({ registros: mapa, huecos }, { esperaMs: 8 })
    const v = await volcar(m, nuevo(), [{ funcion: 3, desde: 0, hasta: 159 }, { funcion: 4, desde: 0, hasta: 39 }], { maxRegistros: 40, conocidas: new Set(['3:100', '4:7']) })
    expect(v.registros).toEqual(mapa)
    expect(v.completo).toBe(true)
  })
  it('con lo documentado por delante, un equipo que rechaza cada hueco no alarga el volcado', async () => {
    const pares = { 3: Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i * 2, i])) }
    const { m, e } = await maestro({ registros: pares })
    const primero = Array.from({ length: 30 }, (_, i) => ({ funcion: 3 as const, direccion: i * 2, cantidad: 1 }))
    const v = await volcar(m, nuevo(), [{ funcion: 3, desde: 0, hasta: 199 }], { maxRegistros: 40, primero })
    expect(Object.keys(v.registros[3]!)).toEqual(expect.arrayContaining(primero.map((b) => String(b.direccion))))
    expect(e.peticiones.length).toBeLessThan(120)
  })
  it('una función que el equipo no admite se pregunta una vez, no registro a registro', async () => {
    const { m, e } = await maestro({ registros, funciones: [3] })
    const v = await volcar(m, nuevo(), [{ funcion: 4, desde: 0, hasta: 319 }, { funcion: 3, desde: 0, hasta: 39 }, { funcion: 4, desde: 1000, hasta: 1099 }], { maxRegistros: 40 })
    expect(e.peticiones.filter((p) => p.funcion === 4)).toHaveLength(1)
    expect(Object.keys(v.registros[3]!)).toHaveLength(40)
    expect(v.huecos.filter((h) => h.funcion === 4).map((h) => [h.desde, h.hasta])).toEqual([[0, 319], [1000, 1099]])
  })
  it('con prisa, una zona muda se abandona pronto y sin repetir preguntas', async () => {
    const zonas = [{ funcion: 4 as const, desde: 5000, hasta: 5319 }]
    const contar = async (o: object) => {
      const { m, e } = await maestro({ registros, huecos: 'silencio' }, { esperaMs: 5 })
      const v = await volcar(m, nuevo(), zonas, { maxRegistros: 40, ...o })
      expect(v.huecos.at(-1)).toMatchObject({ hasta: 5319 })
      return e.peticiones.length
    }
    expect(await contar({ prisa: true })).toBeLessThanOrEqual(6)
    expect(await contar({})).toBeGreaterThanOrEqual(12)
  })
  it('un corte conserva lo leído', async () => {
    const { m } = await maestro({ registros })
    const v = nuevo(), corte = new AbortController()
    await expect(volcar(m, v, [{ funcion: 4, desde: 0, hasta: 124 }], { maxRegistros: 25, senal: corte.signal, alAvanzar: (_, h) => { if (h >= 50) corte.abort() } })).rejects.toThrow()
    expect(Object.keys(v.registros[4]!)).toHaveLength(50)
    expect(v.completo).toBe(false)
  })
})
