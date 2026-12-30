/** Permisos de cada ruta por rol y por pertenencia. La tabla sale de RUTAS: una ruta nueva queda cubierta sola. */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Api, RUTAS, type NombreApi, type Ruta } from '@electsun/contratos'
import { and, eq } from 'drizzle-orm'
import * as t from '../src/bd/esquema.ts'
import { cifrar, huella } from '../src/claves.ts'
import { leerConfig } from '../src/config.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
const tokens: Record<string, string> = {}
/** El `:id` de cada ruta, según su primer tramo. */
const TRAMOS = {
  sistemas: 'sistema', visitas: 'visita', hallazgos: 'hallazgo', cotizaciones: 'cotizacion', escaneos: 'escaneo', fotos: 'foto',
  equipos: 'equipo', facturas: 'factura', solicitudes: 'solicitud', cambios: 'cambio', clientes: 'cliente', documentos: 'documento',
} as const
type Cosa = (typeof TRAMOS)[keyof typeof TRAMOS]
const ids = { propio: {} as Record<Cosa, string>, ajeno: {} as Record<Cosa, string> }
/** Los demás identificadores que van en una ruta. */
const otros: Record<string, string> = { ':visita': idDemo('a:preventiva'), ':tecnico': idDemo('tecnico'), ':hecho': idDemo('hecho') }
const acceder = async (correo: string) => (await e.ok('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token as string

beforeAll(async () => {
  e = await crearEntorno()
  // «Propio» es la casa del cliente demo; «ajeno», la de otro cliente.
  for (const [quien, sistema] of [['propio', idDemo('casa-hibrida')], ['ajeno', idDemo('casa-deye')]] as const) {
    const escaneo = idDemo(`escaneo:${quien}`)
    await e.ctx.bd.insert(t.escaneos).values({
      id: escaneo, sistemaId: sistema,
      resultado: { id: escaneo, sistemaId: sistema, estado: 'listo', pedido: e.ctx.ahora().toISOString(), duracionMs: 1, error: null, secciones: [], deducido: [] },
    })
    const letra = quien === 'propio' ? 'a' : 'c'
    const documento = idDemo(`documento:${quien}`)
    const cambio = idDemo(`cambio:${quien}`), solicitud = idDemo(`solicitud:${quien}`)
    await e.ctx.bd.update(t.visitas).set({ cambios: [{ id: cambio, accion: 'agregado', equipoId: null, catalogoId: null, cantidad: 1, serie: null, nota: null, descripcion: 'Prueba' }] })
      .where(eq(t.visitas.id, idDemo(`${letra}:preventiva`)))
    await e.ctx.bd.insert(t.solicitudes).values({ id: solicitud, sistemaId: sistema, tipo: 'otro', detalle: 'Prueba', creada: e.ctx.ahora() })
    ids[quien] = {
      cambio, solicitud, documento,
      equipo: (await e.ctx.bd.select({ id: t.equipos.id }).from(t.equipos).where(eq(t.equipos.sistemaId, sistema)))[0]!.id,
      factura: (await e.ctx.bd.select({ id: t.facturas.id }).from(t.facturas).where(eq(t.facturas.sistemaId, sistema)))[0]!.id,
      sistema, cliente: (await e.ctx.bd.select({ id: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, sistema)))[0]!.id,
      visita: idDemo(`${letra}:preventiva`), hallazgo: idDemo(letra === 'a' ? 'a:mejora' : 'c:aves'),
      cotizacion: idDemo(`cot:${letra}`), escaneo,
      foto: (await e.ctx.bd.select({ id: t.fotos.id }).from(t.fotos).where(eq(t.fotos.visitaId, idDemo(`${letra}:preventiva`))))[0]!.id,
    }
  }
  otros[':inversor'] = (await e.ctx.bd.select({ id: t.equipos.id }).from(t.equipos).where(and(eq(t.equipos.sistemaId, idDemo('casa-hibrida')), eq(t.equipos.tipo, 'inversor'))))[0]!.id
  otros[':alerta'] = idDemo('alerta:suelta')
  await e.ctx.bd.insert(t.alertas).values({ id: otros[':alerta'], sistemaId: idDemo('casa-hibrida'), codigo: 'inversor.F12', clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', titulo: 'Prueba', detalle: '', desde: e.ctx.ahora() })
  await marcado()
  // Para las rutas de cuentas, una de usar y tirar: quitarle el acceso no estorba a las demás pruebas.
  otros[':cuenta'] = idDemo('cuenta:suelta')
  await e.ctx.bd.insert(t.usuarios).values({ id: otros[':cuenta'], nombre: 'De Paso', correo: 'depaso@demo.electsun.test', rol: 'tecnico', claveHash: 'x' })
  otros[':problema'] = idDemo('problema:suelto')
  await e.ctx.bd.insert(t.problemas).values({ id: otros[':problema'], quien: 'De Paso', rol: 'tecnico', texto: 'Prueba', pantalla: '/', cuando: e.ctx.ahora(), recibido: e.ctx.ahora(), errores: [], aparato: { agente: '', ancho: 390, alto: 844, tema: 'dia', conSenal: true, version: 'sin versión' } })
  otros[':plantilla'] = idDemo('plantilla:suelta')
  await e.ctx.bd.insert(t.plantillas).values({ id: otros[':plantilla'], nombre: 'Prueba', vistas: {}, version: 1, quien: 'De Paso', cuando: e.ctx.ahora() })
  // Un técnico sin ningún sistema asignado.
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'otro@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  for (const rol of Api.Rol.options) tokens[rol] = await e.entrar(rol)
  tokens.sinAsignar = await acceder('otro@demo.electsun.test')
})
afterAll(() => e.cerrar())

/** Un grupo de avisos es de una persona: el propio es el de quien llama y el ajeno, el de otra. */
const GRUPOS = '/yo/avisos/grupos/:id'
const grupoDe = async (token: string | undefined, quien: 'propio' | 'ajeno') => {
  const [de] = await e.ctx.bd.select({ id: t.sesiones.usuarioId }).from(t.sesiones).where(eq(t.sesiones.tokenHash, huella(token ?? '')))
  const demas = idDemo('cliente2@demo.electsun.test'), otro = de?.id === demas ? idDemo('tecnico') : demas
  const [g] = await e.ctx.bd.insert(t.avisosGrupos).values({ usuarioId: quien === 'propio' && de ? de.id : otro, nombre: 'Prueba', de: 'filtro', regla: { nivel: 'todo', cambios: {}, noche: false }, creado: e.ctx.ahora() }).returning()
  return g!.id
}
/** Un reloj es de una persona: el de quien llama. Quitar el de otro se prueba en `reloj.test.ts`. */
const relojDe = async (token: string | undefined) => {
  const [de] = await e.ctx.bd.select({ id: t.sesiones.usuarioId }).from(t.sesiones).where(eq(t.sesiones.tokenHash, huella(token ?? '')))
  const reloj = randomUUID()
  if (de) await e.ctx.bd.insert(t.sesiones).values({ tokenHash: reloj, usuarioId: de.id, vence: new Date(e.reloj.t + 3_600_000), reloj, relojNombre: 'Prueba', relojDesde: e.ctx.ahora() })
  return reloj
}
/** Un documento en cada casa. La prueba de quitarlo se lo lleva. */
const papeles = () => e.ctx.bd.insert(t.documentos).values((['propio', 'ajeno'] as const).map((quien) => ({
  id: ids[quien].documento, sistemaId: ids[quien].sistema, nombre: 'Prueba', tipo: 'otro' as const, ve: 'todos' as const, formato: 'pdf' as const, bytes: 1, sha256: '', archivo: `${quien}.pdf`, subido: e.ctx.ahora(), subidoPor: idDemo('tecnico'),
}))).onConflictDoNothing()
/** Lo que marcó el técnico de la demo. Las pruebas de cada ruta lo desmarcan. */
const marcado = () => e.ctx.bd.insert(t.hechosVisita).values({ id: otros[':hecho']!, visitaId: idDemo('a:preventiva'), tecnicoId: otros[':tecnico']!, que: 'salgo', cuando: e.ctx.ahora(), recibido: e.ctx.ahora() }).onConflictDoNothing()
const conId = (ruta: string, quien: 'propio' | 'ajeno') => {
  const tipo = TRAMOS[ruta.split('/')[1] as keyof typeof TRAMOS]
  return ruta.replace(':id', ids[quien][tipo]).replace(':clave', 'inicio').replace(':vista', 'inicio-cliente').replace(/:(visita|tecnico|hecho|inversor|cuenta|problema|alerta|plantilla)/, (x) => otros[x]!) + (ruta.endsWith('/historia') ? '?periodo=dia' : '')
}
const rutas = Object.entries(RUTAS) as [NombreApi, Ruta][]
const privadas = rutas.filter(([, r]) => r.roles !== 'publica')

async function llamar(r: Ruta, quien: 'propio' | 'ajeno', token: string | undefined) {
  const ruta = r.ruta === GRUPOS ? r.ruta.replace(':id', await grupoDe(token, quien)) : r.ruta.includes(':reloj') ? r.ruta.replace(':reloj', await relojDe(token)) : conId(r.ruta, quien)
  return (await e.pedir(r.metodo, ruta, { token, cuerpo: r.metodo === 'GET' || r.metodo === 'DELETE' ? undefined : {} })).estado
}

describe('permisos', () => {
  it.each(privadas)('%s exige sesión', async (_n, r) => {
    expect(await llamar(r, 'propio', undefined)).toBe(401)
    expect(await llamar(r, 'propio', 'token-inventado')).toBe(401)
  })

  const casos = privadas.flatMap(([n, r]) => Api.Rol.options.map((rol) => [n, rol, r] as const)).filter(([n]) => n !== 'salir')
  it.each(casos)('%s como %s', async (_n, rol, r) => {
    const permitido = (r.roles as readonly string[]).includes(rol)
    await papeles()
    const propio = await llamar(r, 'propio', tokens[rol])
    if (!permitido) return expect(propio).toBe(403)
    expect([401, 403, 404]).not.toContain(propio)
    expect(propio).toBeLessThan(600)
  })

  const deUnSistema = privadas.filter(([, r]) => /:(id|hecho)/.test(r.ruta))
  it.each(deUnSistema)('%s: lo ajeno no existe', async (_n, r) => {
    const roles = r.roles as readonly string[]
    await marcado()
    await papeles()
    if (roles.includes('cliente')) expect(await llamar(r, 'ajeno', tokens.cliente)).toBe(404)
    // El grupo propio del que no atiende nada sigue siendo suyo: lo que no puede es abrir el de otro.
    if (roles.includes('tecnico')) expect(await llamar(r, r.ruta === GRUPOS ? 'ajeno' : 'propio', tokens.sinAsignar)).toBe(404)
  })

  it('cada rol solo lista lo suyo', async () => {
    expect((await e.ok('GET', '/sistemas', { token: tokens.cliente })).map((s: any) => s.nombre)).toEqual(['Villa Naco'])
    expect(await e.ok('GET', '/sistemas', { token: tokens.tecnico })).toHaveLength(3)
    expect(await e.ok('GET', '/sistemas', { token: tokens.administrador })).toHaveLength(3)
    expect(await e.ok('GET', '/sistemas', { token: tokens.sinAsignar })).toEqual([])
    expect(await e.ok('GET', '/visitas/pendientes', { token: tokens.sinAsignar })).toEqual([])
  })

  it('el técnico no llega a los precios ni aunque el sistema sea suyo', async () => {
    for (const r of [RUTAS.cotizaciones, RUTAS.facturas, RUTAS.responderCotizacion, RUTAS.cotizarHallazgo]) {
      expect(await llamar(r, 'propio', tokens.tecnico)).toBe(403)
    }
  })

  it('el cliente recibe la serie enmascarada, sin textos técnicos ni visitas sin cerrar', async () => {
    const s = await e.ok('GET', `/sistemas/${ids.propio.sistema}`, { token: tokens.cliente })
    const serie = s.equipos.find((x: any) => x.tipo === 'inversor').serie
    expect(serie).toMatch(/^••••.{4}$/)
    expect(s.cliente).toBeNull()
    const delTecnico = await e.ok('GET', `/sistemas/${ids.propio.sistema}`, { token: tokens.tecnico })
    expect(delTecnico.equipos.find((x: any) => x.tipo === 'inversor').serie).not.toContain('•')

    const alertas = await e.ok('GET', `/sistemas/${ids.propio.sistema}/alertas`, { token: tokens.cliente })
    expect(alertas.length).toBeGreaterThan(0)
    expect(alertas.every((a: any) => a.tecnico === null)).toBe(true)
    expect((await e.ok('GET', `/sistemas/${ids.propio.sistema}/alertas`, { token: tokens.tecnico })).some((a: any) => a.tecnico)).toBe(true)

    await e.ok('POST', `/sistemas/${ids.propio.sistema}/visitas`, { token: tokens.tecnico, cuerpo: { tipo: 'correctiva', programada: '2026-12-29T13:00:00Z', motivo: 'Prueba' } })
    const visitas = await e.ok('GET', `/sistemas/${ids.propio.sistema}/visitas`, { token: tokens.cliente })
    expect(visitas.filter((v: any) => v.estado !== 'cerrada')).toHaveLength(1)
    const programada = visitas.find((v: any) => v.estado === 'programada')
    expect((await e.pedir('GET', `/visitas/${programada.id}`, { token: tokens.cliente })).estado).toBe(404)

    const ahora = await e.ok('GET', `/sistemas/${ids.propio.sistema}/ahora`, { token: tokens.cliente })
    // Ve lo mismo que el técnico, menos la tensión del bus.
    const medidas = (await e.ok('GET', `/sistemas/${ids.propio.sistema}/ahora`, { token: tokens.tecnico })).valores
    expect(Object.keys(ahora.valores)).toContain('pv.potencia')
    expect(Object.keys(ahora.valores).sort()).toEqual(Object.keys(medidas).filter((k) => k !== 'inversor.bus.tension').sort())
  })

  it('no existe ninguna ruta para escribir en un inversor', () => {
    const escriben = rutas.filter(([, r]) => r.metodo !== 'GET' && /inversor|registro|modbus|config/i.test(r.ruta))
    expect(escriben).toEqual([])
  })
})

describe('sesiones', () => {
  it('entra con correo y clave, deja la cookie y la acepta', async () => {
    const r = await e.pedir('POST', '/sesion', { cuerpo: { correo: 'cliente@demo.electsun.test', clave: CLAVE } })
    const galleta = String(r.respuesta.headers['set-cookie'])
    expect(galleta).toContain('HttpOnly; SameSite=Lax')
    const cookie = galleta.split(';')[0]!
    expect((await e.pedir('GET', '/yo', { cabeceras: { cookie } })).cuerpo.rol).toBe('cliente')
    const [guardada] = (await e.ctx.bd.select().from(t.sesiones)).slice(-1)
    expect(guardada!.tokenHash).not.toContain(r.cuerpo.token)
    await e.ok('DELETE', '/sesion', { token: r.cuerpo.token })
    expect((await e.pedir('GET', '/yo', { token: r.cuerpo.token })).estado).toBe(401)
  })

  it('vence', async () => {
    const token = await e.entrar('cliente')
    const antes = e.reloj.t
    e.reloj.t += 31 * 86_400_000
    expect((await e.pedir('GET', '/yo', { token })).estado).toBe(401)
    e.reloj.t = antes
  })

  it('frena los intentos fallidos', async () => {
    const intento = (clave: string) => e.pedir('POST', '/sesion', { cuerpo: { correo: 'admin@demo.electsun.test', clave } })
    for (let i = 0; i < 5; i++) expect((await intento('mala')).estado).toBe(401)
    expect((await intento(CLAVE)).estado).toBe(429)
    e.reloj.t += 16 * 60_000
    expect((await intento(CLAVE)).estado).toBe(200)
  })

  it('sin MODO_DEMO no hay entrada de demostración', async () => {
    const config = e.config as { demoAbierta: boolean }
    expect((await e.ok<Api.Soporte>('GET', '/soporte')).demo).toBe(true)
    config.demoAbierta = false
    expect((await e.ok<Api.Soporte>('GET', '/soporte')).demo).toBe(false)
    expect((await e.pedir('POST', '/sesion/demo', { cuerpo: { rol: 'administrador' } })).estado).toBe(403)
    config.demoAbierta = true
    const abierta = (env: Record<string, string>) => { const c = leerConfig(env); return [c.modoDemo, c.demoAbierta] }
    expect([abierta({}), abierta({ MODO_DEMO: '1' }), abierta({ MODO_DEMO: '1', DEMO_CON_CLAVE: '1' })]).toEqual([[false, false], [true, true], [true, false]])
  })
})
