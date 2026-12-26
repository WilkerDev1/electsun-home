/**
 * Una situación es una sola: el caso de la ficha, el aviso, la lista, la campana y «Te necesitan» dicen lo mismo, aparecen
 * y se van juntos. Y lo que va y viene es un hecho con su número de veces.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { abrirSinComunicacion } from '../src/alertas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string, tecnico: string, cliente: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida')
const MIN = 60_000

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '09:00').toISOString() })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  l = await linkDePrueba(e, 'EL-AAAA-0050')
  await l.vincular(casa)
})
beforeEach(async () => {
  // Cada prueba, su día: lo de una no se agrupa con lo de la otra.
  e.reloj.t = local('2026-12-27', '09:00').getTime() + dia++ * 24 * 60 * MIN
  await vaciar(e, casa)
  // Una lectura buena: el que nunca ha dado nada no es un string caído, es otro aviso.
  await pasan(5, entradas(false))
})
let dia = 0
afterAll(async () => { await l.cerrar(); await e.cerrar() })

const ficha = (token = tecnico) => e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token })
const lista = (token = tecnico) => e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token })
const flota = (token = tecnico) => e.ok<Api.Flota>('GET', '/flota', { token })
const deString = (a: { titulo: string }) => /sin corriente|no produce/.test(a.titulo)

const entradas = (caido: boolean) => Object.fromEntries([1, 2].flatMap((m) => {
  const a = caido && m === 1 ? 0 : 8
  return [[`pv.${m}.corriente`, a], [`pv.${m}.tension`, a ? 320 : 0], [`pv.${m}.potencia`, a * 320]]
}))
/** Una lectura cada cinco minutos, como las manda el Link. */
async function pasan(minutos: number, valores: Record<string, number>) {
  for (let i = 0; i < minutos; i += 5) {
    e.reloj.t += 5 * MIN
    await l.telemetria({ 'red.tension': 121, 'pv.potencia': 2500, 'carga.potencia': 900, 'bateria.soc': 70, ...valores })
  }
}

/** Todo lo que cada uno ve de esa situación. */
async function loQueSeVe(token: string) {
  const [f, al, fl] = [await ficha(token), await lista(token), await flota(token)]
  const suyo = fl.sistemas.find((s) => s.id === casa)!
  return {
    lista: al.filter(deString).map((a) => [a.id, a.titulo]),
    ficha: f.alertas.filter(deString).map((a) => [a.id, a.titulo]),
    caso: f.casos.filter((c) => c.clave === 'string_sin_corriente').map((c) => [c.alertaId, c.titulo]),
    campana: fl.alertas.filter((a) => a.sistemaId === casa && deString(a.alerta)).map((a) => [a.alerta.id, a.alerta.titulo]),
    estado: suyo.estado, frase: token === cliente ? suyo.situacion.frase : suyo.situacion.fraseCampo, alerta: suyo.situacion.alertaId,
    avisos: suyo.alertas,
  }
}

describe('un string que deja de dar corriente', () => {
  it('no avisa antes de la media hora; después, todo dice lo mismo, y se va todo junto', async () => {
    await pasan(20, entradas(true))
    expect(await loQueSeVe(tecnico)).toMatchObject({ lista: [], ficha: [], caso: [], campana: [], estado: 'bien' })

    await pasan(20, entradas(true))
    for (const [token, titulo] of [[tecnico, 'String 1 sin corriente'], [admin, 'String 1 sin corriente'], [cliente, 'Parte de tus paneles no produce']] as const) {
      const x = await loQueSeVe(token)
      expect(x.lista).toHaveLength(1)
      const [id] = x.lista[0]!
      expect(x.lista[0]).toEqual([id, titulo])
      expect([x.ficha, x.caso, x.campana]).toEqual([x.lista, x.lista, x.lista])
      expect(x).toMatchObject({ estado: 'aviso', frase: titulo, alerta: id })
    }

    await pasan(5, entradas(false))
    for (const token of [tecnico, cliente]) {
      expect(await loQueSeVe(token)).toMatchObject({ lista: [], ficha: [], caso: [], campana: [], estado: 'bien', alerta: null })
    }
  })

  it('si va y viene el mismo día, es un aviso con sus veces, no uno por vuelta', async () => {
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      await pasan(40, entradas(true))
      await pasan(10, entradas(false))
    }
    await pasan(40, entradas(true))
    const x = await loQueSeVe(tecnico)
    expect(x.lista).toEqual([[expect.any(String), 'String 1 sin corriente 4 veces hoy']])
    expect([x.ficha, x.caso, x.campana]).toEqual([x.lista, x.lista, x.lista])
    expect((await flota()).actividad.filter((a) => a.sistemaId === casa && deString({ titulo: a.texto }))).toHaveLength(1)
    const caso = (await ficha()).casos.find((c) => c.clave === 'string_sin_corriente')!
    expect(caso.antes).toEqual([])
  })

  it('si luego lo dice el inversor, sigue siendo un solo aviso y un solo caso', async () => {
    await pasan(40, entradas(true))
    const [antes] = await lista()
    await l.evento({ tipo: 'falla', codigo: 'PV1', texto: 'Pérdida de string', gravedad: 'aviso', clase: 'equipo', asunto: 'otro', activo: true })
    await pasan(10, entradas(true))
    const f = await ficha()
    expect(f.alertas).toHaveLength(1)
    expect(f.alertas[0]).toMatchObject({ id: antes!.id, codigo: 'falla.PV1', titulo: 'String 1 sin corriente', tecnico: expect.stringContaining('Pérdida de string') })
    expect(f.casos.map((c) => [c.clave, c.alertaId])).toEqual([['string_sin_corriente', antes!.id]])
  })
})

describe('el Link que se calla a ratos', () => {
  it('cuenta también el silencio que empieza en la lectura que cerró el anterior', async () => {
    const mudo = () => abrirSinComunicacion(e.ctx, casa, new Date(e.reloj.t))
    await mudo()
    e.reloj.t += 20 * MIN
    await l.telemetria({ 'pv.potencia': 100 })
    await mudo()
    const [a] = await lista()
    expect(a).toMatchObject({ codigo: 'sin_comunicacion', titulo: expect.stringContaining('2 veces hoy') })
  })
})

describe('una falla del equipo que va y viene', () => {
  it('es un hecho con su número de veces', async () => {
    const falla = (activo: boolean) => l.evento({ tipo: 'falla', codigo: 'F18', texto: 'Falla de prueba', gravedad: 'critica', clase: 'equipo', asunto: 'otro', activo })
    for (let vuelta = 0; vuelta < 20; vuelta++) {
      e.reloj.t += 2 * MIN
      await falla(true)
      e.reloj.t += MIN
      await falla(false)
    }
    e.reloj.t += 2 * MIN
    await falla(true)
    expect((await lista()).map((a) => a.titulo)).toEqual(['El inversor reporta una falla 21 veces hoy'])
    const suya = (await flota()).actividad.filter((a) => a.sistemaId === casa && /falla/.test(a.texto))
    expect(suya.map((a) => a.texto)).toEqual(['El inversor reporta una falla 21 veces hoy'])
    // Cada vuelta queda guardada con su hora.
    await falla(false)
    const todas = await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas`, { token: tecnico })
    expect(todas.filter((a) => a.codigo === 'falla.F18')).toHaveLength(1)
  })
})

describe('las potencias de una lectura no son del mismo instante', () => {
  it('una nube entre un registro y otro no es una avería, y lo que falta no se saca restando', async () => {
    await pasan(10, { ...entradas(false), 'red.potencia': -1600, 'bateria.potencia': 0 })
    // Los strings se leyeron antes de la nube y el total después: 540 W menos en tres segundos. Y sin el consumo.
    for (const pv of [2500, 1960, 2500, 1960]) {
      e.reloj.t += 3000
      await l.telemetria({ 'red.tension': 121, 'pv.potencia': pv, 'red.potencia': -1600, 'bateria.potencia': 0, 'bateria.soc': 70, ...entradas(false) })
    }
    expect(await lista()).toEqual([])
    const f = await ficha()
    expect(f.casos).toEqual([])
    expect(f.lectura!.valores).toMatchObject({ 'pv.potencia': 1960 })
    expect(f.lectura!.valores).not.toHaveProperty(['carga.potencia'])
    const suyo = (await flota()).sistemas.find((s) => s.id === casa)!
    expect([suyo.estado, suyo.consumoW.valor]).toEqual(['bien', null])
  })
})
