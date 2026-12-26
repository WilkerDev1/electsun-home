/** Lo que quedaba de la oficina: deshacer un cobro, una solicitud y un envío; enviar cotizaciones; preferencias y el rendimiento día a día. */
import { eq } from 'drizzle-orm'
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
  const deCasa = async (x: Partial<typeof t.cotizaciones.$inferInsert>) => (await e.ctx.bd.insert(t.cotizaciones).values({
    numero: `COT-PRUEBA-${Math.round(performance.now() * 1000)}`, sistemaId: casa, moneda: 'DOP', lineas, subtotal: 100, impuesto: 0, total: 100, motivo: 'Protector', estado: 'borrador', vence: '2026-12-30', ...x,
  }).returning())[0]!.id

  it('un borrador se envía con su plazo; el cliente no lo ve hasta entonces, y después ya no se retira', async () => {
    const id = await deCasa({}), ruta = `/cotizaciones/${id}/enviar`
    const ve = async () => (await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${casa}/cotizaciones`, { token: cliente })).some((c) => c.id === id)
    expect(await ve()).toBe(false)
    expect((await fila(id)).vista).toBeNull()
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
    await pide('POST', ruta, { vence: '2027-01-15' })
    expect(await ve()).toBe(true)
    expect(await codigo('DELETE', ruta)).toEqual([409, 'ya_vista'])
    await e.ok('POST', `/cotizaciones/${id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    expect(await codigo('DELETE', ruta)).toEqual([409, 'respondida'])
  })

  it('cuenta como vista en cualquier pantalla del cliente', async () => {
    for (const ruta of ['/flota', '/listas/cotizaciones', '/listas/cotizaciones/todas', `/sistemas/${casa}/ficha`, `/sistemas/${casa}/historial`]) {
      const id = await deCasa({})
      await pide('POST', `/cotizaciones/${id}/enviar`, { vence: '2027-01-15' })
      await e.ok('GET', ruta, { token: cliente })
      expect((await fila(id)).vista, ruta).not.toBeNull()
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
    expect(r.sistemas).toHaveLength(12)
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
