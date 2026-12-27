/** El monitoreo como un equipo más: su ficha, sus cortes y las dos órdenes que se le pueden dar (ninguna toca el inversor). */
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { MsgOrden, tema, type Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion')
const flota = (clave: string) => idDemo(`flota:${clave}`)
const HORA = 3_600_000, MINUTO = 60_000

let e: Entorno
let admin: string, tecnico: string, cliente: string
let link: Awaited<ReturnType<typeof linkDePrueba>>
/** Lo que el servidor le mandó al Link, y cómo contesta este. */
const ordenes: MsgOrden[] = []
let respuesta: { ok: boolean; error?: string } | null = { ok: true }

const avanzar = (ms: number) => { e.reloj.t += ms }
const ficha = (token: string, sistema = casa) => e.ok<Api.FichaMonitoreo>('GET', `/sistemas/${sistema}/monitoreo`, { token })
const estado = (x: Record<string, unknown>) => link.publicar('estado', { enLinea: true, ...x })
const DE_EL = {
  firmware: '0.1.0', plataforma: 'linux', ip: '192.168.1.77', red: 'wifi', senal: -63, enCola: 4, fase: 'leyendo', ritmoS: 5,
  adaptador: { puerto: '/dev/ttyUSB0', chip: 'CH340 · USB Serial' }, arrancado: '2026-12-26T12:00:00.000Z',
  lecturas: { buenas: 900, fallidas: 3, ilegibles: 1 }, respuestaMs: 410, otroEquipo: false,
}
const equipo = {
  origen: 'emulado', perfil: 'luxpower-sna', perfilVersion: '1', marca: 'LuxpowerTek', modelo: 'SNA-US 6K', serie: 'DEMO-PRUEBA-1', firmware: 'cEAA-0101',
  puerto: { baudios: 19200, paridad: 'N', idModbus: 1 }, candidatos: [{ perfil: 'luxpower-sna', puntos: 14 }, { perfil: 'luxpower-lxp', puntos: 3 }],
}

/** El Link de mentira atiende a las órdenes: anota lo que le llega y contesta lo que toque. */
async function atender() {
  await link.cliente.subscribeAsync(tema(link.linkId, 'orden'), { qos: 1 })
  link.cliente.on('message', (_tema, datos) => {
    const orden = MsgOrden.parse(JSON.parse(datos.toString()))
    ordenes.push(orden)
    if (respuesta) void link.publicar('respuesta', { id: orden.id, ...respuesta })
  })
}
const pedirRitmo = (token: string, segundos = 10, sistema = casa) =>
  e.pedir<Api.AjusteMonitoreo>('POST', `/sistemas/${sistema}/monitoreo/ritmo`, { token, cuerpo: { segundos } })
const pedirIdentificar = (token: string, sistema = casa) =>
  e.pedir<Api.AjusteMonitoreo>('POST', `/sistemas/${sistema}/monitoreo/identificar`, { token, cuerpo: {} })
async function hasta(x: () => Promise<boolean>) {
  for (let i = 0; i < 100; i++) { if (await x()) return; await new Promise((r) => setTimeout(r, 30)) }
  throw new Error('no llegó a pasar')
}

beforeAll(async () => {
  e = await crearEntorno({ flota: { detalle: 2, historia: 40 } })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
}, 180_000)
afterAll(async () => {
  await link?.cerrar()
  await e.cerrar()
})

describe('la ficha del monitoreo', () => {
  it('sin Link vinculado la ficha llega vacía, sin ser un error, y no hay a quién dar órdenes', async () => {
    for (const token of [admin, cliente]) {
      expect(await ficha(token)).toEqual({
        sistemaId: casa, monitoreo: null, imagen: 'electsun-link', senalDbm: { valor: null, motivo: 'sin_datos' },
        disponibilidad: { fraccion: { valor: null, motivo: 'sin_historia' }, desde: null, dias: 0 }, cortes: [], totalCortes: 0, diagnostico: null, ajustes: null,
        llegadas: { intervaloMin: 30, dias: [] },
      })
    }
    for (const r of [await pedirRitmo(admin), await pedirIdentificar(admin)]) {
      expect([r.estado, (r.cuerpo as unknown as { codigo: string }).codigo]).toEqual([409, 'sin_link'])
    }
  })

  it('recién vinculado no inventa historia; cuenta lo que dice el equipo', async () => {
    link = await linkDePrueba(e, 'EL-FICH-0001')
    await atender()
    await link.vincular(casa)
    const nada = await ficha(admin)
    expect(nada.disponibilidad).toEqual({ fraccion: { valor: null, motivo: 'sin_historia' }, desde: null, dias: 0 })
    expect(nada.monitoreo).toMatchObject({ enLinea: false, desde: null, salida: null, version: null })
    expect(nada.senalDbm).toEqual({ valor: null, motivo: 'sin_datos' })

    await estado(DE_EL)
    await link.publicar('equipo', equipo)
    const x = await ficha(tecnico)
    expect(x.imagen).toBe('electsun-link')
    expect(x.monitoreo).toMatchObject({ enLinea: true, desde: new Date(e.reloj.t).toISOString(), salida: 'wifi', version: '0.1.0', linkId: 'EL-FICH-0001' })
    expect(x.senalDbm).toEqual({ valor: -63, tipo: 'medido' })
    expect(x.diagnostico).toMatchObject({
      fase: 'leyendo', puerto: '/dev/ttyUSB0', chip: 'CH340 · USB Serial', baudios: 19200, paridad: 'N', direccion: 1,
      perfil: { id: 'luxpower-sna', version: '1', marca: 'LuxpowerTek' }, ritmoS: 5, enCola: 4, respuestaMs: 410, otroEquipo: false, ip: '192.168.1.77',
      lecturas: { buenas: 900, fallidas: 3, ilegibles: 1, desde: '2026-12-26T12:00:00.000Z' },
      confianza: { valor: { valor: 0.824, tipo: 'calculado' }, puntos: 14, umbral: 6, segundo: { perfil: 'luxpower-lxp', puntos: 3 } },
    })
  })

  it('el cliente ve su equipo, sin diagnóstico de campo; y el de otro no existe para él', async () => {
    const x = await ficha(cliente)
    expect(x.diagnostico).toBeNull()
    expect(x.ajustes).toBeNull()
    expect(x.monitoreo).toMatchObject({ enLinea: true, salida: 'wifi', version: '0.1.0' })
    for (const reservado of ['192.168.', '/dev/tty', 'CH340']) expect(JSON.stringify(x)).not.toContain(reservado)
    expect((await e.pedir('GET', `/sistemas/${otra}/monitoreo`, { token: cliente })).estado).toBe(404)
    // El técnico tampoco llega al sistema que no tiene asignado.
    expect((await e.pedir('GET', `/sistemas/${flota('lavega')}/monitoreo`, { token: tecnico })).estado).toBe(404)
    expect((await pedirRitmo(tecnico, 10, flota('lavega'))).estado).toBe(404)
    expect((await pedirRitmo(cliente)).estado).toBe(403)
    expect((await pedirIdentificar(cliente)).estado).toBe(403)
  })

  it('disponibilidad y cortes salen de cuándo entró y salió', async () => {
    avanzar(10 * HORA)
    await estado({ ...DE_EL, enLinea: false })
    const cayo = e.reloj.t
    avanzar(30 * MINUTO)
    const fuera = await ficha(tecnico)
    expect(fuera.monitoreo).toMatchObject({ enLinea: false, desde: new Date(cayo).toISOString(), salida: 'wifi' })
    expect(fuera.cortes).toEqual([{ desde: new Date(cayo).toISOString(), hasta: null, minutos: 30 }])
    // Lo de este momento no se sabe de quien no contesta; cómo está conectado, sí.
    expect(fuera.senalDbm).toEqual({ valor: null, motivo: 'sin_datos' })
    expect(fuera.diagnostico).toMatchObject({ fase: null, enCola: null, respuestaMs: null, otroEquipo: null, puerto: '/dev/ttyUSB0', ritmoS: 5 })

    avanzar(30 * MINUTO)
    await estado(DE_EL)
    const volvio = e.reloj.t
    avanzar(9 * HORA)
    // Un parpadeo cuenta en el porcentaje, pero no es un corte que enseñar.
    await estado({ ...DE_EL, enLinea: false })
    avanzar(30_000)
    await estado(DE_EL)
    avanzar(30_000)
    const x = await ficha(admin)
    expect(x.cortes).toEqual([{ desde: new Date(cayo).toISOString(), hasta: new Date(volvio).toISOString(), minutos: 60, llegoDespues: false }])
    const total = e.reloj.t - Date.parse(x.disponibilidad.desde!)
    expect(x.disponibilidad.fraccion.valor).toBeCloseTo(1 - (HORA + 30_000) / total, 3)
    expect(x.disponibilidad.dias).toBe(0.8)
    expect(x.monitoreo!.desde).toBe(new Date(e.reloj.t - 30_000).toISOString())
  })

  it('si el reloj del servidor retrocede, la ficha sale igual, sin historia', async () => {
    const era = e.reloj.t
    try {
      avanzar(-5 * 24 * HORA)
      const x = await ficha(admin)
      expect(x.disponibilidad).toMatchObject({ fraccion: { valor: null, motivo: 'sin_historia' }, dias: 0 })
    } finally { e.reloj.t = era }
  })

  it('cerrarse la conexión también abre un corte, y la telemetría lo cierra', async () => {
    const abiertos = async () => (await e.ctx.bd.select().from(t.linkCortes).where(and(eq(t.linkCortes.linkId, link.linkId), isNull(t.linkCortes.hasta)))).length
    await link.cliente.endAsync(true)
    await hasta(async () => (await abiertos()) === 1)
    avanzar(5 * MINUTO)
    await link.reconectar()
    await atender()
    await link.telemetria({ 'bateria.soc': 60 })
    expect(await abiertos()).toBe(0)
    expect((await ficha(admin)).monitoreo!.enLinea).toBe(true)
  })

  it('un corte que nadie avisó lo apunta la vigilancia, desde la última vez que se vio', async () => {
    await estado(DE_EL)
    const visto = e.reloj.t
    // Como tras reiniciar el servidor: nadie en línea y ningún corte.
    await e.ctx.bd.update(t.links).set({ enLinea: false }).where(eq(t.links.linkId, link.linkId))
    avanzar(20 * MINUTO)
    await e.vigilar()
    await e.vigilar()
    const x = await ficha(admin)
    expect(x.cortes[0]).toEqual({ desde: new Date(visto).toISOString(), hasta: null, minutos: 20 })
    expect(x.cortes.filter((c) => c.hasta === null)).toHaveLength(1)
    await estado(DE_EL)
    expect((await ficha(admin)).cortes[0]!.hasta).toBe(new Date(e.reloj.t).toISOString())
  })

  it('si el que faltó fue el servidor, el Link tiene su rato para volver antes de que se le culpe', async () => {
    const era = e.ctx.arranque, visto = e.reloj.t
    const abierta = async () => (await e.ok('GET', `/sistemas/${casa}/alertas?activas=true`, { token: admin })).some((x: Api.Alerta) => x.codigo === 'sin_comunicacion')
    const enLista = async () => (await e.ok<Api.Flota>('GET', '/flota', { token: cliente })).sistemas.find((x) => x.id === casa)!.monitoreo!
    const cortes = (await ficha(admin)).totalCortes
    await link.telemetria({ 'bateria.soc': 60 })
    try {
      // Veinte minutos caído. Al volver nadie está en línea todavía.
      avanzar(20 * MINUTO)
      await e.ctx.bd.update(t.links).set({ enLinea: false }).where(eq(t.links.linkId, link.linkId))
      e.ctx.arranque = new Date(e.reloj.t)
      await e.vigilar()
      expect((await ficha(cliente)).monitoreo).toMatchObject({ enLinea: false, volviendo: true })
      expect(await enLista()).toMatchObject({ enLinea: false, volviendo: true })
      expect([await abierta(), (await ficha(admin)).totalCortes]).toEqual([false, cortes])

      // Ya tuvo tiempo: deja de disculparse, pero la alerta espera a sus diez minutos.
      avanzar(4 * MINUTO)
      await e.vigilar()
      expect((await ficha(cliente)).monitoreo).not.toHaveProperty('volviendo')
      expect(await enLista()).not.toHaveProperty('volviendo')
      expect(await abierta()).toBe(false)

      avanzar(7 * MINUTO)
      await e.vigilar()
      expect(await abierta()).toBe(true)
      expect((await ficha(admin)).cortes[0]).toEqual({ desde: new Date(visto).toISOString(), hasta: null, minutos: 31 })

      // Uno que ya se sabía caído no estrena plazo porque el servidor arranque otra vez.
      e.ctx.arranque = new Date(e.reloj.t)
      expect((await ficha(cliente)).monitoreo).not.toHaveProperty('volviendo')
    } finally { e.ctx.arranque = era }
    await estado(DE_EL)
    await link.telemetria({ 'bateria.soc': 60 })
    expect(await abierta()).toBe(false)
  })

  it('el que se acaba de caer también puede volver solo', async () => {
    await estado({ ...DE_EL, enLinea: false })
    expect((await ficha(cliente)).monitoreo).toMatchObject({ enLinea: false, volviendo: true })
    avanzar(3 * MINUTO)
    expect((await ficha(cliente)).monitoreo).not.toHaveProperty('volviendo')
    await estado(DE_EL)
  })
})

describe('las órdenes al Link', () => {
  it('quedan escritas con quién las dio; el ritmo llega con sus segundos e identificar fuerza la búsqueda', async () => {
    const r = await pedirRitmo(tecnico, 15)
    expect(r.cuerpo).toMatchObject({ accion: 'ritmo', segundos: 15, quien: 'Rafael Demo', estado: 'hecho', error: null })
    expect(ordenes.at(-1)).toMatchObject({ orden: 'ritmo', segundos: 15, id: r.cuerpo.id })
    avanzar(MINUTO)
    const i = await pedirIdentificar(admin)
    expect(i.cuerpo).toMatchObject({ accion: 'identificar', segundos: null, quien: 'Marta Demo', estado: 'hecho' })
    expect(ordenes.at(-1)).toMatchObject({ orden: 'identificar', forzar: true })
    const x = await ficha(tecnico)
    expect(x.ajustes!.map((a) => [a.accion, a.quien])).toEqual([['identificar', 'Marta Demo'], ['ritmo', 'Rafael Demo']])
  })

  it('si el equipo dice que no, se anota por qué', async () => {
    respuesta = { ok: false, error: 'El inversor no contesta' }
    avanzar(MINUTO)
    expect((await pedirIdentificar(admin)).cuerpo).toMatchObject({ estado: 'fallido', error: 'El inversor no contesta' })
  })

  it('si tarda en contestar queda pendiente, y la respuesta tardía la cierra', async () => {
    respuesta = null
    avanzar(MINUTO)
    const r = await pedirRitmo(admin, 30)
    expect(r.cuerpo.estado).toBe('pendiente')
    await link.publicar('respuesta', { id: r.cuerpo.id, ok: true })
    expect((await ficha(admin)).ajustes![0]).toMatchObject({ id: r.cuerpo.id, estado: 'hecho' })
    respuesta = { ok: true }
  }, 20_000)

  it('no admite un ritmo que atosigue al inversor, ni ordenar a quien no está', async () => {
    for (const segundos of [0, 1, 301, 2.5]) expect((await pedirRitmo(admin, segundos)).estado, String(segundos)).toBe(400)
    const antes = ordenes.length
    await estado({ ...DE_EL, enLinea: false })
    const r = await pedirRitmo(admin)
    expect([r.estado, (r.cuerpo as unknown as { codigo: string }).codigo]).toEqual([409, 'sin_conexion'])
    expect(ordenes).toHaveLength(antes)
  })

  it('de un enlace que se cae sin parar da los últimos cortes y cuántos hubo', async () => {
    const [l] = await e.ctx.bd.select().from(t.links).where(eq(t.links.linkId, link.linkId))
    const desde = e.reloj.t - 6 * HORA
    await e.ctx.bd.update(t.links).set({ registradoDesde: new Date(desde - HORA), vinculado: new Date(desde - HORA) }).where(eq(t.links.linkId, link.linkId))
    await e.ctx.bd.insert(t.linkCortes).values(Array.from({ length: 70 }, (_, i) => ({ linkId: link.linkId, sistemaId: l!.sistemaId!, desde: new Date(desde + i * 5 * MINUTO), hasta: new Date(desde + i * 5 * MINUTO + 2 * MINUTO) })))
    const x = await ficha(admin)
    expect(x.cortes).toHaveLength(50)
    expect(x.totalCortes).toBeGreaterThanOrEqual(70)
    expect(Date.parse(x.cortes[0]!.desde)).toBeGreaterThan(Date.parse(x.cortes[49]!.desde))
  })

  it('al desvincular se cierra lo suyo y en otra casa empieza de cero', async () => {
    await e.ok('DELETE', `/sistemas/${casa}/vinculo`, { token: admin })
    expect(await e.ctx.bd.select().from(t.linkCortes).where(and(eq(t.linkCortes.linkId, link.linkId), isNull(t.linkCortes.hasta)))).toEqual([])
    await link.vincular(otra)
    const x = await ficha(admin, otra)
    expect(x.cortes).toEqual([])
    expect(x.ajustes).toEqual([])
    expect(x.disponibilidad.fraccion).toEqual({ valor: null, motivo: 'sin_historia' })
  })
})

describe('la demostración', () => {
  it('cada sistema de la flota con Link tiene su historia coherente', async () => {
    const santiago = await ficha(admin, flota('santiago'))
    expect(santiago.monitoreo).toMatchObject({ enLinea: true, salida: 'ethernet', version: '0.1.0' })
    expect(santiago.senalDbm).toEqual({ valor: null, motivo: 'sin_medida' })
    expect(santiago.disponibilidad.dias).toBe(30)
    expect(santiago.disponibilidad.fraccion.valor).toBeGreaterThan(0.95)
    expect(santiago.disponibilidad.fraccion.valor).toBeLessThan(1)
    expect(santiago.ajustes).toEqual([expect.objectContaining({ accion: 'ritmo', quien: 'Rafael Demo', estado: 'hecho' })])

    // El callado está fuera desde la última lectura, con un solo corte abierto.
    const bavaro = await ficha(admin, flota('bavaro'))
    expect(bavaro.monitoreo!.enLinea).toBe(false)
    expect(bavaro.cortes[0]).toMatchObject({ desde: bavaro.monitoreo!.ultimaLectura, hasta: null })
    expect(bavaro.cortes.filter((c) => c.hasta === null)).toHaveLength(1)
    expect(bavaro.diagnostico!.fase).toBeNull()

    expect((await ficha(admin, flota('lavega'))).senalDbm).toEqual({ valor: -58, tipo: 'medido' })
    // Sin perfil que lo reconozca no hay confianza que enseñar.
    expect((await ficha(admin, flota('romana'))).diagnostico!.confianza).toBeNull()
    expect((await ficha(admin, flota('barahona'))).monitoreo).toBeNull()
  })
})
