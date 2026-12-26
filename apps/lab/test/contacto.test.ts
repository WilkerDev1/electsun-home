import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { type AddressInfo, createServer, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abridor } from '@electsun/modbus'
import { describe, expect, it } from 'vitest'
import { Esclavo } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { contacto, taparSerie } from '../src/contacto.ts'
import { PRIMER_CONTACTO } from '../src/pasos.ts'
import { MaestroLab, sinVedados } from '../src/vedados.ts'
import { type Banco, montar } from './banco.ts'
import { Muda, XTS } from './xts.ts'

const { identidad, datos } = PRIMER_CONTACTO['weco-xts']!
const ORDEN = [...identidad, ...datos].map((p) => `3:${p.direccion}+${p.cantidad}`)
const PEDIR = ['contacto', '--perfil', 'weco-xts', '--preguntar']
/** Como si ya se hubiera escuchado cinco minutos: la espera de verdad no cabe en una prueba. */
const yaEscuchado = (b: Banco, extra = {}) => writeFileSync(join(b.carpeta, 'escucha.json'), JSON.stringify({ destino: b.puerto, ts: new Date().toISOString(), segundos: 300, ajustes: null, veredicto: 'silencio', ...extra }))

describe.concurrent('primer contacto por el borne RS485', () => {
  it('no pregunta sin haber escuchado lo bastante, ni sin permiso; y luego hace justo las lecturas anunciadas', async () => {
    const b = await montar('weco-xts')
    try {
      expect((await b.lab(PEDIR)).out).toMatch(/Todavía no se ha escuchado/)
      expect((await b.lab(['escuchar', '--perfil', 'weco-xts', '--segundos', '1'])).out).toMatch(/SILENCIO durante 1 s/)
      expect((await b.lab(PEDIR)).out).toMatch(/Se escuchó solo 1 s/)
      yaEscuchado(b, { ts: new Date(Date.now() - 3 * 3600_000).toISOString() })
      expect((await b.lab(PEDIR)).out).toMatch(/Todavía no se ha escuchado/)
      yaEscuchado(b)
      const sin = await b.lab(PEDIR.slice(0, -1))
      expect([sin.codigo, /No pregunto sin permiso/.test(sin.out)]).toEqual([2, true])
      expect(readdirSync(b.carpeta).filter((x) => /contacto$/.test(x))).toEqual([])

      const r = await b.lab(PEDIR)
      expect(r.codigo).toBe(0)
      expect(r.out).toMatch(/Modelo: XTS-8K/)
      expect(r.out).toMatch(/Protocolo: V4\.19/)
      expect(r.out).toMatch(/Carga de la batería\s+78 %/)
      expect(r.out).toMatch(/Falta ver la tensión de la batería/)
      expect(r.out).not.toContain('WX00000000000001')
      const sesion = join(b.carpeta, readdirSync(b.carpeta).find((x) => /contacto$/.test(x))!)
      expect(readdirSync(sesion).sort()).toEqual(['bus.jsonl', 'lectura.json', 'volcado.json'])
      expect(JSON.parse(readFileSync(join(sesion, 'volcado.json'), 'utf8'))).toMatchObject({ completo: true, perfil: 'weco-xts', registros: { 3: { 8192: 78 } } })

      // La lectura completa: una pasada, función 03, bloques de 40 como mucho, lejos de la clave del Wi-Fi, y guardada en crudo y descifrada.
      const l = await b.lab(['leer', '--json'])
      expect(l.json()).toMatchObject({ perfil: 'weco-xts', fallidas: [], valores: { 'energia.hoy.pv': 7.4, 'identidad.potenciaNominal': 8000 } })
      expect(readdirSync(join(b.carpeta, 'sueltas')).filter((x) => /-leer(-descifrado\.json|\.jsonl)$/.test(x))).toHaveLength(2)
      const fin = await b.recuento(), resto = fin.lista.slice(ORDEN.length)
      expect(fin.lista.slice(0, ORDEN.length)).toEqual(ORDEN)
      expect(fin.malas).toBe(0)
      expect(resto.length).toBeGreaterThan(5)
      for (const x of resto) {
        const [, fn, d, n] = /^(\d):(\d+)\+(\d+)$/.exec(x)!.map(Number) as [number, number, number, number]
        expect([x, fn === 3 && n <= 40 && (d + n <= 0x3060 || d > 0x310f)]).toEqual([x, true])
      }
    } finally { b.desmontar() }
  }, 90_000)

  it('si nadie contesta, pregunta una vez y se va', async () => {
    const b = await montar(false)
    try {
      yaEscuchado(b)
      const r = await b.lab([...PEDIR, '--json'])
      expect(r.codigo).toBe(2)
      expect(r.json()).toMatchObject({ contesta: false, parada: expect.stringMatching(/No insisto/), pasos: [{ direccion: 0x1a00 }] })
    } finally { b.desmontar() }
  }, 30_000)

  it('si es de otra familia, se para tras la identidad', async () => {
    const b = await montar('solis-s6-gr1p')
    try {
      yaEscuchado(b)
      const r = await b.lab(PEDIR)
      expect(r.codigo).toBe(2)
      expect(r.out).toMatch(/No leo más/)
      expect((await b.recuento()).lista).toEqual(ORDEN.slice(0, 3))
    } finally { b.desmontar() }
  }, 40_000)
})

describe.concurrent('primer contacto por red', () => {
  const servir = async (alConectar: (s: Socket) => void) => {
    let conexiones = 0, abiertas = 0
    const s = createServer((x) => { conexiones++; abiertas++; x.on('error', () => {}); x.on('close', () => { abiertas-- }); alConectar(x) })
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
    const carpeta = mkdtempSync(join(tmpdir(), 'electsun-red-')), c = new Muda()
    const puerto = `modbus-tcp://127.0.0.1:${(s.address() as AddressInfo).port}`
    return { c, carpeta, puerto, cuenta: () => ({ conexiones, abiertas }), o: { carpeta, puerto, perfil: 'weco-xts', perfilElegido: XTS, senal: new AbortController().signal, c }, cerrar: () => { s.close(); rmSync(carpeta, { recursive: true, force: true }) } }
  }

  it('una sola conexión, corta, las mismas lecturas y se cierra', async () => {
    const e = new Esclavo({ registros: imitar(XTS), dialecto: 'tcp', funciones: [3] })
    const s = await servir((x) => e.atender(x))
    try {
      expect(await contacto(s.o, async () => true)).toBe(0)
      await new Promise((ok) => setTimeout(ok, 50))
      expect(s.cuenta()).toEqual({ conexiones: 1, abiertas: 0 })
      expect(e.peticiones.map((p) => `${p.funcion}:${p.direccion}+${p.cantidad}`)).toEqual(ORDEN)
      expect(s.c.datos).toMatchObject({ identidad: { modelo: 'XTS-8K', serie: taparSerie('WX00000000000001'), protocolo: 'V4.19' }, valores: { 'bateria.soc': 78 } })
      expect(JSON.stringify(s.c.datos) + s.c.texto).not.toContain('WX00000000000001')
    } finally { s.cerrar() }
  }, 40_000)

  it('si la persona dice que no, ni se conecta', async () => {
    const s = await servir(() => {})
    try {
      expect(await contacto(s.o, async () => false)).toBe(2)
      expect(s.cuenta().conexiones).toBe(0)
    } finally { s.cerrar() }
  })

  it('si le cierran la puerta, no insiste', async () => {
    const s = await servir((x) => x.destroy())
    try {
      expect(await contacto(s.o, async () => true).catch(() => 'error')).not.toBe(0)
      expect(s.cuenta().conexiones).toBe(1)
    } finally { s.cerrar() }
  }, 20_000)

  it('una escritura no llega al otro lado por este camino', async () => {
    let bytes = 0
    const s = await servir((x) => x.on('data', (d) => { bytes += d.length }))
    const t = await abridor(s.puerto)({ baudios: 9600, paridad: 'N', bitsParada: 1 })
    try {
      for (const f of [5, 6, 15, 16, 22, 23]) await expect(t.enviar(Buffer.from([0, 1, 0, 0, 0, 6, 1, f, 0x21, 0, 0, 1]))).rejects.toThrow(/Bloqueado/)
      await new Promise((ok) => setTimeout(ok, 50))
      expect(bytes).toBe(0)
    } finally { await t.cerrar(); s.cerrar() }
  })
})

describe('lo que no se pregunta nunca', () => {
  it('la clave del Wi-Fi: ni a mano, ni en un rango que pase por encima', async () => {
    const e = new Esclavo({ registros: { 3: new Proxy({}, { get: () => 1 }) } })
    const m = new MaestroLab(await e.abridor()({ baudios: 9600, paridad: 'N', bitsParada: 1 }), null, { pausaMs: 0 })
    for (const [d, n] of [[0x3060, 1], [0x3070, 16], [0x3050, 40], [0x30c0, 2]] as const) await expect(m.leer({ id: 1, funcion: 3, direccion: d, cantidad: n })).rejects.toThrow(/no se lee/)
    expect(await m.leer({ id: 1, funcion: 3, direccion: 0x305f, cantidad: 1 })).toEqual([1])
    expect(e.peticiones).toHaveLength(1)
    expect(sinVedados([{ funcion: 3, desde: 0x3000, hasta: 0x311f }], null).map((r) => [r.desde, r.hasta])).toEqual([[0x3000, 0x305f], [0x3080, 0x30bf], [0x3100, 0x311f]])
    expect(sinVedados([{ funcion: 3, desde: 0x3000, hasta: 0x311f }], XTS).at(-1)).toMatchObject({ desde: 0x3110 })
    expect(sinVedados([{ funcion: 4, desde: 0x3000, hasta: 0x311f }], XTS)).toHaveLength(1)
  })
  it('una serie corta o larga nunca sale entera', () => {
    expect(taparSerie('AB12345678')).toBe('AB······78')
    expect(taparSerie('AB12')).toBe('····')
  })
})
