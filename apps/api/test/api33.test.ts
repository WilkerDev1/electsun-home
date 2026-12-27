/** Sumarse a una visita con día es tener día, lo sumado que no se hizo vuelve a faltar y un cobro del plan dice cuándo se apuntó. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const MIN = 60_000, DIA = 1440 * MIN, casa = idDemo('casa-hibrida')
let e: Entorno, admin: string, tecnico: string, cliente: string, yo: string, n = 0

beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  yo = (await e.ok<Api.Sesion['usuario']>('GET', '/sesion', { token: tecnico }).catch(() => null))?.id ?? (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'tecnico')))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())
// Cada prueba empieza sin nada abierto en la casa.
beforeEach(async () => {
  e.reloj.t += MIN
  await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', sinResolver: false, motivos: [] }).where(eq(t.visitas.sistemaId, casa))
  await e.ctx.bd.delete(t.cotizaciones).where(eq(t.cotizaciones.sistemaId, casa))
  await e.ctx.bd.delete(t.solicitudes).where(eq(t.solicitudes.sistemaId, casa))
})

const iso = (ms = 0) => new Date(e.reloj.t + ms).toISOString()
const visitar = () => e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: iso(DIA), tecnicoId: yo } })
/** Una cotización de un hallazgo de la casa, ya aceptada. */
async function aceptada() {
  const visita = idDemo('a:preventiva')
  const [h] = await e.ctx.bd.insert(t.hallazgos).values({ visitaId: visita, tipo: 'mejora', severidad: 'baja', titulo: `Protector ${++n}`, descripcion: 'No tiene' }).returning()
  const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h!.id}/cotizacion`, { token: admin, cuerpo: { lineas: [{ concepto: 'Protector', cantidad: 1, precio: 100 }] } })
  await e.ok('POST', `/cotizaciones/${c.id}/dicho`, { token: admin, cuerpo: { acepta: true } })
  return c.id
}
/** La visita de la cotización en cada sitio donde se ve. */
async function dia(id: string) {
  const [suyas, lista, todas] = await Promise.all([
    e.ok<Api.Cotizacion[]>('GET', `/sistemas/${casa}/cotizaciones`, { token: cliente }),
    e.ok<Api.PaginaCotizaciones>('GET', '/listas/cotizaciones?porPagina=100', { token: cliente }),
    e.ok<Api.PaginaCotizacionesTodas>('GET', '/listas/cotizaciones/todas?porPagina=100', { token: admin }),
  ])
  const V = [suyas, lista.filas, todas.filas].map((L) => L.find((x) => x.id === id)!.visita)
  expect(new Set(V.map((v) => v?.id ?? null)).size, JSON.stringify(V)).toBe(1)
  return V[0]
}
/** Lo que sube el teléfono: la respuesta a cada «¿Quedó hecho?» y, después, el final con lo que sí. */
async function enviar(v: string, resueltos: string[], respuestas: Record<string, 'si' | 'no'>) {
  await e.ok('POST', '/agenda/hechos', { token: tecnico, cuerpo: { id: randomUUID(), visita: v, que: 'llegue', cuando: iso() } })
  await e.ok('PUT', `/visitas/${v}/campo`, { token: tecnico, cuerpo: { hecho: iso(), notas: Object.fromEntries(Object.entries(respuestas).map(([m, x]) => [`sumado:${m}`, x])) } })
  e.reloj.t += MIN
  await e.ok('POST', '/agenda/hechos', { token: tecnico, cuerpo: { id: randomUUID(), visita: v, que: 'termine', cuando: iso(), resueltos } })
  // Sin llenar la hoja entera: el informe se da por enviado.
  await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion', enviada: e.ctx.ahora() }).where(eq(t.visitas.id, v))
}

describe('sumarse a una visita con día', () => {
  it('le dice al cliente el día, y al cancelarla vuelve a faltar', async () => {
    const v = await visitar(), c = await aceptada()
    expect(await dia(c)).toMatchObject({ id: v.id, programada: v.programada })
    // Al cliente no le llega nada más de la visita.
    expect(Object.keys((await dia(c))!).every((k) => ['id', 'programada', 'porConfirmar'].includes(k))).toBe(true)
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'El cliente no puede' } })
    expect(await dia(c)).toBeNull()
  })

  it('hecho: la visita queda siendo la suya', async () => {
    const v = await visitar(), c = await aceptada(), m = `cotizacion:${c}`
    await enviar(v.id, [m], { [m]: 'si' })
    expect(await dia(c)).toMatchObject({ id: v.id })
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: admin })).cierre!.pendientes.map((x) => x.id)).not.toContain(m)
  })

  it('no hecho: vuelve a faltar, se puede agendar y la oficina lo ve pendiente', async () => {
    const v = await visitar(), c = await aceptada(), m = `cotizacion:${c}`
    await enviar(v.id, [], { [m]: 'no' })
    expect(await dia(c)).toBeNull()
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: admin })).cierre!.pendientes.map((x) => x.id)).toContain(m)
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: admin })
    expect(semana.porAgendar.flatMap((f) => f.motivos.map((x) => x.id))).toContain(m)
    // Las respuestas de «¿Quedó hecho?» no le llegan al cliente.
    expect(JSON.stringify(await e.ok('GET', `/sistemas/${casa}/ficha`, { token: cliente }))).not.toContain('sumado:')
    expect((await e.pedir('GET', `/visitas/${v.id}/campo`, { token: cliente })).estado).not.toBe(200)
  })
})

describe('un cobro del plan', () => {
  it('dice cuándo se apuntó, además de su período; los demás no', async () => {
    const s = await e.ok<Api.Sistema>('PUT', `/sistemas/${casa}/contrato`, { token: admin, cuerpo: { contrato: { nombre: 'Plan de prueba', vence: '2029-12-31', desde: '2026-01-01', cubreMantenimiento: true, cuota: { moneda: 'DOP', total: 1500, cada: 'mes' } } } })
    const desde = s.contrato!.cuota!.desde!
    // La demo trae los suyos: aquí se apunta uno nuevo.
    await e.ctx.bd.delete(t.facturas).where(eq(t.facturas.sistemaId, casa))
    const f = await e.ok<Api.Factura>('POST', `/sistemas/${casa}/cuotas`, { token: admin, cuerpo: { desde } })
    expect([f.periodo!.desde, f.apuntada]).toEqual([desde, iso()])
    // Repetirlo devuelve el mismo, con la fecha de la primera vez.
    e.reloj.t += DIA
    expect((await e.ok<Api.Factura>('POST', `/sistemas/${casa}/cuotas`, { token: admin, cuerpo: { desde } })).apuntada).toBe(f.apuntada)
    for (const token of [admin, cliente]) {
      expect((await e.ok<Api.Factura[]>('GET', `/sistemas/${casa}/facturas`, { token })).find((x) => x.id === f.id)!.apuntada).toBe(f.apuntada)
      expect((await e.ok<Api.PaginaFacturas>('GET', '/listas/facturas?porPagina=100', { token })).filas.find((x) => x.id === f.id)!.apuntada).toBe(f.apuntada)
    }
    expect((await e.ok<Api.Factura[]>('GET', `/sistemas/${casa}/facturas`, { token: admin })).filter((x) => !x.periodo && x.apuntada)).toEqual([])
  })
})
