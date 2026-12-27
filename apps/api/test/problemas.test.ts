/** «Algo va mal»: se apunta una vez, con tope por persona; lo leen la oficina y los administradores, y nadie más. */
import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, consultas, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string, oficina: string, otro: string
const casa = idDemo('casa-hibrida')
let FOTO: Buffer

const aparato: Api.AparatoDeProblema = { agente: 'Navegador de prueba', ancho: 390, alto: 844, tema: 'noche', conSenal: false, version: 'abc1234' }
const uno = (x: Partial<Api.NuevoProblema> = {}): Api.NuevoProblema => ({
  clienteId: randomUUID(), texto: 'No guarda la foto', pantalla: `/sistemas/${casa}`, sistemaId: casa, visitaId: null, cuando: '2026-12-26T12:00:00.000Z', aparato,
  errores: [{ tipo: 'peticion', cuando: '2026-12-26T11:59:00.000Z', que: 'POST /visitas/:id/fotos', codigo: 500, veces: 2 }], ...x,
})
const formulario = (datos: unknown, foto?: Buffer) => {
  const f = new FormData()
  f.append('datos', typeof datos === 'string' ? datos : JSON.stringify(datos))
  if (foto) f.append('archivo', new Blob([new Uint8Array(foto)]), 'x.jpg')
  return f
}
const contar = (datos: unknown, token = tecnico, foto?: Buffer) => e.pedir<{ id: string } & { codigo: string }>('POST', '/problemas', { token, cuerpo: formulario(datos, foto) })
const lista = (q = '', token = admin) => e.ok<Api.PaginaProblemas>('GET', `/problemas${q}`, { token })
const marcar = (id: string, arreglado: boolean, token = admin) => e.pedir<Api.ProblemaContado>('PUT', `/problemas/${id}`, { token, cuerpo: { arreglado } })
const archivos = () => { try { return readdirSync(join(e.carpeta, 'problemas')).length } catch { return 0 } }

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente'); tecnico = await e.entrar('tecnico'); admin = await e.entrar('administrador')
  const clave = await cifrar(CLAVE)
  // La de oficina: mismo rol que un administrador, sin dar ni quitar accesos.
  await e.ctx.bd.insert(t.usuarios).values([
    { nombre: 'Oficina Ficticia', correo: 'oficina@demo.electsun.test', rol: 'administrador', claveHash: clave, daAccesos: false },
    { nombre: 'Técnico Dos', correo: 'dos@demo.electsun.test', rol: 'tecnico', claveHash: clave },
  ])
  const acceder = async (correo: string) => (await e.ok('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token as string
  oficina = await acceder('oficina@demo.electsun.test'); otro = await acceder('dos@demo.electsun.test')
  FOTO = await sharp({ create: { width: 30, height: 20, channels: 3, background: '#123456' } }).withExif({ IFD0: { Copyright: 'con datos dentro' } }).jpeg().toBuffer()
})
afterAll(() => e.cerrar())
beforeEach(async () => { await e.ctx.bd.delete(t.problemas) })

describe('contar', () => {
  it('lo cuentan el técnico, la oficina y el administrador; el cliente no', async () => {
    for (const token of [tecnico, oficina, admin]) expect((await contar(uno(), token)).estado).toBe(200)
    expect((await contar(uno(), cliente)).estado).toBe(403)
    expect((await lista()).filas.map((p) => p.rol).sort()).toEqual(['administrador', 'administrador', 'tecnico'])
  })

  it('el mismo envío dos veces es uno, con una sola foto', async () => {
    const n = uno(), antes = archivos()
    const a = await contar(n, tecnico, FOTO), b = await contar(n, tecnico, FOTO)
    expect([a.estado, b.estado, a.cuerpo.id, b.cuerpo.id]).toEqual([200, 200, n.clienteId, n.clienteId])
    expect((await lista()).totalFilas).toBe(1)
    expect(archivos()).toBe(antes + 1)
  })

  it('a la vez, también es uno y no sobra ninguna foto', async () => {
    const n = uno(), antes = archivos()
    expect((await Promise.all([contar(n, tecnico, FOTO), contar(n, tecnico, FOTO), contar(n, tecnico, FOTO)])).map((r) => r.estado)).toEqual([200, 200, 200])
    expect((await lista()).totalFilas).toBe(1)
    expect(archivos()).toBe(antes + 1)
  })

  it('el identificador de otro no se puede reusar para pisarlo', async () => {
    const n = uno()
    await contar(n)
    expect((await contar({ ...n, texto: 'Otra cosa' }, otro)).estado).toBe(409)
    expect((await lista()).filas.map((p) => p.texto)).toEqual(['No guarda la foto'])
  })

  it('veinte por persona y hora: el siguiente espera, el repetido no gasta y otra persona sigue pudiendo', async () => {
    const primero = uno()
    expect((await contar(primero)).estado).toBe(200)
    for (let i = 1; i < 20; i++) expect((await contar(uno())).estado).toBe(200)
    const de_mas = await contar(uno(), tecnico, FOTO), antes = archivos()
    expect([de_mas.estado, de_mas.cuerpo.codigo]).toEqual([429, 'demasiados_problemas'])
    expect(archivos()).toBe(antes)
    expect((await contar(primero)).estado).toBe(200)
    expect((await contar(uno(), otro)).estado).toBe(200)
    e.reloj.t += 3_600_001
    expect((await contar(uno())).estado).toBe(200)
  })

  it.each([
    ['una dirección con lo de detrás de ?', uno({ pantalla: '/acceso?c=codigo-secreto' })],
    ['una dirección con lo de detrás de #', uno({ pantalla: '/sistemas#clave' })],
    ['una dirección entera', uno({ pantalla: 'https://demo.electsun.test/sistemas' })],
    ['un campo de más, como el cuerpo de una petición', { ...uno(), cuerpo: '{"clave":"x"}' }],
    ['un error con lo que se envió', uno({ errores: [{ tipo: 'peticion', cuando: '2026-12-26T11:59:00.000Z', que: 'POST /sesion', codigo: 401, veces: 1, enviado: 'x' } as unknown as Api.ErrorVisto] })],
    ['un texto sin tope', uno({ texto: 'a'.repeat(2001) })],
    ['nada escrito', uno({ texto: '   ' })],
    ['demasiados errores', uno({ errores: Array.from({ length: 21 }, () => uno().errores[0]!) })],
    ['un error sin tope', uno({ errores: [{ ...uno().errores[0]!, que: 'a'.repeat(201) }] })],
    ['un aparato sin tope', uno({ aparato: { ...aparato, agente: 'a'.repeat(301) } })],
  ])('no entra %s', async (_que, datos) => {
    expect((await contar(datos)).estado).toBe(400)
    expect((await lista()).totalFilas).toBe(0)
  })

  it('no entra lo que no es un formulario, un JSON roto ni un archivo que no es una foto', async () => {
    expect((await e.pedir('POST', '/problemas', { token: tecnico, cuerpo: uno() })).estado).toBe(400)
    expect((await contar('{roto')).estado).toBe(400)
    expect((await contar(uno(), tecnico, Buffer.from('no soy una foto'))).estado).toBe(415)
    expect((await lista()).totalFilas).toBe(0)
  })

  it('la hora nunca queda en el futuro', async () => {
    await contar(uno({ cuando: '2027-03-01T00:00:00.000Z' }))
    expect(Date.parse((await lista()).filas[0]!.cuando)).toBe(e.reloj.t)
  })
})

describe('leer', () => {
  it('solo la oficina y los administradores: ni el técnico que lo contó', async () => {
    const id = (await contar(uno(), tecnico, FOTO)).cuerpo.id
    for (const token of [tecnico, cliente]) {
      expect((await e.pedir('GET', '/problemas', { token })).estado).toBe(403)
      expect((await marcar(id, true, token)).estado).toBe(403)
      expect((await e.pedir('GET', `/problemas/${id}/foto`, { token })).estado).toBe(404)
    }
    expect((await e.pedir('GET', `/problemas/${id}/foto`)).estado).toBe(401)
    for (const token of [admin, oficina]) {
      const p = (await lista('', token)).filas[0]!
      expect(p.foto).toBe(`/api/problemas/${id}/foto`)
      expect((await e.pedir('GET', `/problemas/${id}/foto`, { token })).estado).toBe(200)
    }
  })

  it('llega con todo: quién, cuándo, dónde, el aparato y los errores', async () => {
    const n = uno()
    await contar(n)
    const [p] = (await lista()).filas
    expect(p).toMatchObject({ id: n.clienteId, rol: 'tecnico', texto: n.texto, pantalla: n.pantalla, sistemaId: casa, sistema: 'Villa Naco', cuando: n.cuando, aparato, errores: n.errores, foto: null, arreglado: null })
    expect(p!.quien.length).toBeGreaterThan(2)
  })

  it('de una visita se dice su sistema', async () => {
    const visita = idDemo('a:preventiva')
    await contar(uno({ pantalla: `/visita/${visita}`, sistemaId: null, visitaId: visita }))
    expect((await lista()).filas[0]).toMatchObject({ visitaId: visita, sistema: 'Villa Naco' })
  })

  it('la foto se guarda aparte y sin lo que traía dentro', async () => {
    const id = (await contar(uno(), tecnico, FOTO)).cuerpo.id
    const [f] = await e.ctx.bd.select().from(t.problemas).where(eq(t.problemas.id, id))
    expect((await sharp(FOTO).metadata()).exif).toBeDefined()
    expect((await sharp(await readFile(join(e.carpeta, 'problemas', f!.archivo!))).metadata()).exif).toBeUndefined()
  })

  it('«Arreglado», con su quién, y deshacerlo', async () => {
    const id = (await contar(uno())).cuerpo.id
    await contar(uno())
    const hecho = await marcar(id, true)
    expect(hecho.cuerpo.arreglado).toMatchObject({ cuando: new Date(e.reloj.t).toISOString() })
    // Marcado otra vez por otra persona: queda quien lo marcó primero.
    expect((await marcar(id, true, oficina)).cuerpo.arreglado).toEqual(hecho.cuerpo.arreglado)
    expect([(await lista()).quedan, (await lista()).totalFilas, (await lista('?estado=arreglados')).filas.map((p) => p.id)]).toEqual([1, 1, [id]])
    expect((await marcar(id, false)).cuerpo.arreglado).toBeNull()
    expect([(await lista()).quedan, (await lista('?estado=arreglados')).totalFilas]).toEqual([2, 0])
    expect((await marcar(randomUUID(), true)).estado).toBe(404)
    expect((await marcar('no-es-un-id', true)).estado).toBe(404)
  })

  it('con cientos: por páginas, de lo último a lo más viejo, y con las mismas consultas que con tres', async () => {
    const fila = (i: number) => ({ id: randomUUID(), quien: 'Persona', rol: 'tecnico' as const, texto: `n ${i}`, pantalla: '/', sistemaId: casa, cuando: new Date(e.reloj.t - i * 60_000), recibido: new Date(e.reloj.t), aparato, errores: [] })
    await e.ctx.bd.insert(t.problemas).values(Array.from({ length: 3 }, (_, i) => fila(i)))
    const pocas = await consultas(e, () => lista())
    await e.ctx.bd.insert(t.problemas).values(Array.from({ length: 400 }, (_, i) => fila(i + 3)))
    expect(await consultas(e, () => lista())).toBe(pocas)
    const a = await lista(), b = await lista('?pagina=2'), ultima = await lista('?pagina=9')
    expect([a.totalFilas, a.quedan, a.filas.length, ultima.filas.length]).toEqual([403, 403, 50, 3])
    expect([a.filas[0]!.texto, a.filas[49]!.texto, b.filas[0]!.texto]).toEqual(['n 0', 'n 49', 'n 50'])
    expect((await e.pedir('GET', '/problemas?porPagina=101', { token: admin })).estado).toBe(400)
  })
})
