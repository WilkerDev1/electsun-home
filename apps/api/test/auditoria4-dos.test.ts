/** Auditoría 4, lo que quedó sin probar: una visita con dos técnicos que terminan a horas distintas. */
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), HORA = 3_600_000, DIA = 86_400_000, anaId = randomUUID(), beaId = randomUUID()
let e: Entorno, admin: string, ana: string, bea: string, v: string, A: string, B: string
const iso = (ms = 0) => new Date(e.reloj.t + ms).toISOString()
const entra = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const entrar = async () => { [admin, ana, bea] = [await e.entrar('administrador'), await entra('ana@demo.electsun.test'), await entra('bea@demo.electsun.test')] }
beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  for (const [id, nombre] of [[anaId, 'Ana'], [beaId, 'Bea']] as const) await e.ctx.bd.insert(t.usuarios).values({ id, nombre, correo: `${nombre.toLowerCase()}@demo.electsun.test`, rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  await entrar()
}, 120_000)
afterAll(() => e.cerrar())

/** La lleva Ana, Bea la acompaña, y van por dos solicitudes. */
beforeEach(async () => {
  // Las de antes ya no cuentan: por ellas Bea seguiría atendiendo la casa.
  await e.ctx.bd.update(t.visitas).set({ estado: 'cancelada', cancelada: new Date(e.reloj.t - 30 * DIA) }).where(eq(t.visitas.sistemaId, casa))
  e.reloj.t += 2 * DIA; await entrar()
  const pedir = async (detalle: string) => { const id = randomUUID(); await e.ctx.bd.insert(t.solicitudes).values({ id, sistemaId: casa, tipo: 'problema', detalle, creada: e.ctx.ahora() }); return id }
  const [a, b] = [await pedir('Se va la luz en la cocina'), await pedir('El inversor pita')]
  ;[A, B] = [`solicitud:${a}`, `solicitud:${b}`]
  v = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: iso(HORA), tecnicoId: anaId } })).id
  await e.ctx.bd.update(t.visitas).set({ acompanan: [beaId], motivos: [A, B] }).where(eq(t.visitas.id, v))
  await e.ctx.bd.update(t.solicitudes).set({ visitaId: v, estado: 'en_proceso' }).where(inArray(t.solicitudes.id, [a, b]))
  await e.ok('POST', `/visitas/${v}/empezar`, { token: ana })
  e.reloj.t += 6 * HORA
})
const termine = (token: string, hace: number, resueltos: string[], nota?: string) => e.pedir('POST', '/agenda/hechos', { token, cuerpo: { id: randomUUID(), visita: v, que: 'termine', cuando: iso(-hace * HORA), resueltos, ...(nota && { nota }) } })
const leida = () => e.ok<Api.Visita>('GET', `/visitas/${v}`, { token: admin })
const fila = async (id = v) => (await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, id)))[0]!
const enviar = async (token: string) => {
  const { plantilla: p } = await fila()
  await e.ctx.bd.update(t.visitas).set({ plantilla: { ...p, pasos: p.pasos.map((x) => ({ ...x, campos: x.campos.map((c) => ({ ...c, obligatorio: false })) })) } }).where(eq(t.visitas.id, v))
  return e.pedir<Api.Visita>('POST', `/visitas/${v}/enviar`, { token })
}
const cerrar = (cuerpo: object = {}) => e.pedir<Api.Visita>('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Todo en orden', ...cuerpo } })
const textos = (L: { id: string }[]) => L.map((x) => x.id).sort()
const escribir = (token: string, texto: string) => e.pedir<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token, cuerpo: { respuestas: { resumen_cliente: texto } } })

describe('Dos técnicos que terminan a horas distintas', () => {
  it.each([['primero Ana', true], ['primero Bea', false]])('manda el último en irse y queda lo que dijo cada uno, llegue antes el de quien llegue (%s)', async (_, anaAntes) => {
    const deAna = () => termine(ana, 4, [A], 'Me voy a otra casa'), deBea = () => termine(bea, 1, [A, B], 'Listo todo')
    for (const f of anaAntes ? [deAna, deBea] : [deBea, deAna]) expect((await f()).estado).toBeLessThan(300)
    expect((await enviar(ana)).estado).toBe(200)
    const { cierre } = await leida()
    expect(cierre).toMatchObject({ dicho: true, quien: 'Bea', cuando: iso(-HORA), nota: 'Listo todo', pendientes: [] })
    expect(textos(cierre!.resueltos)).toEqual([A, B].sort())
    expect(cierre!.otros).toMatchObject([{ quien: 'Ana', cuando: iso(-4 * HORA), nota: 'Me voy a otra casa' }])
    expect([textos(cierre!.otros![0]!.resueltos), textos(cierre!.otros![0]!.pendientes)]).toEqual([[A], [B]])
    expect((await fila()).terminada?.toISOString()).toBe(iso(-HORA))
  })
  it('corregir lo suyo no borra lo del otro, y quitarlo vuelve a dejar el que había', async () => {
    await termine(ana, 4, [A]); await termine(bea, 2, [B]); await termine(bea, 1, [A, B])
    expect((await fila()).terminada?.toISOString()).toBe(iso(-HORA))
    const [h] = await e.ctx.bd.select().from(t.hechosVisita).where(and(eq(t.hechosVisita.visitaId, v), eq(t.hechosVisita.tecnicoId, beaId), eq(t.hechosVisita.que, 'termine')))
    await e.ok('DELETE', `/agenda/hechos/${h!.id}`, { token: bea })
    expect((await enviar(ana)).estado).toBe(200)
    const { cierre } = await leida()
    expect(cierre).toMatchObject({ quien: 'Ana', cuando: iso(-4 * HORA) })
    expect(cierre!.otros).toBeUndefined()
    expect((await fila()).terminada?.toISOString()).toBe(iso(-4 * HORA))
  })
  it('una la envía y la otra aún no había terminado: lo suyo entra hasta que lo diga', async () => {
    await termine(ana, 4, [A])
    expect((await enviar(ana)).estado).toBe(200)
    expect(await escribir(ana, 'Otra cosa')).toMatchObject({ estado: 409, cuerpo: { codigo: 'enviada' } })
    expect(await escribir(bea, 'Lo que hice yo')).toMatchObject({ estado: 200, cuerpo: { estado: 'pendiente_validacion', respuestas: { resumen_cliente: 'Lo que hice yo' } } })
    await termine(bea, 1, [A, B])
    expect((await escribir(bea, 'Y otra')).estado).toBe(409)
    expect((await leida()).cierre).toMatchObject({ quien: 'Bea', otros: [{ quien: 'Ana' }] })
  })
  it('la oficina cerró con lo de Ana y lo de Bea llega después: se vuelve a abrir solo lo que Bea dejó', async () => {
    await termine(ana, 4, [A, B])
    await enviar(ana)
    expect((await cerrar()).estado).toBe(200)
    const como = async (m: string) => (await e.ctx.bd.select().from(t.solicitudes).where(eq(t.solicitudes.id, m.split(':')[1]!)))[0]!.estado
    expect([await como(A), await como(B)]).toEqual(['cerrada', 'cerrada'])
    expect((await termine(bea, 1, [A])).estado).toBeLessThan(300)
    expect([await como(A), await como(B)]).toEqual(['cerrada', 'enviada'])
    expect((await leida()).cierre).toMatchObject({ quien: 'Bea', otros: [{ quien: 'Ana' }] })
  })
  it('si lo de Bea es de antes que lo de Ana, no abre nada', async () => {
    await termine(ana, 1, [A, B]); await enviar(ana); await cerrar()
    await termine(bea, 4, [])
    expect((await leida()).cierre).toMatchObject({ quien: 'Ana', otros: [{ quien: 'Bea' }] })
    expect((await e.ctx.bd.select().from(t.solicitudes).where(eq(t.solicitudes.id, B.split(':')[1]!)))[0]!.estado).toBe('cerrada')
  })
  it('lo que decidió la oficina al cerrar no lo cambia nadie', async () => {
    await termine(ana, 4, [A]); await enviar(ana)
    expect((await cerrar({ resueltos: [A, B] })).estado).toBe(200)
    await termine(bea, 1, [])
    expect((await leida()).cierre).toMatchObject({ quien: 'La oficina', pendientes: [] })
  })
  it('cerrada sin esperarla: lo que Bea hizo sin señal se guarda aparte, y la de Ana no se toca', async () => {
    await termine(ana, 4, [A, B]); await escribir(ana, 'Lo de Ana'); await enviar(ana); await cerrar()
    const r = await escribir(bea, 'Lo de Bea')
    expect(r).toMatchObject({ estado: 200, cuerpo: { respuestas: { resumen_cliente: 'Lo de Bea' }, contacto: null } })
    expect(r.cuerpo.id).not.toBe(v)
    expect(await fila(r.cuerpo.id)).toMatchObject({ aparteDe: v, tecnicoId: beaId, llego: { motivo: 'Se cerró antes de que llegara lo suyo' } })
    expect(await fila()).toMatchObject({ estado: 'cerrada', respuestas: { resumen_cliente: 'Lo de Ana' } })
    // Lo siguiente cae en la misma, y su «terminé» también.
    expect((await escribir(bea, 'Más de Bea')).cuerpo.id).toBe(r.cuerpo.id)
    await termine(bea, 1, [A])
    expect((await fila(r.cuerpo.id)).terminada?.toISOString()).toBe(iso(-HORA))
    expect((await leida()).cierre).toMatchObject({ quien: 'Ana' })
    // Ana ya terminó: lo suyo repetido no abre otra.
    expect(await escribir(ana, 'Repetido')).toMatchObject({ estado: 409, cuerpo: { codigo: 'bloqueada' } })
    expect((await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.aparteDe, v))).length).toBe(1)
  })
  it('y pasada la semana ya no', async () => {
    await termine(ana, 4, [A, B]); await enviar(ana); await cerrar()
    e.reloj.t += 8 * DIA; await entrar()
    expect(await escribir(bea, 'Tarde')).toMatchObject({ estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } })
  })
})
