/** Auditoría interna 1: I6, I7, I8, I9 e I10, con el broker de verdad. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tema, type Api } from '@electsun/contratos'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let token: string
const hibrida = idDemo('casa-hibrida'), inyeccion = idDemo('casa-inyeccion'), finca = idDemo('casa-deye')

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '12:00').toISOString() })
  token = await e.entrar('administrador')
  for (const s of [hibrida, inyeccion, finca]) await vaciar(e, s)
})
afterAll(() => e.cerrar())

const activas = (s: string) => e.ok<Api.Alerta[]>('GET', `/sistemas/${s}/alertas?activas=true`, { token })
const salud = (s: string) => e.ok<Api.Salud>('GET', `/sistemas/${s}/salud`, { token })
const equipos = async (s: string) => (await salud(s)).componentes.find((c) => c.clave === 'equipos')!.puntaje
const delLink = async (s: string) => (await activas(s)).filter((a) => !['garantia', 'contrato'].includes(a.codigo.split('.')[0]!))
const adelante = (ms = 10_000) => { e.reloj.t += ms }

describe('I6: reiniciar el Link no deja alertas fantasma', () => {
  it('con la calle en 122 V y el inversor contestando, se cierran solas', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0006')
    await l.vincular(hibrida)
    await l.telemetria({ 'red.tension': 0, 'pv.potencia': 2000 })
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: true })
    await l.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: true })
    expect((await delLink(hibrida)).length).toBeGreaterThan(0)
    // El Link se reinicia: ya no recuerda ni el apagón ni el silencio, y nunca avisará de que terminaron.
    adelante(60_000)
    await l.reconectar()
    await l.telemetria({ 'red.tension': 122.4, 'pv.potencia': 2100 })
    expect(await delLink(hibrida)).toEqual([])
    await l.cerrar()
  })
})

describe('I7: un apagón no es una avería del inversor', () => {
  it('el «sin red» del fabricante se junta con el apagón y la salud no baja', async () => {
    await vaciar(e, finca)
    const l = await linkDePrueba(e, 'EL-AAAA-0007')
    await l.vincular(finca)
    await l.telemetria({ 'red.tension': 121, 'pv.potencia': 2000 })
    const antes = await equipos(finca)
    adelante()
    await l.telemetria({ 'red.tension': 0, 'pv.potencia': 0 })
    await l.evento({ tipo: 'alarma', codigo: 'F35', texto: 'No AC grid', clase: 'red', asunto: 'apagon', gravedad: 'aviso', activo: true })
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: true })
    const abiertas = await delLink(finca)
    expect(abiertas).toHaveLength(1)
    expect(abiertas[0]).toMatchObject({ gravedad: 'info', titulo: 'Se fue la luz' })
    expect(await equipos(finca)).toBe(antes)
    adelante()
    await l.telemetria({ 'red.tension': 121, 'pv.potencia': 1900 })
    await l.evento({ tipo: 'alarma', codigo: 'F35', clase: 'red', asunto: 'apagon', activo: false })
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: false })
    expect(await delLink(finca)).toEqual([])
    await l.cerrar()
  })
})

describe('la batería se agota en un apagón', () => {
  beforeAll(async () => { for (const s of [finca, hibrida]) await e.pedir('DELETE', `/sistemas/${s}/vinculo`, { token }) })
  it('ni «todo en orden» ni «revisa el internet»: se dice que parece agotada, y se corrige al volver', async () => {
    await vaciar(e, finca)
    e.reloj.t = local('2026-12-26', '23:00').getTime()
    const l = await linkDePrueba(e, 'EL-AAAA-0012')
    await l.vincular(finca)
    await l.telemetria({ 'red.tension': 0, 'red.potencia': 0, 'pv.potencia': 0, 'carga.potencia': 2600, 'bateria.potencia': 2700, 'bateria.soc': 16 })
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: true })
    // El inversor corta a su mínimo y deja de contestar; el Link sigue con el internet de respaldo.
    adelante(3 * 60_000)
    await l.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: true })
    await e.vigilar()
    const ver = async () => (await e.ok<Api.Sistema>('GET', `/sistemas/${finca}`, { token })).situacion
    expect(await ver()).toMatchObject({ frase: 'Se fue la luz y parece que se acabó la batería', tono: 'urgente', casa: 'apagada', calle: 'sin_luz' })
    expect(await salud(finca)).toMatchObject({ estado: 'revisar' })
    expect((await salud(finca)).resumen).not.toContain('orden')
    for (const a of await delLink(finca)) expect(a.detalle).not.toMatch(/internet|No tienes que hacer nada|sigue con energía/)
    adelante(20 * 60_000)
    await l.telemetria({ 'red.tension': 121, 'red.potencia': 900, 'pv.potencia': 0, 'carga.potencia': 800, 'bateria.potencia': 0, 'bateria.soc': 15 })
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: false })
    await l.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: false })
    expect((await ver()).frase).toBe('Tu finca va con la luz de la calle')
    await l.cerrar()
  })
  it('sin lectura vigente la salud no dice «bien»', async () => {
    await vaciar(e, hibrida)
    const l = await linkDePrueba(e, 'EL-AAAA-0013')
    await l.vincular(hibrida)
    await l.telemetria({ 'red.tension': 121, 'red.potencia': 900, 'pv.potencia': 0, 'carga.potencia': 800, 'bateria.potencia': 0, 'bateria.soc': 60 })
    expect((await salud(hibrida)).resumen).not.toContain('Con datos hasta')
    adelante(2 * 60_000)
    expect(await salud(hibrida)).toMatchObject({ estado: 'desconocida', resumen: expect.stringContaining('Con datos hasta') })
    await l.cerrar()
  })
})

describe('I8: de noche el inversor de inyección descansa', () => {
  it('ni avería, ni sin conexión, ni «todo bien»: se dice que es de noche', async () => {
    await vaciar(e, inyeccion)
    e.reloj.t = local('2026-12-26', '17:50').getTime()
    const l = await linkDePrueba(e, 'EL-AAAA-0008')
    await l.vincular(inyeccion)
    await l.telemetria({ 'red.tension': 122, 'pv.potencia': 40, 'red.potencia': 600 })
    e.reloj.t = local('2026-12-26', '21:00').getTime()
    await l.publicar('estado', { enLinea: true, inversorDormido: true })
    await l.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: true })
    await e.vigilar()
    expect(await delLink(inyeccion)).toEqual([])
    expect(await equipos(inyeccion)).not.toBe(60)
    const [s] = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: await e.entrar('administrador') })).filter((x) => x.id === inyeccion)
    expect(s!.situacion).toMatchObject({ tono: 'descanso', casa: 'sin_dato' })
    expect(s!.situacion.frase).toContain('noche')
    await l.cerrar()
  })
})

describe('I9 e I10: vincular y desvincular', () => {
  it('una falla que ya estaba activa aparece al vincular', async () => {
    await vaciar(e, hibrida)
    e.reloj.t = local('2026-12-26', '12:00').getTime()
    token = await e.entrar('administrador')
    await e.ok('DELETE', `/sistemas/${hibrida}/vinculo`, { token })
    const l = await linkDePrueba(e, 'EL-AAAA-0009')
    const falla = { tipo: 'falla', codigo: 'F24', texto: 'PV isolation low', gravedad: 'critica', activo: true }
    await l.evento(falla)
    // Como el Link: a «identificar» responde repitiendo lo que sigue activo.
    await l.cliente.subscribeAsync(tema('EL-AAAA-0009', 'orden'), { qos: 1 })
    let repetido: Promise<void> | undefined
    l.cliente.once('message', (_t, carga) => { if (JSON.parse(carga.toString()).orden === 'identificar') repetido = l.evento(falla) })
    await l.vincular(hibrida)
    for (let i = 0; i < 100 && !repetido; i++) await new Promise((ok) => setTimeout(ok, 20))
    await repetido
    expect((await delLink(hibrida)).map((a) => a.codigo)).toContain('falla.F24')
    await l.cerrar()
  })
  it('al desvincular se cierran los avisos que venían del Link', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0009')
    await l.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: true })
    expect((await delLink(hibrida)).length).toBeGreaterThan(0)
    await e.ok('DELETE', `/sistemas/${hibrida}/vinculo`, { token })
    expect(await delLink(hibrida)).toEqual([])
    await l.cerrar()
  })
})
