/** Lo que se corrige de una visita abierta: hallazgos, equipos que no están en el catálogo y soltarla. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cargar } from '../src/consultas/agenda.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), rafael = idDemo('tecnico'), yeison = randomUUID()
let e: Entorno
let admin: string, tecnico: string, otro: string, cliente: string

beforeAll(async () => {
  e = await crearEntorno()
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  await e.ctx.bd.insert(t.usuarios).values({ id: yeison, nombre: 'Yeison Demo', correo: 'yeison@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: yeison })
  otro = (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: 'yeison@demo.electsun.test', clave: CLAVE } })).token
}, 120_000)
afterAll(() => e.cerrar())

const visitar = async (tecnicoId = rafael) => (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: '2026-12-27T14:00:00Z', tecnicoId } })).id
const ver = (id: string, token = tecnico) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })
const averia = { tipo: 'averia', severidad: 'media', titulo: 'Conector flojo', descripcion: 'En el string 2' }
const anotar = (v: string, x: object = {}, token = tecnico) => e.pedir<Api.Hallazgo & { codigo: string }>('POST', `/visitas/${v}/hallazgos`, { token, cuerpo: { ...averia, ...x } })
const corregir = (h: string, cuerpo: object, token = tecnico) => e.pedir<Api.Hallazgo & { codigo: string }>('PUT', `/hallazgos/${h}`, { token, cuerpo })
const quitar = (h: string, token = tecnico) => e.pedir<{ codigo: string; mensaje: string }>('DELETE', `/hallazgos/${h}`, { token })
/** Como queda al enviarla o cerrarla, sin tener que rellenar la hoja entera. */
const poner = (v: string, estado: Api.VisitaResumen['estado']) => e.ctx.bd.update(t.visitas).set({ estado, enviada: e.ctx.ahora() }).where(eq(t.visitas.id, v))

describe('hallazgos de una visita abierta', () => {
  it('se corrige y se quita con el identificador del teléfono, y repetir no cambia nada', async () => {
    const v = await visitar(), id = randomUUID()
    for (let n = 0; n < 2; n++) expect((await anotar(v, { clienteId: id, queda: 'pendiente' })).cuerpo).toMatchObject({ id, queda: 'pendiente', campo: null })
    for (let n = 0; n < 2; n++) expect((await corregir(id, { severidad: 'alta', titulo: 'Conector quemado', queda: 'aqui' })).cuerpo).toMatchObject({ id, severidad: 'alta', titulo: 'Conector quemado', descripcion: averia.descripcion, queda: 'aqui' })
    expect((await corregir(id, { queda: null })).cuerpo.queda).toBeNull()
    expect((await ver(v)).hallazgos).toHaveLength(1)
    for (let n = 0; n < 2; n++) expect((await quitar(id)).estado).toBe(200)
    expect((await ver(v)).hallazgos).toEqual([])
    // El envío que se quedó por el camino no lo revive.
    expect(await anotar(v, { clienteId: id })).toMatchObject({ estado: 409, cuerpo: { codigo: 'quitado' } })
    expect((await corregir(id, { titulo: 'x' })).estado).toBe(404)
    expect((await quitar(randomUUID())).estado).toBe(404)
  })

  it('un identificador repetido en otra visita no pisa el de la primera', async () => {
    const [a, b] = [await visitar(), await visitar()], clienteId = randomUUID()
    const uno = (await anotar(a, { clienteId })).cuerpo, dos = (await anotar(b, { clienteId, titulo: 'Otro' })).cuerpo
    expect(uno.id).toBe(clienteId)
    expect(dos.id).not.toBe(clienteId)
    expect((await anotar(b, { clienteId, titulo: 'Otro' })).cuerpo.id).toBe(dos.id)
    expect((await ver(a)).hallazgos.map((h) => h.titulo)).toEqual([averia.titulo])
  })

  it('las fotos del que se quita se quedan en la visita', async () => {
    const v = await visitar(), h = (await anotar(v)).cuerpo.id
    const [f] = await e.ctx.bd.insert(t.fotos).values({ visitaId: v, campo: `hallazgo:${h}`, hallazgoId: h, tipo: 'danio', rotulo: '', tomada: e.ctx.ahora(), sha256: 'x', archivo: 'x.jpg' } as typeof t.fotos.$inferInsert).returning()
    expect((await ver(v)).hallazgos[0]!.fotos.map((x) => x.id)).toEqual([f!.id])
    expect((await quitar(h)).estado).toBe(200)
    expect((await ver(v)).fotos.map((x) => [x.id, x.campo])).toEqual([[f!.id, null]])
  })

  it('solo quien la lleva; enviada, solo la oficina; cerrada, nadie', async () => {
    const v = await visitar(), h = (await anotar(v)).cuerpo.id
    expect(await corregir(h, { titulo: 'x' }, otro)).toMatchObject({ estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } })
    expect(await quitar(h, otro)).toMatchObject({ estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } })
    expect((await quitar(h, cliente)).estado).toBe(403)
    await poner(v, 'pendiente_validacion')
    expect(await corregir(h, { titulo: 'x' })).toMatchObject({ estado: 409, cuerpo: { codigo: 'enviada' } })
    expect(await quitar(h)).toMatchObject({ estado: 409, cuerpo: { codigo: 'enviada' } })
    expect((await corregir(h, { titulo: 'De la oficina' }, admin)).cuerpo.titulo).toBe('De la oficina')
    // De qué equipo es se sigue pudiendo decir después, como antes.
    expect((await corregir(h, { equipoId: null })).estado).toBe(200)
    await poner(v, 'cerrada')
    expect(await quitar(h, admin)).toMatchObject({ estado: 409, cuerpo: { codigo: 'bloqueada' } })
  })

  it('el cotizado y el que ya tiene visita no se borran, y se dice por qué', async () => {
    const cotizado = await quitar(idDemo('a:mejora'), admin)
    expect(cotizado).toMatchObject({ estado: 409, cuerpo: { codigo: 'cotizado' } })
    expect(cotizado.cuerpo.mensaje).toContain('cotización')
    expect(await corregir(idDemo('a:mejora'), { titulo: 'x' }, admin)).toMatchObject({ estado: 409, cuerpo: { codigo: 'cotizado' } })
    const v = await visitar(), h = (await anotar(v)).cuerpo.id
    await e.ok('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2026-12-28T14:00:00Z', hallazgoId: h } })
    expect(await quitar(h)).toMatchObject({ estado: 409, cuerpo: { codigo: 'con_visita' } })
  })

  it('el que sale de una pregunta dice de cuál, y se quita corrigiéndola', async () => {
    const v = await visitar()
    const r = await e.ok<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { sin_fallas: false, recomendacion: 'Poner un protector.' } } })
    const falla = r.hallazgos.find((h) => h.campo === 'sin_fallas')!, mejora = r.hallazgos.find((h) => h.campo === 'recomendacion')!
    expect((await corregir(falla.id, { severidad: 'baja', queda: 'aqui' })).cuerpo).toMatchObject({ severidad: 'baja', queda: 'aqui', campo: 'sin_fallas' })
    expect((await corregir(mejora.id, { severidad: 'media' })).estado).toBe(200)
    expect(await corregir(mejora.id, { titulo: 'x' })).toMatchObject({ estado: 409, cuerpo: { codigo: 'sale_de_pregunta' } })
    expect(await quitar(falla.id)).toMatchObject({ estado: 409, cuerpo: { codigo: 'sale_de_pregunta' } })
    const corregida = await e.ok<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { sin_fallas: true } } })
    expect(corregida.hallazgos.map((h) => [h.campo, h.severidad])).toEqual([['recomendacion', 'media']])
  })

  it('lo que quedó arreglado allí no pide volver, y al cerrar se da por resuelto', async () => {
    const v = await visitar(), [aqui, falta] = [(await anotar(v, { severidad: 'alta', queda: 'aqui' })).cuerpo.id, (await anotar(v, { titulo: 'Inversor ruidoso', queda: 'pendiente' })).cuerpo.id]
    await poner(v, 'pendiente_validacion')
    const pide = async () => (await cargar(e.ctx)).agenda.motivos.map((m) => m.id)
    expect(await pide()).toContain(`hallazgo:${falta}`)
    expect(await pide()).not.toContain(`hallazgo:${aqui}`)
    expect((await e.pedir('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Prueba' } })).estado).toBe(200)
    expect(Object.fromEntries((await ver(v)).hallazgos.map((h) => [h.id, h.estado]))).toEqual({ [aqui]: 'resuelto', [falta]: 'abierto' })
  })
})

describe('lo que puso el inversor', () => {
  it('lo ven el técnico y la oficina, y deja de serlo al corregirlo', async () => {
    const v = await visitar()
    await e.ctx.bd.update(t.visitas).set({ delInversor: ['pico_potencia', 'irradiancia'] }).where(eq(t.visitas.id, v))
    expect((await ver(v)).delInversor).toEqual(['pico_potencia', 'irradiancia'])
    expect((await e.ok<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { pico_potencia: 3.2 } } })).delInversor).toEqual(['irradiancia'])
    expect(await ver(idDemo('a:preventiva'), cliente)).not.toHaveProperty('delInversor')
  })
})

describe('un equipo que no está en el catálogo', () => {
  it('se cambia por lo que dice su placa: entra en la ficha sin potencia inventada', async () => {
    const v = await visitar(), antes = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })
    const inversor = antes.equipos.find((x) => x.tipo === 'inversor')!, clienteId = randomUUID()
    const cambio = { accion: 'reemplazado', equipoId: inversor.id, catalogoId: null, modelo: 'HX-5000 Plus', serie: 'DEMO-9', clienteId }
    const mal = async (x: object) => (await e.pedir('POST', `/visitas/${v}/cambios`, { token: tecnico, cuerpo: x })).cuerpo.codigo
    expect(await mal({ ...cambio, modelo: null })).toBe('cambio_invalido')
    expect(await mal({ ...cambio, catalogoId: 'eq-inv-luxpower-8k' })).toBe('cambio_invalido')
    expect(await mal({ ...cambio, tipo: 'bateria' })).toBe('cambio_invalido')
    expect(await mal({ accion: 'agregado', equipoId: null, catalogoId: null, modelo: 'Caja' })).toBe('cambio_invalido')
    for (let n = 0; n < 2; n++) {
      const r = await e.ok<Api.Visita>('POST', `/visitas/${v}/cambios`, { token: tecnico, cuerpo: cambio })
      expect(r.cambios).toHaveLength(1)
      expect(r.cambios[0]).toMatchObject({ id: clienteId, catalogoId: null, modelo: 'HX-5000 Plus', marca: null, tipo: 'inversor', descripcion: expect.stringMatching(/→ HX-5000 Plus$/) })
    }
    await e.ok('POST', `/visitas/${v}/cambios`, { token: tecnico, cuerpo: { accion: 'agregado', equipoId: null, catalogoId: null, tipo: 'otro', marca: 'Marca Ficticia', modelo: 'Protector X' } })
    await poner(v, 'pendiente_validacion')
    expect((await e.pedir('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Prueba' } })).estado).toBe(200)
    const s = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })
    expect(s.equipos.find((x) => x.tipo === 'inversor')).toMatchObject({ catalogoId: null, marca: '', modelo: 'HX-5000 Plus', serie: 'DEMO-9', ficha: [] })
    expect(s.equipos.find((x) => x.modelo === 'Protector X')).toMatchObject({ tipo: 'otro', marca: 'Marca Ficticia' })
    expect(s.potenciaInversorKw).toBeNull()
    expect(s.potenciaKwp).toBe(antes.potenciaKwp)
    // La ficha, la flota y las listas siguen saliendo.
    for (const ruta of [`/sistemas/${casa}/ficha`, '/flota', '/listas/equipos', `/sistemas/${casa}/rendimiento`]) expect((await e.pedir('GET', ruta, { token: admin })).estado, ruta).toBe(200)
  })
})
