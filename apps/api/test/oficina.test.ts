/** Lo de la oficina: la cuota del plan y sus cobros, lo que se anula, el dinero por mes y las tablas. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cargarCuotas } from '../src/consultas/cuotas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string, tecnico: string, cliente: string
const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion')

const entrar = async () => void ([admin, tecnico, cliente] = await Promise.all([e.entrar('administrador'), e.entrar('tecnico'), e.entrar('cliente')]))
beforeAll(async () => {
  e = await crearEntorno()
  await entrar()
})
afterAll(() => e.cerrar())

/** Con el reloj movido las sesiones caducan: se entra de nuevo. */
const reloj = async (iso: string) => {
  e.reloj.t = Date.parse(iso)
  await entrar()
}
const contrato = (s: string, x: Api.Contrato | null) => e.ok<Api.Sistema>('PUT', `/sistemas/${s}/contrato`, { token: admin, cuerpo: { contrato: x } })
const facturas = (s: string, token = admin) => e.ok<Api.Factura[]>('GET', `/sistemas/${s}/facturas`, { token })
const delPlan = async (s: string) => (await facturas(s)).filter((f) => f.periodo).sort((a, b) => a.periodo!.desde.localeCompare(b.periodo!.desde))
const lista = <T = any>(ruta: string, token = admin) => e.ok<T>('GET', ruta, { token })

const PLAN = { nombre: 'Plan de prueba', vence: '2027-12-31', cubreMantenimiento: true }
const CUOTA = { moneda: 'DOP', total: 1500, cada: 'mes' } as const

describe('la cuota del plan', () => {
  it('sin cuota anotada no se apunta nada, y se ve que falta', async () => {
    const s = await contrato(otra, PLAN)
    expect(s.contrato!.cuota).toBeNull()
    expect(await facturas(otra)).toEqual([])
    const flota = await lista<Api.Flota>('/flota')
    expect(flota.sistemas.find((x) => x.id === otra)!.contrato).toEqual({ nombre: PLAN.nombre, desde: null, vence: PLAN.vence, cubreMantenimiento: true, visitas: null, cuota: null })
  })

  it('al anotarla se apunta el mes que corre, pendiente y sin impuesto aparte; los de antes, no', async () => {
    const s = await contrato(otra, { ...PLAN, cuota: CUOTA })
    expect(s.contrato!.cuota).toEqual({ ...CUOTA, desde: '2026-12-01' })
    expect(await delPlan(otra)).toMatchObject([{
      concepto: 'Plan de prueba, diciembre 2026', periodo: { desde: '2026-12-01', hasta: '2026-12-31' }, emitida: '2026-12-01',
      estado: 'pendiente', moneda: 'DOP', subtotal: 1500, impuesto: 0, total: 1500, cotizacionId: null, comprobante: null,
    }])
  })

  it('una vez y solo una, aunque se repita o dos rondas coincidan; al pasar los meses, los que faltan', async () => {
    expect(await cargarCuotas(e.ctx)).toBe(0)
    await reloj('2027-02-10T12:00:00Z')
    const [a, b] = await Promise.all([cargarCuotas(e.ctx, otra), cargarCuotas(e.ctx, otra)])
    expect(a + b).toBe(2)
    expect(await cargarCuotas(e.ctx, otra)).toBe(0)
    expect((await delPlan(otra)).map((f) => f.periodo!.desde)).toEqual(['2026-12-01', '2027-01-01', '2027-02-01'])
    expect(new Set((await delPlan(otra)).map((f) => f.numero)).size).toBe(3)
  })

  it('renovar sin mandar la cuota la conserva y no repite; cambiar el importe vale desde el período siguiente', async () => {
    const renovado = await contrato(otra, { ...PLAN, vence: '2028-12-31' })
    expect(renovado.contrato!.cuota).toMatchObject({ total: 1500 })
    expect(await delPlan(otra)).toHaveLength(3)
    const subido = await contrato(otra, { ...PLAN, vence: '2028-12-31', cuota: { ...CUOTA, total: 1800 } })
    // Devolver la fecha que ya tenía es lo mismo que no mandarla.
    await contrato(otra, { ...PLAN, vence: '2028-12-31', cuota: subido.contrato!.cuota! })
    expect((await delPlan(otra)).map((f) => f.total)).toEqual([1500, 1500, 1500])
    await reloj('2027-03-02T12:00:00Z')
    await cargarCuotas(e.ctx, otra)
    expect((await delPlan(otra)).map((f) => [f.periodo!.desde, f.total])).toEqual([['2026-12-01', 1500], ['2027-01-01', 1500], ['2027-02-01', 1500], ['2027-03-01', 1800]])
  })

  it('un contrato vencido deja de cobrar, y al renovarlo no se cobra el hueco', async () => {
    await contrato(otra, { ...PLAN, vence: '2027-03-31' })
    await reloj('2027-07-15T12:00:00Z')
    expect(await cargarCuotas(e.ctx, otra)).toBe(0)
    await contrato(otra, { ...PLAN, vence: '2028-12-31' })
    expect((await delPlan(otra)).map((f) => f.periodo!.desde).at(-1)).toBe('2027-07-01')
    expect(await delPlan(otra)).toHaveLength(5)
  })

  it('el trimestre lo dice el contrato, y la fecha de inicio pedida no puede ir a más de un año atrás', async () => {
    const antiguo = await e.pedir('PUT', `/sistemas/${otra}/contrato`, { token: admin, cuerpo: { contrato: { ...PLAN, vence: '2028-12-31', cuota: { ...CUOTA, desde: '2024-01-01' } } } })
    expect([antiguo.estado, antiguo.cuerpo.codigo]).toEqual([400, 'desde_lejano'])
    await contrato(otra, null)
    await contrato(otra, { ...PLAN, vence: '2028-12-31', desde: '2027-08-01', cuota: { ...CUOTA, cada: 'trimestre' } })
    // El primer trimestre del contrato empieza en agosto: todavía no ha llegado.
    expect((await delPlan(otra)).filter((f) => f.periodo!.desde >= '2027-08-01')).toEqual([])
    await reloj('2027-08-02T12:00:00Z')
    await cargarCuotas(e.ctx, otra)
    expect((await delPlan(otra)).at(-1)).toMatchObject({ concepto: 'Plan de prueba, agosto–octubre 2027', periodo: { desde: '2027-08-01', hasta: '2027-10-31' } })
  })

  it('quitada, no se apunta más; lo pendiente sigue ahí', async () => {
    const antes = (await delPlan(otra)).length
    await contrato(otra, { ...PLAN, vence: '2028-12-31', desde: '2027-08-01', cuota: null })
    await reloj('2028-03-01T12:00:00Z')
    expect(await cargarCuotas(e.ctx, otra)).toBe(0)
    expect(await delPlan(otra)).toHaveLength(antes)
    await reloj('2026-12-26T16:00:00Z')
  })

  it('al técnico no le llega, y el dueño de la casa sí la ve', async () => {
    const suya = async (token: string) => (await lista<Api.Flota>('/flota', token)).sistemas.find((x) => x.id === casa)!.contrato
    expect((await suya(cliente))!.cuota).toMatchObject({ total: 1850, cada: 'mes' })
    expect(await suya(tecnico)).toBeNull()
    expect((await lista<Api.Sistema>(`/sistemas/${casa}`, cliente)).contrato!.cuota).toMatchObject({ total: 1850 })
    expect((await lista<Api.Sistema>(`/sistemas/${casa}`, tecnico)).contrato!.cuota).toBeNull()
    expect((await suya(admin))!.visitas).toEqual((await lista<Api.Sistema>(`/sistemas/${casa}`)).contrato!.visitas)
    const nuevo = {
      cliente: { nombre: 'Cliente Ficticio', correo: null, telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco',
      latitud: 18.47, longitud: -69.92, equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }], contrato: { ...PLAN, cuota: CUOTA },
    }
    expect((await e.pedir('POST', '/sistemas', { token: tecnico, cuerpo: nuevo })).estado).toBe(403)
    const creado = (await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: nuevo })).sistema
    expect(await delPlan(creado.id)).toHaveLength(1)
  })
})

describe('anular un cobro y anotar su comprobante', () => {
  let id: string
  beforeAll(async () => {
    await e.ctx.bd.delete(t.facturas)
    await contrato(otra, null)
    await contrato(otra, { ...PLAN, cuota: CUOTA })
    id = (await delPlan(otra))[0]!.id
  })

  it('solo la oficina, y con motivo', async () => {
    for (const token of [tecnico, cliente]) expect((await e.pedir('POST', `/facturas/${id}/anular`, { token, cuerpo: { motivo: 'No va' } })).estado).toBe(403)
    expect((await e.pedir('POST', `/facturas/${id}/anular`, { token: admin, cuerpo: {} })).estado).toBe(400)
    for (const token of [tecnico, cliente]) expect((await e.pedir('PUT', `/facturas/${id}/comprobante`, { token, cuerpo: { comprobante: 'B01' } })).estado).toBe(403)
  })

  it('el comprobante se anota y se borra', async () => {
    const puesto = await e.ok<Api.Factura>('PUT', `/facturas/${id}/comprobante`, { token: admin, cuerpo: { comprobante: ' B0100000001 ' } })
    expect(puesto.comprobante).toBe('B0100000001')
    expect((await lista<Api.PaginaFacturas>('/listas/facturas?q=B0100000001')).totalFilas).toBe(1)
    expect((await e.ok<Api.Factura>('PUT', `/facturas/${id}/comprobante`, { token: admin, cuerpo: { comprobante: null } })).comprobante).toBeNull()
  })

  it('lo anulado no suma ni sale, no se cobra y no se vuelve a apuntar', async () => {
    const a = await e.ok<Api.Factura>('POST', `/facturas/${id}/anular`, { token: admin, cuerpo: { motivo: 'Mes de regalo' } })
    expect(a.anulada).toEqual({ ts: '2026-12-26T16:00:00.000Z', motivo: 'Mes de regalo' })
    expect(await facturas(otra)).toEqual([])
    expect(await facturas(otra, await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: 'cliente2@demo.electsun.test', clave: 'clave-de-prueba-123' } }).then((x) => x.token))).toEqual([])
    expect((await lista<Api.PaginaFacturas>('/listas/facturas')).totalFilas).toBe(0)
    expect((await lista<Api.PaginaFacturas>('/listas/facturas?anuladas=true')).filas).toMatchObject([{ id, anulada: { motivo: 'Mes de regalo' } }])
    expect((await e.pedir('GET', '/listas/facturas?anuladas=true', { token: cliente })).estado).toBe(403)
    expect((await lista<Api.Flota>('/flota')).facturas).toEqual([])
    expect(await lista<Api.Cobros>('/dinero')).toEqual({ monedas: [] })
    expect(await cargarCuotas(e.ctx, otra)).toBe(0)
    for (const [ruta, cuerpo] of [[`/facturas/${id}/pago`, { fecha: '2026-12-26', forma: 'efectivo' }], [`/facturas/${id}/anular`, { motivo: 'Otra vez' }]] as const) {
      expect((await e.pedir('POST', ruta, { token: admin, cuerpo })).estado).toBe(409)
    }
    expect((await e.pedir('PUT', `/facturas/${id}/comprobante`, { token: admin, cuerpo: { comprobante: 'B02' } })).estado).toBe(409)
  })

  it('lo ya cobrado no se anula', async () => {
    await reloj('2027-01-05T12:00:00Z')
    await cargarCuotas(e.ctx, otra)
    const [enero] = await delPlan(otra)
    await e.ok('POST', `/facturas/${enero!.id}/pago`, { token: admin, cuerpo: { fecha: '2027-01-05', forma: 'efectivo' } })
    expect((await e.pedir('POST', `/facturas/${enero!.id}/anular`, { token: admin, cuerpo: { motivo: 'No va' } })).estado).toBe(409)
    await reloj('2026-12-26T16:00:00Z')
  })
})

describe('el dinero, por meses y por moneda', () => {
  beforeAll(async () => {
    await e.ctx.bd.delete(t.facturas)
    let n = 0
    const factura = (moneda: 'DOP' | 'USD', total: number, estado: 'pendiente' | 'pagada' | 'cubierta', emitida: string, pagada: string | null = null) =>
      ({ numero: `P-${++n}`, sistemaId: casa, moneda, lineas: [{ concepto: 'Prueba', cantidad: 1, precio: total }], subtotal: total, impuesto: 0, total: estado === 'cubierta' ? 0 : total, estado, emitida, pagada })
    await e.ctx.bd.insert(t.facturas).values([
      factura('DOP', 100, 'pendiente', '2026-12-20'), factura('DOP', 200, 'pendiente', '2026-11-26'), factura('DOP', 400, 'pendiente', '2026-10-27'),
      factura('DOP', 800, 'pendiente', '2026-10-26'), factura('DOP', 1600, 'pagada', '2026-09-03', '2026-10-02'), factura('DOP', 50, 'cubierta', '2026-08-01'),
      factura('USD', 45, 'pendiente', '2026-12-01'), factura('DOP', 3200, 'pagada', '2025-06-01', '2026-01-15'),
    ])
  })

  it('pesos y dólares no se suman; lo cobrado va por su día de pago y lo de antes del primer cobro no es cero', async () => {
    const { monedas } = await lista<Api.Cobros>('/dinero')
    const [pesos, dolares] = monedas
    expect([pesos!.moneda, pesos!.porCobrar, pesos!.facturas, pesos!.tramos]).toEqual(['DOP', 1500, 4, { hasta30: 300, de31a60: 400, masDe60: 800 }])
    expect([dolares!.moneda, dolares!.porCobrar, dolares!.facturas, dolares!.tramos]).toEqual(['USD', 45, 1, { hasta30: 45, de31a60: 0, masDe60: 0 }])
    expect(pesos!.meses).toHaveLength(12)
    const mes = (m: typeof pesos, cual: string) => m!.meses.find((x) => x.mes === cual)
    expect(pesos!.meses.map((x) => x.mes)[0]).toBe('2026-01')
    expect(mes(pesos, '2026-01')).toEqual({ mes: '2026-01', facturado: 0, cobrado: 3200 })
    expect(mes(pesos, '2026-09')).toEqual({ mes: '2026-09', facturado: 1600, cobrado: 0 })
    expect(mes(pesos, '2026-10')).toEqual({ mes: '2026-10', facturado: 1200, cobrado: 1600 })
    expect(mes(dolares, '2026-11')).toEqual({ mes: '2026-11', facturado: null, cobrado: null })
    expect(mes(dolares, '2026-12')).toEqual({ mes: '2026-12', facturado: 45, cobrado: 0 })
  })

  it('las filas dicen qué se cobra, también las de antes de anotarlo', async () => {
    const p = await lista<Api.PaginaFacturas>('/listas/facturas?porPagina=200')
    expect(p.sumas).toEqual([{ moneda: 'DOP', total: 6300, n: 7 }, { moneda: 'USD', total: 45, n: 1 }])
    expect(p.filas.every((f) => f.concepto === 'Prueba' && f.cotizacionId === null)).toBe(true)
  })

  it('es solo para la oficina', async () => {
    for (const token of [tecnico, cliente]) for (const ruta of ['/dinero', '/listas/solicitudes']) expect((await e.pedir('GET', ruta, { token })).estado).toBe(403)
  })
})

describe('las tablas de cotizaciones y solicitudes', () => {
  it('la cotización trae cuándo se envió, sus líneas, lo que dura y, aceptada, su visita', async () => {
    const fila = async (numero: string) => (await lista<Api.PaginaCotizaciones>('/listas/cotizaciones?porPagina=200')).filas.find((c) => c.numero === numero)!
    const antes = await fila('COT-DEMO-0001')
    expect(antes).toMatchObject({ estado: 'enviada', duracionMin: 90, visita: null, hallazgoId: idDemo('a:mejora') })
    expect(antes.enviada).not.toBeNull()
    expect(antes.subtotal! + antes.impuesto!).toBe(antes.total)
    expect(antes.lineas!.length).toBeGreaterThan(0)
    await e.ok('POST', `/cotizaciones/${idDemo('cot:a')}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    // Aceptarla no pone fecha: espera en la agenda con lo que dura, y su visita aparece cuando alguien la pone.
    expect((await fila('COT-DEMO-0001')).visita).toBeNull()
    const espera = (await lista<Api.SemanaDeAgenda>('/agenda')).porAgendar.find((f) => f.casa === casa)!
    expect(espera.motivos.find((m) => m.id === `cotizacion:${idDemo('cot:a')}`)).toMatchObject({ minutos: 90 })
    const [mejor] = await e.ok<Api.Opcion[]>('POST', '/agenda/propuestas', { token: admin, cuerpo: { casa } })
    await e.ok('POST', '/agenda/decisiones', { token: admin, cuerpo: mejor!.decision })
    expect((await fila('COT-DEMO-0001')).visita).toEqual({ id: mejor!.visita, programada: expect.any(String) })
    const factura = (await lista<Api.PaginaFacturas>('/listas/facturas?porPagina=200')).filas.find((f) => f.cotizacionId === idDemo('cot:a'))!
    expect(factura.concepto).toBe(antes.motivo)
  })

  it('todas las solicitudes, con su visita, y quién y cuándo la cerró', async () => {
    const { solicitud } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'expansion', detalle: 'Otra batería' } })
    const pagina = (q = '') => lista<Api.PaginaSolicitudes>(`/listas/solicitudes?porPagina=200${q}`)
    const abierta = (await pagina('&tipo=expansion')).filas[0]!
    expect(abierta).toMatchObject({ id: solicitud.id, estado: 'enviada', sistemaId: casa, sector: 'Naco', cliente: 'Ana Demo Pérez', visita: null, cerrada: null })
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2026-12-29T13:00:00Z', solicitudId: solicitud.id } })
    expect((await pagina('&estado=en_proceso&tipo=expansion')).filas[0]!.visita).toEqual({ id: v.id, programada: v.programada, tecnico: 'Rafael Demo' })
    expect(v.dia).toBe('2026-12-29')
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', cerrada: new Date('2026-12-26T15:00:00Z') }).where(eq(t.visitas.id, v.id))
    await e.ctx.bd.update(t.solicitudes).set({ estado: 'cerrada' }).where(eq(t.solicitudes.id, solicitud.id))
    expect((await pagina('&tipo=expansion')).filas[0]!.cerrada).toEqual({ ts: '2026-12-26T15:00:00.000Z', por: 'Rafael Demo' })
    const { solicitud: otraMas } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'otro', detalle: 'Una duda' } })
    await e.ok('POST', `/solicitudes/${otraMas.id}/atender`, { token: admin, cuerpo: { nota: 'Contestada' } })
    expect((await pagina('&q=duda')).filas).toMatchObject([{ estado: 'cerrada', nota: 'Contestada', cerrada: { ts: '2026-12-26T16:00:00.000Z', por: 'Marta Demo' } }])
    const todo = await pagina()
    expect(todo.opciones.estado!.map((o) => o.valor)).toContain('cerrada')
    expect(todo.opciones.tipo!.map((o) => o.etiqueta)).toContain('Ampliación')
    const csv = await e.pedir('GET', '/listas/solicitudes?formato=csv', { token: admin })
    expect(csv.estado).toBe(200)
  })
})
