/** Auditoría 4: lo hecho sin señal entra, y una visita que ya no es suya no devuelve la entrada a la casa. */
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { abrirAlerta } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), DIA = 86_400_000, HORA = 3_600_000, exId = randomUUID(), otroId = randomUUID()
let e: Entorno, admin: string, ex: string, otro: string, imagen: Buffer
const iso = (ms = 0) => new Date(e.reloj.t + ms).toISOString()
const entra = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const entrar = async () => { [admin, ex, otro] = [await e.entrar('administrador'), await entra('ex@demo.electsun.test'), await entra('otro@demo.electsun.test')] }
beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  imagen = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer()
  for (const [id, correo] of [[exId, 'ex@demo.electsun.test'], [otroId, 'otro@demo.electsun.test']] as const) await e.ctx.bd.insert(t.usuarios).values({ id, nombre: correo.split('@')[0]!, correo, rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  await entrar()
}, 120_000)
afterAll(() => e.cerrar())

const visitar = async (tecnicoId: string) => (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: iso(HORA), tecnicoId } })).id
const pasar = (id: string, tecnicoId: string | null) => e.ok('PUT', `/visitas/${id}`, { token: admin, cuerpo: { tecnicoId } })
const cancelar = (id: string) => e.ok('POST', `/visitas/${id}/cancelar`, { token: admin, cuerpo: { motivo: 'El cliente no puede' } })
const ve = async (token: string) => (await e.pedir('GET', `/sistemas/${casa}`, { token })).estado
const empezar = (id: string, token = ex, cuerpo: object = {}) => e.pedir<Api.Visita>('POST', `/visitas/${id}/empezar`, { token, cuerpo })
const suya = async (id: string) => (await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, id)))[0]!
const cuantas = async () => (await e.ctx.bd.select().from(t.visitas)).length
const subir = async (ruta: string, token: string, x: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(x)) f.set(k, v)
  f.set('archivo', new Blob([new Uint8Array(imagen)]), 'foto.jpg')
  return e.pedir<{ id: string; url: string; codigo?: string }>('POST', ruta, { token, cuerpo: f })
}
/** Todo lo que se puede pedir de una casa. */
const DE_LA_CASA = ['', '/ficha', '/instalacion', '/ahora', '/historia?periodo=dia', '/calle', '/bateria', '/series?claves=pv.potencia&periodo=dia', '/alertas', '/visitas', '/historial', '/fotos', '/salud']
const nadaDeLaCasa = async (token: string) => {
  for (const r of DE_LA_CASA) expect([r, (await e.pedir('GET', `/sistemas/${casa}${r}`, { token })).estado]).toEqual([r, 404])
  expect((await e.pedir('POST', `/sistemas/${casa}/acceso`, { token })).estado).toBe(404)
  expect(await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token })).toEqual([])
}

describe('I1. Una visita vieja no devuelve la entrada', () => {
  it('pasada a otro y cerrada: un año después no se abre ninguna, por ninguna puerta', async () => {
    const v = await visitar(exId); await pasar(v, otroId)
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', enviada: e.ctx.ahora(), cerrada: e.ctx.ahora() }).where(eq(t.visitas.id, v))
    e.reloj.t += 370 * DIA; await entrar()
    const antes = await cuantas(), no = { estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } }
    expect(await empezar(v)).toMatchObject(no)
    expect(await e.pedir('PUT', `/visitas/${v}/respuestas`, { token: ex, cuerpo: { respuestas: { resumen_cliente: 'x' } } })).toMatchObject(no)
    expect(await e.pedir('PUT', `/visitas/${v}/campo`, { token: ex, cuerpo: { hecho: iso(), notas: { a: 'x' } } })).toMatchObject(no)
    expect(await e.pedir('POST', `/visitas/${v}/enviar`, { token: ex })).toMatchObject(no)
    expect(await subir(`/visitas/${v}/fotos`, ex, { tipo: 'antes', campo: 'antes_inversor' })).toMatchObject(no)
    expect(await e.pedir('POST', '/agenda/hechos', { token: ex, cuerpo: { id: randomUUID(), visita: v, que: 'termine', cuando: iso(), resueltos: [] } })).toMatchObject(no)
    expect(await cuantas()).toBe(antes)
    expect((await e.pedir('GET', `/visitas/${v}`, { token: ex })).estado).toBe(404)
    await nadaDeLaCasa(ex)
  })
  it.each([[29, 403], [8, 403], [6, 200]])('cancelada hace %i días y nunca empezada: %i, y la casa no se abre', async (dias, estado) => {
    const v = await visitar(exId); await cancelar(v)
    e.reloj.t += dias * DIA; await entrar()
    expect((await empezar(v)).estado).toBe(estado)
    expect((await suya(v)).estado).toBe(estado === 200 ? 'en_curso' : 'cancelada')
    await nadaDeLaCasa(ex)
    if (estado === 200) await cancelar(v)
  })
  it('los días se cuentan desde la última vez que fue suya, no desde la primera', async () => {
    const v = await visitar(exId); await pasar(v, otroId)
    e.reloj.t += 6 * DIA; await entrar()
    await pasar(v, exId); await pasar(v, otroId)
    e.reloj.t += 6 * DIA; await entrar()
    expect((await empezar(v)).estado).toBe(200)
    await cancelar(v)
    for (const x of await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.aparteDe, v))) await cancelar(x.id)
  })
})

describe('Dentro del plazo se guarda y no se enseña', () => {
  /** La casa con teléfono, series y el inversor contestando. */
  const conDatos = async () => {
    await e.ctx.bd.update(t.equipos).set({ serie: 'SERIE-SECRETA' }).where(eq(t.equipos.sistemaId, casa))
    await guardarLectura(e.ctx, casa, new Date(e.reloj.t), 'emulado', { 'red.tension': 119, 'red.frecuencia': 59.87, 'pv.potencia': 3210, 'carga.potencia': 987, 'red.potencia': 0, 'bateria.potencia': 0, 'bateria.soc': 73 }, [])
  }
  const SECRETOS = /SERIE-SECRETA|:59\.87|:3210|:3\.21|:987|"telefono":"/
  const limpia = (v: Api.Visita) => {
    expect(v).toMatchObject({ contacto: null, lecturaInversor: null, lecturasAnteriores: [], delInversor: null, porRevisar: null, propuesta: null, proxima: null })
    expect(JSON.stringify({ ...v, plantilla: null })).not.toMatch(SECRETOS)
  }
  it.each(['cancelada', 'reasignada'] as const)('%s: escribe todo lo suyo y lo lee, y de la casa nada', async (como) => {
    const v = await visitar(exId)
    if (como === 'cancelada') await cancelar(v); else await pasar(v, otroId)
    await conDatos()
    const r = await empezar(v)
    expect(r.estado).toBe(200)
    const id = r.cuerpo.id
    limpia(r.cuerpo)
    // Lo que midió el inversor sí quedó, y la oficina lo ve.
    const [deOficina] = [await e.ok<Api.Visita>('GET', `/visitas/${id}`, { token: admin })]
    expect(deOficina.lecturaInversor?.valores['pv.potencia']).toBe(3210)
    expect(deOficina.delInversor!.length).toBeGreaterThan(0)
    expect(deOficina.contacto!.telefono).toBeTruthy()
    expect(deOficina.llego).toMatchObject({ porque: como })

    const hoja = await e.pedir<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token: ex, cuerpo: { respuestas: { resumen_cliente: 'Hecho sin señal' } } })
    expect([hoja.estado, hoja.cuerpo.respuestas]).toEqual([200, { resumen_cliente: 'Hecho sin señal' }])
    limpia(hoja.cuerpo)
    expect((await e.pedir('PUT', `/visitas/${v}/campo`, { token: ex, cuerpo: { hecho: iso(), notas: { tablero: 'Suelto' } } })).estado).toBe(200)
    const foto = await subir(`/visitas/${v}/fotos`, ex, { tipo: 'antes', campo: 'antes_inversor', clienteId: randomUUID() })
    expect(foto.estado).toBe(200)
    limpia((await e.pedir<Api.Visita>('POST', `/visitas/${v}/lectura`, { token: ex })).cuerpo)
    // Lo suyo lo lee, con el id de siempre; su foto también.
    const leida = await e.ok<Api.Visita>('GET', `/visitas/${v}`, { token: ex })
    expect([leida.id, leida.fotos.length]).toEqual([id, 1])
    limpia(leida)
    expect(await e.ok('GET', `/visitas/${v}/campo`, { token: ex })).toMatchObject({ notas: { tablero: 'Suelto' } })
    expect((await e.app.inject({ url: foto.cuerpo.url, headers: { authorization: `Bearer ${ex}` } })).statusCode).toBe(200)
    await nadaDeLaCasa(ex)

    // Su día la enseña, sin a quién llamar ni lo que pasa allí ahora.
    await abrirAlerta(e.ctx, casa, { codigo: `X${como}`, clase: 'equipo', gravedad: 'aviso', titulo: 'Aviso secreto', detalle: '', asunto: 'otro' } as never, new Date(e.reloj.t))
    const mia = await e.ok<Api.MiAgenda>('GET', '/agenda/mia', { token: ex })
    expect(mia.visitas.find((x) => x.id === id)).toMatchObject({ contacto: null })
    expect(JSON.stringify(mia)).not.toMatch(/Aviso secreto/)

    const fin = await e.pedir<Api.Visita>('POST', `/visitas/${v}/enviar`, { token: ex, cuerpo: { termine: { id: randomUUID(), visita: v, que: 'termine', cuando: iso(), resueltos: [], nota: 'Falta el fusible' } } })
    expect([fin.estado, fin.cuerpo.estado]).toEqual([200, 'pendiente_validacion'])
    limpia(fin.cuerpo)
    await nadaDeLaCasa(ex)
    // Validada, ya no la lee.
    await e.ok('POST', `/visitas/${id}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: 'Prueba' } })
    expect((await e.pedir('GET', `/visitas/${v}`, { token: ex })).estado).toBe(404)
    if (como === 'reasignada') await cancelar(v)
    await e.ctx.bd.update(t.alertas).set({ hasta: e.ctx.ahora() }).where(eq(t.alertas.sistemaId, casa))
  })
  it('si la oficina la vuelve a poner con él, ve la casa otra vez', async () => {
    const v = await visitar(exId); await pasar(v, null)
    expect((await empezar(v)).estado).toBe(200)
    expect(await ve(ex)).toBe(404)
    await e.ok('PUT', `/visitas/${v}`, { token: admin, cuerpo: { programada: iso(DIA) } })
    expect(await ve(ex)).toBe(200)
    await cancelar(v)
    expect(await ve(ex)).toBe(404)
  })
  it('una visita suya de verdad sigue enseñando la casa', async () => {
    const v = await visitar(exId)
    expect(await ve(ex)).toBe(200)
    const r = await empezar(v)
    expect(r.cuerpo.contacto!.telefono).toBeTruthy()
    expect(r.cuerpo.sistemaInicial!.equipos.some((x) => x.serie === 'SERIE-SECRETA')).toBe(true)
    await cancelar(v)
  })
})

describe('I2. La ficha la cambia quien estuvo, no quien la tuvo en la agenda', () => {
  const nota = (token: string, cuando = iso()) => e.pedir<Api.RespuestaCambios>('POST', `/sistemas/${casa}/instalacion/cambios`, { token, cuerpo: { cambios: [{ id: randomUUID(), cuando, que: 'como', datos: { tipo: 'aislado' } }] } })
  const lectura = (token: string) => e.pedir('POST', `/sistemas/${casa}/instalacion/lecturas`, { token, cuerpo: { id: randomUUID(), ts: iso(), kwh: 1 } })
  const placa = (token: string, x: object = {}) => subir(`/sistemas/${casa}/instalacion/fotos`, token, { pieza: 'casa', que: 'tablero', tomada: iso(), ...x })
  it('a quien se la quitaron sin ir no le entra nada, aunque el otro esté allí', async () => {
    // Lo de las visitas de arriba ya no cuenta.
    e.reloj.t += 9 * DIA; await entrar()
    const v = await visitar(exId); await pasar(v, otroId)
    await e.ok('POST', `/visitas/${v}/empezar`, { token: otro, cuerpo: { cuando: iso() } })
    await e.ok('PUT', `/visitas/${v}/respuestas`, { token: otro, cuerpo: { respuestas: { resumen_cliente: 'Lo de otro' } } })
    e.reloj.t += 60_000
    expect([(await nota(ex)).estado, (await lectura(ex)).estado, (await placa(ex)).estado]).toEqual([404, 404, 404])
    // Mirar un paso, o que la oficina la empezara por él, no es haber ido.
    await e.ctx.bd.insert(t.campoVisita).values({ visitaId: v, clave: 'paso', valor: 'inversor', cuando: e.ctx.ahora(), usuarioId: exId, ocupa: 1 })
    await e.ctx.bd.insert(t.hechosVisita).values({ id: randomUUID(), visitaId: v, tecnicoId: exId, que: 'llegue', cuando: e.ctx.ahora(), recibido: e.ctx.ahora(), dijo: 'oficina' })
    expect((await nota(ex)).estado).toBe(404)
    expect((await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, casa)))[0]!.tipo).toBe('hibrido')
    await cancelar(v)
  })
  it('a quien fue de verdad, sí: lo de aquel día, sin ver la casa', async () => {
    const v = await visitar(exId); await pasar(v, otroId)
    await empezar(v, ex, { cuando: iso(-HORA) })
    expect(await nota(ex)).toMatchObject({ estado: 200, cuerpo: { instalacion: null, rechazados: [] } })
    expect(await nota(ex, iso(-3 * DIA))).toMatchObject({ estado: 200, cuerpo: { rechazados: [{ codigo: 'no_es_tu_visita' }] } })
    expect([(await lectura(ex)).cuerpo, (await placa(ex)).estado]).toEqual([{ lecturas: [], marca: null, comparaciones: [] }, 200])
    await nadaDeLaCasa(ex)
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'hibrido' }).where(eq(t.sistemas.id, casa))
    e.reloj.t += 8 * DIA; await entrar()
    expect((await nota(ex)).estado).toBe(404)
    await cancelar(v)
    for (const x of await e.ctx.bd.select().from(t.visitas).where(and(eq(t.visitas.aparteDe, v), eq(t.visitas.estado, 'en_curso')))) await cancelar(x.id)
  })
  it('el que acompañó y anotó algo, también', async () => {
    const v = await visitar(otroId)
    await e.ctx.bd.update(t.visitas).set({ acompanan: [exId] }).where(eq(t.visitas.id, v))
    expect((await e.pedir('PUT', `/visitas/${v}/respuestas`, { token: ex, cuerpo: { respuestas: { resumen_cliente: 'Yo ayudé' } } })).estado).toBe(200)
    await cancelar(v)
    expect((await nota(ex)).cuerpo).toMatchObject({ rechazados: [] })
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'hibrido' }).where(eq(t.sistemas.id, casa))
  })
})

describe('m3. La foto de una pieza', () => {
  it('dice qué enseña, y su lectura es de esa casa y ya está', async () => {
    const f = (x: Record<string, string>) => subir(`/sistemas/${casa}/instalacion/fotos`, admin, { pieza: 'medidor', ...x }), ajena = randomUUID(), propia = randomUUID()
    expect((await f({})).estado).toBe(400)
    await e.ctx.bd.insert(t.lecturasMedidor).values({ id: ajena, sistemaId: idDemo('casa-inyeccion'), ts: e.ctx.ahora(), recibido: e.ctx.ahora(), kwh: 5, quien: '' })
    for (const lecturaId of [ajena, randomUUID()]) expect(await f({ que: 'medidor', lecturaId })).toMatchObject({ estado: 409, cuerpo: { codigo: 'falta_lectura' } })
    await e.ok('POST', `/sistemas/${casa}/instalacion/lecturas`, { token: admin, cuerpo: { id: propia, ts: iso(), kwh: 9 } })
    expect((await f({ que: 'medidor', lecturaId: propia })).estado).toBe(200)
  })
})
