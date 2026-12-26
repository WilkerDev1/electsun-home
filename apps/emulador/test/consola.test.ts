import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abrirSerie } from '@electsun/modbus'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { encendido, TODOS } from '../src/consumo.ts'
import type { Detalle, Dia } from '../src/detalle.ts'
import { arrancar, type Emulador } from '../src/emulador.ts'
import { Operacion } from '../src/operacion.ts'
import type { Trafico } from '../src/puerto.ts'
import { config, PLANTAS, plantaEn } from './util.ts'

const datos = mkdtempSync(join(tmpdir(), 'emulador-'))
afterAll(() => rmSync(datos, { recursive: true }))
const haceDias = (n: number) => new Date(Date.now() - (n * 24 + 4) * 3_600_000).toISOString().slice(0, 10)
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
const ahora = () => Date.now() / 1000

describe('aparatos a mano', () => {
  it('encendidos gastan lo suyo, apagados nada, y el total cuadra', () => {
    const p = plantaEn('casa-hibrida', '2026-03-15', 3)
    p.control.diaAparatos = p.estado.dia
    p.control.aparatos = { bomba: true, calentador: true, nevera: false, siempre: false }
    p.paso(1)
    const { aparatos } = p.foto
    expect(aparatos.bomba).toBeCloseTo(780, -2)
    expect(aparatos.calentador! / encendido('calentador', p.config.casa)).toBeCloseTo(1, 1)
    expect(aparatos.nevera ?? 0).toBe(0)
    expect(aparatos.siempre ?? 0).toBe(0)
    expect(Object.values(aparatos).reduce((a, b) => a + b, 0)).toBeCloseTo(p.foto.demandaW, 3)
  })

  it('sin tocar nada la casa gasta lo mismo que siempre', () => {
    const a = plantaEn('casa-hibrida', '2026-03-15', 19), b = plantaEn('casa-hibrida', '2026-03-15', 19)
    b.control.aparatos = { bomba: true }
    delete b.control.aparatos.bomba
    a.paso(1); b.paso(1)
    expect(b.foto.aparatos).toEqual(a.foto.aparatos)
  })

  it('a medianoche vuelven a su costumbre', () => {
    const p = plantaEn('casa-hibrida', '2026-03-15', 23.9)
    p.control.aparatos = { bomba: true }
    p.control.diaAparatos = p.estado.dia
    p.avanzar(p.estado.t + 900, 10)
    expect(p.control.aparatos).toEqual({})
  })
})

describe('mover la hora desde la consola', () => {
  const c = config('casa-hibrida', { instalada: haceDias(20) })

  it('lo puesto a mano viaja con el reloj', () => {
    const o = new Operacion(c, null)
    o.ajustar({ nubes: 0.6, aparatos: { bomba: true } })
    o.ajustar({ hora: ahora() + 86400 })
    expect(o.planta.foto.clima.nubes).toBeCloseTo(0.6, 1)
    expect(o.planta.foto.aparatos.bomba).toBeGreaterThan(700)
    o.ajustar({ nubes: null, aparatos: { bomba: null } })
    expect(o.planta.control).toMatchObject({ nubes: null, aparatos: {} })
  })

  it('ir y venir dentro del día guardado no obliga a simular desde la instalación', () => {
    const archivo = join(datos, 'noche.json')
    new Operacion(c, archivo).guardar()
    const o = new Operacion(c, archivo)
    const t0 = performance.now()
    for (let i = 0; i < 10; i++) o.ajustar({ hora: Math.floor(ahora() / 86400) * 86400 + 4 * 3600 + (i % 2 ? 60 : 1800), pausado: true })
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})

describe('servidor de la consola', () => {
  let e: Emulador, url = ''
  beforeAll(async () => { e = await arrancar({ plantas: PLANTAS.filter((p) => p.nombre !== 'casa-inyeccion').map((p) => ({ ...p, instalada: haceDias(5) })), datos: join(datos, 'x'), puerto: 0 }); url = `http://127.0.0.1:${e.puerto}` }, 20_000)
  afterAll(() => e.parar())
  const lee = async <T>(ruta: string) => (await fetch(url + ruta)).json() as Promise<T>
  const manda = (ruta: string, x: unknown, headers: Record<string, string> = {}) => fetch(url + ruta, { method: 'POST', body: JSON.stringify(x), headers })
  /** Una ruta tal cual: `fetch` la limpiaría antes de mandarla. */
  const cruda = (path: string) => new Promise<number>((ok, no) => { request({ host: '127.0.0.1', port: e.puerto, path }, (r) => { r.resume(); ok(r.statusCode!) }).on('error', no).end() })
  /** Lo que ve quien mira una planta, hasta que `basta`. */
  async function mirar(planta: string, basta: (x: { detalles: Detalle[]; tramas: Trafico[] }) => boolean, ms = 8000) {
    const corte = new AbortController(), x = { detalles: [] as Detalle[], tramas: [] as Trafico[] }, t = setTimeout(() => corte.abort(), ms)
    try {
      const r = await fetch(`${url}/plantas/${planta}/vivo`, { signal: corte.signal })
      let s = ''
      for await (const b of r.body!.pipeThrough(new TextDecoderStream())) {
        s += b
        for (let i; (i = s.indexOf('\n\n')) >= 0; s = s.slice(i + 2)) {
          const [tipo, dato] = s.slice(0, i).split('\ndata: ') as [string, string]
          if (tipo === 'event: detalle') x.detalles.push(JSON.parse(dato)); else x.tramas.push(...JSON.parse(dato))
        }
        if (basta(x)) break
      }
    } catch (f) { if (!corte.signal.aborted) throw f } finally { clearTimeout(t); corte.abort() }
    return x
  }

  it('dice de dónde sale todo: emulado, con su edificio y su sitio', async () => {
    const d = await lee<Detalle>('/plantas/casa-hibrida/detalle')
    expect(d).toMatchObject({ origen: 'emulado', escena: 'villa', lector: false, mandos: { nubes: null, redCortada: false } })
    expect(d.casa.aparatos.map((a) => a.clave)).toEqual([...TODOS])
    expect(d.casa.aparatos.every((a) => a.nominal > 0 && a.mano === null)).toBe(true)
    expect((await lee<{ id: string; registros: unknown[] }>('/plantas/casa-hibrida/perfil'))).toMatchObject({ id: 'luxpower-lxp' })
    expect((await lee<Dia>('/plantas/casa-hibrida/dia')).tramoSegundos).toBe(300)
  })

  it('enciende, devuelve a su costumbre y rechaza lo que no existe', async () => {
    const ruta = '/plantas/casa-deye'
    const bomba = async () => (await lee<Detalle>(`${ruta}/detalle`)).casa.aparatos.find((a) => a.clave === 'bomba')!
    expect((await manda(ruta, { aparatos: { bomba: true }, nubes: 0.5 })).status).toBe(200)
    expect(await bomba()).toMatchObject({ mano: true })
    expect((await bomba()).w).toBeGreaterThan(700)
    expect((await manda(ruta, { aparatos: { bomba: null }, nubes: null })).status).toBe(200)
    expect(await bomba()).toMatchObject({ mano: null })
    expect((await manda(ruta, { aparatos: { jacuzzi: true } })).status).toBe(400)
  })

  it('quien mira ve el cambio al momento', async () => {
    let mandado = 0, visto = 0
    await mirar('casa-deye', ({ detalles }) => {
      if (detalles.length === 1 && !mandado) { mandado = performance.now(); void manda('/plantas/casa-deye', { redPresente: false }) }
      if (detalles.at(-1)!.red.presente) return false
      visto = performance.now()
      return true
    })
    expect(visto - mandado).toBeGreaterThan(0)
    expect(visto - mandado).toBeLessThan(400)
    await manda('/plantas/casa-deye', { redPresente: true })
  })

  it('el lector pregunta de verdad por el puerto, solo lee, y calla cuando se le dice', async () => {
    const [vista] = await Promise.all([mirar('casa-hibrida', ({ tramas }) => tramas.filter((t) => t.sentido === 'tx').length >= 2), espera(50).then(() => manda('/plantas/casa-hibrida/lector', { activo: true }))])
    const pide = vista.tramas.find((t) => t.sentido === 'rx')!, responde = vista.tramas.find((t) => t.sentido === 'tx')!
    expect(pide).toMatchObject({ funcion: 4, nota: null })
    expect(pide.claves.length).toBeGreaterThan(3)
    expect(responde.hex.length / 2).toBe(5 + pide.cantidad! * 2)
    expect(vista.tramas.filter((t) => t.sentido === 'rx').every((t) => t.funcion === 3 || t.funcion === 4)).toBe(true)
    expect((await lee<Detalle>('/plantas/casa-hibrida/detalle')).lector).toBe(true)
    expect(await (await manda('/plantas/casa-hibrida/lector', { activo: false })).json()).toEqual({ activo: false })
    const { plantas } = await lee<{ plantas: Record<string, { peticiones: number; escrituras: number }> }>('/estado')
    expect(plantas['casa-hibrida']!.escrituras).toBe(0)
    expect(plantas['casa-hibrida']!.peticiones).toBeGreaterThan(0)
  }, 15_000)

  it('si ya hay un Link leyendo, no se le estorba', async () => {
    const p = e.puestos.get('casa-deye')!.puerto!
    const link = await abrirSerie(p.opciones.ruta, { baudios: p.opciones.baudios, paridad: 'N', bitsParada: 1 })
    try {
      const r = await manda('/plantas/casa-deye/lector', { activo: true })
      expect(r.status).toBe(409)
      expect(await r.json()).toMatchObject({ mensaje: 'Ya hay un Link leyendo esta planta' })
    } finally { await link.cerrar() }
  }, 15_000)

  it('otra página no puede mandar', async () => {
    expect((await manda('/plantas/casa-deye', { pausado: true }, { origin: 'https://ejemplo.com' })).status).toBe(403)
    expect((await manda('/plantas/casa-deye', {}, { origin: url })).status).toBe(200)
  })

  it('sirve los edificios de la app y nada más del disco', async () => {
    const archivo = readdirSync(new URL('../../app/public/escenas/casa/', import.meta.url)).find((f) => f.endsWith('.webp') || f.endsWith('.json'))!
    const r = await fetch(`${url}/escenas/casa/${archivo}`)
    expect(r.status).toBe(200)
    expect(r.headers.get('content-security-policy')).toContain("default-src 'self'")
    await r.arrayBuffer()
    for (const x of ['/escenas/../../package.json', '/escenas/..%2f..%2fpackage.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/emulador/plantas.json', '/escenas/%00.json', '/escenas/casa', '/%E0%A4%A']) expect(await cruda(x), x).toBe(404)
  })
})
