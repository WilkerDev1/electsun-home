/** Las cuentas del equipo: la primera desde la terminal, el alta, el enlace, quitar y devolver el acceso, y lo que eso arrastra. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { Api } from '@electsun/contratos'
import { and, eq } from 'drizzle-orm'
import * as t from '../src/bd/esquema.ts'
import { cuentaDeAdministrador } from '../src/consultas/personal.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const codigoDe = (enlace: string) => new URL(enlace).searchParams.get('c')!
const usar = (e: Entorno, enlace: string, clave = CLAVE) => e.pedir<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: codigoDe(enlace), clave } })
const entrarCon = (e: Entorno, correo: string, clave = CLAVE) => e.pedir<Api.Sesion & { codigo: string }>('POST', '/sesion', { cuerpo: { correo, clave } })

describe('con la base vacía', () => {
  let e: Entorno
  beforeAll(async () => { e = await crearEntorno({ sembrar: false, env: { MODO_DEMO: '' } }) })
  afterAll(() => e.cerrar())

  it('la terminal crea la primera cuenta de oficina con un enlace, y nunca una clave', async () => {
    const r = await cuentaDeAdministrador(e.ctx, 'Rosa Ficticia', 'Rosa@Demo.Electsun.Test')
    expect(r.que).toBe('creada')
    expect(Date.parse(r.acceso.vence) - e.reloj.t).toBe(72 * 3_600_000)
    expect((await entrarCon(e, 'rosa@demo.electsun.test')).estado).toBe(401)
    const s = await usar(e, r.acceso.enlace)
    expect(s.estado).toBe(200)
    expect(s.cuerpo.usuario).toMatchObject({ nombre: 'Rosa Ficticia', correo: 'rosa@demo.electsun.test', rol: 'administrador' })
    const lista = await e.ok<Api.CuentaEquipo[]>('GET', '/cuentas', { token: s.cuerpo.token })
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ rol: 'administrador', daAccesos: true, sinAccesoDesde: null, enlaceVence: null, sistemas: 0 })
    expect(lista[0]!.clavePuesta).not.toBeNull()
    expect((await e.pedir('POST', '/sesion/demo', { cuerpo: { rol: 'administrador' } })).estado).toBe(403)
  })

  it('con el correo de un administrador hace otro enlace, y con él se recupera', async () => {
    const r = await cuentaDeAdministrador(e.ctx, 'Otro Nombre', 'rosa@demo.electsun.test')
    expect(r).toMatchObject({ que: 'enlace', nombre: 'Rosa Ficticia' })
    const vieja = (await entrarCon(e, 'rosa@demo.electsun.test')).cuerpo.token
    expect((await usar(e, r.acceso.enlace, 'otra-clave-123')).estado).toBe(200)
    expect((await e.pedir('GET', '/yo', { token: vieja })).estado).toBe(401)
    expect((await usar(e, r.acceso.enlace)).estado).toBe(410)
  })

  it('a un técnico o a un cliente no los convierte en administradores: se niega y lo dice', async () => {
    await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Pedro Ficticio', correo: 'pedro@demo.electsun.test', rol: 'tecnico', claveHash: 'x' })
    await e.ctx.bd.insert(t.clientes).values({ nombre: 'Cliente Ficticio', correo: 'cliente@demo.electsun.test' })
    await expect(cuentaDeAdministrador(e.ctx, 'X Y', 'pedro@demo.electsun.test')).rejects.toThrow('es de un técnico')
    await expect(cuentaDeAdministrador(e.ctx, 'X Y', 'cliente@demo.electsun.test')).rejects.toThrow('es de un cliente')
    const [p] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.correo, 'pedro@demo.electsun.test'))
    expect(p).toMatchObject({ rol: 'tecnico', claveHash: 'x' })
    await e.ctx.bd.delete(t.usuarios).where(eq(t.usuarios.id, p!.id))
  })
})

describe('el equipo', () => {
  let e: Entorno
  let oficina: string
  beforeAll(async () => {
    e = await crearEntorno()
    oficina = await e.entrar('administrador')
  })
  afterAll(() => e.cerrar())

  const alta = (cuerpo: Partial<Api.NuevaCuenta> & { correo: string }, token = oficina) =>
    e.pedir<Api.CuentaEquipo & { codigo: string; mensaje: string }>('POST', '/cuentas', { token, cuerpo: { nombre: 'Luis Ficticio', rol: 'tecnico', ...cuerpo } })
  const cuentas = () => e.ok<Api.CuentaEquipo[]>('GET', '/cuentas', { token: oficina })
  const enlace = (id: string) => e.ok<Api.Acceso>('POST', `/cuentas/${id}/acceso`, { token: oficina })
  const activo = (id: string, v: boolean, token = oficina) => e.pedir<Api.CambioDeCuenta & { codigo: string }>('PUT', `/cuentas/${id}/activo`, { token, cuerpo: { activo: v } })

  it('da de alta, con el correo sin distinguir mayúsculas y sin valer el de un cliente', async () => {
    const r = await alta({ correo: 'Luis@Demo.Electsun.Test', telefono: '809-555-0141', provincias: ['Santiago', 'Santiago'] })
    expect(r.estado).toBe(200)
    expect(r.cuerpo).toMatchObject({ correo: 'luis@demo.electsun.test', rol: 'tecnico', provincias: ['Santiago'], clavePuesta: null, ultimaEntrada: null, sinAccesoDesde: null })
    expect((await alta({ correo: 'LUIS@demo.electsun.test' })).cuerpo).toMatchObject({ codigo: 'correo_en_uso' })
    const cliente = await alta({ correo: 'CLIENTE@demo.electsun.test' })
    expect(cliente.estado).toBe(409)
    expect(cliente.cuerpo).toMatchObject({ codigo: 'correo_de_cliente' })
    expect(cliente.cuerpo.mensaje).toContain('cliente')
    // Un cliente sin cuenta también lo tiene tomado.
    await e.ctx.bd.insert(t.clientes).values({ nombre: 'Sin Cuenta', correo: 'Sin.Cuenta@demo.electsun.test' })
    expect((await alta({ correo: 'sin.cuenta@demo.electsun.test' })).cuerpo.codigo).toBe('correo_de_cliente')
    const [apunte] = await e.ctx.bd.select().from(t.registro).where(eq(t.registro.de, r.cuerpo.id))
    expect(apunte).toMatchObject({ que: 'cuenta_creada', quien: 'Marta Demo' })
    expect(apunte!.cuando.getTime()).toBe(e.reloj.t)
  })

  it('un técnico y un cliente no llegan a nada de esto, ni se enteran de nada nuevo', async () => {
    for (const rol of ['tecnico', 'cliente'] as const) {
      const token = await e.entrar(rol)
      const id = idDemo('tecnico2')
      const intentos = [['GET', '/cuentas'], ['POST', '/cuentas'], ['PUT', `/cuentas/${id}`], ['POST', `/cuentas/${id}/acceso`], ['GET', `/cuentas/${id}/pendiente`], ['PUT', `/cuentas/${id}/activo`]] as const
      for (const [m, ruta] of intentos) expect([rol, ruta, (await e.pedir(m, ruta, { token, cuerpo: m === 'GET' ? undefined : {} })).estado]).toEqual([rol, ruta, 403])
      expect((await e.pedir('GET', '/tecnicos', { token })).estado).toBe(403)
      expect(Object.keys(await e.ok('GET', '/yo', { token })).sort()).toEqual(['correo', 'id', 'nombre', 'rol'])
    }
  })

  it('un enlace anula el anterior, cambiar el correo anula enlaces y usarlo cierra las sesiones', async () => {
    const { id } = (await alta({ nombre: 'Ana Ficticia', correo: 'ana@demo.electsun.test' })).cuerpo
    const uno = await enlace(id), dos = await enlace(id)
    expect((await usar(e, uno.enlace)).estado).toBe(410)
    expect((await cuentas()).find((c) => c.id === id)!.enlaceVence).toBe(dos.vence)
    await e.ok('PUT', `/cuentas/${id}`, { token: oficina, cuerpo: { correo: 'ana.f@demo.electsun.test' } })
    expect((await usar(e, dos.enlace)).estado).toBe(410)
    const s = await usar(e, (await enlace(id)).enlace)
    expect(s.cuerpo.usuario).toMatchObject({ correo: 'ana.f@demo.electsun.test', rol: 'tecnico' })
    const antes = (await entrarCon(e, 'ana.f@demo.electsun.test')).cuerpo.token
    expect((await usar(e, (await enlace(id)).enlace, 'clave-nueva-456')).estado).toBe(200)
    for (const x of [s.cuerpo.token, antes]) expect((await e.pedir('GET', '/yo', { token: x })).estado).toBe(401)
  })

  it('quitar el acceso: fuera en el acto, sus visitas a «por agendar», su historial con su nombre', async () => {
    const tecnico = idDemo('tecnico'), casa = idDemo('casa-hibrida')
    const suyo = await e.entrar('tecnico')
    const pendiente = await enlace(tecnico)
    // Una en curso, que no se toca; y la de la siembra que aún no ha empezado.
    const enCurso = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: suyo, cuerpo: { tipo: 'correctiva', programada: new Date(e.reloj.t).toISOString(), motivo: 'En marcha' } })
    await e.ok('POST', `/visitas/${enCurso.id}/empezar`, { token: suyo, cuerpo: {} })
    const libre = idDemo('b:pendiente')
    await e.ctx.bd.update(t.visitas).set({ confirmada: new Date(e.reloj.t), confirmadaPor: 'Cliente Demo' }).where(eq(t.visitas.id, libre))
    const antes = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${casa}/visitas`, { token: oficina })
    const cerradas = antes.filter((v) => v.estado === 'cerrada')
    expect(cerradas.length).toBeGreaterThan(0)

    const falta = await e.ok<Api.PendienteDeCuenta>('GET', `/cuentas/${tecnico}/pendiente`, { token: oficina })
    expect(falta.porSoltar).toBeGreaterThan(0)
    expect(falta).toMatchObject({ confirmadas: 1, enCurso: 1 })
    expect(falta.sistemas).toBeGreaterThan(0)
    // Mirar no cambia nada.
    expect((await e.pedir('GET', '/yo', { token: suyo })).estado).toBe(200)

    const r = await activo(tecnico, false)
    expect(r.estado).toBe(200)
    expect(r.cuerpo).toMatchObject({ soltadas: falta.porSoltar, enCurso: 1 })
    expect(r.cuerpo.cuenta).toMatchObject({ sistemas: 0, enlaceVence: null })
    expect(r.cuerpo.cuenta.sinAccesoDesde).not.toBeNull()

    expect((await e.pedir('GET', '/yo', { token: suyo })).estado).toBe(401)
    expect((await usar(e, pendiente.enlace)).estado).toBe(410)
    const no = await entrarCon(e, 'tecnico@demo.electsun.test')
    expect(no.estado).toBe(403)
    expect(no.cuerpo.codigo).toBe('sin_acceso')
    // Con la clave mala no se dice nada.
    expect((await entrarCon(e, 'tecnico@demo.electsun.test', 'mala-mala-mala')).estado).toBe(401)
    expect((await e.pedir('POST', '/sesion/demo', { cuerpo: { rol: 'tecnico' } })).estado).toBe(403)
    expect((await e.pedir('POST', `/cuentas/${tecnico}/acceso`, { token: oficina })).estado).toBe(409)

    const [v] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, libre))
    expect(v).toMatchObject({ estado: 'programada', tecnicoId: null, dia: null, confirmada: null })
    expect(v!.soltada).toMatchObject({ motivo: 'Ya no tiene acceso' })
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: oficina })
    const fila = semana.porAgendar.find((f) => f.visita === libre)!
    expect(fila).toBeDefined()
    expect(semana.visitas.find((x) => x.id === libre)!.soltada!.motivo).toBe('Ya no tiene acceso')
    expect(semana.tecnicos.find((x) => x.id === tecnico)?.trabaja ?? false).toBe(false)

    const [marcha] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, enCurso.id))
    expect(marcha).toMatchObject({ estado: 'en_curso', tecnicoId: tecnico })
    const despues = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${casa}/visitas`, { token: oficina })
    expect(despues.filter((x) => x.estado === 'cerrada').map((x) => [x.id, x.tecnico])).toEqual(cerradas.map((x) => [x.id, x.tecnico]))
    expect(cerradas[0]!.tecnico).not.toBeNull()

    // No se propone, no se asigna y no sale donde se elige técnico.
    expect((await e.ok<Api.Tecnico[]>('GET', '/tecnicos', { token: oficina })).map((x) => x.id)).not.toContain(tecnico)
    const huecos = await e.ok<Api.HuecoLibre[]>('GET', `/sistemas/${fila.casa}/huecos`, { token: oficina })
    expect(huecos.length).toBeGreaterThan(0)
    expect(huecos.map((h) => h.tecnico)).not.toContain(tecnico)
    const opciones = await e.ok<Api.Opcion[]>('POST', '/agenda/propuestas', { token: oficina, cuerpo: { casa: fila.casa } })
    for (const o of opciones) for (const c of o.decision.visitas) expect(c.despues?.tecnico).not.toBe(tecnico)
    expect((await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: oficina })).tecnico).toBeNull()
    expect((await e.pedir('PUT', `/sistemas/${casa}/tecnico`, { token: oficina, cuerpo: { tecnicoId: tecnico } })).estado).toBe(400)
    expect((await e.pedir('PUT', `/visitas/${libre}`, { token: oficina, cuerpo: { tecnicoId: tecnico } })).estado).toBe(400)
    expect((await e.pedir('POST', `/sistemas/${casa}/visitas`, { token: oficina, cuerpo: { tipo: 'correctiva', programada: '2026-12-30T13:00:00Z', tecnicoId: tecnico } })).estado).toBe(400)
    const dia = huecos[0]!.dia
    expect((await e.pedir('POST', '/agenda/poner', { token: oficina, cuerpo: { casa: fila.casa, tecnico, dia } })).estado).toBeGreaterThanOrEqual(400)
    const flota = await e.ok<Api.Flota>('GET', '/flota', { token: oficina })
    expect(flota.tecnicos!.map((x) => x.id)).not.toContain(tecnico)

    // Repetido no cambia nada.
    expect((await activo(tecnico, false)).cuerpo).toMatchObject({ soltadas: 0, enCurso: 0 })
    const apuntes = await e.ctx.bd.select().from(t.registro).where(and(eq(t.registro.de, tecnico), eq(t.registro.que, 'acceso_quitado')))
    expect(apuntes).toHaveLength(1)
    expect(apuntes[0]!.quien).toBe('Marta Demo')
  })

  it('devolver el acceso: entra con su clave; lo soltado no vuelve solo', async () => {
    const tecnico = idDemo('tecnico')
    const r = await activo(tecnico, true)
    expect(r.cuerpo.cuenta).toMatchObject({ sinAccesoDesde: null, sistemas: 0 })
    expect((await entrarCon(e, 'tecnico@demo.electsun.test')).estado).toBe(200)
    expect((await e.ok<Api.Tecnico[]>('GET', '/tecnicos', { token: oficina })).map((x) => x.id)).toContain(tecnico)
    const [v] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, idDemo('b:pendiente')))
    expect(v!.tecnicoId).toBeNull()
  })

  it('lo que tenía sin subir: rechazado mientras no tiene acceso, y entra al devolvérselo', async () => {
    const { id } = (await alta({ nombre: 'Juan Ficticio', correo: 'juan@demo.electsun.test' })).cuerpo
    const suyo = (await usar(e, (await enlace(id)).enlace)).cuerpo.token, casa = idDemo('casa-deye')
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: oficina, cuerpo: { tipo: 'correctiva', programada: new Date(e.reloj.t).toISOString(), motivo: 'Sin señal', tecnicoId: id } })
    const hecho = { id: idDemo('sin-senal'), visita: v.id, que: 'llegue', cuando: new Date(e.reloj.t).toISOString() }
    expect((await activo(id, false)).cuerpo.soltadas).toBe(1)
    expect((await e.pedir('POST', '/agenda/hechos', { token: suyo, cuerpo: hecho })).estado).toBe(401)
    await activo(id, true)
    const otra = (await entrarCon(e, 'juan@demo.electsun.test')).cuerpo.token
    expect((await e.pedir('POST', '/agenda/hechos', { token: otra, cuerpo: hecho })).estado).toBe(200)
  })

  it('nadie se quita el acceso ni se cambia el rol, y siempre queda un administrador', async () => {
    const yo = idDemo('admin')
    expect((await activo(yo, false)).cuerpo.codigo).toBe('tu_cuenta')
    expect((await e.pedir('PUT', `/cuentas/${yo}`, { token: oficina, cuerpo: { rol: 'tecnico' } })).cuerpo.codigo).toBe('tu_cuenta')

    const { id } = (await alta({ nombre: 'Carla Ficticia', correo: 'carla@demo.electsun.test', rol: 'administrador', daAccesos: true })).cuerpo
    const carla = (await usar(e, (await enlace(id)).enlace)).cuerpo.token
    // Las dos a la vez, cada una a la otra: solo pasa una.
    const [a, b] = await Promise.all([activo(id, false, oficina), activo(yo, false, carla)])
    expect([a.estado, b.estado].filter((x) => x === 200)).toHaveLength(1)
    const quedan = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'administrador'))
    expect(quedan.filter((u) => !u.sinAcceso)).toHaveLength(1)
    // Se deja como estaba para lo que sigue.
    await e.ctx.bd.update(t.usuarios).set({ sinAcceso: null }).where(eq(t.usuarios.rol, 'administrador'))
    oficina = await e.entrar('administrador')
  })

  it('pasar de técnico a oficina cierra su sesión y suelta sus visitas', async () => {
    const { id } = (await alta({ nombre: 'Nora Ficticia', correo: 'nora@demo.electsun.test', provincias: ['La Vega'] })).cuerpo
    const suyo = (await usar(e, (await enlace(id)).enlace)).cuerpo.token, casa = idDemo('casa-inyeccion')
    await e.ok('PUT', `/sistemas/${casa}/tecnico`, { token: oficina, cuerpo: { tecnicoId: id } })
    await e.ctx.bd.delete(t.visitas).where(and(eq(t.visitas.sistemaId, casa), eq(t.visitas.estado, 'programada')))
    await e.ok('POST', `/sistemas/${casa}/visitas`, { token: oficina, cuerpo: { tipo: 'correctiva', programada: '2026-12-29T13:00:00Z', motivo: 'Suya' } })
    const r = await e.ok<Api.CambioDeCuenta>('PUT', `/cuentas/${id}`, { token: oficina, cuerpo: { rol: 'administrador' } })
    expect(r).toMatchObject({ soltadas: 1, cuenta: { rol: 'administrador', provincias: [], sistemas: 0 } })
    expect((await e.pedir('GET', '/yo', { token: suyo })).estado).toBe(401)
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: oficina })
    expect(semana.visitas.some((v) => v.soltada?.motivo === 'Pasó a la oficina')).toBe(true)
  })

  it('a quien pasó a oficina con una visita en curso no se le pone otra, tampoco deshaciendo', async () => {
    const { id } = (await alta({ nombre: 'Elsa Ficticia', correo: 'elsa@demo.electsun.test' })).cuerpo
    const suyo = (await usar(e, (await enlace(id)).enlace)).cuerpo.token
    const poner = (casa: string, programada: string) => e.ok<Api.VisitaResumen>('POST', `/sistemas/${idDemo(casa)}/visitas`, { token: oficina, cuerpo: { tipo: 'correctiva', programada, motivo: 'Suya', tecnicoId: id } })
    const enCurso = await poner('casa-deye', new Date(e.reloj.t).toISOString()), futura = await poner('casa-inyeccion', '2026-12-29T13:00:00Z')
    await e.ok('POST', `/visitas/${enCurso.id}/empezar`, { token: suyo, cuerpo: {} })
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: oficina }), { tipo: _t, informe: _i, soltada: _s, llego: _l, ...antes } = semana.visitas.find((x) => x.id === futura.id)!
    const { deshacer } = await e.ok<Api.Decidida>('POST', '/agenda/decisiones', { token: oficina, cuerpo: { visitas: [{ antes, despues: { ...antes, tecnico: idDemo('tecnico') } }], ausencias: [], descartes: [], visto: {} } })
    expect(await e.ok<Api.CambioDeCuenta>('PUT', `/cuentas/${id}`, { token: oficina, cuerpo: { rol: 'administrador' } })).toMatchObject({ enCurso: 1 })

    const r = await e.pedir<{ codigo: string }>('POST', '/agenda/decisiones', { token: oficina, cuerpo: deshacer })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'ya_no_va'])
    const p = await e.pedir<{ codigo: string }>('POST', '/agenda/poner', { token: oficina, cuerpo: { casa: idDemo('casa-inyeccion'), tecnico: id, dia: '2026-12-29' } })
    expect([p.estado, p.cuerpo.codigo]).toEqual([409, 'ya_no_va'])
    const suyas = await e.ctx.bd.select({ id: t.visitas.id }).from(t.visitas).where(eq(t.visitas.tecnicoId, id))
    expect(suyas).toEqual([{ id: enCurso.id }])
  })

  it('un alta de sistema mientras se le quita el acceso, o pasa a oficina, no se queda a su nombre', async () => {
    const nuevo = {
      cliente: { nombre: 'Cliente Ficticio', correo: null, telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92, instalado: '2026-01-10',
      equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }, { catalogoId: 'eq-mod-cs-590', cantidad: 8 }],
    }
    const { bd } = e.ctx, transaccion = bd.transaction.bind(bd)
    const casos = [
      { quien: 'oficina', fuera: (id: string) => activo(id, false), queda: 400 }, { quien: 'el', fuera: (id: string) => activo(id, false), queda: 401 },
      { quien: 'oficina', fuera: (id: string) => e.pedir('PUT', `/cuentas/${id}`, { token: oficina, cuerpo: { rol: 'administrador' } }), queda: 400 },
    ]
    for (const [n, { quien, fuera, queda }] of casos.entries()) {
      const { id } = (await alta({ nombre: 'Iris Ficticia', correo: `iris${n}@demo.electsun.test` })).cuerpo
      const suyo = (await usar(e, (await enlace(id)).enlace)).cuerpo.token
      // El peor momento: el alta ya pasó sus comprobaciones y, justo antes de guardar, se le quita.
      let quitado = 0
      const espia = vi.spyOn(bd, 'transaction').mockImplementationOnce(async (...a) => { quitado = (await fuera(id)).estado; return transaccion(...a) })
      const r = await e.pedir('POST', '/sistemas', { token: quien === 'el' ? suyo : oficina, cuerpo: { ...nuevo, ...(quien === 'oficina' && { tecnicoId: id }) } })
      espia.mockRestore()
      expect([quitado, r.estado]).toEqual([200, queda])
      expect(await bd.select().from(t.asignaciones).where(eq(t.asignaciones.tecnicoId, id))).toEqual([])
    }
  })

  it('una cuenta de cliente no se toca por aquí', async () => {
    const [c] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'cliente')).limit(1)
    expect((await e.pedir('PUT', `/cuentas/${c!.id}/activo`, { token: oficina, cuerpo: { activo: false } })).estado).toBe(404)
    expect((await e.pedir('POST', `/cuentas/${c!.id}/acceso`, { token: oficina })).estado).toBe(404)
  })
})
