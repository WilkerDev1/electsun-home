/** API 30: los cabos. Con algo colgando antes de la pinza no se sabe de la calle; los motores cuentan en los amperios; y no dos visitas sin querer. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { juntar, juntarDia, type Parte } from '../src/dominio/planta.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno, admin: string, panel: string, n = 0
beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  admin = await e.entrar('administrador')
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())

const casa = async (inversores = 1) => {
  const I = Array.from({ length: inversores }, () => randomUUID())
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Casa ${n}`, tipo: 'hibrido', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id) => ({ id, catalogoId: 'eq-inv-weco-xts-8k', cantidad: 1 })), { catalogoId: panel, cantidad: 12 }],
    strings: I.map((inversorId) => ({ nombre: 'A', mppt: 1, panelCatalogoId: panel, enSerie: 6, inversorId })),
  } })
  return { id: r.sistema.id, I }
}
const conRed = (id: string) => e.ctx.bd.update(t.sistemas).set({ red: { fases: 1, hilos: 3, tensionFasesV: 240, tensionNeutroV: 120, frecuenciaHz: 60, origen: 'anotada', anotadaPor: null, fecha: null } as never }).where(eq(t.sistemas.id, id))
const manda = (id: string, v: Record<string, number>, inversorId?: string) => { e.reloj.t += 10_000; return guardarLectura(e.ctx, id, new Date(e.reloj.t), 'emulado', v, [], inversorId ? { inversorId } : undefined as never) }
const ahora = (id: string) => e.ok<Api.Lectura>('GET', `/sistemas/${id}/ahora`, { token: admin })
/** Se anota que algo cuelga entre el medidor y el inversor. */
const cuelga = async (id: string) => {
  const inst = await e.ok<Api.InstalacionSistema>('GET', `/sistemas/${id}/instalacion`, { token: admin })
  const medidor = inst.piezas.find((p) => p.clase === 'medidor')!
  e.reloj.t += 10_000
  const r = await e.ok<Api.RespuestaCambios>('POST', `/sistemas/${id}/instalacion/cambios`, { token: admin, cuerpo: { cambios: [{ id: randomUUID(), cuando: new Date(e.reloj.t - 1000).toISOString(), que: 'pieza', pieza: medidor.id, datos: { directo: false } }] } })
  expect(r.rechazados).toEqual([])
}

describe('amperios con los VA del respaldo', () => {
  it('a lo de la casa se le suma lo que mueven los motores; sin VA, como antes', async () => {
    const { id } = await casa()
    await conRed(id)
    const lee = { 'red.tension': 240, 'red.potencia': 0, 'carga.potencia': 1200, 'respaldo.tension': 240, 'crudo.respaldo.1.potencia': 600, 'crudo.respaldo.2.potencia': 600 }
    await manda(id, lee)
    expect((await ahora(id)).corrientesCalculadas!.casa).toBe(5)
    // La línea 1: 1000 VA para 600 W, o sea 800 que van y vienen. √(1200² + 800²) / 240 = 6,0 A.
    await manda(id, { ...lee, 'crudo.respaldo.1.potenciaAparente': 1000 })
    expect((await ahora(id)).corrientesCalculadas).toMatchObject({ casa: 6, calle: 0, alMenos: true })
  })
})

describe('algo cuelga antes de la pinza', () => {
  it('con un inversor, no hay amperios de la calle; la lectura sigue', async () => {
    const { id } = await casa()
    await conRed(id)
    await manda(id, { 'red.tension': 240, 'red.potencia': 2400, 'carga.potencia': 1200 })
    expect((await ahora(id)).corrientesCalculadas).toMatchObject({ calle: 10, casa: 5 })
    await cuelga(id)
    const l = await ahora(id)
    expect(l.corrientesCalculadas).toMatchObject({ calle: null, casa: 5 })
    expect(l.valores['red.potencia']).toBe(2400)
  })

  it('con varios, ni la calle ni la casa que sale de ella', async () => {
    const { id, I } = await casa(2)
    await manda(id, { 'pv.potencia': 1000, 'inversor.potencia': 900, 'red.potencia': 500, 'red.tension': 240 }, I[0])
    await manda(id, { 'pv.potencia': 800, 'inversor.potencia': 700, 'red.potencia': 500, 'red.tension': 240 }, I[1])
    await e.ok('POST', `/sistemas/${id}/instalacion/cambios`, { token: admin, cuerpo: { cambios: [{ id: randomUUID(), cuando: new Date(e.reloj.t).toISOString(), que: 'como', datos: { pinzaDe: I[0] } }] } })
    expect((await ahora(id)).valores).toMatchObject({ 'red.potencia': 500, 'carga.potencia': 2100 })
    await cuelga(id)
    const l = await ahora(id)
    expect([l.valores['red.potencia'], l.valores['carga.potencia'], l.valores['inversor.potencia']]).toEqual([undefined, undefined, 1600])
    expect([l.ausentes!['red.potencia'], l.ausentes!['carga.potencia']]).toEqual([{ porque: 'cuelga_antes' }, { porque: 'cuelga_antes' }])
  })

  it('el total del día tampoco dice comprado, entregado ni gastado', () => {
    const uno: Parte = { pinza: true, entradas: [], conPaneles: true, valores: { 'pv.potencia': 1000, 'inversor.potencia': 900, 'red.potencia': 500, 'energia.hoy.importada': 3 } } as never
    expect(juntar([uno], { hayPinza: true, conCalle: true, cuelgaAntes: true }).ausentes['energia.hoy.importada']).toEqual({ porque: 'cuelga_antes' })
    const d = { pv: 10, importada: 4, exportada: 1, cargaBateria: null, descargaBateria: null, generador: null, entero: true, cobertura: 1, pvEstimado: false }
    const dia = (cuelgaAntes: boolean) => juntarDia([{ conPaneles: true, conBateria: false, dia: d }], [], d, [], { conCalle: true, cuelgaAntes, conBateria: false, deTodoElDia: true })
    expect([dia(false).importada, dia(false).carga]).toEqual([4, 13])
    expect([dia(true).importada, dia(true).exportada, dia(true).carga, dia(true).pv]).toEqual([null, null, null, 10])
  })
})

describe('una segunda visita, sabiéndolo', () => {
  const crear = (sistema: string, extra: object = {}, token = admin) =>
    e.pedir<any>('POST', `/sistemas/${sistema}/visitas`, { token, cuerpo: { tipo: 'correctiva', programada: new Date(e.reloj.t + 2 * 86_400_000).toISOString(), motivo: 'Prueba', ...extra } })

  it('quien lo pide recibe 409 con cuál es; sin pedirlo se crea, como siempre', async () => {
    const { id } = await casa()
    const una = await crear(id, { soloSiNoTiene: true, tecnicoId: (await e.ok<Api.Sesion>('POST', '/sesion/demo', { cuerpo: { rol: 'tecnico' } })).usuario.id })
    expect(una.estado).toBe(200)
    const dos = await crear(id, { soloSiNoTiene: true })
    expect([dos.estado, dos.cuerpo.codigo, dos.cuerpo.visita]).toEqual([409, 'ya_tiene', { id: una.cuerpo.id, tipo: 'correctiva', dia: una.cuerpo.dia, tecnico: una.cuerpo.tecnico }])
    expect((await crear(id, { soloSiNoTiene: false })).estado).toBe(200)
    expect((await crear(id)).estado).toBe(200)
  })

  it('el reintento de la misma no es «otra», dos a la vez dejan una, y cancelada ya no cuenta', async () => {
    const { id } = await casa()
    const clienteId = randomUUID()
    expect((await crear(id, { soloSiNoTiene: true, clienteId })).estado).toBe(200)
    expect((await crear(id, { soloSiNoTiene: true, clienteId })).cuerpo.id).toBe(clienteId)
    await e.ok('POST', `/visitas/${clienteId}/cancelar`, { token: admin, cuerpo: { motivo: 'Prueba' } })
    const a = await Promise.all([crear(id, { soloSiNoTiene: true }), crear(id, { soloSiNoTiene: true })])
    expect(a.map((r) => r.estado).sort()).toEqual([200, 409])
  })
})
