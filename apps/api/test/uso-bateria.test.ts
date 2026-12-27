/** Para qué está la batería: quién lo anota, quién lo ve, lo que propone el escaneo y lo que aguantaría si se va la luz. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno, cliente: string, tecnico: string, admin: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida'), MIN = 60_000

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '12:00').toISOString() })
  ;[cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
  l = await linkDePrueba(e, 'EL-AAAA-0200')
  await l.vincular(casa)
  await l.publicar('estado', { enLinea: true })
})
afterAll(async () => { await l.cerrar(); await e.cerrar() })

const sistema = (token = cliente) => e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token })
const editar = (cuerpo: object, token = tecnico) => e.pedir<{ sistema: Api.Sistema }>('PUT', `/sistemas/${casa}`, { token, cuerpo })
const bateria = () => e.ok<Api.Bateria>('GET', `/sistemas/${casa}/bateria`, { token: cliente })

describe('usoBateria', () => {
  it('nadie lo supone; lo anotan el técnico y la oficina, el cliente lo ve y no lo toca', async () => {
    expect(await sistema()).not.toHaveProperty('usoBateria')
    expect((await editar({ usoBateria: 'respaldo' }, cliente)).estado).toBe(403)
    expect((await editar({ usoBateria: 'a_veces' })).estado).toBe(400)
    expect((await editar({ usoBateria: 'respaldo' })).cuerpo.sistema.usoBateria).toBe('respaldo')
    expect((await sistema()).usoBateria).toBe('respaldo')
    // Cambiar otra cosa no lo borra.
    expect((await editar({ sector: 'Naco' })).cuerpo.sistema.usoBateria).toBe('respaldo')
    expect((await editar({ usoBateria: 'diario' }, admin)).cuerpo.sistema.usoBateria).toBe('diario')
    expect((await editar({ usoBateria: null }, admin)).cuerpo.sistema).not.toHaveProperty('usoBateria')
  })
})

/** Inventado: llena, quieta y con luz en la calle. */
const QUIETA = { 'red.tension': 121.3, 'red.frecuencia': 60, 'red.potencia': 420, 'pv.potencia': 80, 'carga.potencia': 500, 'bateria.potencia': 0, 'bateria.soc': 100, 'inversor.estado': 'autoconsumo' }

describe('una batería de respaldo llena y quieta con calle', () => {
  it('no abre aviso ni baja la salud', async () => {
    await vaciar(e, casa)
    await editar({ usoBateria: 'respaldo' })
    const salud = () => e.ok<Api.Salud>('GET', `/sistemas/${casa}/salud`, { token: tecnico })
    await l.telemetria(QUIETA)
    const antes = await salud()
    for (let i = 0; i < 90; i++) { e.reloj.t += MIN; await l.telemetria(QUIETA) }
    const activas = await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token: tecnico })
    expect(activas.filter((a) => a.asunto !== 'garantia' && a.asunto !== 'contrato')).toEqual([])
    const despues = await salud()
    expect(despues.componentes).toEqual(antes.componentes)
    expect(despues.componentes.find((c) => c.clave === 'equipos')!.puntaje).toBe(100)
  })

  it('dice cuántas horas aguantaría, también quieta, y si la reserva es supuesta', async () => {
    await l.telemetria(QUIETA)
    const s = await sistema(tecnico), r = await bateria()
    const kwh = s.almacenamientoKwh!, soh = r.ahora.sohPct.valor ?? 100
    expect(r.ahora.estado).toBe('en_reposo')
    expect(r.ahora.estimacion).toEqual({ tipo: null, motivo: 'en_reposo' })
    expect(r.ahora.siSeVaLaLuz).toEqual({ horas: { valor: Math.round(((1 - s.reservaPct! / 100) * kwh * (soh / 100) / 0.5) * 10) / 10, tipo: 'estimado' } })
    await editar({ reservaPct: null })
    expect((await bateria()).ahora.siSeVaLaLuz).toMatchObject({ supuesto: true, horas: { tipo: 'estimado' } })
    // Sin saber lo que se gasta no se inventa.
    e.reloj.t += 30 * MIN
    await l.telemetria({ 'bateria.soc': 100, 'bateria.potencia': 0, 'red.tension': 121 })
    expect((await bateria()).ahora.siSeVaLaLuz).toEqual({ horas: { valor: null, motivo: 'sin_medida' } })
  })
})

describe('el escaneo lo propone, no lo pone', () => {
  const escanear = async () => { e.reloj.t += MIN; return e.ok<Api.Escaneo>('POST', `/sistemas/${casa}/escaneos`, { token: tecnico }) }
  const propuesta = (x: Api.Escaneo) => x.deducido.find((d) => d.campo === 'Uso de la batería')
  let modo = 'Prioridad a la batería'

  beforeAll(async () => {
    await editar({ usoBateria: null })
    await l.publicar('equipo', { perfil: 'weco-xts', perfilVersion: null, marca: 'WeCo', modelo: 'XTS-12K', serie: null, firmware: null, puerto: null, origen: 'emulado' })
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    l.cliente.on('message', (_t, carga) => {
      const orden = JSON.parse(carga.toString()) as { id: string; orden: string }
      if (orden.orden === 'escaneo_profundo') void l.publicar('respuesta', { id: orden.id, ok: true, valores: { 'config.modoTrabajo': modo, 'bateria.tension': 52.8 }, fallidas: [] })
    })
  })

  it('desde el modo del inversor, y solo queda si el técnico lo confirma', async () => {
    const uno = await escanear()
    expect(propuesta(uno)).toEqual({ campo: 'Uso de la batería', valor: 'Solo de respaldo', coincide: null, ficha: null, aplicable: true })
    expect(await sistema(tecnico)).not.toHaveProperty('usoBateria')
    const antes = await e.ok<unknown[]>('GET', `/sistemas/${casa}/instalacion/cambios`, { token: tecnico })
    const puesto = await e.ok<Api.Sistema>('POST', `/escaneos/${uno.id}/aplicar`, { token: tecnico, cuerpo: { campos: ['Uso de la batería'] } })
    expect(puesto.usoBateria).toBe('respaldo')
    // No es un cambio de ningún equipo.
    expect(await e.ok('GET', `/sistemas/${casa}/instalacion/cambios`, { token: tecnico })).toEqual(antes)
    expect(propuesta(await escanear())).toMatchObject({ coincide: true, ficha: 'Solo de respaldo', aplicable: false })
    modo = 'Autoconsumo'
    expect(propuesta(await escanear())).toMatchObject({ valor: 'A diario', coincide: false, ficha: 'Solo de respaldo', aplicable: true })
    expect((await sistema()).usoBateria).toBe('respaldo')
  })

  it('un modo que no lo sugiere no propone nada', async () => {
    modo = 'Por horario'
    expect(propuesta(await escanear())).toBeUndefined()
  })
})
