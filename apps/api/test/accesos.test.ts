/**
 * La oficina hace todo menos dar y quitar accesos a la gente de Electsun: eso es de los administradores. Cada ruta con las dos
 * cuentas, lo que pasa al bajar a alguien con la sesión abierta, que nunca se quede nadie sin administrador y que por las rutas
 * de clientes no salga un enlace de una cuenta de Electsun.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { and, asc, eq } from 'drizzle-orm'
import * as t from '../src/bd/esquema.ts'
import { activarCuenta, cuentaDeAdministrador, editarCuenta } from '../src/consultas/personal.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const codigoDe = (enlace: string) => new URL(enlace).searchParams.get('c')!
const usar = (e: Entorno, enlace: string) => e.pedir<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: codigoDe(enlace), clave: CLAVE } })
type Metodo = 'GET' | 'POST' | 'PUT'

describe('quién da y quita accesos', () => {
  let e: Entorno, admin: string, oficina: string, idOficina: string
  const yo = idDemo('admin'), tecnico = idDemo('tecnico2')
  const alta = (cuerpo: Partial<Api.NuevaCuenta> & { correo: string }, token = admin) =>
    e.pedir<Api.CuentaEquipo & { codigo: string }>('POST', '/cuentas', { token, cuerpo: { nombre: 'Persona Ficticia', rol: 'administrador', ...cuerpo } })
  const entraCon = async (id: string) => (await usar(e, (await e.ok<Api.Acceso>('POST', `/cuentas/${id}/acceso`, { token: admin })).enlace)).cuerpo.token
  const una = async (id: string) => (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, id)))[0]!
  const administradores = async () => (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'administrador'))).filter((u) => u.daAccesos && !u.sinAcceso)
  /** Las cinco que dan o quitan accesos, con un cuerpo que valdría. */
  const lasCinco = (de: string, correo: string): [Metodo, string, object?][] => [
    ['POST', '/cuentas', { nombre: 'Colada Ficticia', correo, rol: 'administrador', daAccesos: true }],
    ['PUT', `/cuentas/${de}`, { nombre: 'Otro Nombre' }],
    ['POST', `/cuentas/${de}/acceso`],
    ['GET', `/cuentas/${de}/pendiente`],
    ['PUT', `/cuentas/${de}/activo`, { activo: false }],
  ]

  beforeAll(async () => { e = await crearEntorno({ flota: true }) }, 120_000)
  afterAll(() => e.cerrar())
  let n = 0
  beforeEach(async () => {
    // Cada prueba empieza con un solo administrador, el de la demostración, y una cuenta de oficina nueva.
    await e.ctx.bd.update(t.usuarios).set({ daAccesos: false }).where(eq(t.usuarios.rol, 'administrador'))
    await e.ctx.bd.update(t.usuarios).set({ daAccesos: true, sinAcceso: null, rol: 'administrador' }).where(eq(t.usuarios.id, yo))
    admin = await e.entrar('administrador')
    idOficina = (await alta({ nombre: 'Olga Ficticia', correo: `olga${++n}@demo.electsun.test` })).cuerpo.id
    oficina = await entraCon(idOficina)
  })

  it('un alta sin decir más es de oficina; de administrador, diciéndolo; y un técnico nunca da accesos', async () => {
    expect((await una(idOficina)).daAccesos).toBe(false)
    const a = (await alta({ correo: 'ada@demo.electsun.test', daAccesos: true })).cuerpo
    expect(a).toMatchObject({ rol: 'administrador', daAccesos: true })
    expect((await alta({ correo: 'teo@demo.electsun.test', rol: 'tecnico', daAccesos: true })).cuerpo).toMatchObject({ rol: 'tecnico', daAccesos: false })
  })

  it('la oficina ve las cuentas y no puede con ninguna de las que dan o quitan accesos', async () => {
    const lista = await e.ok<Api.CuentaEquipo[]>('GET', '/cuentas', { token: oficina })
    expect(lista.find((c) => c.id === yo)).toMatchObject({ daAccesos: true })
    expect(lista.find((c) => c.id === idOficina)).toMatchObject({ daAccesos: false })
    const antes = await e.ctx.bd.select().from(t.usuarios).orderBy(asc(t.usuarios.id))
    const enlaces = await e.ctx.bd.select().from(t.accesos).orderBy(asc(t.accesos.usuarioId))
    for (const de of [tecnico, yo, idOficina, idDemo('no-existe')]) {
      for (const [m, ruta, cuerpo] of lasCinco(de, 'colada@demo.electsun.test')) {
        const r = await e.pedir<{ codigo: string }>(m, ruta, { token: oficina, cuerpo })
        expect([ruta, r.estado, r.cuerpo.codigo]).toEqual([ruta, 403, 'solo_administrador'])
      }
    }
    // Tampoco haciéndose administradora ella.
    expect((await e.pedir('PUT', `/cuentas/${idOficina}`, { token: oficina, cuerpo: { daAccesos: true } })).estado).toBe(403)
    const sinEntrada = (L: typeof antes) => L.map(({ ultimaEntrada: _u, ...u }) => u)
    expect(sinEntrada(await e.ctx.bd.select().from(t.usuarios).orderBy(asc(t.usuarios.id)))).toEqual(sinEntrada(antes))
    expect(await e.ctx.bd.select().from(t.accesos).orderBy(asc(t.accesos.usuarioId))).toEqual(enlaces)
  })

  it('un administrador puede con las cinco', async () => {
    for (const [m, ruta, cuerpo] of lasCinco((await alta({ correo: 'blas@demo.electsun.test', rol: 'tecnico' })).cuerpo.id, 'nueva.admin@demo.electsun.test')) {
      expect([ruta, (await e.pedir(m, ruta, { token: admin, cuerpo })).estado]).toEqual([ruta, 200])
    }
  })

  it('al bajar a alguien con la sesión abierta, deja de poder en ese momento y sigue dentro', async () => {
    const id = (await alta({ correo: 'bea@demo.electsun.test', daAccesos: true })).cuerpo.id, bea = await entraCon(id)
    expect((await e.pedir('GET', `/cuentas/${tecnico}/pendiente`, { token: bea })).estado).toBe(200)
    const r = await e.ok<Api.CambioDeCuenta>('PUT', `/cuentas/${id}`, { token: admin, cuerpo: { daAccesos: false } })
    expect(r.cuenta).toMatchObject({ rol: 'administrador', daAccesos: false })
    for (const [m, ruta, cuerpo] of lasCinco(tecnico, 'colada2@demo.electsun.test')) expect([ruta, (await e.pedir(m, ruta, { token: bea, cuerpo })).estado]).toEqual([ruta, 403])
    expect((await e.pedir('GET', '/yo', { token: bea })).estado).toBe(200)
    expect((await e.pedir('GET', '/cuentas', { token: bea })).estado).toBe(200)
    // Y al subirle, con la misma sesión, vuelve a poder.
    await e.ok('PUT', `/cuentas/${id}`, { token: admin, cuerpo: { daAccesos: true } })
    expect((await e.pedir('GET', `/cuentas/${tecnico}/pendiente`, { token: bea })).estado).toBe(200)
  })

  it('quien baja o se queda sin acceso no se lleva los enlaces que hizo para otros de Electsun; los de clientes siguen', async () => {
    const [casa] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, idDemo('casa-hibrida')))
    const quitar: ((id: string) => Promise<unknown>)[] = [
      (id) => e.ok('PUT', `/cuentas/${id}`, { token: admin, cuerpo: { daAccesos: false } }),
      (id) => e.ok('PUT', `/cuentas/${id}`, { token: admin, cuerpo: { rol: 'tecnico' } }),
      (id) => e.ok('PUT', `/cuentas/${id}/activo`, { token: admin, cuerpo: { activo: false } }),
    ]
    for (const [k, quita] of quitar.entries()) {
      const id = (await alta({ correo: `gil${k}@demo.electsun.test`, daAccesos: true })).cuerpo.id, gil = await entraCon(id)
      const de = async (ruta: string, token: string) => (await e.ok<Api.Acceso>('POST', ruta, { token })).enlace
      const otro = (await alta({ correo: `eva${k}@demo.electsun.test`, rol: 'tecnico' })).cuerpo.id, deMarta = (await alta({ correo: `ivo${k}@demo.electsun.test`, rol: 'tecnico' })).cuerpo.id
      const guardado = await de(`/cuentas/${otro}/acceso`, gil), ajeno = await de(`/cuentas/${deMarta}/acceso`, admin), delCliente = await de(`/clientes/${casa!.clienteId}/acceso`, gil)
      await quita(id)
      expect((await usar(e, guardado)).estado).toBe(410)
      expect((await usar(e, ajeno)).estado).toBe(200)
      expect((await usar(e, delCliente)).cuerpo.usuario.rol).toBe('cliente')
    }
  })

  it('nadie se cambia su propio papel', async () => {
    for (const cuerpo of [{ daAccesos: false }, { rol: 'tecnico' }]) {
      expect((await e.pedir<{ codigo: string }>('PUT', `/cuentas/${yo}`, { token: admin, cuerpo })).cuerpo.codigo).toBe('tu_cuenta')
    }
    // Lo demás suyo, sí, también mandando el papel que ya tiene, como hace la app.
    expect((await e.pedir('PUT', `/cuentas/${yo}`, { token: admin, cuerpo: { telefono: '809-555-0144', rol: 'administrador', daAccesos: true } })).estado).toBe(200)
  })

  it('el último administrador no se quita, no baja a oficina ni pasa a técnico, aunque haya gente de oficina', async () => {
    // La terminal no es ninguna cuenta: es el único camino que no pasa antes por «quién lo pide».
    const terminal = { id: null, nombre: 'Terminal' }
    for (const hacer of [
      () => activarCuenta(e.ctx, terminal, yo, false),
      () => editarCuenta(e.ctx, terminal, yo, { daAccesos: false }),
      () => editarCuenta(e.ctx, terminal, yo, { rol: 'tecnico' }),
    ]) await expect(hacer()).rejects.toMatchObject({ codigo: 'ultimo_administrador' })
    expect(await una(yo)).toMatchObject({ rol: 'administrador', daAccesos: true, sinAcceso: null })
  })

  it('dos administradores que se quitan, se bajan o se pasan a técnico a la vez: siempre queda uno', async () => {
    const cambios: ((de: string, token: string) => ReturnType<Entorno['pedir']>)[] = [
      (de, token) => e.pedir('PUT', `/cuentas/${de}/activo`, { token, cuerpo: { activo: false } }),
      (de, token) => e.pedir('PUT', `/cuentas/${de}`, { token, cuerpo: { daAccesos: false } }),
      (de, token) => e.pedir('PUT', `/cuentas/${de}`, { token, cuerpo: { rol: 'tecnico' } }),
    ]
    let k = 0
    for (const a of cambios) for (const b of cambios) {
      await e.ctx.bd.update(t.usuarios).set({ daAccesos: true, sinAcceso: null, rol: 'administrador' }).where(eq(t.usuarios.id, yo))
      const id = (await alta({ correo: `carla${++k}@demo.electsun.test`, daAccesos: true }, admin = await e.entrar('administrador'))).cuerpo.id, carla = await entraCon(id)
      const [x, y] = await Promise.all([a(id, admin), b(yo, carla)])
      expect([x.estado, y.estado].filter((q) => q === 200)).toHaveLength(1)
      const quedan = (await administradores()).map((u) => u.id)
      expect(quedan).toHaveLength(1)
      expect([yo, id]).toContain(quedan[0])
      await e.ctx.bd.update(t.usuarios).set({ daAccesos: false }).where(eq(t.usuarios.id, id))
    }
  })

  it('el registro dice quién cambió el papel, cómo estaba y cómo queda', async () => {
    const apuntes = async (de: string) => (await e.ctx.bd.select().from(t.registro).where(and(eq(t.registro.de, de), eq(t.registro.que, 'cuenta_corregida'))).orderBy(asc(t.registro.id))).map((x) => [x.quien, x.antes])
    const [creada] = await e.ctx.bd.select().from(t.registro).where(eq(t.registro.de, idOficina))
    expect(creada).toMatchObject({ que: 'cuenta_creada', quien: 'Marta Demo', antes: { rol: 'administrador', daAccesos: false } })
    await e.ok('PUT', `/cuentas/${idOficina}`, { token: admin, cuerpo: { daAccesos: true } })
    await e.ok('PUT', `/cuentas/${idOficina}`, { token: admin, cuerpo: { rol: 'tecnico' } })
    // Repetir lo que ya está no apunta nada.
    await e.ok('PUT', `/cuentas/${idOficina}`, { token: admin, cuerpo: { rol: 'tecnico' } })
    expect(await apuntes(idOficina)).toEqual([
      ['Marta Demo', { rol: 'administrador', daAccesos: false, despues: { rol: 'administrador', daAccesos: true } }],
      ['Marta Demo', { rol: 'administrador', daAccesos: true, despues: { rol: 'tecnico', daAccesos: false } }],
    ])
  })

  it('la oficina sigue cambiando la zona, el horario y los sistemas de un técnico, y queda quién fue', async () => {
    const [antes] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, tecnico))
    expect((await e.pedir('PUT', `/tecnicos/${tecnico}`, { token: oficina, cuerpo: { provincias: ['Samaná'], telefono: '809-555-0145' } })).estado).toBe(200)
    expect((await e.pedir('PUT', `/agenda/tecnicos/${tecnico}`, { token: oficina, cuerpo: { semana: null } })).estado).toBe(200)
    expect((await e.pedir('PUT', `/sistemas/${idDemo('casa-deye')}/tecnico`, { token: oficina, cuerpo: { tecnicoId: tecnico } })).estado).toBe(200)
    const apuntes = await e.ctx.bd.select().from(t.registro).where(and(eq(t.registro.de, tecnico), eq(t.registro.que, 'cuenta_corregida')))
    expect(apuntes.map((x) => [x.quien, x.antes])).toEqual([['Olga Ficticia', { telefono: antes!.telefono, provincias: antes!.provincias, despues: { telefono: '809-555-0145', provincias: ['Samaná'] } }]])
  })

  describe('por las rutas de clientes no sale un enlace de una cuenta de Electsun', () => {
    const CORREO = 'admin@demo.electsun.test'
    const contacto = (correo: string, mas: object = {}) => ({ nombre: 'Contacto Ficticio', telefono: '809-555-0146', correo, ...mas })
    const elCliente = async () => (await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, idDemo('casa-hibrida'))))[0]!.clienteId
    const rechaza = async (m: Metodo, ruta: string, cuerpo: object) => {
      const r = await e.pedir<{ codigo: string }>(m, ruta, { token: oficina, cuerpo })
      expect([ruta, r.estado, r.cuerpo.codigo]).toEqual([ruta, 409, 'correo_de_equipo'])
    }

    it('ni poniendo ese correo a un cliente, sea cual sea el camino', async () => {
      const cliente = await elCliente(), casa = idDemo('casa-hibrida')
      // Con mayúsculas da igual.
      for (const correo of [CORREO, 'Admin@Demo.Electsun.Test', 'tecnico@demo.electsun.test']) {
        await rechaza('PUT', `/clientes/${cliente}`, { contactos: [contacto(correo)] })
        await rechaza('POST', '/clientes', { nombre: 'Cliente Ficticio', contactos: [contacto(correo)] })
        await rechaza('PUT', `/sistemas/${casa}`, { cliente: { correo } })
        await rechaza('PUT', `/sistemas/${casa}`, { cliente: { correo }, unir: true })
        await rechaza('POST', '/sistemas', {
          cliente: { nombre: 'Cliente Ficticio', correo, telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92, instalado: '2026-01-10',
          equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
        })
      }
      expect((await una(yo)).rol).toBe('administrador')
    })

    it('un contacto de más con ese correo se anota, pero el enlace es el de la cuenta del cliente', async () => {
      const cliente = await elCliente()
      const [c] = await e.ctx.bd.select().from(t.clientes).where(eq(t.clientes.id, cliente))
      const r = await e.pedir('PUT', `/clientes/${cliente}`, { token: oficina, cuerpo: { contactos: [contacto(c!.correo!, { id: cliente, nombre: c!.nombre }), contacto(CORREO)] } })
      expect(r.estado).toBe(200)
      for (const ruta of [`/clientes/${cliente}/acceso`, `/sistemas/${idDemo('casa-hibrida')}/acceso`]) {
        const s = await usar(e, (await e.ok<Api.Acceso>('POST', ruta, { token: oficina })).enlace)
        expect(s.cuerpo.usuario).toMatchObject({ rol: 'cliente', correo: c!.correo })
      }
      // Ni haciéndole el principal.
      const k = (await e.ctx.bd.select().from(t.contactos).where(eq(t.contactos.clienteId, cliente)))[0]!
      await rechaza('PUT', `/clientes/${cliente}`, { contactos: [contacto(CORREO, { id: k.id })] })
    })
  })

  it('la terminal crea administradores; a una de oficina le da enlace sin convertirla', async () => {
    const nueva = await cuentaDeAdministrador(e.ctx, 'Rosa Ficticia', 'rosa@demo.electsun.test')
    expect(nueva).toMatchObject({ que: 'creada', daAccesos: true })
    const [r] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.correo, 'rosa@demo.electsun.test'))
    expect(r).toMatchObject({ rol: 'administrador', daAccesos: true })
    const olga = await una(idOficina)
    expect(await cuentaDeAdministrador(e.ctx, 'X Y', olga.correo)).toMatchObject({ que: 'enlace', daAccesos: false })
    expect((await una(idOficina)).daAccesos).toBe(false)
  })
})
