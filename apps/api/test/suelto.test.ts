/** Hay luz en la calle y el inversor va por su cuenta: cuándo se dice, qué se dice y cuándo se calla. Con el broker de verdad. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno, cliente: string, tecnico: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida'), LINK = 'EL-AAAA-0140', MIN = 60_000
let dia = 0

// Inventado, del mismo tipo que lo que se ve en la realidad.
const CALLE = { 'red.tension': 126.4, 'red.2.tension': 126.4, 'red.frecuencia': 59.9 }
const SUELTO = { ...CALLE, 'inversor.estado': 'respaldo', 'red.potencia': 0, 'pv.potencia': 95, 'carga.potencia': 260, 'bateria.potencia': 165, 'bateria.soc': 96 }
const EN_RED = { ...SUELTO, 'inversor.estado': 'autoconsumo', 'red.potencia': 150, 'bateria.potencia': 0 }
const SIN_LUZ = { ...SUELTO, 'red.tension': 0, 'red.2.tension': 0, 'red.frecuencia': 0 }
const generico = (activo = true) => l.evento({ tipo: 'alarma', codigo: 'alarma.red.4', texto: 'Red anormal', clase: 'red', asunto: 'otro', activo })

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '09:00').toISOString() })
  ;[cliente, tecnico] = [await e.entrar('cliente'), await e.entrar('tecnico')]
  l = await linkDePrueba(e, LINK)
  await l.vincular(casa)
})
beforeEach(async () => {
  e.reloj.t = local('2026-12-27', '09:00').getTime() + dia++ * 1440 * MIN
  await vaciar(e, casa)
  await lee(EN_RED)
})
afterAll(async () => { await l.cerrar(); await e.cerrar() })

async function lee(valores: Record<string, number | string>, minutos = 1) {
  for (let i = 0; i < minutos; i++) { e.reloj.t += MIN; await l.telemetria(valores) }
}
const abiertas = async (token = tecnico) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token })).filter((a) => a.asunto !== 'garantia' && a.asunto !== 'contrato')
const asuntos = async () => (await abiertas()).map((a) => a.asunto).sort()
const ficha = (token = tecnico) => e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token })
const filas = () => e.ctx.bd.select().from(t.alertas).where(eq(t.alertas.sistemaId, casa))
const hoy = () => e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=dia&fecha=${new Date(e.reloj.t - 4 * 3_600_000).toISOString().slice(0, 10)}`, { token: cliente })

describe('va por su cuenta con luz en la calle', () => {
  it('a los nueve minutos no se dice nada; a los once, sí, desde que empezó', async () => {
    await lee(SUELTO)
    const empezo = new Date(e.reloj.t).toISOString()
    await lee(SUELTO, 9)
    expect(await asuntos()).toEqual([])
    expect((await ficha()).sistema.situacion).toMatchObject({ tono: 'bien', autonomiaMin: null })

    await lee(SUELTO, 2)
    const [suya, ...mas] = await abiertas(cliente)
    expect(mas).toEqual([])
    expect(suya).toMatchObject({ asunto: 'suelto_de_calle', gravedad: 'aviso', desde: empezo, titulo: 'Hay luz en la calle, pero tu villa va con el sol y la batería', accion: 'contactar', tecnico: null })
    expect(suya!.detalle).toMatch(/^Va así desde las 9:0\d am\. .*Si sigue así, escríbenos\.$/)

    const f = await ficha(), [caso, ...otros] = f.casos.filter((c) => c.alertaId)
    expect(otros).toEqual([])
    expect(f.sistema.situacion).toMatchObject({ calle: 'con_luz', casa: 'encendida', tono: 'aviso', alertaId: suya!.id })
    expect(f.sistema.situacion.autonomiaMin).toBeGreaterThan(0)
    expect(caso).toMatchObject({ clave: 'suelto_de_calle', gravedad: 'aviso', desde: empezo, toca: [] })
    expect(caso!.pruebas.map((p) => [p.clave, p.valor.valor])).toEqual([['red.tension', 126.4], ['red.frecuencia', 59.9], ['bateria.soc', 96]])
    expect(caso!.medir!.map((m) => m.id)).toEqual(expect.arrayContaining(['frecuencia', 'alarmas_inversor', 'limites_red']))
    const campo = (await abiertas())[0]!
    expect(campo.titulo).toBe('Hay luz en la calle, pero la villa va con el sol y la batería')
    expect(campo.detalle).toMatch(/tensión y la frecuencia en la entrada, las alarmas del inversor y los límites de red/)
    // Mirar sí; abrir, cortar o cambiar algo, no.
    expect(JSON.stringify([suya, campo, caso])).not.toMatch(/\b(abr[ea]|cort[ea]|apag[au]|cambi[ae]|ajust[ae]|reinici)/i)
  })

  it('vuelve y se cierra', async () => {
    await lee(SUELTO, 12)
    expect(await asuntos()).toEqual(['suelto_de_calle'])
    await lee(EN_RED)
    expect(await asuntos()).toEqual([])
    expect((await ficha()).sistema.situacion).toMatchObject({ autonomiaMin: null })
  })

  it('no es un apagón: ni minutos sin luz ni cortes', async () => {
    await lee(SUELTO, 30)
    const h = await hoy()
    expect(h.puntos.reduce((s, p) => s + (p.sinLuzMin ?? 0), 0)).toBe(0)
    expect(h.puntos.some((p) => p.situacion?.frase.startsWith('Hay luz en la calle'))).toBe(true)
    expect((await filas()).some((a) => a.asunto === 'apagon')).toBe(false)
  })

  it('se va la luz estando suelto: pasa a apagón, y al volver la calle empieza a contar de nuevo', async () => {
    await lee(SUELTO, 12)
    await lee(SIN_LUZ)
    // Una sola lectura en cero puede ser ruido, pero la frase ya no dice que haya luz.
    expect((await ficha()).sistema.situacion).toMatchObject({ calle: 'sin_luz' })
    await lee(SIN_LUZ)
    expect(await asuntos()).toEqual(['apagon'])
    await lee(SIN_LUZ, 15)
    // Lo normal después de un apagón: unos cinco minutos hasta que vuelve.
    await lee(SUELTO, 6)
    expect(await asuntos()).toEqual([])
    await lee(EN_RED)
    expect(await asuntos()).toEqual([])
  })

  it('el aviso del Link de que se fue la luz también lo cierra', async () => {
    await lee(SUELTO, 12)
    e.reloj.t += 2 * MIN
    await l.evento({ tipo: 'red', codigo: 'sin_red', activo: true })
    expect(await asuntos()).toEqual(['apagon'])
  })

  it('sin la tensión de la calle no se afirma nada, dure lo que dure', async () => {
    const { 'red.tension': _, 'red.2.tension': __, ...sin } = SUELTO
    await vaciar(e, casa)
    await lee(sin, 30)
    expect(await asuntos()).toEqual([])
    expect((await ficha()).sistema.situacion).toMatchObject({ calle: 'sin_dato', autonomiaMin: null })
  })

  it('si deja de leerse la tensión, aguanta un momento y se calla', async () => {
    const { 'red.tension': _, 'red.2.tension': __, ...sin } = SUELTO
    await lee(SUELTO, 12)
    await lee(sin, 3)
    expect(await asuntos()).toEqual(['suelto_de_calle'])
    await lee(sin, 6)
    expect(await asuntos()).toEqual([])
  })

  it('comprobar la calle cada poco sin llegar a volver no reinicia la cuenta; un silencio largo, sí', async () => {
    for (let i = 0; i < 3; i++) { await lee(SUELTO, 3); await lee({ ...SUELTO, 'inversor.estado': 'comprobando' }) }
    expect(await asuntos()).toEqual(['suelto_de_calle'])
    await lee(EN_RED)
    await lee(SUELTO, 5)
    e.reloj.t += 20 * MIN
    await lee(SUELTO, 5)
    expect(await asuntos()).toEqual([])
  })

  it('con otro nombre para el mismo modo, y cambiando de uno a otro con el sol', async () => {
    await lee(SUELTO, 6)
    await lee({ ...SUELTO, 'inversor.estado': 'aislado', 'pv.potencia': 900, 'bateria.potencia': -600 }, 6)
    expect(await asuntos()).toEqual(['suelto_de_calle'])
  })

  it('el que funciona así por diseño no avisa', async () => {
    const [antes] = await e.ctx.bd.select({ equipo: t.links.equipo }).from(t.links).where(eq(t.links.linkId, LINK))
    const equipo = { v: 1, ts: new Date(e.reloj.t).toISOString(), origen: 'emulado', perfil: 'luxpower-sna' } as unknown as NonNullable<typeof antes>['equipo']
    await e.ctx.bd.update(t.links).set({ equipo }).where(eq(t.links.linkId, LINK))
    await lee(SUELTO, 15)
    expect(await asuntos()).toEqual([])
    await e.ctx.bd.update(t.links).set({ equipo: antes!.equipo }).where(eq(t.links.linkId, LINK))
  })

  it('la batería baja avisa como sin calle, y se quita al volver', async () => {
    const baja = { ...SUELTO, 'pv.potencia': 0, 'bateria.potencia': 260, 'bateria.soc': 15 }
    await lee(baja, 9)
    expect(await asuntos()).toEqual([])
    await lee(baja, 3)
    expect(await asuntos()).toEqual(['bateria_baja', 'suelto_de_calle'])
    expect((await ficha(cliente)).sistema.situacion).toMatchObject({ tono: 'urgente', frase: expect.stringMatching(/^Hay luz en la calle, pero queda poca batería/) })
    await lee({ ...EN_RED, 'bateria.soc': 15 })
    expect(await asuntos()).toEqual([])
  })
})

describe('lo que el inversor dice de la calle sin decir qué', () => {
  it('no es el voltaje: queda como información y no cambia la frase', async () => {
    await generico()
    await lee(EN_RED)
    const [a, ...mas] = await abiertas()
    expect(mas).toEqual([])
    expect(a).toMatchObject({ asunto: 'aviso_equipo', gravedad: 'info', titulo: 'Aviso sobre la calle', tecnico: 'alarma.red.4: Red anormal' })
    const f = await ficha()
    expect(f.sistema.situacion.tono).toBe('bien')
    expect(f.casos.find((c) => c.alertaId === a!.id)!.pruebas.map((p) => p.clave)).toEqual(['red.tension', 'red.frecuencia'])
    await generico(false)
    expect(await asuntos()).toEqual([])
  })

  it('el que sí declara el voltaje sigue siendo del voltaje', async () => {
    await l.evento({ tipo: 'alarma', codigo: 'alarma.red.0', clase: 'red', asunto: 'voltaje_calle', activo: true })
    expect(await asuntos()).toEqual(['voltaje_calle'])
  })

  it.each([['antes', true], ['después', false]])('si llega %s de saberse que va suelto, es un solo caso con las dos fuentes', async (_, antes) => {
    if (antes) await generico()
    await lee(SUELTO, 12)
    if (!antes) await generico()
    expect(await asuntos()).toEqual(['suelto_de_calle'])
    expect((await ficha()).casos.filter((c) => c.alertaId)).toHaveLength(1)
    const una = (await filas()).find((a) => a.codigo === 'red.suelto')!
    expect(una.fuentes).toEqual(['lectura', 'alarma.alarma.red.4'])
    expect(una.tecnico).toContain('Red anormal')
    // Que el inversor deje de quejarse no quiere decir que haya vuelto.
    await generico(false)
    expect(await asuntos()).toEqual(['suelto_de_calle'])
    await lee(EN_RED)
    expect(await asuntos()).toEqual([])
  })

  it('lo que quedó abierto como voltaje antes de este cambio se corrige cuando el Link lo repite', async () => {
    const desde = new Date(e.reloj.t)
    await e.ctx.bd.insert(t.alertas).values({ sistemaId: casa, codigo: 'red.voltaje', clase: 'red', gravedad: 'info', asunto: 'voltaje_calle', titulo: 'x', detalle: 'x', desde, fuentes: ['alarma.alarma.red.4'] })
    await lee(SUELTO, 12)
    await l.publicar('evento', { ts: desde.toISOString(), tipo: 'alarma', codigo: 'alarma.red.4', texto: 'Red anormal', gravedad: 'aviso', clase: 'red', asunto: 'otro', activo: true, repetido: true })
    expect(await asuntos()).toEqual(['suelto_de_calle'])
  })
})
