/** Los clientes de la oficina: contactos, acceso a la app, lo que deben, cotizar sin sistema y la ficha entera. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, consultas, crearEntorno, type Entorno } from './ayuda.ts'

const HORA = 3_600_000, casa = idDemo('casa-hibrida'), dueno = idDemo('cliente:casa-hibrida'), haina = idDemo('flota:haina:cliente'), nuevo = idDemo('cliente:nuevo')
const AJENO = idDemo('flota:samana:cliente')
let e: Entorno, admin: string, tecnico: string, cliente: string
const acceder = async (correo: string, clave = CLAVE) => e.pedir<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave } })
const ficha = (id: string, token = admin) => e.ok<Api.FichaCliente>('GET', `/clientes/${id}`, { token })
const editar = (id: string, cuerpo: object, token = admin) => e.pedir<Api.FichaCliente & { codigo?: string }>('PUT', `/clientes/${id}`, { token, cuerpo })
const lista = (q = '', token = admin) => e.ok<Api.PaginaClientes>('GET', `/listas/clientes?porPagina=200${q}`, { token })
const lineas = [{ concepto: 'Sistema nuevo', cantidad: 1, precio: 1000 }]

beforeAll(async () => {
  e = await crearEntorno({ flota: { historia: 40, detalle: 3 } })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
}, 240_000)
afterAll(() => e.cerrar())

describe('la lista', () => {
  it('dice a quién llamar, si entra, lo que debe por moneda, sus planes y desde cuándo', async () => {
    const { filas, opciones } = await lista()
    const de = (id: string) => filas.find((f) => f.id === id)!
    expect(de(haina)).toMatchObject({ contacto: { nombre: 'Elena Demo Brito', que: 'Administración' }, acceso: { estado: 'entra', enlace: null }, planes: { vigentes: 1, de: 1 } })
    expect(de(haina).acceso!.ultimaEntrada).toBe(new Date(e.reloj.t - 3 * HORA).toISOString())
    expect(de(idDemo('flota:barahona:cliente'))).toMatchObject({ cuenta: false, acceso: { estado: 'invitado', ultimaEntrada: null, enlace: { vencido: false } } })
    expect(de(nuevo)).toMatchObject({ sistemas: [], acceso: { estado: 'sin', correo: null, enlace: null }, debe: [], planes: { vigentes: 0, de: 0 }, ultimaVisita: null, esperaDesde: null, desde: '2026-12-17' })
    // Lo que debe cuadra con sus facturas pendientes, cada moneda por su lado.
    const pendientes = (await e.ctx.bd.select({ f: t.facturas, c: t.sistemas.clienteId }).from(t.facturas).innerJoin(t.sistemas, eq(t.facturas.sistemaId, t.sistemas.id))).filter((x) => x.f.estado === 'pendiente' && !x.f.anulada)
    for (const f of filas) {
      const suyas = pendientes.filter((p) => p.c === f.id).map((p) => p.f)
      expect(f.debe!.map((d) => [d.moneda, d.total, d.facturas, d.desde]), f.nombre).toEqual((['DOP', 'USD'] as const).flatMap((m) => {
        const x = suyas.filter((p) => p.moneda === m)
        return x.length ? [[m, Math.round(x.reduce((a, b) => a + b.total, 0) * 100) / 100, x.length, x.map((p) => p.emitida).sort()[0]]] : []
      }))
    }
    expect(filas.some((f) => f.debe!.length)).toBe(true)
    expect(opciones.acceso!.map((o) => o.valor).sort()).toEqual(['entra', 'invitado', 'sin'])
    const [s] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, casa))
    expect(de(dueno).desde).toBe(s!.instalado)
    expect(de(dueno).esperaDesde).toBe('2026-08-14')
  })

  it('filtra y ordena por lo nuevo, y encuentra a un contacto por su nombre', async () => {
    expect((await lista('&acceso=invitado')).filas.map((f) => f.id)).toEqual([idDemo('flota:barahona:cliente')])
    expect((await lista('&debeDias=0')).filas.every((f) => f.debe!.length > 0)).toBe(true)
    const viejos = (await lista('&debeDias=60')).filas, limite = new Date(e.reloj.t - 60 * 24 * HORA).toISOString().slice(0, 10)
    expect(viejos.length).toBeGreaterThan(0)
    expect(viejos.every((f) => f.debe!.some((d) => d.desde <= limite))).toBe(true)
    expect((await lista('&sinPlan=true')).filas.every((f) => f.planes!.vigentes < f.planes!.de)).toBe(true)
    expect((await lista('&q=oscar%20demo')).filas.map((f) => f.id)).toEqual([haina])
    for (const orden of ['ultimaVisita', '-esperaDesde', 'desde', 'acceso', 'debe', '-debe']) await lista(`&orden=${orden}`)
    const csv = await e.pedir('GET', '/listas/clientes?formato=csv', { token: admin })
    expect(csv.respuesta.body.split('\n')[0]).toMatch(/Contacto.*Última visita.*Debe \(DOP\)/)
  })

  it('al técnico no le llega lo que deben ni puede preguntarlo', async () => {
    const { filas } = await lista('', tecnico)
    expect(filas.length).toBeGreaterThan(0)
    expect(filas.every((f) => f.debe === null)).toBe(true)
    expect(filas.some((f) => f.id === nuevo)).toBe(false)
    expect((await e.pedir('GET', '/listas/clientes?debeDias=0', { token: tecnico })).estado).toBe(403)
    expect((await e.pedir('GET', '/listas/clientes?formato=csv', { token: tecnico })).respuesta.body).not.toMatch(/Debe/)
  })
})

describe('los contactos', () => {
  it('se cambian de una vez, el primero es el principal y quien lo era puede seguir', async () => {
    const antes = (await ficha(haina)).contactos
    expect(antes.map((c) => [c.nombre, c.principal])).toEqual([['Elena Demo Brito', true], ['Óscar Demo Lora', false], ['Tomás Demo Sosa', false]])
    expect(antes[2]!.sistemaId).toBe(idDemo('flota:haina'))
    const limpio = ({ principal: _, ...c }: Api.ContactoCliente) => c
    const [elena, oscar, tomas] = antes.map(limpio)
    const sinCambios = await editar(haina, { contactos: [elena, oscar, tomas] })
    expect(sinCambios.cuerpo.contactos).toEqual(antes)

    const r = await editar(haina, { nombre: 'Empaques Ficticios y Cía.', contactos: [oscar, { ...elena, correo: null }, { nombre: 'Rita Demo', que: 'Compras' }] })
    expect(r.estado).toBe(200)
    expect(r.cuerpo.contactos.map((c) => [c.nombre, c.principal, c.que])).toEqual([['Óscar Demo Lora', true, 'Pagos'], ['Elena Demo Brito', false, 'Administración'], ['Rita Demo', false, 'Compras']])
    expect(r.cuerpo.contactos[0]).toMatchObject({ id: haina, correo: 'pagos.haina@demo.electsun.test' })
    // Es otra persona: la clave de la de antes no abre su cuenta, y hay que invitarla.
    expect(r.cuerpo.acceso).toMatchObject({ estado: 'sin', correo: 'pagos.haina@demo.electsun.test', ultimaEntrada: null })
    expect((await acceder('pagos.haina@demo.electsun.test')).estado).toBe(401)
  })

  it('no toca lo de otro cliente ni deja sin correo a quien entra con él', async () => {
    const [principal] = (await ficha(dueno)).contactos.map(({ principal: _, ...c }) => c)
    const con = (x: object) => editar(dueno, { contactos: [{ ...principal, ...x }] })
    expect((await con({ correo: null })).cuerpo.codigo).toBe('correo_de_cuenta')
    expect((await con({ correo: 'cliente2@demo.electsun.test' })).cuerpo.codigo).toBe('correo_de_otro_cliente')
    expect((await con({ correo: 'tecnico@demo.electsun.test' })).cuerpo.codigo).toBe('correo_de_equipo')
    expect((await con({ sistemaId: casa })).estado).toBe(400)
    const otro = (await ficha(idDemo('flota:romana:cliente'))).contactos[1]!
    expect((await editar(dueno, { contactos: [principal, { id: otro.id, nombre: 'Robado' }] })).cuerpo.codigo).toBe('contacto_ajeno')
    expect((await editar(dueno, { contactos: [principal, { nombre: 'De otra casa', sistemaId: idDemo('flota:romana') }] })).cuerpo.codigo).toBe('sistema_ajeno')
    expect((await editar(dueno, { contactos: [principal, principal] })).estado).toBe(400)
    expect((await editar(dueno, {})).estado).toBe(400)
    // Nada de lo rechazado quedó a medias, y quien entra sigue entrando.
    expect((await ficha(dueno)).contactos).toHaveLength(1)
    expect((await acceder('cliente@demo.electsun.test')).estado).toBe(200)
    // Corregirle el correo a la misma persona no le quita la clave.
    expect((await con({ correo: 'Cliente.Nuevo@demo.electsun.test' })).cuerpo.acceso).toMatchObject({ estado: 'entra', correo: 'cliente.nuevo@demo.electsun.test' })
    expect((await acceder('cliente.nuevo@demo.electsun.test')).estado).toBe(200)
    expect((await con({ correo: 'cliente@demo.electsun.test' })).estado).toBe(200)
  })
})

describe('el acceso a la app', () => {
  it('un cliente sin sistema se crea, se invita, entra y queda anotado cuándo', async () => {
    expect((await e.pedir('POST', `/clientes/${nuevo}/acceso`, { token: admin })).cuerpo.codigo).toBe('sin_cuenta')
    const c = await e.ok<Api.FichaCliente>('POST', '/clientes', { token: admin, cuerpo: { nombre: 'Lucía Ficticia', contactos: [{ nombre: 'Lucía Ficticia', correo: 'lucia@ejemplo.test', telefono: '809-555-0180' }] } })
    expect(c).toMatchObject({ desde: '2026-12-26', acceso: { estado: 'sin', correo: 'lucia@ejemplo.test' }, sistemas: [], contactos: [{ id: c.id, principal: true }] })
    const { enlace } = await e.ok<Api.Acceso>('POST', `/clientes/${c.id}/acceso`, { token: admin })
    expect((await ficha(c.id)).acceso).toMatchObject({ estado: 'invitado', enlace: { creado: e.ctx.ahora().toISOString(), vencido: false } })
    e.reloj.t += 73 * HORA
    expect((await ficha(c.id)).acceso).toMatchObject({ estado: 'invitado', enlace: { vencido: true } })
    expect(enlace).toMatch(/acceso\?c=/)
    const otro = await e.ok<Api.Acceso>('POST', `/clientes/${c.id}/acceso`, { token: admin })
    const { token } = await e.ok<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: new URL(otro.enlace).searchParams.get('c'), clave: 'otra-clave-123' } })
    const entro = e.ctx.ahora().toISOString()
    expect((await ficha(c.id)).acceso).toMatchObject({ estado: 'entra', ultimaEntrada: entro, enlace: null })
    // Usar la app cuenta, una vez por hora como mucho.
    e.reloj.t += HORA / 2
    await e.ok('GET', '/yo', { token })
    expect((await ficha(c.id)).acceso.ultimaEntrada).toBe(entro)
    e.reloj.t += HORA
    await e.ok('GET', '/yo', { token })
    expect((await ficha(c.id)).acceso.ultimaEntrada).toBe(e.ctx.ahora().toISOString())
    for (const [correo, codigo] of [['lucia@ejemplo.test', 'correo_de_otro_cliente'], ['admin@demo.electsun.test', 'correo_de_equipo']]) {
      expect((await e.pedir('POST', '/clientes', { token: admin, cuerpo: { nombre: 'Repetida', contactos: [{ nombre: 'Repetida', correo }] } })).cuerpo.codigo).toBe(codigo)
    }
    expect((await lista('&q=repetida')).totalFilas).toBe(0)
  })
})

describe('cotizar a quien no tiene sistema', () => {
  it('se cotiza, se acepta y, al tener sistema, pasa a él y nace su cobro una sola vez', async () => {
    const c = await e.ok<Api.CotizacionCliente>('POST', `/clientes/${nuevo}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Sistema para el negocio', moneda: 'USD', lineas } })
    expect(c).toMatchObject({ sistemaId: null, clienteId: nuevo, estado: 'enviada', hallazgoId: null })
    // Lo que cuelga de un sistema no se entera; lo de clientes, sí.
    const antes = await e.ok<Api.PaginaCotizaciones>('GET', '/listas/cotizaciones?porPagina=200', { token: admin })
    expect(antes.filas.some((f) => f.id === c.id)).toBe(false)
    const todas = await e.ok<Api.PaginaCotizacionesTodas>('GET', '/listas/cotizaciones/todas?porPagina=200', { token: admin })
    expect(todas.filas.find((f) => f.id === c.id)).toMatchObject({ sistema: null, cliente: 'Tomasa Demo Reynoso', clienteId: nuevo })
    expect(todas.totalFilas).toBe(antes.totalFilas + 2)
    for (const ruta of ['/flota', '/agenda/semana?dia=2026-12-26', '/agenda/propuestas?dia=2026-12-26', '/dinero']) expect((await e.pedir('GET', ruta, { token: admin })).estado, ruta).not.toBe(500)
    expect((await e.pedir('GET', '/listas/cotizaciones/todas?formato=csv', { token: admin })).respuesta.body).toMatch(/Sin sistema/)

    // La ruta de siempre es de quien tiene sistema.
    expect((await e.pedir('POST', `/cotizaciones/${c.id}/dicho`, { token: cliente, cuerpo: { acepta: true } })).estado).toBe(404)
    expect((await e.pedir('POST', `/cotizaciones/${idDemo('cot:a')}/dicho`, { token: cliente, cuerpo: { acepta: true } })).cuerpo.codigo).toBe('con_sistema')
    expect(await e.ok('POST', `/cotizaciones/${c.id}/dicho`, { token: admin, cuerpo: { acepta: true } })).toMatchObject({ estado: 'aceptada' })
    expect((await e.pedir('POST', `/cotizaciones/${c.id}/dicho`, { token: admin, cuerpo: { acepta: false } })).cuerpo.codigo).toBe('no_pendiente')
    const facturas = async () => (await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, c.id)))
    expect(await facturas()).toEqual([])

    const sistema = {
      cliente: { nombre: 'Da igual', correo: null, telefono: null }, clienteId: nuevo, nombre: 'Casa nueva', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92,
      equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
    }
    expect((await e.pedir('POST', '/sistemas', { token: tecnico, cuerpo: sistema })).estado).toBe(403)
    expect((await e.pedir('POST', '/sistemas', { token: admin, cuerpo: { ...sistema, clienteId: randomUUID() } })).estado).toBe(400)
    const { sistema: s } = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: sistema })
    const asignar = (sistemaId: string) => e.pedir<Api.CotizacionCliente & { codigo?: string }>('PUT', `/cotizaciones/${c.id}/sistema`, { token: admin, cuerpo: { sistemaId } })
    expect((await asignar(casa)).cuerpo.codigo).toBe('sistema_ajeno')
    for (let i = 0; i < 2; i++) expect((await asignar(s.id)).cuerpo).toMatchObject({ sistemaId: s.id, clienteId: nuevo, estado: 'aceptada' })
    expect(await facturas()).toMatchObject([{ sistemaId: s.id, estado: 'pendiente', moneda: 'USD', concepto: 'Sistema para el negocio' }])
    expect(await ficha(nuevo)).toMatchObject({ sistemas: [{ nombre: 'Casa nueva', debe: [{ moneda: 'USD', facturas: 1 }] }], debe: [{ moneda: 'USD' }], totales: { cotizaciones: 2, facturas: 1 } })
  })

  it('el propio cliente la ve y la responde; la de otro, no', async () => {
    const c = await e.ok<Api.FichaCliente>('POST', '/clientes', { token: admin, cuerpo: { nombre: 'Iván Ficticio', contactos: [{ nombre: 'Iván Ficticio', correo: 'ivan@ejemplo.test' }] } })
    const { enlace } = await e.ok<Api.Acceso>('POST', `/clientes/${c.id}/acceso`, { token: admin })
    const { token } = await e.ok<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave: 'otra-clave-123' } })
    const q = await e.ok<Api.CotizacionCliente>('POST', `/clientes/${c.id}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Sistema nuevo', lineas } })
    const suyas = await e.ok<Api.PaginaCotizacionesTodas>('GET', '/listas/cotizaciones/todas', { token })
    expect(suyas.filas.map((f) => f.id)).toEqual([q.id])
    expect((await e.ok<Api.PaginaCotizacionesTodas>('GET', `/listas/cotizaciones/todas?cliente=${nuevo}`, { token })).filas).toEqual([])
    expect((await e.pedir('POST', `/cotizaciones/${q.id}/respuesta`, { token, cuerpo: { acepta: true } })).cuerpo.codigo).toBe('sin_sistema')
    expect(await e.ok('POST', `/cotizaciones/${q.id}/dicho`, { token, cuerpo: { acepta: false } })).toMatchObject({ estado: 'rechazada' })
    expect((await e.pedir('PUT', `/cotizaciones/${q.id}/sistema`, { token, cuerpo: { sistemaId: casa } })).estado).toBe(403)
  })
})

describe('la ficha', () => {
  it('dice lo mismo que sus listas', async () => {
    const f = await ficha(idDemo('flota:santiago:cliente')), id = f.id
    const filas = async (que: string) => (await e.ok<{ filas: unknown[] }>('GET', `/listas/${que}?porPagina=100&cliente=${id}`, { token: admin })).filas
    expect(f.visitas).toEqual(await filas('visitas'))
    expect(f.facturas).toEqual(await filas('facturas'))
    expect(f.cotizaciones).toEqual(await filas('cotizaciones/todas'))
    expect(f.solicitudes).toEqual(await filas('solicitudes'))
    expect(f.visitas.length && f.facturas!.length && f.cotizaciones!.length && f.solicitudes.length).toBeTruthy()
    expect(f.visitas.every((v) => v.sistemaId === idDemo('flota:santiago'))).toBe(true)
    expect(f.sistemas).toMatchObject([{ id: idDemo('flota:santiago'), debe: f.debe }])
    expect(f.cobros!.monedas.map((m) => [m.moneda, m.porCobrar])).toEqual(f.debe!.map((d) => [d.moneda, d.total]))
  })

  it('cuesta las mismas consultas con un sistema que con ocho', async () => {
    const contar = (id: string) => consultas(e, () => ficha(id))
    const uno = await contar(dueno)
    expect(uno).toBeGreaterThan(10)
    const [s] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, casa))
    const visitas = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.sistemaId, casa)), equipos = await e.ctx.bd.select().from(t.equipos).where(eq(t.equipos.sistemaId, casa))
    for (let i = 0; i < 7; i++) {
      const id = randomUUID()
      await e.ctx.bd.insert(t.sistemas).values({ ...s!, id, nombre: `Copia ${i}`, plantaEmulada: null })
      await e.ctx.bd.insert(t.equipos).values(equipos.map((x) => ({ ...x, id: randomUUID(), sistemaId: id, serie: null, reemplazaA: null })))
      await e.ctx.bd.insert(t.visitas).values(visitas.map((x) => ({ ...x, id: randomUUID(), sistemaId: id })))
    }
    expect((await ficha(dueno)).sistemas).toHaveLength(8)
    expect(await contar(dueno)).toBe(uno)
  })

  it('el técnico ve a quien atiende, sin importes; lo ajeno no existe', async () => {
    const f = await ficha(dueno, tecnico)
    expect(f).toMatchObject({ debe: null, cobros: null, facturas: null, cotizaciones: null, totales: { facturas: null, cotizaciones: null } })
    expect(f.sistemas.every((s) => s.debe === null && s.contrato === null)).toBe(true)
    expect(f.contactos[0]!.telefono).toBe('809-555-0101')
    for (const id of [nuevo, AJENO, randomUUID(), 'x']) expect((await e.pedir('GET', `/clientes/${id}`, { token: tecnico })).estado, id).toBe(404)
    expect((await e.pedir('GET', `/clientes/${dueno}`, { token: cliente })).estado).toBe(403)
    expect((await editar(dueno, { nombre: 'Otro' }, tecnico)).estado).toBe(403)
  })
})

describe('la próxima visita', () => {
  it('no es la que se quedó sin día: esa está por agendar', async () => {
    const de = async () => ({ lista: (await lista()).filas.find((f) => f.id === dueno)!.proximaVisita, ficha: (await ficha(dueno)).sistemas.find((s) => s.id === casa)!.proximaVisita })
    await e.ok('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + 120 * HORA).toISOString() } })
    expect((await de()).ficha).not.toBeNull()
    expect((await de()).lista).not.toBeNull()
    await e.ctx.bd.update(t.visitas).set({ dia: null, tecnicoId: null }).where(eq(t.visitas.estado, 'programada'))
    await e.ctx.bd.update(t.visitas).set({ estado: 'cancelada' }).where(eq(t.visitas.estado, 'en_curso'))
    expect(await de()).toEqual({ lista: null, ficha: null })
  })
})

