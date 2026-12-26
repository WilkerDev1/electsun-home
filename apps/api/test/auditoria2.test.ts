/** Auditoría interna 2 (docs/auditorias/02-interna.md), lo del servidor. */
import { CATALOGO } from '@electsun/catalogo'
import { spawnSync } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import type { Api } from '@electsun/contratos'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { abrirBd } from '../src/bd/conexion.ts'
import * as t from '../src/bd/esquema.ts'
import { monitoreoRutas } from '../src/rutas/monitoreo.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, linkDePrueba, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string
const casa = idDemo('casa-hibrida')

beforeAll(async () => {
  e = await crearEntorno({ env: { URL_APP: 'https://app.ejemplo.test/' } })
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())

const cuantos = (estados: number[]) => estados.reduce<Record<number, number>>((n, x) => ({ ...n, [x]: (n[x] ?? 0) + 1 }), {})

/** Entrar como lo haría alguien detrás del proxy local, que anota su dirección. */
const entrar = (de: string, clave: string, correo = 'cliente@demo.electsun.test') =>
  e.pedir('POST', '/sesion', { cuerpo: { correo, clave }, cabeceras: { 'x-forwarded-for': de } }).then((r) => r.estado)

describe('I1: el intento se anota antes de comprobar la clave', () => {
  it('cien claves malas a la vez: solo se comprueban cinco', async () => {
    const estados = await Promise.all(Array.from({ length: 100 }, (_, i) => entrar('198.51.100.1', `mala-${i}`)))
    expect(cuantos(estados)).toEqual({ 401: 5, 429: 95 })
  })

  it('las que aciertan no gastan el cupo de la dirección', async () => {
    for (let i = 0; i < 40; i++) expect(await entrar('198.51.100.2', CLAVE)).toBe(200)
  })

  it('el código de un Link tampoco se puede probar en ráfaga', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0201', { codigo: '482915' })
    // El manejador directo: cien que entran a la vez, sin que el transporte los ponga en fila.
    const { vincular } = monitoreoRutas(e.ctx)
    const [s] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, casa))
    const probar = (codigo: string) => vincular({ ctx: e.ctx, s: s!, entrada: { linkId: l.linkId, codigo, metodo: 'manual' } } as never)
      .then(() => 200, (x: { estado: number }) => x.estado)
    const estados = await Promise.all(Array.from({ length: 100 }, (_, i) => probar(String(100000 + i))))
    expect(cuantos(estados)).toEqual({ 400: 5, 429: 95 })
    // Agotados los intentos, ni el bueno entra hasta que pase la hora.
    expect(await probar('482915')).toBe(429)
    await l.cerrar()
  })
})

describe('m15: la dirección de cada quien la dice solo el proxy local', () => {
  it('treinta fallos de uno no bloquean a los demás', async () => {
    for (let i = 0; i < 30; i++) expect(await entrar('198.51.100.3', 'mala', `nadie${i}@ejemplo.test`)).toBe(401)
    expect(await entrar('198.51.100.3', CLAVE)).toBe(429)
    expect(await entrar('198.51.100.4', CLAVE)).toBe(200)
  })

  it('desde fuera de la máquina, la cabecera no se cree', async () => {
    const desdeFuera = async (i: number) => (await e.app.inject({
      method: 'POST', url: '/api/sesion', remoteAddress: '203.0.113.9',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${100 + i}` },
      payload: JSON.stringify({ correo: `otro${i}@ejemplo.test`, clave: 'mala' }),
    })).statusCode
    const estados = []
    for (let i = 0; i < 31; i++) estados.push(await desdeFuera(i))
    expect(cuantos(estados)).toEqual({ 401: 30, 429: 1 })
  })
})

const hace = (horas: number) => new Date(e.reloj.t - horas * 3_600_000).toISOString()
const lecturas = async (sistema: string) =>
  (await e.ctx.bd.select({ v: t.crudo.valores }).from(t.crudo).where(eq(t.crudo.sistemaId, sistema))).map((f) => f.v['pv.potencia'])
const avisos = async (sistema: string) =>
  (await e.ctx.bd.select().from(t.alertas).where(eq(t.alertas.sistemaId, sistema))).map((a) => a.codigo).sort()
const desvincular = (sistema: string) => e.ok('DELETE', `/sistemas/${sistema}/vinculo`, { token: admin })

describe('I3 y m1: un Link que cambia de casa no se lleva nada', () => {
  const nueva = idDemo('casa-deye')
  it('las lecturas y los avisos atrasados de la casa anterior no entran en la nueva', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0203')
    for (const s of [casa, nueva]) { await desvincular(s); await vaciar(e, s) }
    const falla = (codigo: string, ts: string, mas: object = {}) =>
      l.publicar('evento', { ts, tipo: 'falla', codigo, texto: codigo, gravedad: 'critica', activo: true, ...mas })
    const telemetria = (ts: string, pv: number) => l.publicar('telemetria', { ts, seq: pv, origen: 'emulado', valores: { 'pv.potencia': pv }, fallidas: [] })

    await l.vincular(casa)
    await telemetria(hace(0), 100)
    expect(await lecturas(casa)).toEqual([100])

    // Se desconecta, y dos horas después queda puesto en otra casa.
    e.reloj.t += 2 * 3_600_000
    await desvincular(casa)
    await l.vincular(nueva)
    await e.vigilar()
    expect(await avisos(nueva)).toEqual([])
    expect((await e.ok('GET', `/sistemas/${nueva}`, { token: admin })).monitoreo.ultimaLectura).toBeNull()

    await telemetria(hace(1), 201)
    await telemetria(hace(30), 202)
    await falla('E031', hace(1))
    expect(await lecturas(nueva)).toEqual([])
    expect(await avisos(nueva)).toEqual([])

    // Lo que sigue activo al vincular sí se ve, con la hora en que empezó.
    await falla('E044', hace(5), { repetido: true })
    expect(await avisos(nueva)).toEqual(['falla.E044'])
    // Cuatro minutos de reloj atrasado se perdonan.
    await telemetria(hace(4 / 60), 300)
    expect(await lecturas(nueva)).toEqual([300])
    await l.cerrar()
  })

  it('un aviso con fecha del futuro no se guarda', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0204')
    await desvincular(casa)
    await vaciar(e, casa)
    await l.vincular(casa)
    await l.publicar('evento', { ts: '2031-01-01T00:00:00Z', tipo: 'falla', codigo: 'E090', texto: 'Del futuro', gravedad: 'critica', activo: true })
    expect(await avisos(casa)).toEqual([])
    await l.cerrar()
  })
})

describe('I9: un escaneo profundo a la vez por sistema', () => {
  it('treinta peticiones juntas son una sola orden al Link, y todas reciben lo mismo', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0209')
    await desvincular(casa)
    await l.vincular(casa)
    await l.publicar('estado', { enLinea: true })
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    let ordenes = 0
    const contestadas: Promise<void>[] = []
    l.cliente.on('message', (_tema, carga) => {
      const orden = JSON.parse(carga.toString()) as { id: string; orden: string }
      if (orden.orden !== 'escaneo_profundo') return
      ordenes++
      // El Link tarda en leer: mientras, llegan los demás.
      contestadas.push(new Promise((ok) => setTimeout(ok, 800))
        .then(() => l.publicar('respuesta', { id: orden.id, ok: true, valores: { 'pv.potencia': 900 }, fallidas: [] })))
    })
    const escanear = () => e.ok<{ id: string; estado: string }>('POST', `/sistemas/${casa}/escaneos`, { token: admin })
    const todos = await Promise.all(Array.from({ length: 30 }, escanear))
    expect(ordenes).toBe(1)
    expect(new Set(todos.map((x) => x.id)).size).toBe(1)
    expect(todos[0]!.estado).toBe('listo')
    // Terminado aquel, el siguiente sí vuelve a preguntar.
    expect((await escanear()).id).not.toBe(todos[0]!.id)
    expect(ordenes).toBe(2)
    await Promise.all(contestadas)
    await l.cerrar()
  })
})

describe('I8: el correo de un cliente no basta para llevárselo', () => {
  const sistema = (nombre: string, correo: string) => ({
    cliente: { nombre: 'Nombre Que Puso El Técnico', correo, telefono: null }, nombre, tipo: 'inyeccion', sector: 'Ejemplo',
    latitud: 18.47, longitud: -69.9, equipos: [{ catalogoId: CATALOGO.find((c) => c.type === 'inverter')!.id, cantidad: 1 }],
  })

  it('el técnico que no lo atiende recibe un 409 sin datos suyos; la oficina sí puede', async () => {
    const tecnico = await e.entrar('tecnico')
    const deOtro = 'ajeno@ejemplo.test'
    await e.ok('POST', '/sistemas', { token: admin, cuerpo: { ...sistema('Nave Ajena', deOtro), cliente: { nombre: 'Cliente Ajeno', correo: deOtro, telefono: '809-000-0042' } } })

    const r = await e.pedir('POST', '/sistemas', { token: tecnico, cuerpo: sistema('Mío', deOtro.toUpperCase()) })
    expect(r.estado).toBe(409)
    expect(r.cuerpo).toEqual({ codigo: 'correo_con_cuenta', mensaje: 'Ese correo ya tiene cuenta. Pide a la oficina que te lo asigne.' })
    // No queda nada a medias.
    expect((await e.ok<{ nombre: string }[]>('GET', '/sistemas', { token: tecnico })).map((s) => s.nombre)).not.toContain('Mío')

    const de = await e.ok('POST', '/sistemas', { token: admin, cuerpo: sistema('Anexo', deOtro) })
    expect(de.sistema.contacto.nombre).toBe('Cliente Ajeno')
  })

  it('a su propio cliente sí le añade otro sistema', async () => {
    const tecnico = await e.entrar('tecnico')
    const primero = await e.ok('POST', '/sistemas', { token: tecnico, cuerpo: sistema('Primero', 'propio@ejemplo.test') })
    const segundo = await e.ok('POST', '/sistemas', { token: tecnico, cuerpo: sistema('Segundo', 'propio@ejemplo.test') })
    expect(segundo.sistema.contacto.nombre).toBe(primero.sistema.contacto.nombre)
  })
})

describe('I6: la carpeta de PGlite es de un solo proceso', () => {
  it('otro proceso no la abre mientras esté en uso, y después sí', async () => {
    const carpeta = join(e.carpeta, 'bd-turno')
    const otro = () => spawnSync(process.execPath, ['--input-type=module', '-e',
      `const { abrirBd } = await import(${JSON.stringify(new URL('../src/bd/conexion.ts', import.meta.url).href)})
       await (await abrirBd({ carpeta: ${JSON.stringify(carpeta)} })).cerrar()`], { encoding: 'utf8', timeout: 25_000 })
    const mia = await abrirBd({ carpeta })
    const rechazado = otro()
    expect(rechazado.status).not.toBe(0)
    expect(rechazado.stderr).toContain('Otro proceso tiene abierta la base')
    await mia.cerrar()
    expect(existsSync(`${carpeta}.turno`)).toBe(false)
    expect(otro().status).toBe(0)
  }, 60_000)

  it('el turno de un proceso que murió no estorba', async () => {
    const carpeta = join(e.carpeta, 'bd-huerfana')
    await (await abrirBd({ carpeta })).cerrar()
    writeFileSync(`${carpeta}.turno`, '999999999 12345')
    await (await abrirBd({ carpeta })).cerrar()
  })
})

describe('m2 y m16: fotos de una visita', () => {
  let tecnico: string, foto: Buffer
  beforeAll(async () => {
    tecnico = await e.entrar('tecnico')
    foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer()
  })
  const visita = () => e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: tecnico, cuerpo: { tipo: 'correctiva', programada: '2026-12-27T13:00:00Z' } })
  const formulario = (campo: string) => {
    const f = new FormData()
    for (const [k, v] of Object.entries({ tipo: 'antes', campo })) f.set(k, v)
    f.set('archivo', new Blob([new Uint8Array(foto)]), 'foto.jpg')
    return f
  }

  it('I2: un lote rechazado dice qué clave falló, y no guarda ninguna', async () => {
    const v = await visita()
    const responder = (respuestas: object) => e.pedir('PUT', `/visitas/${v.id}/respuestas`, { token: tecnico, cuerpo: { respuestas } })
    for (const [clave, valor] of [['string_corriente#ya-no-existe', 8], ['sitio_seguro', 'quizás']] as const) {
      const r = await responder({ resumen_cliente: 'Revisado.', [clave]: valor })
      expect([r.estado, r.cuerpo.faltan?.[0]?.campo]).toEqual([400, clave])
    }
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: tecnico })).respuestas.resumen_cliente).toBeUndefined()
  })

  it('un hallazgo que no es un identificador es un 400, no un 500', async () => {
    const v = await visita()
    const r = await e.pedir('POST', `/visitas/${v.id}/fotos`, { token: tecnico, cuerpo: formulario('hallazgo:abc') })
    expect([r.estado, r.cuerpo.codigo]).toEqual([400, 'campo_desconocido'])
  })

  it('una foto que termina de subir después de enviar no devuelve la visita a «en curso»', async () => {
    const v = await visita()
    if (!e.app.server.listening) await e.app.listen({ host: '127.0.0.1', port: 0 })
    const { port } = e.app.server.address() as { port: number }
    const entero = new Request('http://x', { method: 'POST', body: formulario('antes_paneles') })
    const cuerpo = Buffer.from(await entero.arrayBuffer())
    const p = request({
      host: '127.0.0.1', port, path: `/api/visitas/${v.id}/fotos`, method: 'POST',
      headers: { authorization: `Bearer ${tecnico}`, 'content-type': entero.headers.get('content-type')!, 'content-length': cuerpo.length },
    })
    const estado = new Promise<number>((ok, mal) => p.on('response', (r) => { r.resume(); r.on('end', () => ok(r.statusCode!)) }).on('error', mal))
    // Con la mala cobertura de un tejado: llega el principio y el resto tarda.
    p.write(cuerpo.subarray(0, 100))
    await new Promise((ok) => setTimeout(ok, 500))
    await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v.id))
    p.end(cuerpo.subarray(100))
    expect(await estado).toBe(200)
    const [fila] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, v.id))
    expect(fila!.estado).toBe('pendiente_validacion')
  })
})

describe('m4: un cliente no ve los Links sin vincular', () => {
  it('no se le enseña ninguno, y con su código sigue conectando el suyo', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0240', { codigo: '735102' })
    await l.publicar('estado', { enLinea: true })
    await desvincular(casa)
    const cliente = await e.entrar('cliente')
    const ver = async (token: string) => (await e.ok<Api.LinkCercano[]>('GET', '/links/cercanos', { token })).map((x) => x.linkId)
    expect(await ver(admin)).toContain(l.linkId)
    expect(await ver(await e.entrar('tecnico'))).toContain(l.linkId)
    expect(await ver(cliente)).toEqual([])
    const m = await e.ok<Api.Monitoreo>('POST', `/sistemas/${casa}/vinculo`, { token: cliente, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'qr' } })
    expect(m.linkId).toBe(l.linkId)
    await l.cerrar()
  })
})

describe('m12: un cliente nuevo entra con un enlace de un solo uso', () => {
  let tecnico: string
  beforeAll(async () => { tecnico = await e.entrar('tecnico') })
  let n = 0
  const alta = async (correo: string | null, token = tecnico) => (await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token, cuerpo: {
    cliente: { nombre: 'Cliente Nuevo', correo, telefono: null }, nombre: `Nave ${++n}`, tipo: 'inyeccion', sector: 'Ejemplo',
    latitud: 18.47, longitud: -69.9, equipos: [{ catalogoId: CATALOGO.find((c) => c.type === 'inverter')!.id, cantidad: 1 }],
  } })).sistema
  const enlace = async (sistema: string, token = tecnico) => e.ok<Api.Acceso>('POST', `/sistemas/${sistema}/acceso`, { token })
  const codigoDe = (a: Api.Acceso) => new URL(a.enlace).searchParams.get('c')!
  const usar = (codigo: string, clave = 'mi-clave-nueva-1', de = '198.51.100.20') =>
    e.pedir<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo, clave }, cabeceras: { 'x-forwarded-for': de } })
  const conClave = (correo: string, clave: string) => entrar('198.51.100.21', clave, correo)

  it('pone su clave, entra, y el enlace no sirve dos veces', async () => {
    const s = await alta('nuevo1@ejemplo.test')
    const a = await enlace(s.id)
    expect(a.enlace).toMatch(/^https:\/\/app\.ejemplo\.test\/acceso\?c=[\w-]{32}$/)
    expect(Date.parse(a.vence) - e.reloj.t).toBe(72 * 3_600_000)
    // En la base no queda con qué entrar.
    expect(JSON.stringify(await e.ctx.bd.select().from(t.accesos))).not.toContain(codigoDe(a))

    const r = await usar(codigoDe(a))
    expect(r.estado).toBe(200)
    expect(r.cuerpo.usuario).toMatchObject({ correo: 'nuevo1@ejemplo.test', rol: 'cliente' })
    expect(r.respuesta.headers['set-cookie']).toContain('sesion=')
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: r.cuerpo.token })).map((x) => x.id)).toEqual([s.id])
    expect(await conClave('nuevo1@ejemplo.test', 'mi-clave-nueva-1')).toBe(200)

    const otra = await usar(codigoDe(a), 'clave-de-otro-99')
    expect([otra.estado, (otra.cuerpo as unknown as { codigo: string }).codigo]).toEqual([410, 'enlace_vencido'])
  })

  it('pedir otro anula el anterior, y a las 72 horas caduca', async () => {
    const s = await alta('nuevo2@ejemplo.test')
    const primero = await enlace(s.id), segundo = await enlace(s.id, admin)
    expect((await usar(codigoDe(primero))).estado).toBe(410)
    e.reloj.t += 72 * 3_600_000 + 1000
    expect((await usar(codigoDe(segundo))).estado).toBe(410)
    e.reloj.t -= 2000
    expect((await usar(codigoDe(segundo))).estado).toBe(200)
  })

  it('dos a la vez con el mismo enlace: entra uno', async () => {
    const a = await enlace((await alta('nuevo3@ejemplo.test')).id)
    const estados = await Promise.all(['primera-clave-1', 'segunda-clave-2'].map((c) => usar(codigoDe(a), c).then((r) => r.estado)))
    expect(estados.sort()).toEqual([200, 410])
  })

  it('con clave nueva, las sesiones que hubiera se cierran; una clave corta no vale y no gasta el enlace', async () => {
    const s = await alta('nuevo4@ejemplo.test')
    const vieja = (await usar(codigoDe(await enlace(s.id)))).cuerpo.token
    // Ya puso su clave: el siguiente enlace lo da la oficina.
    const a = await enlace(s.id, admin)
    expect((await usar(codigoDe(a), 'corta')).estado).toBe(400)
    expect((await e.pedir('GET', '/yo', { token: vieja })).estado).toBe(200)
    expect((await usar(codigoDe(a), 'otra-clave-larga')).estado).toBe(200)
    expect((await e.pedir('GET', '/yo', { token: vieja })).estado).toBe(401)
  })

  it('probar códigos se corta, y solo el equipo de Electsun puede dar enlaces', async () => {
    const estados = []
    for (let i = 0; i < 31; i++) estados.push((await usar(`inventado-${i}`, 'mi-clave-nueva-1', '198.51.100.22')).estado)
    expect(cuantos(estados)).toEqual({ 410: 30, 429: 1 })
    const cliente = await e.entrar('cliente')
    expect((await e.pedir('POST', `/sistemas/${casa}/acceso`, { token: cliente })).estado).toBe(403)
    const sinCorreo = await alta(null)
    const r = await e.pedir('POST', `/sistemas/${sinCorreo.id}/acceso`, { token: tecnico })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'sin_cuenta'])
  })
})
