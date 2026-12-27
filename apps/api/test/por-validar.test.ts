/** Las tres visitas por validar de la demostración. */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const FLOTA = { detalle: 2, historia: 40 }, [mantenimiento, reparacion, sinSenal] = ['mantenimiento', 'reparacion', 'sin-senal'].map((x) => idDemo(`validar:${x}`)) as [string, string, string]
let e: Entorno, admin: string
beforeAll(async () => { e = await crearEntorno({ flota: FLOTA }); admin = await e.entrar('administrador') }, 180_000)
afterAll(() => e.cerrar())

const porValidar = async () => (await e.ok<Api.PaginaVisitas>('GET', '/listas/visitas?estado=pendiente_validacion&porPagina=100', { token: admin })).filas
const ver = (id: string) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token: admin })
const fotosEnDisco = () => readdirSync(join(e.config.datos, 'fotos')).length

describe('la demostración trae tres visitas por validar', () => {
  it('son esas tres', async () => {
    expect((await porValidar()).map((v) => v.id).sort()).toEqual([mantenimiento, reparacion, sinSenal].sort())
  })
  it('el mantenimiento: de hoy, entero, resuelto, con fotos y firma', async () => {
    const v = await ver(mantenimiento), [fila] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, mantenimiento))
    expect(v).toMatchObject({ tipo: 'preventiva', cierre: { dicho: true, quien: 'Daniela Demo', pendientes: [], nota: null }, llego: null, hallazgos: [], avance: 1 })
    expect(v.cierre!.resueltos.map((x) => x.texto)).toEqual(['Mantenimiento'])
    expect(v.faltan).toBeUndefined()
    expect(fila!.enviada!.getTime()).toBeGreaterThan(Date.parse('2026-12-26T04:00:00Z'))
    expect(v.propuesta!.salud).toBeGreaterThan(80)
    expect(v.fotos.length).toBeGreaterThanOrEqual(7)
    expect((await e.ok<Api.CampoVisita>('GET', `/visitas/${mantenimiento}/campo`, { token: admin })).firma).toMatchObject({ nombre: 'Julio Demo Reyes' })
    expect((await e.pedir('GET', v.fotos[0]!.url.replace('/api', ''), { token: admin })).estado).toBe(200)
  })
  it('con una avería grave sin arreglar no se propone más de 74, y arreglada o descartada ya no cuenta', async () => {
    const salud = async () => (await ver(mantenimiento)).propuesta!.salud!, antes = await salud()
    expect(antes).toBeGreaterThan(80)
    const [h] = await e.ctx.bd.insert(t.hallazgos).values({ visitaId: mantenimiento, tipo: 'averia', severidad: 'alta', titulo: 'Borne quemado', descripcion: '', queda: 'pendiente' }).returning()
    const con = async (x: Partial<typeof t.hallazgos.$inferInsert>) => { await e.ctx.bd.update(t.hallazgos).set(x).where(eq(t.hallazgos.id, h!.id)); return salud() }
    expect(await salud()).toBe(74)
    // Publicar la de antes pide decir por qué.
    expect((await e.pedir<{ codigo: string }>('POST', `/visitas/${mantenimiento}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: antes, motivo: null } })).cuerpo.codigo).toBe('falta_motivo')
    expect(await con({ queda: 'aqui' })).toBe(antes)
    expect(await con({ queda: null, estado: 'descartado' })).toBe(antes)
    expect(await con({ estado: 'abierto', severidad: 'media' })).toBe(antes)
    await e.ctx.bd.delete(t.hallazgos).where(eq(t.hallazgos.id, h!.id))
  })
  it('la reparación: una cosa sí, otra no, con su nota, su avería pendiente y su cambio', async () => {
    const v = await ver(reparacion)
    expect(v).toMatchObject({ tipo: 'correctiva', tecnico: 'Rafael Demo', cierre: { dicho: true, nota: expect.stringContaining('Falta el breaker') } })
    expect(v.cierre!.resueltos.map((x) => x.texto)).toEqual(['Hay un panel con el cristal roto'])
    expect(v.cierre!.pendientes.map((x) => x.texto)).toEqual(['El breaker de la azotea se dispara'])
    expect(v.hallazgos.map((h) => [h.titulo, h.queda, h.estado, h.fotos.length]).sort()).toEqual([['El breaker de la azotea se dispara', 'pendiente', 'abierto', 1], ['Un panel con el cristal roto', 'aqui', 'abierto', 1]])
    expect(v.cambios).toMatchObject([{ accion: 'reemplazado', cantidad: 1 }])
  })
  it('la hecha sin señal: cancelada antes de llegar lo suyo, y lo que falta', async () => {
    const v = await ver(sinSenal)
    expect(v.llego).toMatchObject({ porque: 'cancelada', motivo: 'El cliente pidió otro día' })
    expect(v.faltan).toEqual(['Protecciones y tierra: Terminales ajustados', 'Trabajo y fotos después: Equipos'])
    expect(v.cancelada).toBeNull()
  })
  it('se validan, y al volver a sembrar están otra vez las tres, sin duplicar ni dejar archivos', async () => {
    const fotos = fotosEnDisco(), cuantas = (await e.ctx.bd.select().from(t.visitas)).length
    const [cli] = await e.ctx.bd.insert(t.clientes).values({ nombre: 'A mano', correo: null, telefono: null }).returning()
    const [suya] = await e.ctx.bd.insert(t.sistemas).values({ clienteId: cli!.id, nombre: 'Cargado a mano', tipo: 'hibrido', escena: 'casa', sector: 'X', latitud: 18.5, longitud: -69.9 }).returning()
    for (const id of [mantenimiento, reparacion, sinSenal]) {
      const { propuesta } = await ver(id)
      await e.ok('POST', `/visitas/${id}/cerrar`, { token: admin, cuerpo: { resumen: propuesta!.resumen, salud: propuesta!.salud, motivo: null } })
    }
    expect(await porValidar()).toEqual([])
    // La que quedó a medias vuelve a esperar; la otra se cerró con la visita.
    const pedidas = await e.ctx.bd.select().from(t.solicitudes).where(eq(t.solicitudes.sistemaId, idDemo('flota:romana')))
    expect(['roto', 'salta'].map((x) => pedidas.find((s) => s.id === idDemo(`validar:reparacion:${x}`))!.estado)).toEqual(['cerrada', 'enviada'])

    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2, flota: FLOTA })
    admin = await e.entrar('administrador')
    expect((await porValidar()).map((v) => v.id).sort()).toEqual([mantenimiento, reparacion, sinSenal].sort())
    expect([(await e.ctx.bd.select().from(t.visitas)).length, fotosEnDisco()]).toEqual([cuantas, fotos])
    expect((await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, suya!.id)))[0]).toEqual(suya)
  }, 180_000)
  // Un lunes recién empezado: «ayer» fue domingo y hoy no ha dado tiempo a nada.
  it('también de madrugada y tras un domingo', async () => {
    e.reloj.t = Date.parse('2026-12-28T04:10:00Z')
    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2, flota: FLOTA })
    admin = await e.entrar('administrador')
    expect((await porValidar()).map((v) => v.id).sort()).toEqual([mantenimiento, reparacion, sinSenal].sort())
    const filas = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.estado, 'pendiente_validacion'))
    for (const v of filas) expect(v.enviada! <= e.ctx.ahora() && v.empezada! < v.enviada!, v.id).toBe(true)
    expect(filas.find((v) => v.id === reparacion)!.dia).toBe('2026-12-26')
    expect(filas.find((v) => v.id === mantenimiento)!.enviada!.getTime()).toBeGreaterThanOrEqual(Date.parse('2026-12-28T04:00:00Z'))
  }, 180_000)
})
