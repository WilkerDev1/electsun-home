/** Volver a leer el inversor en una visita: sin borrar la lectura anterior, sin pisar lo anotado a mano y sin ceros puestos. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida')
const HORA = 3_600_000
const SOL = {
  'pv.potencia': 2400, 'pv.1.tension': 310, 'pv.1.corriente': 7.1, 'pv.2.tension': 295, 'energia.hoy.pv': 12.3, 'red.frecuencia': 60.01,
  'inversor.temperatura': 45, 'inversor.bus.tension': 390, 'bateria.soc': 64,
}

let e: Entorno
let admin: string, tecnico: string, cliente: string, colega: string, sinAsignar: string
let link: Awaited<ReturnType<typeof linkDePrueba>>
let visita: string, soc: string, voltaje: string

const avanzar = (ms: number) => { e.reloj.t += ms }
const leer = (token: string, id = visita) => e.pedir<Api.Visita & { codigo?: string }>('POST', `/visitas/${id}/lectura`, { token })
const releer = async (id = visita) => (await e.ok<Api.Visita>('POST', `/visitas/${id}/lectura`, { token: tecnico }))
const ver = (token = tecnico, id = visita) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const empezar = async (token = tecnico) => {
  const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + HORA).toISOString() } })
  return e.ok<Api.Visita>('POST', `/visitas/${v.id}/empezar`, { token })
}
const anotar = (respuestas: Record<string, Api.Respuesta>, id = visita) => e.ok<Api.Visita>('PUT', `/visitas/${id}/respuestas`, { token: tecnico, cuerpo: { respuestas } })

beforeAll(async () => {
  e = await crearEntorno()
  const [otro] = await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Colega Demo', correo: 'colega@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) }).returning()
  await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: otro!.id })
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  ;[colega, sinAsignar] = [await acceder('colega@demo.electsun.test'), await acceder('libre@demo.electsun.test')]
  link = await linkDePrueba(e, 'EL-RELE-0001')
  await link.vincular(casa)
  const s = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })
  soc = `soc#${s.equipos.find((x) => x.tipo === 'bateria')!.id}`
  voltaje = `string_voltaje#${s.strings.find((x) => x.mppt === 1)!.id}`
  // La historia sembrada ya queda vieja.
  avanzar(2 * HORA)
}, 120_000)
afterAll(async () => {
  await link.cerrar()
  await e.cerrar()
})

describe('volver a leer el inversor en una visita', () => {
  it('solo con la visita en curso, y sin lectura reciente lo dice en vez de guardar ceros', async () => {
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: tecnico, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + HORA).toISOString() } })
    visita = v.id
    expect((await leer(tecnico)).cuerpo).toMatchObject({ codigo: 'no_en_curso' })
    const empezada = await e.ok<Api.Visita>('POST', `/visitas/${visita}/empezar`, { token: tecnico })
    expect(empezada.lecturaInversor).toBeNull()

    const r = await leer(tecnico)
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'sin_lectura'])
    const igual = await ver()
    expect(igual.lecturaInversor).toBeNull()
    expect(igual.lecturasAnteriores).toEqual([])
    expect(igual.respuestas).toEqual(empezada.respuestas)
  })

  it('la primera que llega se guarda y rellena lo que estaba vacío', async () => {
    await link.telemetria(SOL)
    const v = await releer()
    expect(v.lecturaInversor).toMatchObject({ ts: new Date(e.reloj.t).toISOString(), valores: { 'pv.potencia': 2400 } })
    expect(v.lecturasAnteriores).toEqual([])
    expect(v.respuestas).toMatchObject({ potencia_fv: 2.4, energia_hoy: 12.3, frecuencia: 60.01, temp_inversor: 45, [soc]: 64, [voltaje]: 310 })
    expect(v.respuestas).not.toHaveProperty('energia_total')
  })

  it('la siguiente conserva la anterior y no pisa lo escrito a mano, aunque coincidiera con la lectura', async () => {
    const primera = (await ver()).lecturaInversor!
    // Una corrección y una confirmación: las dos son ya del técnico.
    await anotar({ [soc]: 70, frecuencia: 60.01 })
    avanzar(10 * 60_000)
    const { 'energia.hoy.pv': _, ...sinEnergia } = SOL
    await link.telemetria({ ...sinEnergia, 'pv.potencia': 3100, 'pv.1.tension': 322, 'bateria.soc': 72, 'red.frecuencia': 59.98, 'inversor.temperatura': 74 })
    const v = await releer()
    expect(v.lecturaInversor!.valores['pv.potencia']).toBe(3100)
    expect(v.lecturasAnteriores).toEqual([primera])
    expect(v.respuestas).toMatchObject({ potencia_fv: 3.1, [voltaje]: 322, temp_inversor: 74, [soc]: 70, frecuencia: 60.01 })
    // Lo que la nueva no trae se queda como estaba: ni cero ni borrado.
    expect(v.respuestas.energia_hoy).toBe(12.3)
    // Y lo que se sale de rango sale como borrador, igual que si lo hubiera escrito él.
    expect(v.hallazgos.map((h) => h.titulo)).toContain('El inversor se calienta demasiado')

    // Sin nada nuevo desde entonces, no se apunta dos veces.
    expect((await releer()).lecturasAnteriores).toHaveLength(1)
  })

  it('un cero medido vale, pero de noche no dice nada de los strings', async () => {
    const antes = await ver()
    avanzar(8 * HORA)
    await link.telemetria({ 'pv.potencia': 0, 'pv.1.tension': 0, 'bateria.soc': 50 })
    const v = await releer()
    expect(v.respuestas.potencia_fv).toBe(0)
    expect(v.respuestas[voltaje]).toBe(antes.respuestas[voltaje])
    expect(v.lecturasAnteriores!.map((l) => l.valores['pv.potencia'])).toEqual([2400, 3100])
  })

  it('solo la lee quien atiende la visita', async () => {
    for (const token of [colega, admin]) {
      const r = await leer(token)
      expect([r.estado, r.cuerpo.codigo]).toEqual([403, 'no_es_tu_visita'])
    }
    expect((await leer(cliente)).estado).toBe(403)
    expect((await leer(sinAsignar)).estado).toBe(404)
  })

  it('el informe enseña la vigente y las anteriores; al cliente, solo lo suyo. Cerrada ya no se relee', async () => {
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', cerrada: e.ctx.ahora() }).where(eq(t.visitas.id, visita))
    const informe = await ver(cliente)
    expect(informe.lecturaInversor!.valores['pv.potencia']).toBe(0)
    expect(informe.lecturasAnteriores).toHaveLength(2)
    expect(JSON.stringify(informe)).not.toContain('inversor.bus.tension')
    expect(JSON.stringify(await ver(admin))).toContain('inversor.bus.tension')
    expect((await leer(tecnico)).cuerpo).toMatchObject({ codigo: 'no_en_curso' })
  })

  it('reprogramar la olvida; y en una visita de antes solo cambia lo que dejó su lectura', async () => {
    avanzar(10 * 60_000)
    await link.telemetria(SOL)
    const v = await empezar()
    expect(v.respuestas).toMatchObject({ potencia_fv: 2.4, [soc]: 64 })
    avanzar(10 * 60_000)
    await link.telemetria({ ...SOL, 'bateria.soc': 66 })
    expect((await releer(v.id)).lecturasAnteriores).toHaveLength(1)
    const movida = await e.ok<Api.VisitaResumen>('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { programada: new Date(e.reloj.t + 48 * HORA).toISOString() } })
    const limpia = await ver(tecnico, movida.id)
    expect(limpia).toMatchObject({ estado: 'programada', lecturaInversor: null, lecturasAnteriores: [], respuestas: {} })

    // Como la dejó el servidor de antes: con su lectura y sin la cuenta de qué puso.
    const otra = await empezar()
    await e.ctx.bd.update(t.visitas).set({ delInversor: null, respuestas: { ...otra.respuestas, potencia_fv: 9.9 } }).where(eq(t.visitas.id, otra.id))
    avanzar(10 * 60_000)
    await link.telemetria({ ...SOL, 'bateria.soc': 81 })
    const despues = await releer(otra.id)
    expect(despues.respuestas).toMatchObject({ potencia_fv: 9.9, [soc]: 81 })
  })
})
