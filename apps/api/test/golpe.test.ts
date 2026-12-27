/** La inestabilidad en la red: qué salto cuenta, qué queda anotado y para quién. Todos los números son inventados. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { conSalto, saltoEntre, seConfirma, seCuenta, seMovio, type Rato } from '../src/dominio/golpe.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

/** Lo normal de una casa con luz. */
const CASA = { 'red.tension': 122, 'red.2.tension': 122.4, 'red.frecuencia': 60, 'red.potencia': 300, 'carga.potencia': 900, 'pv.potencia': 800, 'bateria.potencia': -200, 'bateria.soc': 90, 'inversor.estado': 'autoconsumo' }
/** Lo que cambia al arrancar algo de 2 kW en la casa. */
const AIRE = { 'carga.potencia': 2900, 'red.potencia': 2300 }
/** Las dos líneas, `v` voltios más arriba. */
const a = (v: number, mas: Record<string, number | string> = {}) => ({ ...CASA, 'red.tension': Math.round((122 + v) * 10) / 10, 'red.2.tension': Math.round((122.4 + v) * 10) / 10, ...mas })

describe('qué es un salto', () => {
  it('uno brusco de la tensión sin que cambie la potencia', () => {
    expect(saltoEntre(CASA, a(0.1))).toBeNull()
    expect(saltoEntre(CASA, a(-2.5))).toBe(2.5)
    expect(saltoEntre(CASA, a(1, { 'carga.potencia': 1100, 'red.potencia': 500 }))).toBe(1)
    // Un aire que arranca también la baja: eso es de la casa.
    expect(saltoEntre(CASA, a(-2.5, { 'carga.potencia': 2600, 'red.potencia': 2000 }))).toBeNull()
    // Igual si lo que cambia es lo que producen los paneles o lo que toma la batería.
    expect(saltoEntre(CASA, a(2, { 'pv.potencia': 2400 }))).toBeNull()
    expect(saltoEntre(CASA, a(2, { 'bateria.potencia': -1600 }))).toBeNull()
  })
  it('sin saber la potencia, o sin luz a un lado, no se dice nada', () => {
    const { 'carga.potencia': _, 'red.potencia': __, ...sinPotencia } = a(-3)
    expect(saltoEntre(CASA, sinPotencia)).toBeNull()
    expect(saltoEntre(CASA, { ...CASA, 'red.tension': 0, 'red.2.tension': 0, 'red.frecuencia': 0 })).toBeNull()
    expect(saltoEntre({ 'carga.potencia': 900 }, a(-3))).toBeNull()
  })
  it('la lectura siguiente dice si era de la casa', () => {
    const en = (s: number) => new Date(1_700_000_000_000 + s * 1000), p = { ts: en(0).toISOString(), v: 2.5 }, aire = { 'carga.potencia': 2600, 'red.potencia': 2000 }
    const { 'carga.potencia': _, 'red.potencia': __, ...sinPotencia } = a(-2.5)
    expect([seMovio(CASA, a(-2.5)), seMovio(CASA, a(-2.5, aire)), seMovio(CASA, sinPotencia)]).toEqual([false, true, null])
    expect(seConfirma(p, a(-2.5), a(-2.5), en(5))).toBe(true)
    expect(seConfirma(p, a(-2.5), a(-2.5, aire), en(5))).toBe(false)
    expect(seConfirma(p, a(-2.5), sinPotencia, en(5))).toBeNull()
    // Si la siguiente tarda, ya no se sabe; pero si para entonces se fue la luz, la potencia cambió por eso.
    expect(seConfirma(p, {}, a(-2.5), en(60))).toBe(false)
    expect(seConfirma(p, {}, { ...CASA, 'red.tension': 0, 'red.2.tension': 0, 'red.frecuencia': 0, 'red.potencia': 0 }, en(60))).toBe(true)
  })
  it('la ida y la vuelta son uno, y uno solo no se cuenta', () => {
    const en = (s: number) => new Date(1_700_000_000_000 + s * 1000)
    const ida = conSalto(null, en(0), 2.6, false), vuelta = conSalto(ida, en(5), 2.4, false)
    expect(vuelta).toMatchObject({ saltos: 1, mayorV: 2.6 })
    expect(seCuenta(vuelta)).toBe(false)
    const otro = conSalto(vuelta, en(120), 0.9, false)
    expect([otro.saltos, seCuenta(otro)]).toEqual([2, true])
    // Dos saltos pequeños no; soltándose después, sí.
    const chicos: Rato = conSalto(conSalto(null, en(0), 1, false), en(60), 0.9, false)
    expect(seCuenta(chicos)).toBe(false)
    expect(seCuenta({ ...chicos, soltado: { ts: en(90).toISOString(), sinLuz: false } })).toBe(true)
    expect(conSalto(otro, en(900), 1, false)).toMatchObject({ saltos: 1, desde: en(900).toISOString() })
    expect(conSalto(otro, en(60), 3, false)).toBe(otro)
  })
})

let e: Entorno, cliente: string, tecnico: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida'), MIN = 60_000
let dia = 0

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '14:00').toISOString() })
  ;[cliente, tecnico] = [await e.entrar('cliente'), await e.entrar('tecnico')]
  l = await linkDePrueba(e, 'EL-AAAA-0210')
  await l.vincular(casa)
})
beforeEach(async () => {
  e.reloj.t = local('2026-12-27', '14:00').getTime() + dia++ * 1440 * MIN
  await vaciar(e, casa)
  await e.ctx.bd.update(t.sistemas).set({ golpe: null, golpePorVer: null }).where(eq(t.sistemas.id, casa))
  await lee(CASA, CASA)
})
afterAll(async () => { await l.cerrar(); await e.cerrar() })

/** Cada lectura, cinco segundos después de la anterior. */
async function lee(...valores: Record<string, number | string>[]) {
  for (const v of valores) { e.reloj.t += 5000; await l.telemetria(v) }
}
/** Salta y se queda: la lectura siguiente confirma que la casa no se movió. */
const salta = (v: number) => lee(a(v), a(v))
/** Pasa un rato con la tensión quieta donde estaba. */
async function quieta(minutos: number, v = 0) { e.reloj.t += minutos * MIN; await lee(a(v), a(v)) }
const alertas = (token = tecnico, activas = false) => e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=${activas}`, { token })
const golpes = async (token = tecnico) => (await alertas(token)).filter((x) => x.codigo === 'red.golpe')
/** El caso visto: varios de alrededor de un voltio y uno de dos y medio. */
async function elCaso() {
  const salto = async (v: number) => { await salta(v); return new Date(e.reloj.t - 5000).toISOString() }
  const empezo = await salto(1)
  await quieta(1, 1); await salta(0); await quieta(1)
  return { empezo, acabo: await salto(-2.6) }
}

describe('lo que queda anotado', () => {
  it('uno solo, por grande que sea, no; tampoco con el ruido de siempre', async () => {
    await lee(a(0.1), a(0), a(-0.1), a(0))
    await salta(-3)
    await quieta(2, -3)
    expect(await golpes()).toEqual([])
  })

  it('varios seguidos: la hora, cuántos, el mayor y cuánto duró; para Electsun y sin cambiar lo que se dice', async () => {
    const antes = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: cliente })
    const { empezo, acabo } = await elCaso()
    const [g, ...mas] = await golpes()
    expect(mas).toEqual([])
    expect(g).toMatchObject({ titulo: 'Inestabilidad en la red', gravedad: 'info', accion: 'ninguna', desde: empezo, hasta: acabo, golpe: { saltos: 3, mayorV: 2.6 } })
    expect(g!.detalle).toBe('3 saltos de tensión en 3 min, el mayor de 2.6 V, sin que la casa cambiara lo que gasta.')
    // Ya cerrado: no es algo que esté pasando.
    expect((await alertas(tecnico, true)).filter((x) => x.codigo === 'red.golpe')).toEqual([])
    expect(await golpes(cliente)).toEqual([])
    const despues = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: cliente })
    expect([despues.situacion.frase, despues.situacion.tono, despues.alertasActivas]).toEqual([antes.situacion.frase, antes.situacion.tono, antes.alertasActivas])
    const enLaHistoria = async (token: string) => (await e.ok<Api.PaginaHistorial>('GET', `/sistemas/${casa}/historial?tipos=alerta`, { token })).filas.filter((h) => h.titulo === 'Inestabilidad en la red')
    expect((await enLaHistoria(tecnico)).length).toBe(1)
    expect(await enLaHistoria(cliente)).toEqual([])
    // Otro más dentro del rato alarga el mismo.
    await quieta(3, -2.6); await salta(-1.5)
    expect(await golpes()).toMatchObject([{ id: g!.id, golpe: { saltos: 4, mayorV: 2.6 }, hasta: new Date(e.reloj.t - 5000).toISOString() }])
  })

  it('los de la propia casa no cuentan', async () => {
    await lee(a(-2.4, AIRE)); await quieta(1)
    await lee(a(-2.4, AIRE)); await quieta(1)
    expect(await golpes()).toEqual([])
  })

  // Lo visto en un equipo real: unas veces la tensión cambia una lectura antes que los vatios, y otras, una después.
  it.each([['antes', [a(-2.4), a(-2.4, AIRE), a(-2.4, AIRE), a(0, AIRE), a(0), a(0)]], ['después', [a(0, AIRE), a(-2.4, AIRE), a(-2.4, AIRE), a(-2.4), a(0), a(0)]]])(
    'ni uno que se enciende y se apaga, si la tensión se entera una lectura %s que los vatios', async (_, vuelta) => {
      for (let i = 0; i < 6; i++) await lee(...vuelta)
      expect(await golpes()).toEqual([])
    })

  it('con lecturas muy separadas no se sabe si fue de golpe', async () => {
    for (const v of [-3, 0, -3, 0]) { e.reloj.t += MIN; await l.telemetria(a(v)) }
    expect(await golpes()).toEqual([])
  })

  it('al pasar de lecturas de un origen a otro, lo que estaba a medias se deja', async () => {
    const guarda = async (origen: 'grabado' | 'emulado', ...valores: Record<string, number | string>[]) => {
      for (const v of valores) { e.reloj.t += 5000; await guardarLectura(e.ctx, casa, new Date(e.reloj.t), origen, v, []) }
    }
    const enCurso = async () => (await e.ctx.bd.select({ golpe: t.sistemas.golpe, porVer: t.sistemas.golpePorVer }).from(t.sistemas).where(eq(t.sistemas.id, casa)))[0]
    await guarda('grabado', CASA, CASA, a(-1.5), a(-1.5), a(1.1))
    expect(await enCurso()).toMatchObject({ golpe: { saltos: 1, mayorV: 1.5 }, porVer: { v: 2.6 } })
    await guarda('emulado', a(1.1), a(1.1))
    expect(await enCurso()).toEqual({ golpe: null, porVer: null })
    expect(await golpes()).toEqual([])
  })

  it('si al poco el inversor se suelta de la calle, va unido', async () => {
    await elCaso()
    await quieta(2, -2.6)
    await lee(a(-2.6, { 'inversor.estado': 'respaldo', 'red.potencia': 0 }))
    const [g] = await golpes()
    expect(g!.golpe).toEqual({ saltos: 3, mayorV: 2.6, soltado: { ts: new Date(e.reloj.t).toISOString(), sinLuz: false } })
    expect(g!.detalle).toContain('el inversor se soltó de la calle.')
  })

  it('con un solo salto grande y soltándose, también se cuenta', async () => {
    await salta(-2.8)
    expect(await golpes()).toEqual([])
    e.reloj.t += MIN
    const sin = a(0, { 'red.tension': 0, 'red.2.tension': 0, 'red.frecuencia': 0, 'red.potencia': 0 })
    // Una sola lectura sin calle puede ser ruido.
    await lee(sin)
    expect(await golpes()).toEqual([])
    await lee(sin)
    const [g] = await golpes()
    expect(g).toMatchObject({ golpe: { saltos: 1, mayorV: 2.8, soltado: { sinLuz: true } } })
    expect(g!.detalle).toMatch(/^1 salto de tensión de 2\.8 V, .* A la[s]? \d+:\d\d [ap]m se fue la luz\.$/)
  })

  it('soltarse mucho después ya no va con él', async () => {
    await salta(-2.8)
    await quieta(15, -2.8)
    await lee(a(-2.8, { 'inversor.estado': 'respaldo', 'red.potencia': 0 }))
    expect(await golpes()).toEqual([])
  })
})

describe('con varios inversores', () => {
  const INV = 'eq-inv-huawei-sun2000-20ktl-m3'
  it('habla el de la pinza, y lo que ven los dos no se cuenta dos veces', async () => {
    const admin = await e.entrar('administrador'), I = [randomUUID(), randomUUID()]
    const { sistema } = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
      cliente: { nombre: 'Cliente de prueba', correo: null, telefono: null }, nombre: 'Nave de prueba', tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
      equipos: I.map((id) => ({ id, catalogoId: INV, cantidad: 1 })),
      cambios: [{ id: randomUUID(), cuando: new Date(e.reloj.t - 1000).toISOString(), que: 'como', datos: { pinza: 'entrada', pinzaDe: I[0] } }],
    } })
    const nave = sistema.id
    const vuelta = async (v: number) => {
      e.reloj.t += 5000
      for (const [i, inversorId] of I.entries()) await guardarLectura(e.ctx, nave, new Date(e.reloj.t + i * 1000), 'emulado', { 'red.tension': 277 + v + i * 0.6, 'red.potencia': 5000, 'pv.potencia': 9000 }, [], { inversorId })
    }
    const suyos = async () => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${nave}/alertas?activas=false`, { token: admin })).filter((x) => x.codigo === 'red.golpe')
    await vuelta(0); await vuelta(0)
    await vuelta(-2.5); await vuelta(-2.5)
    expect(await suyos()).toEqual([])
    e.reloj.t += MIN
    await vuelta(-2.5); await vuelta(-2.5); await vuelta(-1.5); await vuelta(-1.5)
    expect(await suyos()).toMatchObject([{ golpe: { saltos: 2, mayorV: 2.5 } }])
  })
})
