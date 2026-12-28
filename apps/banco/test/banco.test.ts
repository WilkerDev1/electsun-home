import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FUNCIONES_LECTURA, Perfil, type TramaLink, type VistaLink } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exigirVirtual } from '../src/agentes.ts'
import { abrir, type Banco } from '../src/banco.ts'
import { CAMINOS, type Conexion, entender, type Oidos, PorVentana } from '../src/camino.ts'
import { correr, limpio, LinkAbierto } from '../src/link.ts'
import { probar, type Resultado } from '../src/pruebas.ts'

const vista = (x: Partial<VistaLink> = {}): VistaLink => ({
  v: 1, ts: '2026-01-01T12:00:10.000Z', origen: 'emulado', link: 'EL-AAAA-2222', version: '9.9.9', fase: 'leyendo', desde: '2026-01-01T12:00:00.000Z', dice: null, adaptador: null, equipo: null, ritmoS: 5,
  servidor: { conectado: false, enCola: 0 }, vueltas: { buenas: 1, mudas: 0, mezcladas: 0 }, ultima: null, valores: {}, avisos: [], ...x,
})
const trama = (x: Partial<TramaLink> = {}): TramaLink => ({ ts: '2026-01-01T12:00:09.000Z', sentido: 'rx', hex: '0103', funcion: 3, direccion: 0, cantidad: 1, baudios: 9600, nota: null, ...x })
const hasta = async (f: () => boolean | Promise<boolean>, ms = 8000) => { for (const t = Date.now(); !(await f());) { if (Date.now() - t > ms) throw new Error('No llegó'); await new Promise((ok) => setTimeout(ok, 40)) } }
/** Un camino de mentira: se le hace decir lo que se quiera. */
function deMentira() { let o!: Oidos; const conexion: Conexion = { perfil: async () => null, oir: (x) => { o = x }, cerrar: () => {} }; return { conexion, di: () => o } }

describe('un Link, venga por donde venga', () => {
  it('lo que el contrato no conoce no sale: una clave de más se queda fuera', () => {
    let v!: VistaLink
    expect(entender(`event: estado\ndata: ${JSON.stringify({ ...vista(), clave: 'secreta', codigo: '123456', servidor: { conectado: true, enCola: 0, clave: 'secreta' } })}`, { vista: (x) => { v = x }, tramas: () => {} })).toBe(true)
    expect(JSON.stringify(v)).not.toMatch(/secreta|123456/)
  })
  it('otra versión del contrato no se adivina, y un evento nuevo se salta', () => {
    const nada = { vista: () => { throw new Error('no') }, tramas: () => { throw new Error('no') } }
    expect(entender(`event: estado\ndata: ${JSON.stringify({ ...vista(), v: 2 })}`, nada)).toBe(false)
    expect(entender('event: estado\ndata: {roto', nada)).toBe(false)
    expect(entender('event: futuro\ndata: 1', nada)).toBe(true)
  })
  it('los caminos que faltan se dicen y no se pueden abrir', () => {
    expect(Object.entries(CAMINOS).filter(([, c]) => !c.hecho).map(([k]) => k)).toEqual(['usb', 'bluetooth', 'servidor'])
    for (const camino of ['usb', 'bluetooth', 'servidor'] as const) expect(() => new LinkAbierto({ id: 'x', camino, nombre: 'x', conexion: deMentira().conexion })).toThrow(/Todavía no/)
  })
  it('una conexión solo mira: no hay por dónde mandarle nada', () => {
    expect(Object.getOwnPropertyNames(PorVentana.prototype).sort()).toEqual(['cerrar', 'constructor', 'oir', 'perfil'])
  })
  it('solo se enchufa a un puerto virtual', () => {
    for (const r of ['/dev/ttyUSB0', '/dev/null', 'ble', 'modbus-tcp://10.0.0.1', '/no/existe']) expect(() => exigirVirtual(r)).toThrow(/no es un puerto del emulador/)
  })
  it('el registro cuenta los cambios y no lleva la serie que va en un nombre Bluetooth ni carpetas', () => {
    const m = deMentira(), l = new LinkAbierto({ id: 'x', camino: 'ventana', nombre: 'x', conexion: m.conexion })
    m.di().vista(vista({ fase: 'buscando', dice: 'Oigo BLE1A2B3C en /home/alguien/datos/casa y /dev/ttyUSB0' }))
    m.di().vista(vista({ fase: 'buscando' })); m.di().vista(vista()); m.di().perdido('no_esta'); m.di().perdido('no_esta')
    expect(l.registro.map((a) => a.texto)).toEqual(['Conectado con EL-AAAA-2222', 'Buscando el inversor', 'Oigo BLE… en casa y /dev/ttyUSB0', 'Leyendo', 'El Link dejó de contestar'])
    expect(l.vista).toBeNull()
    expect(limpio('modbus-tcp://10.0.0.1 a 3/4')).toBe('modbus-tcp://10.0.0.1 a 3/4')
  })
  it('sin hora: lo suyo se cuenta desde que contestó, y se sigue sabiendo que no la tiene', () => {
    const m = deMentira(), l = new LinkAbierto({ id: 'x', camino: 'ventana', nombre: 'x', conexion: m.conexion }), t0 = Date.now()
    m.di().vista(vista({ reloj: { enHora: false }, ts: '1970-01-01T00:01:00.000Z', desde: '1970-01-01T00:00:50.000Z', valores: { 'pv.potencia': { valor: 5, ts: '1970-01-01T00:00:57.000Z' } } }))
    const v = l.vista!
    expect(Math.abs(Date.parse(v.ts) - t0)).toBeLessThan(500)
    expect(Date.parse(v.ts) - Date.parse(v.valores['pv.potencia']!.ts)).toBe(3000)
    expect(v.reloj).toEqual({ enHora: false })
    expect(correr({ dice: 'desde', n: 3, ts: '1970-01-01T00:00:00.000Z' }, 1000)).toEqual({ dice: 'desde', n: 3, ts: '1970-01-01T00:00:01.000Z' })
  })
  it('la prueba no da por bueno lo que no pudo ver, y una escritura la suspende', async () => {
    const corre = async (funcion: number | null) => {
      const m = deMentira(), l = new LinkAbierto({ id: 'x', camino: 'ventana', nombre: 'x', conexion: m.conexion }), r: Resultado[] = []
      m.di().vista(vista())
      const fin = probar(l, null, (x) => r.push(x))
      if (funcion !== null) m.di().tramas([trama({ funcion })])
      m.di().vista(vista({ vueltas: { buenas: 4, mudas: 0, mezcladas: 0 }, valores: { 'pv.potencia': { valor: 1, ts: '2026-01-01T12:00:09.000Z' } } }))
      await fin
      return Object.fromEntries(r.map((x) => [x.que, x.bien]))
    }
    expect(await corre(6)).toMatchObject({ 'Solo lee': false, 'Reconoce el protocolo': false, 'Cumple el ritmo': null })
    expect(await corre(3)).toMatchObject({ 'Solo lee': true, 'Lee el inversor': true })
    expect(await corre(null)).toMatchObject({ 'Solo lee': null })
  })
})

it('un protocolo no puede llevar una función de escritura', () => {
  expect(FUNCIONES_LECTURA).toEqual([3, 4])
  const bueno = cargarPerfiles().find((p) => p.id === 'deye')!
  for (const f of [5, 6, 15, 16, 22, 23]) {
    expect(Perfil.safeParse({ ...bueno, registros: bueno.registros.map((r, i) => (i ? r : { ...r, funcion: f })) }).success).toBe(false)
    expect(Perfil.safeParse({ ...bueno, comunicacion: { ...bueno.comunicacion, funciones: [f] } }).success).toBe(false)
    expect(Perfil.safeParse({ ...bueno, bloques: [{ funcion: f, direccion: 0, cantidad: 1 }] }).success).toBe(false)
  }
})

describe('el servidor de la app, con el emulador y el Link de verdad', () => {
  let b: Banco, datos: string, falso: Server, puertoFalso = 0, url = ''
  const abiertas: ServerResponse[] = []
  const pide = async (ruta: string, metodo = 'GET', x?: unknown) => { const r = await fetch(url + ruta, { method: metodo, ...(x !== undefined && { body: JSON.stringify(x) }) }); return { codigo: r.status, dato: await r.json() as any } }
  beforeAll(async () => {
    datos = mkdtempSync(join(tmpdir(), 'banco-'))
    falso = createServer((req, res) => { if (req.url !== '/vivo') return void res.writeHead(404).end(); res.writeHead(200, { 'content-type': 'text/event-stream' }).write(`event: estado\ndata: ${JSON.stringify(vista({ origen: 'real' }))}\n\n`); abiertas.push(res) })
    await new Promise<void>((ok) => falso.listen(0, '127.0.0.1', ok))
    puertoFalso = (falso.address() as { port: number }).port
    b = await abrir({ datos })
    url = `http://127.0.0.1:${b.puerto}`
  }, 60_000)
  afterAll(async () => { await b?.parar(); falso.closeAllConnections(); falso.close(); rmSync(datos, { recursive: true, force: true }) }, 30_000)

  it('los emulados salen como un Link más, sin sus claves', async () => {
    await hasta(() => [...b.links.values()].every((l) => l.vista !== null))
    const { dato } = await pide('/links'), texto = JSON.stringify(dato)
    expect(dato.links.map((l: { camino: string }) => l.camino)).toEqual(['emulado', 'emulado', 'emulado'])
    expect(dato.sinEmular).toBeNull()
    for (const l of dato.links) {
      expect(l.vista.origen).toBe('emulado')
      const suya = JSON.parse(readFileSync(join(datos, 'links', l.id, 'identidad.json'), 'utf8'))
      expect(l.vista.link).toBe(suya.linkId)
      expect(texto).not.toContain(suya.clave)
    }
  })
  it('se añade uno de esta máquina, se recuerda y se quita; los emulados no', async () => {
    const r = await pide('/links', 'POST', { puerto: puertoFalso, nombre: 'De prueba' }), id = r.dato.id
    expect(r.codigo).toBe(200)
    await hasta(() => b.links.get(id)!.vista !== null)
    expect((await pide(`/links/${id}`)).dato.vista.origen).toBe('real')
    expect(JSON.parse(readFileSync(join(datos, 'links.json'), 'utf8'))).toEqual([{ puerto: puertoFalso, nombre: 'De prueba' }])
    expect((await pide('/links', 'POST', { puerto: puertoFalso })).codigo).toBe(409)
    expect((await pide('/links', 'POST', { puerto: b.puerto })).codigo).toBe(409)
    for (const x of [{ puerto: 80 }, { puerto: 'x' }, { puerto: 9000, host: '10.0.0.1' }, null]) expect((await pide('/links', 'POST', x)).codigo).toBe(400)
    // Se fue: lo último sigue, pero no como de ahora.
    abiertas.forEach((x) => x.destroy())
    await hasta(() => b.links.get(id)!.ficha.esta === false)
    expect((await pide(`/links/${id}`, 'DELETE')).codigo).toBe(200)
    expect((await pide('/links/casa-deye', 'DELETE')).codigo).toBe(409)
    expect((await pide('/links/casa-deye/estado')).codigo).toBe(404)
  })
  it('otra web no puede tocar nada', async () => {
    const r = await fetch(`${url}/links`, { method: 'POST', headers: { origin: 'https://malo.test' }, body: JSON.stringify({ puerto: 9000 }) })
    expect(r.status).toBe(403)
  })
  it('los ocho protocolos, con sus fuentes, y ponerlo en una planta es lo que luego lee el Link', async () => {
    const { dato: l } = await pide('/protocolos')
    expect(l.equipos).toHaveLength(8)
    expect(l.equipos.filter((p: { plantas: unknown[] }) => !p.plantas.length).map((p: { id: string }) => p.id)).toEqual(['senergy'])
    const { dato: xts } = await pide('/protocolos/weco-xts')
    expect(xts).toMatchObject({ hereda: 'senergy', confidencial: true, vistos: [{ modelo: 'XTS-8K' }], vias: ['rs485', 'bluetooth'] })
    expect(xts.versiones[0].version).toBe(xts.version)
    expect((await pide('/protocolos/nada')).codigo).toBe(404)
    expect((await pide('/protocolos/deye', 'POST', {})).codigo).toBe(405)

    await pide('/plantas/casa-deye', 'POST', { combinacion: 'weco' })
    await hasta(() => { const v = b.links.get('casa-deye')!.vista; return v?.fase === 'leyendo' && v.equipo?.perfil === 'weco-xt' }, 100_000)
    expect((await pide('/links/casa-deye/perfil')).dato.id).toBe('weco-xt')
    expect(b.emulador.puestos.get('casa-deye')!.puerto!.cuentas.escrituras).toBe(0)
  }, 120_000)
})
