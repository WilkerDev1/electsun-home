/** Lo que quedaba de la oficina: deshacer un cobro, una solicitud y un envío; enviar cotizaciones; preferencias y el rendimiento día a día. */
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { consultas, crearEntorno, type Entorno } from './ayuda.ts'

const HORA = 3_600_000, casa = idDemo('casa-hibrida'), nuevo = idDemo('cliente:nuevo')
const lineas = [{ concepto: 'Protector', cantidad: 1, precio: 100 }]
let e: Entorno, admin: string, tecnico: string, cliente: string
const pide = (metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, cuerpo?: object, token = admin) => e.pedir<any>(metodo, ruta, { token, ...(cuerpo && { cuerpo }) })
const codigo = async (...a: Parameters<typeof pide>) => { const r = await pide(...a); return [r.estado, r.cuerpo.codigo] }
const historial = async (token = admin) => (await e.ok<Api.PaginaHistorial>('GET', `/sistemas/${casa}/historial?tipos=cotizacion,solicitud&porPagina=100`, { token })).filas.map((f) => [f.titulo, f.quien])
/** El reloj avanza y se devuelve: las sesiones duran un mes. */
const pasadas = async (horas: number, hacer: () => Promise<void>) => { e.reloj.t += horas * HORA; try { await hacer() } finally { e.reloj.t -= horas * HORA } }

beforeAll(async () => {
  e = await crearEntorno({ flota: { historia: 40, detalle: 9 } })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
}, 240_000)
afterAll(() => e.cerrar())

describe('deshacer un cobro', () => {
  it('vuelve a quedar pendiente dentro de las 24 horas, una sola vez, y consta quién', async () => {
    const [id] = (await e.ctx.bd.insert(t.facturas).values({ numero: 'FAC-PRUEBA-1', sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, estado: 'pendiente', emitida: '2026-12-20' }).returning()).map((f) => f.id)
    const ruta = `/facturas/${id}/pago`, pagar = () => e.ok<Api.Factura>('POST', ruta, { token: admin, cuerpo: { fecha: '2026-12-26', forma: 'efectivo' } })
    expect(await codigo('DELETE', ruta)).toEqual([409, 'sin_cobrar'])
    await pagar()
    for (const token of [tecnico, cliente]) expect((await pide('DELETE', ruta, undefined, token)).estado).toBe(403)
    expect((await pide('DELETE', ruta)).cuerpo).toMatchObject({ estado: 'pendiente', pagada: null, formaPago: null })
    expect(await codigo('DELETE', ruta)).toEqual([409, 'sin_cobrar'])
    await pagar()
    await pasadas(25, async () => expect(await codigo('DELETE', ruta)).toEqual([409, 'fuera_de_plazo']))
    expect((await pide('DELETE', ruta)).estado).toBe(200)
    const quien = (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'administrador')))[0]!.nombre
    expect(await historial()).toContainEqual(['Se deshizo el cobro FAC-PRUEBA-1', quien])
    for (const token of [tecnico, cliente]) expect((await historial(token)).some(([x]) => /cobro/.test(x!))).toBe(false)
  })

  it('de lo cobrado antes de apuntarlo no se sabe cuándo fue: no se deshace', async () => {
    const [f] = await e.ctx.bd.insert(t.facturas).values({ numero: 'FAC-PRUEBA-2', sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, estado: 'pagada', pagada: '2026-12-26', emitida: '2026-12-20' }).returning()
    expect(await codigo('DELETE', `/facturas/${f!.id}/pago`)).toEqual([409, 'fuera_de_plazo'])
  })
})

describe('hasta cuándo se puede', () => {
  const fila = async <T extends { id: string; deshacerHasta?: string }>(ruta: string, id: string, token = admin) => (await e.ok<{ filas: T[] }>('GET', `${ruta}&porPagina=200`, { token })).filas.find((f) => f.id === id)!
  const en24 = () => new Date(e.ctx.ahora().getTime() + 24 * HORA).toISOString()

  it('las listas lo dicen del cobro y de la atendida recientes, y callan pasado el plazo', async () => {
    const [f] = await e.ctx.bd.insert(t.facturas).values({ numero: 'FAC-PRUEBA-3', sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, estado: 'pendiente', emitida: '2026-12-20' }).returning()
    const cobro = (token = admin) => fila<Api.FilaFactura>('/listas/facturas?sistema=' + casa, f!.id, token)
    expect((await cobro()).deshacerHasta).toBeUndefined()
    await e.ok('POST', `/facturas/${f!.id}/pago`, { token: admin, cuerpo: { fecha: '2026-12-26', forma: 'efectivo' } })
    expect((await cobro()).deshacerHasta).toBe(en24())
    expect((await cobro(cliente)).deshacerHasta).toBeUndefined()

    const { solicitud: { id } } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'otro', detalle: 'Para el plazo' } })
    const atendida = (token = admin) => fila<Api.FilaSolicitud>('/listas/solicitudes?sistema=' + casa, id, token)
    expect((await atendida()).deshacerHasta).toBeUndefined()
    await e.ok('POST', `/solicitudes/${id}/atender`, { token: tecnico, cuerpo: {} })
    expect((await atendida()).deshacerHasta).toBe(en24())

    await pasadas(25, async () => { expect((await cobro()).deshacerHasta).toBeUndefined(); expect((await atendida()).deshacerHasta).toBeUndefined() })
    await pide('DELETE', `/facturas/${f!.id}/pago`)
    expect((await cobro()).deshacerHasta).toBeUndefined()
  })
})

describe('dos personas a la vez', () => {
  const con = (ruta: string, hasta?: string) => `${ruta}?hasta=${encodeURIComponent(hasta!)}`

  it('con la pantalla vieja no se deshace el cobro que otro apuntó después', async () => {
    const [f] = await e.ctx.bd.insert(t.facturas).values({ numero: 'FAC-PRUEBA-4', sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, estado: 'pendiente', emitida: '2026-12-20' }).returning()
    const ruta = `/facturas/${f!.id}/pago`, cobra = (forma: string) => e.ok<Api.Factura>('POST', ruta, { token: admin, cuerpo: { fecha: '2026-12-26', forma } })
    const viejo = (await cobra('efectivo')).deshacerHasta
    expect(viejo).toBe(new Date(e.ctx.ahora().getTime() + 24 * HORA).toISOString())
    await pasadas(1, async () => {
      await e.ok('DELETE', con(ruta, viejo), { token: admin })
      const nuevo = (await cobra('transferencia')).deshacerHasta
      expect(await codigo('DELETE', con(ruta, viejo))).toEqual([409, 'ya_cambio'])
      expect((await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.id, f!.id)))[0]).toMatchObject({ estado: 'pagada', formaPago: 'transferencia' })
      expect((await pide('DELETE', con(ruta, nuevo))).cuerpo).toMatchObject({ estado: 'pendiente' })
    })
  })

  it('la solicitud que ya había cerrado otro no trae plazo, y su plazo viejo no vale para la segunda vez', async () => {
    const { solicitud: { id } } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'otro', detalle: 'A la vez' } })
    const ruta = `/solicitudes/${id}/atender`, atiende = (token: string, nota: string) => e.ok<Api.Solicitud>('POST', ruta, { token, cuerpo: { nota } })
    const viejo = (await atiende(tecnico, 'La suya')).deshacerHasta
    expect(viejo).toBeDefined()
    const otra = await atiende(admin, 'La mía')
    expect(otra).toMatchObject({ estado: 'cerrada', nota: 'La suya' })
    expect(otra.deshacerHasta).toBeUndefined()
    await pasadas(1, async () => {
      await e.ok('DELETE', con(ruta, viejo), { token: tecnico })
      const nuevo = (await atiende(admin, 'La segunda')).deshacerHasta
      expect(await codigo('DELETE', con(ruta, viejo), undefined, tecnico)).toEqual([409, 'ya_cambio'])
      expect((await pide('DELETE', con(ruta, nuevo))).cuerpo).toMatchObject({ estado: 'enviada', nota: null })
    })
  })
})

describe('deshacer una solicitud atendida', () => {
  it('se vuelve a abrir como estaba, también por el técnico que la atiende', async () => {
    const { solicitud: { id } } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'otro', detalle: 'Prueba' } })
    const ruta = `/solicitudes/${id}/atender`
    expect(await codigo('DELETE', ruta)).toEqual([409, 'abierta'])
    await e.ok('POST', ruta, { token: tecnico, cuerpo: { nota: 'Hablado' } })
    expect((await pide('DELETE', ruta, undefined, cliente)).estado).toBe(403)
    expect((await pide('DELETE', ruta, undefined, tecnico)).cuerpo).toMatchObject({ estado: 'enviada', nota: null })
    expect((await e.ctx.bd.select().from(t.solicitudes).where(eq(t.solicitudes.id, id)))[0]!.cerrada).toBeNull()
    expect((await historial(tecnico)).map(([x]) => x)).toContain('Se volvió a abrir una solicitud')
    expect((await historial(cliente)).map(([x]) => x)).not.toContain('Se volvió a abrir una solicitud')
    await e.ok('POST', ruta, { token: admin, cuerpo: {} })
    await pasadas(25, async () => expect(await codigo('DELETE', ruta)).toEqual([409, 'fuera_de_plazo']))
  })

  it('la que cerró una visita no se abre por aquí', async () => {
    const [x] = (await e.ctx.bd.select().from(t.solicitudes)).filter((s) => s.estado === 'cerrada' && s.visitaId)
    expect((await pide('DELETE', `/solicitudes/${x!.id}/atender`)).estado).toBe(409)
  })
})

describe('enviar y retirar una cotización', () => {
  const fila = async (id: string) => (await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.id, id)))[0]!
  const seguimiento = async (id: string) => (await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${casa}/cotizaciones`, { token: admin })).find((c) => c.id === id)!.seguimiento
  const deCasa = async (x: Partial<typeof t.cotizaciones.$inferInsert>) => (await e.ctx.bd.insert(t.cotizaciones).values({
    numero: `COT-PRUEBA-${Math.round(performance.now() * 1000)}`, sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, motivo: 'Protector', estado: 'borrador', vence: '2026-12-30', ...x,
  }).returning())[0]!.id

  it('un borrador se envía con su plazo; se retira aunque le haya llegado, y cuando la abre ya no', async () => {
    const id = await deCasa({}), ruta = `/cotizaciones/${id}/enviar`
    const ve = async () => (await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${casa}/cotizaciones`, { token: cliente })).some((c) => c.id === id)
    expect(await ve()).toBe(false)
    expect((await fila(id)).entregada).toBeNull()
    expect((await pide('POST', `/cotizaciones/${id}/vista`, undefined, cliente)).estado).toBe(404)
    for (const token of [tecnico, cliente]) expect((await pide('POST', ruta, { vence: '2027-01-15' }, token)).estado).toBe(403)
    expect(await codigo('POST', ruta, { vence: '2026-12-25' })).toEqual([400, 'fecha_pasada'])
    expect(await codigo('DELETE', ruta)).toEqual([409, 'sin_enviar'])
    expect((await pide('POST', ruta, { vence: '2027-01-15' })).cuerpo).toMatchObject({ estado: 'enviada', vence: '2027-01-15', enviada: e.ctx.ahora().toISOString(), sistemaId: casa })
    expect(await codigo('POST', ruta, { vence: '2027-01-15' })).toEqual([409, 'no_se_envia'])
    // Que la vea la oficina o el técnico no cuenta.
    await e.ok('GET', `/sistemas/${casa}/cotizaciones`, { token: admin })
    await e.ok('GET', `/sistemas/${casa}/ficha`, { token: tecnico })
    expect((await pide('DELETE', ruta)).cuerpo).toMatchObject({ estado: 'borrador', vence: '2026-12-30', enviada: null })
    expect(await ve()).toBe(false)
    expect((await historial()).map(([x]) => x)).toContain(`Se retiró la cotización ${(await fila(id)).numero}`)
    expect((await historial(tecnico)).some(([x]) => /retiró/.test(x!))).toBe(false)
    const enviada = e.ctx.ahora().toISOString()
    expect((await pide('POST', ruta, { vence: '2027-01-15' })).cuerpo.seguimiento).toEqual({ entregada: null, vista: null })
    // Le llega y no la abre: todavía se retira, y queda dicho que le había llegado.
    expect(await ve()).toBe(true)
    expect(await seguimiento(id)).toEqual({ entregada: enviada, vista: null })
    expect((await pide('DELETE', ruta)).cuerpo).toMatchObject({ estado: 'borrador', seguimiento: null })
    expect(await ve()).toBe(false)
    const { numero } = await fila(id)
    const retiradas = (await e.ok<Api.PaginaHistorial>('GET', `/sistemas/${casa}/historial?tipos=cotizacion&porPagina=100`, { token: admin })).filas.filter((f) => f.titulo === `Se retiró la cotización ${numero}`)
    expect(retiradas.map((f) => f.detalle).sort()).toEqual(['Al cliente ya le había llegado. No la abrió.', null])
    await pide('POST', ruta, { vence: '2027-01-15' })
    expect(await seguimiento(id)).toEqual({ entregada: null, vista: null })
    // La abre: lo dice su app, y repetirlo no cambia la primera vez.
    const abrir = () => pide('POST', `/cotizaciones/${id}/vista`, undefined, cliente)
    expect((await abrir()).estado).toBe(200)
    const vista = e.ctx.ahora().toISOString()
    await pasadas(1, async () => expect((await abrir()).estado).toBe(200))
    expect((await seguimiento(id))!.vista).toBe(vista)
    expect(await codigo('DELETE', ruta)).toEqual([409, 'ya_vista'])
    await e.ok('POST', `/cotizaciones/${id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    expect(await codigo('DELETE', ruta)).toEqual([409, 'respondida'])
  })

  it('solo la abre el cliente de esa cotización, y lo que se sabe de ella es de la oficina', async () => {
    const mia = await deCasa({ estado: 'enviada', enviada: e.ctx.ahora(), seguida: true }), ajena = idDemo('cot:c')
    for (const token of [admin, tecnico]) expect((await pide('POST', `/cotizaciones/${mia}/vista`, undefined, token)).estado).toBe(403)
    const antes = (await fila(ajena)).vista
    expect((await pide('POST', `/cotizaciones/${ajena}/vista`, undefined, cliente)).estado).toBe(404)
    expect((await fila(ajena)).vista).toEqual(antes)
    expect((await fila(mia)).vista).toBeNull()
    for (const ruta of ['/listas/cotizaciones', '/listas/cotizaciones/todas', `/sistemas/${casa}/cotizaciones`, `/sistemas/${casa}/ficha`]) {
      expect(JSON.stringify((await pide('GET', ruta, undefined, cliente)).cuerpo), ruta).not.toContain('seguimiento')
      expect(JSON.stringify((await pide('GET', ruta)).cuerpo), ruta).toContain('"seguimiento":{')
    }
    expect(JSON.stringify((await pide('GET', `/sistemas/${casa}/ficha`, undefined, tecnico)).cuerpo)).not.toContain('seguimiento')
  })

  it('de la enviada antes de anotarlo no se dice nada, ni se retira; si la abre ahora, consta', async () => {
    const id = await deCasa({ estado: 'enviada', enviada: e.ctx.ahora() })
    expect(await seguimiento(id)).toBeNull()
    expect(await codigo('DELETE', `/cotizaciones/${id}/enviar`)).toEqual([409, 'fuera_de_plazo'])
    await pide('POST', `/cotizaciones/${id}/vista`, undefined, cliente)
    expect(await seguimiento(id)).toEqual({ entregada: null, vista: e.ctx.ahora().toISOString() })
  })

  it('consta como entregada en cualquier pantalla del cliente, y ninguna la da por vista', async () => {
    for (const ruta of ['/flota', '/listas/cotizaciones', '/listas/cotizaciones/todas', `/sistemas/${casa}/ficha`, `/sistemas/${casa}/historial`]) {
      const id = await deCasa({})
      await pide('POST', `/cotizaciones/${id}/enviar`, { vence: '2027-01-15' })
      await e.ok('GET', ruta, { token: cliente })
      const { entregada, vista } = await fila(id)
      expect([entregada !== null, vista], ruta).toEqual([true, null])
    }
  })

  it('una vencida se reenvía con otro plazo, y al retirarla vuelve a ser la vencida de antes', async () => {
    const enviada = new Date('2026-11-01T12:00:00Z'), id = await deCasa({ estado: 'enviada', enviada, vista: enviada, vence: '2026-12-01' }), ruta = `/cotizaciones/${id}/enviar`
    expect((await pide('POST', ruta, { vence: '2027-01-15' })).cuerpo).toMatchObject({ estado: 'enviada', vence: '2027-01-15' })
    expect((await pide('DELETE', ruta)).cuerpo).toMatchObject({ estado: 'vencida', vence: '2026-12-01', enviada: enviada.toISOString() })
    expect((await fila(id)).vista).toEqual(enviada)
    await pide('POST', ruta, { vence: '2027-01-15' })
    await pasadas(25, async () => expect(await codigo('DELETE', ruta)).toEqual([409, 'fuera_de_plazo']))
  })

  it('la de un hallazgo lo deja libre al retirarla, y no se envía si ya se cotizó otra vez', async () => {
    const visita = idDemo('a:preventiva')
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada' }).where(eq(t.visitas.id, visita))
    const [h] = await e.ctx.bd.insert(t.hallazgos).values({ visitaId: visita, tipo: 'mejora', severidad: 'baja', titulo: 'Protector', descripcion: 'No tiene' }).returning()
    const estado = async () => (await e.ctx.bd.select().from(t.hallazgos).where(eq(t.hallazgos.id, h!.id)))[0]!.estado
    const cotizar = () => e.ok<Api.Cotizacion>('POST', `/hallazgos/${h!.id}/cotizacion`, { token: admin, cuerpo: { moneda: 'DOP', lineas } })
    const primera = await cotizar()
    expect(await estado()).toBe('en_cotizacion')
    expect((await pide('DELETE', `/cotizaciones/${primera.id}/enviar`)).cuerpo).toMatchObject({ estado: 'borrador' })
    expect(await estado()).toBe('abierto')
    const segunda = await cotizar()
    expect(await codigo('POST', `/cotizaciones/${primera.id}/enviar`, { vence: '2027-01-15' })).toEqual([409, 'ya_cotizado'])
    await pide('DELETE', `/cotizaciones/${segunda.id}/enviar`)
    expect((await pide('POST', `/cotizaciones/${primera.id}/enviar`, { vence: '2027-01-15' })).estado).toBe(200)
    expect(await estado()).toBe('en_cotizacion')
  })

  it('también la de quien aún no tiene sistema', async () => {
    const c = await e.ok<Api.CotizacionCliente>('POST', `/clientes/${nuevo}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Sistema nuevo', lineas } })
    expect((await pide('DELETE', `/cotizaciones/${c.id}/enviar`)).cuerpo).toMatchObject({ estado: 'borrador', sistemaId: null, clienteId: nuevo })
    expect((await pide('POST', `/cotizaciones/${c.id}/enviar`, { vence: '2027-02-01' })).cuerpo).toMatchObject({ estado: 'enviada', vence: '2027-02-01', clienteId: nuevo })
  })
})

describe('las preferencias', () => {
  it('cada cuenta guarda las suyas, y el servidor no las mira', async () => {
    const paneles = { orden: ['dinero', 'mapa'], quitados: [], ancho: 12, mas: { a: null } }
    for (const token of [admin, tecnico, cliente]) {
      expect(await e.ok('GET', '/yo/preferencias', { token })).toEqual({})
      expect(await e.ok('PUT', '/yo/preferencias/inicio.paneles', { token, cuerpo: paneles })).toEqual(paneles)
    }
    await e.ok('PUT', '/yo/preferencias/inicio.paneles', { token: admin, cuerpo: { orden: [] } })
    await e.ok('PUT', '/yo/preferencias/constructor', { token: admin, cuerpo: {} })
    expect(await e.ok('GET', '/yo/preferencias', { token: admin })).toEqual({ 'inicio.paneles': { orden: [] }, constructor: {} })
    expect(await e.ok('GET', '/yo/preferencias', { token: cliente })).toEqual({ 'inicio.paneles': paneles })
  })

  it('un objeto, de hasta 8 KB en bytes, con una clave que valga y sin pasar de cincuenta', async () => {
    const pon = (clave: string, cuerpo: unknown) => e.pedir('PUT', `/yo/preferencias/${clave}`, { token: tecnico, cuerpo })
    const lleno = (n: number) => ({ a: 'x'.repeat(n - 8) })
    expect((await pon('justo', lleno(8192))).estado).toBe(200)
    expect((await pon('justo', lleno(8193))).estado).toBe(413)
    expect((await pon('justo', { a: 'ñ'.repeat(5000) })).estado).toBe(413)
    for (const cuerpo of [[1], 'x', 3, null]) expect((await pon('justo', cuerpo)).estado).toBe(400)
    for (const clave of ['1a', '__proto__', 'a%20b', 'x'.repeat(61)]) expect((await pon(clave, {})).estado, clave).toBe(400)
    for (let i = 0; i < 48; i++) expect((await pon(`p${i}`, {})).estado).toBe(200)
    expect((await pon('una-mas', {})).estado).toBe(409)
    expect((await pon('justo', {})).estado).toBe(200)
  })
})

describe('el rendimiento día a día', () => {
  const de = (token = admin, q = '') => e.ok<Api.RendimientoFlota>('GET', `/flota/rendimiento${q}`, { token })

  it('quince días hasta ayer, con el motivo de cada día sin medir', async () => {
    const r = await de()
    expect([r.dias.length, r.dias[0], r.dias.at(-1)]).toEqual([15, '2026-12-11', '2026-12-25'])
    expect(r.sistemas).toHaveLength(13)
    for (const s of r.sistemas) {
      expect([s.kwh.length, s.esperadoKwh.length, s.rinde.length, s.sinMedir.length]).toEqual([15, 15, 15, 15])
      s.rinde.forEach((x, i) => {
        expect(x === null, `${s.sistemaId} ${r.dias[i]}`).toBe(s.sinMedir[i] !== null)
        if (x !== null) expect(x).toBeCloseTo(s.kwh[i]! / s.esperadoKwh[i]!, 1)
      })
    }
    const motivos = new Set(r.sistemas.flatMap((s) => s.sinMedir))
    for (const m of ['bateria_llena', 'averia', 'sin_datos', null] as const) expect(motivos, String(m)).toContain(m)
    expect((await de(admin, '?dias=3')).dias).toEqual(['2026-12-23', '2026-12-24', '2026-12-25'])
    for (const q of ['?dias=0', '?dias=32', '?dias=x']) expect((await e.pedir('GET', `/flota/rendimiento${q}`, { token: admin })).estado).toBe(400)
  })

  it('desde qué día lee cada uno: a quien se acaba de conectar no le faltan los de antes', async () => {
    const r = await de(), filas = await e.ctx.bd.select({ s: t.diarios.sistemaId, dia: t.diarios.dia, origen: t.diarios.origen }).from(t.diarios), ultimos = await e.ctx.bd.select().from(t.ultimos)
    for (const s of r.sistemas) expect(s.desde, s.sistemaId).toBe(filas.filter((f) => f.s === s.sistemaId && f.origen === ultimos.find((u) => u.sistemaId === s.sistemaId)?.origen).map((f) => f.dia).sort()[0] ?? null)
    expect(new Set(r.sistemas.map((s) => s.desde)).size).toBeGreaterThan(1)
  })

  it('cuadra con el rendimiento de la semana que da /flota', async () => {
    const r = await de(admin, '?dias=7'), { sistemas } = await e.ok<Api.Flota>('GET', '/flota', { token: admin })
    let vistos = 0
    for (const s of sistemas) {
      if (s.rendimiento.valor === null) continue
      const suyo = r.sistemas.find((x) => x.sistemaId === s.id)!, dias = suyo.sinMedir.flatMap((m, i) => (m === null ? [i] : []))
      // Si una falla ya pasada tapó algún día, la semana lo cuenta y aquí no.
      if (suyo.sinMedir.includes('averia')) continue
      const suma = (x: (number | null)[]) => dias.reduce((a, i) => a + x[i]!, 0)
      expect(suma(suyo.kwh) / suma(suyo.esperadoKwh), s.nombre).toBeCloseTo(s.rendimiento.valor, 2)
      vistos++
    }
    expect(vistos).toBeGreaterThan(3)
  })

  it('cada cuenta ve los suyos, y cuesta lo mismo con tres que con doce', async () => {
    expect((await de(cliente)).sistemas.map((s) => s.sistemaId)).toEqual([casa])
    const suyos = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })).map((s) => s.id).sort()
    expect((await de(tecnico)).sistemas.map((s) => s.sistemaId).sort()).toEqual(suyos)
    expect(suyos.length).toBeLessThan(12)
    expect(await consultas(e, () => de(admin))).toBe(await consultas(e, () => de(tecnico)))
  })

  it('al quitar «averiado» quedan sus días: no bajan el rendimiento en ninguna pantalla', async () => {
    const sana = idDemo('flota:santiago'), marcar = (averiado: boolean) => e.ok('PUT', `/sistemas/${sana}/averia`, { token: admin, cuerpo: { averiado, motivo: 'Prueba' } })
    const enTodas = async () => {
      const { sistemas } = await e.ok<Api.Flota>('GET', '/flota', { token: admin })
      const semana = await e.ok<Api.Rendimiento>('GET', `/sistemas/${sana}/rendimiento?periodo=mes&fecha=2026-12-26`, { token: admin })
      const produccion = (await e.ok<Api.Salud>('GET', `/sistemas/${sana}/salud`, { token: admin })).componentes.find((c) => c.clave === 'produccion')!
      return [sistemas.find((s) => s.id === sana)!.rendimiento.valor, semana.frenteALoEsperado.valor, produccion.puntaje]
    }
    // Una semana sin nubes de más, para que lo único que cambie sean los dos días parado.
    const dias = await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, sana))
    for (const d of dias) if (d.dia < '2026-12-26') await e.ctx.bd.update(t.diarios).set({ pv: 75, cobertura: 1 }).where(and(eq(t.diarios.sistemaId, sana), eq(t.diarios.dia, d.dia)))
    const antes = await enTodas()
    expect(antes.every((x) => x !== null)).toBe(true)
    for (const dia of ['2026-12-23', '2026-12-24']) await e.ctx.bd.update(t.diarios).set({ pv: 0 }).where(and(eq(t.diarios.sistemaId, sana), eq(t.diarios.dia, dia)))
    const bajo = await enTodas()
    for (const i of [0, 1]) expect(bajo[i]!).toBeLessThan(antes[i]! - 0.02)
    // Se marca el 23 por la mañana, se corrige el motivo y se quita el 24 por la noche.
    const hoy = e.reloj.t
    try {
      e.reloj.t = Date.parse('2026-12-23T10:00:00Z'); await marcar(true)
      e.reloj.t = Date.parse('2026-12-24T12:00:00Z'); await marcar(true)
      e.reloj.t = Date.parse('2026-12-25T00:00:00Z'); await marcar(false); await marcar(false)
    } finally { e.reloj.t = hoy }
    expect((await e.ctx.bd.select().from(t.averias).where(eq(t.averias.sistemaId, sana))).map((a) => [a.motivo, a.desde.toISOString(), a.hasta.toISOString()])).toEqual([['Prueba', '2026-12-23T10:00:00.000Z', '2026-12-25T00:00:00.000Z']])
    const ahora = await enTodas()
    ahora.forEach((x, i) => expect(x!, String(i)).toBeCloseTo(antes[i]!, 2))
    expect((await de(admin, '?dias=4')).sistemas.find((s) => s.sistemaId === sana)!.sinMedir).toEqual([null, 'averia', 'averia', null])
  })

  it('averiado desde un día, los de antes sí se miden; sin paneles anotados no hay esperado', async () => {
    await e.ctx.bd.update(t.sistemas).set({ averia: { motivo: 'Prueba', desde: '2026-12-24T12:00:00Z' } }).where(eq(t.sistemas.id, casa))
    const suyo = async () => (await de(admin, '?dias=4')).sistemas.find((s) => s.sistemaId === casa)!
    expect((await suyo()).sinMedir.map((m) => m === 'averia')).toEqual([false, false, true, true])
    await e.ctx.bd.update(t.sistemas).set({ averia: null }).where(eq(t.sistemas.id, casa))
    await e.ctx.bd.delete(t.strings).where(eq(t.strings.sistemaId, casa))
    await e.ctx.bd.update(t.equipos).set({ retirado: new Date('2026-12-01T12:00:00Z') }).where(eq(t.equipos.sistemaId, casa))
    const sin = await suyo()
    expect(sin.esperadoKwh).toEqual([null, null, null, null])
    expect(sin.sinMedir).toEqual(sin.kwh.map((x) => (x === null ? 'sin_datos' : 'sin_potencia')))
  })
})
