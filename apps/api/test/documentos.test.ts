/** Los documentos de un sistema: qué se admite, quién ve cada uno, bajarlos y que el archivo no sobreviva a su fila. */
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { pdfDeEjemplo } from '../src/datos/documentos-demo.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string, compa: string, ajeno: string
const casa = idDemo('casa-hibrida'), PDF = pdfDeEjemplo(['Plano (prueba)', 'Línea con ñ y (paréntesis)'])
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const formulario = (datos: Buffer | null, x: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(x)) f.append(k, v)
  if (datos) f.append('archivo', new Blob([new Uint8Array(datos)]), 'x')
  return f
}
const subir = (x: Record<string, string>, token = admin, datos: Buffer | null = PDF, sistema = casa) =>
  e.pedir<Api.Documento>('POST', `/sistemas/${sistema}/documentos`, { token, cuerpo: formulario(datos, x) })
const lista = (token: string) => e.ok<Api.Documento[]>('GET', `/sistemas/${casa}/documentos`, { token })
const nombres = async (token: string) => (await lista(token)).map((d) => d.nombre).sort()
const bajar = (id: string, token?: string, q = '') => e.pedir('GET', `/documentos/${id}${q}`, { token })
const archivos = () => readdirSync(join(e.carpeta, 'documentos')).length

beforeAll(async () => {
  e = await crearEntorno()
  const [otro] = await e.ctx.bd.insert(t.usuarios).values([
    { nombre: 'Compañero Demo', correo: 'compa@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) },
    { nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) },
  ]).returning()
  await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: otro!.id })
  ;[cliente, tecnico, admin, compa, ajeno] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador'), await acceder('compa@demo.electsun.test'), await acceder('libre@demo.electsun.test')]
}, 60_000)
afterAll(() => e.cerrar())

describe('quién los ve', () => {
  it('la demostración trae uno de cada clase, y cada cuenta ve los suyos', async () => {
    expect(await nombres(cliente)).toEqual(['Garantía del inversor', 'Plan Cuidado', 'Plano del techo'])
    expect(await nombres(tecnico)).toEqual(['Esquema de conexión del respaldo', 'Garantía del inversor', 'Plano del techo'])
    expect(await nombres(admin)).toHaveLength(4)
  })

  it('el que no se ve tampoco se baja, se cambia ni se quita: no existe', async () => {
    const plan = idDemo('documento:contrato'), esquema = idDemo('documento:esquema')
    expect((await bajar(plan, tecnico)).estado).toBe(404)
    expect((await bajar(esquema, cliente)).estado).toBe(404)
    expect((await e.pedir('PUT', `/documentos/${plan}`, { token: tecnico, cuerpo: { nombre: 'x' } })).estado).toBe(404)
    expect((await e.pedir('DELETE', `/documentos/${plan}`, { token: tecnico })).estado).toBe(404)
    // Ni el de una casa que no es suya, aunque lo vean todos.
    const plano = idDemo('documento:plano')
    expect((await bajar(plano, ajeno)).estado).toBe(404)
    expect((await bajar(plano, await acceder('cliente2@demo.electsun.test'))).estado).toBe(404)
    expect((await bajar(plano)).estado).toBe(401)
    expect((await bajar('no-es-un-id', admin)).estado).toBe(404)
    expect((await e.pedir('GET', `/sistemas/${casa}/documentos`, { token: ajeno })).estado).toBe(404)
  })

  it('dejar de enseñarlo vale desde ya', async () => {
    const d = (await subir({ nombre: 'Permiso', tipo: 'permiso', ve: 'todos' })).cuerpo
    expect((await bajar(d.id, cliente)).estado).toBe(200)
    await e.ok('PUT', `/documentos/${d.id}`, { token: admin, cuerpo: { ve: 'oficina' } })
    expect([(await bajar(d.id, cliente)).estado, (await bajar(d.id, tecnico)).estado, (await bajar(d.id, admin)).estado]).toEqual([404, 404, 200])
    await e.ok('DELETE', `/documentos/${d.id}`, { token: admin })
  })
})

describe('subirlos', () => {
  it('un PDF llega tal cual, con su nombre, y sin que nadie lo guarde por el camino', async () => {
    const d = (await subir({ nombre: 'Plano nº 2: "azotea"/sur.pdf', tipo: 'plano', ve: 'todos' }, tecnico)).cuerpo
    expect(d).toMatchObject({ tipo: 'plano', ve: 'todos', formato: 'pdf', bytes: PDF.length, subidoPor: 'Rafael Demo', editable: true, url: `/api/documentos/${d.id}` })
    const { respuesta: r } = await bajar(d.id, cliente)
    expect(r.rawPayload.equals(PDF)).toBe(true)
    expect(r.headers).toMatchObject({ 'content-type': 'application/pdf', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' })
    expect(r.headers['content-disposition']).toBe(`attachment; filename="documento.pdf"; filename*=UTF-8''${encodeURIComponent('Plano nº 2 azotea sur.pdf')}`)
    expect((await bajar(d.id, cliente, '?ver=1')).respuesta.headers['content-disposition']).toMatch(/^inline;/)
    await e.ok('DELETE', `/documentos/${d.id}`, { token: tecnico })
  })

  it('una imagen se guarda limpia, sin dónde se tomó', async () => {
    const foto = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#888' } }).withExif({ IFD3: { GPSLatitude: '18/1 28/1 0/1' } }).jpeg().toBuffer()
    expect((await sharp(foto).metadata()).exif).toBeDefined()
    const d = (await subir({ nombre: 'Etiqueta', ve: 'equipo' }, tecnico, foto)).cuerpo
    expect(d).toMatchObject({ formato: 'imagen', tipo: 'otro' })
    const { respuesta: r } = await bajar(d.id, tecnico)
    expect(r.headers['content-type']).toBe('image/jpeg')
    expect((await sharp(r.rawPayload).metadata()).exif).toBeUndefined()
    expect(r.rawPayload.length).toBe(d.bytes)
    await e.ok('DELETE', `/documentos/${d.id}`, { token: tecnico })
  })

  it('lo que no es un PDF ni una imagen no entra, ni deja nada en el disco', async () => {
    const antes = archivos(), ok = { nombre: 'x', ve: 'todos' }
    expect((await subir(ok, admin, Buffer.from('<html><script>1</script></html>'))).estado).toBe(415)
    expect((await subir(ok, admin, PDF.subarray(0, PDF.length - 60))).estado).toBe(415)
    expect((await subir(ok, admin, Buffer.concat([Buffer.from('MZ'), PDF]))).estado).toBe(415)
    expect((await subir(ok, admin, null)).estado).toBe(400)
    // Quién lo ve hay que decirlo.
    for (const mal of [{ nombre: 'x' }, { nombre: ' ', ve: 'todos' }, { nombre: 'x', ve: 'cualquiera' }, { ...ok, tipo: 'raro' }, { ...ok, clienteId: '1' }]) expect((await subir(mal as never)).estado, JSON.stringify(mal)).toBe(400)
    expect((await subir(ok, admin, Buffer.alloc(16 * 1024 * 1024, 1))).estado).toBe(413)
    expect((await e.pedir('POST', `/sistemas/${casa}/documentos`, { token: admin, cuerpo: ok })).estado).toBe(400)
    expect(archivos()).toBe(antes)
  })

  it('el cliente no sube, y el técnico no guarda lo que luego no vería', async () => {
    expect((await subir({ nombre: 'x', ve: 'todos' }, cliente)).estado).toBe(403)
    for (const ve of ['con_importes', 'oficina']) expect((await subir({ nombre: 'x', ve }, tecnico)).estado, ve).toBe(403)
    expect((await subir({ nombre: 'x', ve: 'todos' }, ajeno)).estado).toBe(404)
  })

  it('repetir la subida no lo duplica, ni dos a la vez', async () => {
    const antes = archivos(), x = { nombre: 'Manual', tipo: 'manual', ve: 'equipo', clienteId: randomUUID() }
    const [a, b] = await Promise.all([subir(x, tecnico), subir(x, tecnico)])
    const c = await subir(x, tecnico)
    expect(new Set([a, b, c].map((r) => r.cuerpo.id)).size).toBe(1)
    expect(archivos()).toBe(antes + 1)
    await e.ok('DELETE', `/documentos/${a.cuerpo.id}`, { token: tecnico })
    expect(archivos()).toBe(antes)
  })
})

describe('cambiarlos y quitarlos', () => {
  it('quien lo subió o la oficina; otro técnico solo lo ve', async () => {
    const d = (await subir({ nombre: 'Medidas', ve: 'equipo' }, tecnico)).cuerpo
    expect((await lista(compa)).find((x) => x.id === d.id)).toMatchObject({ editable: false })
    expect((await e.pedir('PUT', `/documentos/${d.id}`, { token: compa, cuerpo: { nombre: 'x' } })).estado).toBe(403)
    expect((await e.pedir('DELETE', `/documentos/${d.id}`, { token: compa })).estado).toBe(403)
    expect(await e.ok('PUT', `/documentos/${d.id}`, { token: tecnico, cuerpo: { nombre: 'Medidas del techo', tipo: 'plano' } })).toMatchObject({ nombre: 'Medidas del techo', tipo: 'plano', ve: 'equipo' })
    expect((await e.pedir('PUT', `/documentos/${d.id}`, { token: tecnico, cuerpo: { ve: 'oficina' } })).estado).toBe(403)
    expect((await e.pedir('PUT', `/documentos/${d.id}`, { token: tecnico, cuerpo: {} })).estado).toBe(400)
    const [f] = await e.ctx.bd.select().from(t.documentos).where(eq(t.documentos.id, d.id))
    expect(await e.ok('DELETE', `/documentos/${d.id}`, { token: admin })).toBeNull()
    expect(existsSync(join(e.carpeta, 'documentos', f!.archivo))).toBe(false)
    expect((await bajar(d.id, admin)).estado).toBe(404)
  })

  it('volver a sembrar no deja archivos sueltos', async () => {
    const antes = archivos()
    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2 })
    expect(archivos()).toBe(antes)
    expect((await e.ctx.bd.select().from(t.documentos)).length).toBe(antes)
  }, 60_000)
})
