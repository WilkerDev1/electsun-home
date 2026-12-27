/** Lo que le faltaba a la oficina para cotizar: borradores, lo que el cliente contestó por fuera de la app y no repetir envíos. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), dueno = idDemo('cliente:casa-hibrida'), nuevo = idDemo('cliente:nuevo')
const lineas = [{ concepto: 'Protector', cantidad: 2, precio: 100 }]
let e: Entorno, admin: string, tecnico: string, cliente: string, visita: string
const pide = (metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, cuerpo?: object, token = admin) => e.pedir<any>(metodo, ruta, { token, ...(cuerpo && { cuerpo }) })
const codigo = async (...a: Parameters<typeof pide>) => { const r = await pide(...a); return [r.estado, r.cuerpo?.codigo] }
const cotizar = (cuerpo: object = {}, a = dueno) => e.ok<Api.CotizacionCliente>('POST', `/clientes/${a}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Protector en el tablero', sistemaId: a === dueno ? casa : null, lineas, ...cuerpo } })
const cobros = (id: string) => e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, id))
const fila = async (id: string) => (await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.id, id)))[0]!
const hallazgo = async (x: Partial<typeof t.hallazgos.$inferInsert> = {}) => (await e.ctx.bd.insert(t.hallazgos)
  .values({ visitaId: visita, tipo: 'averia', severidad: 'media', titulo: 'Conector flojo', descripcion: '', estado: 'abierto', ...x }).returning())[0]!.id
const estadoDe = async (id: string) => (await e.ctx.bd.select().from(t.hallazgos).where(eq(t.hallazgos.id, id)))[0]!.estado

beforeAll(async () => {
  e = await crearEntorno({ flota: { historia: 20, detalle: 3 } })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  visita = idDemo('a:preventiva')
  await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', cerrada: e.ctx.ahora() }).where(eq(t.visitas.id, visita))
}, 240_000)
afterAll(() => e.cerrar())

describe('un borrador', () => {
  it('se guarda sin enviar y al cliente no le llega por ninguna parte', async () => {
    const c = await cotizar({ borrador: true, nota: 'Sale a RD$100 menos si se paga junto' })
    expect(c).toMatchObject({ estado: 'borrador', enviada: null, seguimiento: null, nota: 'Sale a RD$100 menos si se paga junto', subtotal: 200, total: 236 })
    for (const ruta of ['/flota', '/listas/cotizaciones', '/listas/cotizaciones/todas?porPagina=100', `/sistemas/${casa}/cotizaciones`, `/sistemas/${casa}/ficha`, `/sistemas/${casa}/historial?porPagina=100`]) {
      const r = await pide('GET', ruta, undefined, cliente)
      expect(r.estado, ruta).toBe(200)
      expect(JSON.stringify(r.cuerpo), ruta).not.toContain(c.id)
    }
    for (const [ruta, cuerpo] of [['respuesta', { acepta: true }], ['dicho', { acepta: true }], ['vista', undefined]] as const) {
      expect((await pide('POST', `/cotizaciones/${c.id}/${ruta}`, cuerpo, cliente)).estado, ruta).toBe(404)
    }
    expect(await codigo('POST', `/cotizaciones/${c.id}/dicho`, { acepta: true })).toEqual([409, 'no_pendiente'])
    expect(await codigo('DELETE', `/cotizaciones/${c.id}/enviar`)).toEqual([409, 'sin_enviar'])
    expect(await cobros(c.id)).toEqual([])
    expect((await e.ctx.bd.select().from(t.registro).where(eq(t.registro.de, c.id)))).toEqual([])
  })

  it('se corrige: solo cambia lo que se manda, y la nota se quita vaciándola', async () => {
    const c = await cotizar({ borrador: true, nota: 'Una', duracionMin: 60 }), ruta = `/cotizaciones/${c.id}`
    const cambia = (cuerpo: object) => e.ok<Api.CotizacionCliente>('PUT', ruta, { token: admin, cuerpo })
    expect(await cambia({ moneda: 'USD' })).toMatchObject({ moneda: 'USD', lineas, total: 236, nota: 'Una', duracionMin: 60, estado: 'borrador' })
    const d = await cambia({ lineas: [{ concepto: 'Otro', cantidad: 1, precio: 50 }], motivo: 'Otro protector', vence: '2027-02-01', nota: '', duracionMin: null })
    expect(d).toMatchObject({ motivo: 'Otro protector', moneda: 'USD', subtotal: 50, impuesto: 9, total: 59, vence: '2027-02-01', duracionMin: null, numero: c.numero })
    expect(d.nota).toBeUndefined()
    expect(await codigo('PUT', ruta, {})).toEqual([400, 'datos_invalidos'])
    expect(await codigo('PUT', ruta, { lineas: [] })).toEqual([400, 'datos_invalidos'])
    expect(await codigo('PUT', ruta, { vence: '2026-12-25' })).toEqual([400, 'fecha_pasada'])
    for (const token of [tecnico, cliente]) {
      expect((await pide('PUT', ruta, { moneda: 'DOP' }, token)).estado).toBe(403)
      expect((await pide('DELETE', ruta, undefined, token)).estado).toBe(403)
    }
  })

  it('enviada ya no se corrige ni se borra; el borrador sí, también el de quien no tiene sistema', async () => {
    const enviada = await cotizar()
    expect(await codigo('PUT', `/cotizaciones/${enviada.id}`, { moneda: 'USD' })).toEqual([409, 'no_es_borrador'])
    expect(await codigo('DELETE', `/cotizaciones/${enviada.id}`)).toEqual([409, 'no_es_borrador'])
    const suelta = await cotizar({ borrador: true }, nuevo)
    expect(await e.ok('PUT', `/cotizaciones/${suelta.id}`, { token: admin, cuerpo: { motivo: 'Sistema entero' } })).toMatchObject({ sistemaId: null, clienteId: nuevo })
    expect((await pide('DELETE', `/cotizaciones/${suelta.id}`)).estado).toBe(200)
    expect((await pide('DELETE', `/cotizaciones/${suelta.id}`)).estado).toBe(404)
  })

  it('pesos y dólares van cada uno por su lado', async () => {
    await cotizar({ borrador: true, moneda: 'USD' }, nuevo)
    await cotizar({ borrador: true }, nuevo)
    const { sumas, filas } = await e.ok<Api.PaginaCotizacionesTodas>('GET', `/listas/cotizaciones/todas?cliente=${nuevo}&estado=borrador`, { token: admin })
    expect(sumas).toEqual([{ moneda: 'DOP', total: 236, n: 1 }, { moneda: 'USD', total: 236, n: 1 }])
    expect(filas).toHaveLength(2)
  })

  it('de un hallazgo: no lo da por cotizado hasta enviarlo, y sigue por atender', async () => {
    const h = await hallazgo()
    const porAtender = async () => JSON.stringify(await e.ok('GET', '/agenda', { token: admin })).includes(`hallazgo:${h}`)
    expect(await porAtender()).toBe(true)
    const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas, borrador: true } })
    expect(c).toMatchObject({ estado: 'borrador', hallazgoId: h, motivo: 'Conector flojo' })
    expect(await estadoDe(h)).toBe('abierto')
    expect(await porAtender()).toBe(true)
    expect(await e.ok('POST', `/cotizaciones/${c.id}/enviar`, { token: admin, cuerpo: { vence: '2027-01-15' } })).toMatchObject({ estado: 'enviada' })
    expect(await estadoDe(h)).toBe('en_cotizacion')
    expect(await porAtender()).toBe(false)
  })

  it('quién paga se decide al enviarlo, no el día que se guardó', async () => {
    const h = await hallazgo()
    const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas, borrador: true } })
    await e.ctx.bd.update(t.cotizaciones).set({ cubierto: 'contrato', impuesto: 0, total: 0 }).where(eq(t.cotizaciones.id, c.id))
    await e.ctx.bd.update(t.hallazgos).set({ tipo: 'danio_fisico' }).where(eq(t.hallazgos.id, h))
    expect(await e.ok('POST', `/cotizaciones/${c.id}/enviar`, { token: admin, cuerpo: { vence: '2027-01-15' } })).toMatchObject({ cubierto: null, total: 236 })
  })
})

describe('lo que contestó, anotado por la oficina', () => {
  it('en la de un sistema deja su cobro una sola vez, y consta quién, cuándo y por dónde', async () => {
    const c = await cotizar(), ruta = `/cotizaciones/${c.id}/dicho`
    expect(await codigo('POST', ruta, { acepta: true }, cliente)).toEqual([409, 'con_sistema'])
    expect((await pide('POST', ruta, { acepta: true }, tecnico)).estado).toBe(403)
    const quien = (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'administrador')))[0]!.nombre
    const anotada = { quien, cuando: e.ctx.ahora().toISOString(), via: 'whatsapp' }
    expect((await pide('POST', ruta, { acepta: true, via: 'whatsapp' })).cuerpo).toMatchObject({ estado: 'aceptada', sistemaId: casa, clienteId: dueno, anotada })
    expect(await codigo('POST', ruta, { acepta: true })).toEqual([409, 'no_pendiente'])
    expect(await codigo('POST', `/cotizaciones/${c.id}/respuesta`, { acepta: true }, cliente)).toEqual([409, 'no_pendiente'])
    expect(await cobros(c.id)).toMatchObject([{ sistemaId: casa, estado: 'pendiente', total: 236 }])
    const de = async (ruta: string, token = admin) => (await e.ok<any>('GET', ruta, { token }))
    expect((await de(`/sistemas/${casa}/cotizaciones`)).find((x: Api.Cotizacion) => x.id === c.id).anotada).toEqual(anotada)
    expect((await de('/listas/cotizaciones?porPagina=200')).filas.find((x: Api.FilaCotizacion) => x.id === c.id).anotada).toEqual(anotada)
    for (const r of [`/sistemas/${casa}/cotizaciones`, '/listas/cotizaciones?porPagina=200']) expect(JSON.stringify(await de(r, cliente)), r).not.toContain('anotada')
  })

  it('la que contesta el cliente en su app no lleva nada de eso', async () => {
    const c = await cotizar()
    const r = await e.ok<Api.Cotizacion>('POST', `/cotizaciones/${c.id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    expect(r).not.toHaveProperty('anotada')
    expect((await fila(c.id)).anotada).toBeNull()
    expect(await cobros(c.id)).toHaveLength(1)
  })

  it('un no devuelve el hallazgo a por cotizar, sin cobro; lo ya resuelto se queda resuelto', async () => {
    for (const despues of ['abierto', 'resuelto'] as const) {
      const h = await hallazgo()
      const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas } })
      if (despues === 'resuelto') await e.ctx.bd.update(t.hallazgos).set({ estado: 'resuelto' }).where(eq(t.hallazgos.id, h))
      expect((await pide('POST', `/cotizaciones/${c.id}/dicho`, { acepta: false })).cuerpo).toMatchObject({ estado: 'rechazada', anotada: { via: null } })
      expect(await estadoDe(h)).toBe(despues)
      expect(await cobros(c.id)).toEqual([])
    }
  })

  it('una vencida no se contesta: primero se reenvía', async () => {
    const c = await cotizar()
    await e.ctx.bd.update(t.cotizaciones).set({ vence: '2026-12-25' }).where(eq(t.cotizaciones.id, c.id))
    expect(await codigo('POST', `/cotizaciones/${c.id}/dicho`, { acepta: true })).toEqual([409, 'no_pendiente'])
  })
})

describe('repetir el envío', () => {
  const cuantas = async () => (await e.ctx.bd.select().from(t.cotizaciones)).length

  it('con el mismo clienteId devuelve la guardada, aunque su fecha ya haya pasado', async () => {
    const clienteId = randomUUID(), antes = await cuantas()
    const [a, b] = await Promise.all([cotizar({ clienteId, vence: '2026-12-27' }), cotizar({ clienteId, vence: '2026-12-27' })])
    expect(b.id).toBe(a.id)
    e.reloj.t += 3 * 86_400_000
    try { expect((await cotizar({ clienteId, vence: '2026-12-27' })).id).toBe(a.id) } finally { e.reloj.t -= 3 * 86_400_000 }
    expect(await cuantas()).toBe(antes + 1)
    expect(await e.ctx.bd.select().from(t.registro).where(eq(t.registro.de, a.id))).toHaveLength(1)
    expect(await codigo('POST', `/clientes/${nuevo}/cotizaciones`, { motivo: 'Otra cosa', lineas, clienteId })).toEqual([409, 'id_usado'])
  })

  it('la de un hallazgo tampoco se duplica, aunque ya lo dejara cotizado', async () => {
    const h = await hallazgo(), clienteId = randomUUID(), cuerpo = { lineas, clienteId }, antes = await cuantas()
    const a = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo })
    expect((await pide('POST', `/hallazgos/${h}/cotizacion`, cuerpo)).cuerpo).toMatchObject({ id: a.id, numero: a.numero })
    expect(await cuantas()).toBe(antes + 1)
    expect(await codigo('POST', `/hallazgos/${await hallazgo()}/cotizacion`, cuerpo)).toEqual([409, 'id_usado'])
  })

  it('la de quien no tenía sistema se reconoce también después de pasarla a uno', async () => {
    const clienteId = randomUUID(), con = { clienteId, sistemaId: null }
    const a = await cotizar(con)
    await e.ok('PUT', `/cotizaciones/${a.id}/sistema`, { token: admin, cuerpo: { sistemaId: casa } })
    expect((await cotizar(con)).id).toBe(a.id)
  })
})

describe('deshacer lo que anotó la oficina', () => {
  const dicho = (id: string, acepta = true) => e.ok<Api.CotizacionCliente>('POST', `/cotizaciones/${id}/dicho`, { token: admin, cuerpo: { acepta } })
  const deshacer = (id: string, token = admin) => codigo('DELETE', `/cotizaciones/${id}/dicho`, undefined, token)
  const contestada = async (acepta = true) => { const c = await cotizar(); await dicho(c.id, acepta); return c.id }
  const visitaPor = async (id: string) => {
    const v = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2026-12-29T13:00:00Z', motivo: 'Lo aceptado' } })).id
    await e.ctx.bd.update(t.visitas).set({ motivos: [`cotizacion:${id}`] }).where(eq(t.visitas.id, v))
    return v
  }

  it('vuelve a esperar, y su cobro queda anulado, no borrado', async () => {
    const id = await contestada()
    for (const token of [tecnico, cliente]) expect((await pide('DELETE', `/cotizaciones/${id}/dicho`, undefined, token)).estado).toBe(403)
    const r = (await pide('DELETE', `/cotizaciones/${id}/dicho`)).cuerpo
    expect(r).toMatchObject({ estado: 'enviada', sistemaId: casa })
    expect(r).not.toHaveProperty('anotada')
    expect(await cobros(id)).toMatchObject([{ estado: 'pendiente', anulada: { motivo: 'Se deshizo la respuesta a la cotización' } }])
    expect(await deshacer(id)).toEqual([409, 'sin_respuesta'])
    expect(JSON.stringify((await pide('GET', `/sistemas/${casa}/historial?porPagina=100`)).cuerpo)).toContain('Se deshizo la respuesta a la cotización')
    // Se puede volver a contestar, también él, y nace un cobro nuevo.
    await e.ok('POST', `/cotizaciones/${id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    expect((await cobros(id)).filter((f) => !f.anulada)).toHaveLength(1)
    expect(await deshacer(id)).toEqual([409, 'la_contesto_el_cliente'])
  })

  it('no, si el cobro ya está pagado o pasaron las 24 horas', async () => {
    const id = await contestada(), [f] = await cobros(id)
    await e.ok('POST', `/facturas/${f!.id}/pago`, { token: admin, cuerpo: { fecha: '2026-12-26', forma: 'efectivo' } })
    expect(await deshacer(id)).toEqual([409, 'ya_cobrado'])
    expect((await fila(id)).estado).toBe('aceptada')
    const otra = await contestada()
    e.reloj.t += 25 * 3_600_000
    try {
      admin = await e.entrar('administrador')
      expect(await deshacer(otra)).toEqual([409, 'fuera_de_plazo'])
      expect((await cobros(otra))[0]!.anulada).toBeNull()
    } finally { e.reloj.t -= 25 * 3_600_000; admin = await e.entrar('administrador') }
  })

  it('no, si ya hay una visita por ella: puesta, se cancela antes; hecha, ya no', async () => {
    const id = await contestada(), v = await visitaPor(id)
    expect(await deshacer(id)).toEqual([409, 'con_visita'])
    await e.ok('POST', `/visitas/${v}/cancelar`, { token: admin, cuerpo: { motivo: 'No era' } })
    expect(await deshacer(id)).toEqual([200, undefined])
    const hecha = await contestada()
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', cerrada: e.ctx.ahora() }).where(eq(t.visitas.id, await visitaPor(hecha)))
    expect(await deshacer(hecha)).toEqual([409, 'ya_hecha'])
  })

  it('un «no» deshecho vuelve a dejar el hallazgo cotizado, salvo que ya se cotizara otra vez', async () => {
    const h = await hallazgo()
    const de = () => e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas } })
    const a = await de()
    await dicho(a.id, false)
    expect(await estadoDe(h)).toBe('abierto')
    expect(await deshacer(a.id)).toEqual([200, undefined])
    expect(await estadoDe(h)).toBe('en_cotizacion')
    await dicho(a.id, false)
    await de()
    expect(await deshacer(a.id)).toEqual([409, 'ya_cotizado'])
  })
})

describe('los números', () => {
  it('lo que salió no se borra aunque se retire, y un número borrado no vuelve', async () => {
    const enviada = await cotizar()
    await e.ok('DELETE', `/cotizaciones/${enviada.id}/enviar`, { token: admin })
    expect((await fila(enviada.id)).estado).toBe('borrador')
    expect(await codigo('DELETE', `/cotizaciones/${enviada.id}`)).toEqual([409, 'ya_salio'])

    const borrador = await cotizar({ borrador: true })
    expect((await pide('DELETE', `/cotizaciones/${borrador.id}`)).estado).toBe(200)
    const siguiente = await cotizar({ borrador: true })
    expect(Number(siguiente.numero.slice(-4))).toBe(Number(borrador.numero.slice(-4)) + 1)
  })
})
