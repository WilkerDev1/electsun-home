/**
 * El inversor de un sistema ya dado de alta pasa a ser otro: otra marca, otra serie y totales que saltan. La historia
 * sigue sin energía inventada y se avisa de que el equipo detectado no es el registrado.
 */
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, admin: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida')

const equipo = (perfil: string, marca: string, modelo: string, serie: string) =>
  l.publicar('equipo', { origen: 'emulado', perfil, perfilVersion: '0.1.0', marca, modelo, serie, firmware: null, puerto: null, candidatos: [] })
const elSuyo = () => equipo('luxpower-lxp', 'LuxpowerTek', 'LXP-LB-US 12K', 'DEMO000012')
const otro = () => equipo('deye', 'Deye', 'SUN-12K-SG05LP2-US-SM3', 'DEMO012016')

/** Cinco minutos a 3,6 kW: 0,3 kWh más en los contadores de quien esté conectado. */
let total = 8450, hoy = 10
async function pasanCincoMinutos(veces: number) {
  for (let i = 0; i < veces; i++) {
    e.reloj.t += 300_000
    total += 0.3
    hoy += 0.3
    await l.telemetria({ 'pv.potencia': 3600, 'carga.potencia': 600, 'red.tension': 121, 'energia.total.pv': Math.round(total * 10) / 10, 'energia.hoy.pv': Math.round(hoy * 10) / 10 })
  }
}
const generado = async () => (await e.ok<Api.Rendimiento>('GET', `/sistemas/${casa}/rendimiento?periodo=dia`, { token: cliente })).generacionKwh.valor!
const abiertas = async (token = cliente) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas`, { token })).filter((a) => !a.hasta)
const distinto = async (token = cliente) => (await abiertas(token)).find((a) => a.codigo === 'equipo.distinto')

beforeAll(async () => {
  e = await crearEntorno()
  await vaciar(e, casa)
  ;[cliente, admin] = [await e.entrar('cliente'), await e.entrar('administrador')]
  l = await linkDePrueba(e, 'EL-RELE-0001')
  await l.publicar('estado', { enLinea: true })
  await l.vincular(casa)
  await l.publicar('estado', { enLinea: true })
}, 60_000)
afterAll(async () => {
  await l.cerrar()
  await e.cerrar()
})

describe('cambio de inversor', () => {
  let antes = 0

  it('con el registrado no hay aviso', async () => {
    await elSuyo()
    await pasanCincoMinutos(12)
    expect(await distinto()).toBeUndefined()
    antes = await generado()
    expect(antes).toBeGreaterThan(10)
  })

  it('otro inversor con totales mucho mayores no inventa energía y avisa', async () => {
    await l.evento({ tipo: 'alarma', codigo: 'W004', activo: true, clase: 'equipo' })
    expect((await abiertas()).some((a) => a.codigo === 'alarma.W004')).toBe(true)
    await otro()
    total = 91_000
    hoy = 55
    await pasanCincoMinutos(12)
    const despues = await generado()
    // Una hora más a 3,6 kW son unos 3,6 kWh, no los 45 que van de un contador de hoy al otro.
    expect(despues - antes).toBeGreaterThan(2.5)
    expect(despues - antes).toBeLessThan(4.5)

    const a = await distinto()
    expect(a).toMatchObject({ titulo: 'Detectamos un inversor distinto', gravedad: 'info', asunto: 'aviso_equipo', tecnico: null })
    expect((await distinto(admin))!.tecnico).toContain('DEMO012016')
    // Lo que el aparato anterior tenía abierto ya no lo va a cerrar nadie.
    expect((await abiertas()).some((x) => x.codigo === 'alarma.W004')).toBe(false)
    const f = await e.ok<Api.Flota>('GET', '/flota', { token: admin })
    expect(f.sistemas.find((s) => s.id === casa)!.equipoDistinto).toBe(true)
    expect(await e.ctx.bd.select().from(t.relevos).where(eq(t.relevos.sistemaId, casa))).toHaveLength(1)
  })

  it('totales que bajan tampoco restan ni suman', async () => {
    const base = await generado()
    await equipo('solis-s6-gr1p', 'Solis', 'S6-GR1P6K', 'DEMO777001')
    total = 3
    hoy = 0.2
    await pasanCincoMinutos(6)
    const ahora = await generado()
    expect(ahora - base).toBeGreaterThan(1)
    expect(ahora - base).toBeLessThan(2.5)
    // El aviso es uno, con el detalle al día.
    const todas = await e.ctx.bd.select().from(t.alertas).where(and(eq(t.alertas.sistemaId, casa), eq(t.alertas.codigo, 'equipo.distinto'), isNull(t.alertas.hasta)))
    expect(todas).toHaveLength(1)
    expect(todas[0]!.tecnico).toContain('DEMO777001')
  })

  it('un salto que ningún equipo puede haber contado no se suma aunque nadie diga que cambió', async () => {
    const base = await generado()
    total += 40_000
    await pasanCincoMinutos(3)
    expect((await generado()) - base).toBeLessThan(2)
  })

  it('al volver a coincidir, el aviso se cierra', async () => {
    await elSuyo()
    expect(await distinto()).toBeUndefined()
  })

  it('una unidad de la misma marca con otra serie avisa hasta que se anote en la ficha', async () => {
    await equipo('luxpower-lxp', 'LuxpowerTek', 'LXP-LB-US 12K', 'DEMO999001')
    expect(await distinto()).toBeDefined()
    const inversor = (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })).equipos.find((x) => x.tipo === 'inversor')!
    await e.ok('PUT', `/equipos/${inversor.id}`, { token: admin, cuerpo: { serie: 'DEMO999001' } })
    expect(await distinto()).toBeUndefined()
  })
})
