/** Lo que la oficina sabe de una cotización sin probar a romperla, el plazo al cotizar un hallazgo, y quién es cada dirección de un cable. */
import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { consultas, crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const HORA = 3_600_000, MIN = 60_000, casa = idDemo('casa-hibrida')
const INV = 'eq-inv-huawei-sun2000-20ktl-m3'
const lineas = [{ concepto: 'Protector', cantidad: 1, precio: 100 }]
let e: Entorno, admin: string, tecnico: string, cliente: string, panel: string, n = 0
const pide = (metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, cuerpo?: object, token = admin) => e.pedir<any>(metodo, ruta, { token, ...(cuerpo && { cuerpo }) })

beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())
beforeEach(() => { e.reloj.t += MIN })

const averia = async () => {
  const visita = idDemo('a:preventiva')
  await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada' }).where(eq(t.visitas.id, visita))
  return (await e.ctx.bd.insert(t.hallazgos).values({ visitaId: visita, tipo: 'mejora', severidad: 'baja', titulo: `Protector ${++n}`, descripcion: 'No tiene' }).returning())[0]!.id
}
const cotizar = (h: string, mas: object = {}) => e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas, ...mas } })
const anotar = (id: string, acepta = true) => e.ok<Api.CotizacionCliente>('POST', `/cotizaciones/${id}/dicho`, { token: admin, cuerpo: { acepta } })
/** La misma cotización en cada sitio donde la oficina la ve. */
async function enTodas(id: string) {
  const [suyas, lista, todas] = await Promise.all([
    e.ok<Api.Cotizacion[]>('GET', `/sistemas/${casa}/cotizaciones`, { token: admin }),
    e.ok<Api.PaginaCotizaciones>('GET', '/listas/cotizaciones?porPagina=100', { token: admin }),
    e.ok<Api.PaginaCotizacionesTodas>('GET', '/listas/cotizaciones/todas?porPagina=100', { token: admin }),
  ])
  return [suyas, lista.filas, todas.filas].map((L) => L.find((x) => x.id === id)!)
}
const enFicha = async (id: string, token = admin) => (await e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token })).cotizaciones.find((x) => x.id === id)!
/** Lo que se dice es lo que contesta el 409. */
async function impide(id: string, codigo: string) {
  expect([...(await enTodas(id)), await enFicha(id)].map((x) => x.noSeDeshace)).toEqual([codigo, codigo, codigo, codigo])
  const r = await pide('DELETE', `/cotizaciones/${id}/dicho`)
  expect([r.estado, r.cuerpo.codigo]).toEqual([409, codigo])
}
/** Ni el cliente ni el técnico reciben lo nuevo. */
async function soloOficina() {
  for (const ruta of ['/listas/cotizaciones', '/listas/cotizaciones/todas', `/sistemas/${casa}/cotizaciones`, `/sistemas/${casa}/ficha`]) {
    const r = await pide('GET', ruta, undefined, cliente)
    expect(r.estado, ruta).toBe(200)
    expect(JSON.stringify(r.cuerpo), ruta).not.toMatch(/"salio"|"noSeDeshace"/)
  }
  expect(JSON.stringify((await pide('GET', `/sistemas/${casa}/ficha`, undefined, tecnico)).cuerpo)).not.toMatch(/"salio"|"noSeDeshace"/)
}

describe('el borrador que ya salió', () => {
  it('se dice antes de intentar borrarlo, y es lo mismo que contesta el 409', async () => {
    const c = await cotizar(await averia(), { borrador: true })
    expect(c.salio).toBe(false)
    expect((await enTodas(c.id)).map((x) => x.salio)).toEqual([false, false, false])
    const enviada = await e.ok<Api.CotizacionCliente>('POST', `/cotizaciones/${c.id}/enviar`, { token: admin, cuerpo: { vence: '2027-01-15' } })
    expect('salio' in enviada).toBe(false)
    expect((await enTodas(c.id)).some((x) => 'salio' in x)).toBe(false)
    expect((await e.ok<Api.CotizacionCliente>('DELETE', `/cotizaciones/${c.id}/enviar`, { token: admin })).salio).toBe(true)
    expect((await enTodas(c.id)).map((x) => x.salio)).toEqual([true, true, true])
    await soloOficina()
    expect((await pide('DELETE', `/cotizaciones/${c.id}`)).cuerpo.codigo).toBe('ya_salio')

    const otro = await cotizar(await averia(), { borrador: true })
    expect((await pide('DELETE', `/cotizaciones/${otro.id}`)).estado).toBe(200)
  })
})

describe('la respuesta anotada', () => {
  it('se deshace mientras no diga otra cosa; con el cobro pagado o pasado el plazo, dice por qué no', async () => {
    const c = await cotizar(await averia())
    expect('noSeDeshace' in c).toBe(false)
    const r = await anotar(c.id)
    expect([r.anotada !== undefined, r.noSeDeshace]).toEqual([true, null])
    expect([...(await enTodas(c.id)), await enFicha(c.id)].map((x) => x.noSeDeshace)).toEqual([null, null, null, null])
    await soloOficina()

    const [f] = await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, c.id))
    await e.ok('POST', `/facturas/${f!.id}/pago`, { token: admin, cuerpo: { fecha: '2026-12-26', forma: 'efectivo' } })
    await impide(c.id, 'ya_cobrado')
    await e.ok('DELETE', `/facturas/${f!.id}/pago`, { token: admin })

    e.reloj.t += 25 * HORA
    await impide(c.id, 'fuera_de_plazo')
    e.reloj.t -= 25 * HORA
    expect((await e.ok<Api.CotizacionCliente>('DELETE', `/cotizaciones/${c.id}/dicho`, { token: admin })).noSeDeshace).toBeUndefined()
    expect('noSeDeshace' in (await enTodas(c.id))[0]!).toBe(false)
  })

  it('con una visita por ella, puesta o hecha, o con otra cotización por lo mismo', async () => {
    const h = await averia(), c = await cotizar(h)
    await anotar(c.id)
    const [v] = await e.ctx.bd.insert(t.visitas).values({ sistemaId: casa, tipo: 'correctiva', estado: 'programada', plantilla: (await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, idDemo('a:preventiva'))))[0]!.plantilla, motivos: [`cotizacion:${c.id}`] }).returning()
    await impide(c.id, 'con_visita')
    await e.ctx.bd.update(t.visitas).set({ estado: 'en_curso' }).where(eq(t.visitas.id, v!.id))
    await impide(c.id, 'ya_hecha')
    await e.ctx.bd.update(t.visitas).set({ estado: 'cancelada' }).where(eq(t.visitas.id, v!.id))
    expect((await enTodas(c.id))[0]!.noSeDeshace).toBeNull()

    const no = await cotizar(await averia())
    await anotar(no.id, false)
    await cotizar(no.hallazgoId!)
    await impide(no.id, 'ya_cotizado')
  })

  it('la que contestó el cliente no dice nada: no hay respuesta anotada que deshacer', async () => {
    const c = await cotizar(await averia())
    await e.ok('POST', `/cotizaciones/${c.id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    expect((await enTodas(c.id)).some((x) => 'noSeDeshace' in x || 'anotada' in x)).toBe(false)
  })

  it('las mismas consultas para una que para treinta', async () => {
    const mirar = () => consultas(e, () => e.ok('GET', '/listas/cotizaciones/todas?porPagina=100', { token: admin }))
    const poner = async (cuantas: number) => {
      for (let i = 0; i < cuantas; i++) {
        const comun = { sistemaId: casa, moneda: 'DOP' as const, lineas, subtotal: 100, impuesto: 0, total: 100, motivo: 'Protector', vence: '2027-01-30' }
        await e.ctx.bd.insert(t.cotizaciones).values([
          { ...comun, numero: `COT-P-${++n}`, estado: 'borrador' },
          { ...comun, numero: `COT-P-${++n}`, estado: 'rechazada', anotada: { quien: 'Prueba', cuando: e.ctx.ahora().toISOString(), via: null } },
        ])
      }
    }
    await poner(1)
    const una = await mirar()
    await poner(30)
    expect(await mirar()).toBe(una)
  })
})

describe('el plazo al cotizar un hallazgo', () => {
  it('el que se diga, o treinta días; uno pasado no, y repetir el envío no se queja', async () => {
    expect((await cotizar(await averia())).vence).toBe('2027-01-25')
    const h = await averia(), clienteId = randomUUID()
    expect((await pide('POST', `/hallazgos/${h}/cotizacion`, { lineas, vence: '2026-12-25' })).cuerpo.codigo).toBe('fecha_pasada')
    const c = await cotizar(h, { vence: '2026-12-31', clienteId })
    expect(c.vence).toBe('2026-12-31')
    e.reloj.t += 7 * 24 * HORA
    try { expect((await cotizar(h, { vence: '2026-12-31', clienteId })).id).toBe(c.id) } finally { e.reloj.t -= 7 * 24 * HORA }
  })
})

describe('un cable con varios inversores, ya vinculado', () => {
  const nave = async () => {
    const I = [randomUUID(), randomUUID()]
    const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
      cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Nave ${n}`, tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
      equipos: [...I.map((id) => ({ id, catalogoId: INV, cantidad: 1 })), { catalogoId: panel, cantidad: 60 }],
    } })
    return { id: r.sistema.id, a: I[0]!, b: I[1]! }
  }
  const asignados = async (linkId: string) => (await e.ctx.bd.select().from(t.linkInversores).where(eq(t.linkInversores.linkId, linkId)).orderBy(asc(t.linkInversores.canal))).map((x) => [x.canal, x.inversorId])
  const conCable = async (nombre: string) => {
    const s = await nave(), l = await linkDePrueba(e, nombre)
    await l.publicar('estado', { enLinea: true, inversores: [1, 2] })
    await l.vincular(s.id)
    return { s, l }
  }

  it('se dice quién es cada dirección sin volver a vincular', async () => {
    const { s, l } = await conCable('EL-A320-0001'), ruta = `/sistemas/${s.id}/vinculo/canales`
    expect(await asignados(l.linkId)).toEqual([])
    const antes = (await e.ctx.bd.select().from(t.links).where(eq(t.links.linkId, l.linkId)))[0]!.vinculado
    const r = await pide('PUT', ruta, { canales: [{ idModbus: 1, inversorId: s.a }, { idModbus: 2, inversorId: s.b }] })
    expect(r.estado).toBe(200)
    expect(r.cuerpo.links.map((x: any) => [x.idModbus, x.inversorId])).toEqual([[1, s.a], [2, s.b]])
    expect((await e.ctx.bd.select().from(t.links).where(eq(t.links.linkId, l.linkId)))[0]!.vinculado).toEqual(antes)

    // El que no cambia conserva lo que se le había visto; los que se cruzan, no.
    const visto = { perfil: null, marca: null, modelo: null, serie: 'VISTA-1' }
    await e.ctx.bd.update(t.linkInversores).set({ visto }).where(eq(t.linkInversores.inversorId, s.a))
    await e.ok('PUT', ruta, { token: admin, cuerpo: { canales: [{ idModbus: 1, inversorId: s.a }, { idModbus: 2, inversorId: s.b }] } })
    expect((await e.ctx.bd.select().from(t.linkInversores).where(eq(t.linkInversores.inversorId, s.a)))[0]!.visto).toEqual(visto)
    await e.ok('PUT', ruta, { token: admin, cuerpo: { canales: [{ idModbus: 1, inversorId: s.b }, { idModbus: 2, inversorId: s.a }] } })
    expect(await asignados(l.linkId)).toEqual([[1, s.b], [2, s.a]])
    // Sustituye: la que no se nombra queda sin dueño.
    await e.ok('PUT', ruta, { token: admin, cuerpo: { canales: [{ idModbus: 2, inversorId: s.b }] } })
    expect(await asignados(l.linkId)).toEqual([[2, s.b]])

    for (const [canales, codigo] of [
      [[{ idModbus: 1, inversorId: s.a }, { idModbus: 2, inversorId: s.a }], 'repetido'],
      [[{ idModbus: 7, inversorId: s.a }], 'direccion_desconocida'],
      [[{ idModbus: 1, inversorId: randomUUID() }], 'inversor_desconocido'],
    ] as const) expect(await pide('PUT', ruta, { canales })).toMatchObject({ estado: 400, cuerpo: { codigo } })
    expect(await asignados(l.linkId)).toEqual([[2, s.b]])
    await l.cerrar()
  })

  it('el cliente no, y el técnico solo donde puede vincular', async () => {
    const { s, l } = await conCable('EL-A320-0002'), ruta = `/sistemas/${s.id}/vinculo/canales`, cuerpo = { canales: [{ idModbus: 1, inversorId: s.a }] }
    expect((await pide('PUT', ruta, cuerpo, cliente)).estado).toBe(403)
    expect((await pide('PUT', ruta, cuerpo, tecnico)).estado).toBe(404)
    const [suyo] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'tecnico'))
    await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: s.id, tecnicoId: suyo!.id })
    expect((await pide('PUT', ruta, cuerpo, tecnico)).estado).toBe(200)
    expect(await asignados(l.linkId)).toEqual([[1, s.a]])
    const sin = await nave()
    expect(await pide('PUT', `/sistemas/${sin.id}/vinculo/canales`, { canales: [{ idModbus: 1, inversorId: sin.a }] })).toMatchObject({ estado: 409, cuerpo: { codigo: 'sin_link' } })
    await l.cerrar()
  })

  it('cada escaneo dice a qué dirección se preguntó, aunque no se sepa de quién es', async () => {
    const { s, l } = await conCable('EL-A320-0003')
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    l.cliente.on('message', (_t, carga) => { const o = JSON.parse(carga.toString()) as { id: string; orden: string; idModbus?: number }; if (o.orden === 'escaneo_profundo') void l.publicar('respuesta', { idModbus: o.idModbus, id: o.id, ok: true, valores: {}, fallidas: [] }) })
    const escanear = (cual: number) => { e.reloj.t += MIN; return e.ok<Api.Escaneo>('POST', `/sistemas/${s.id}/escaneos?idModbus=${cual}`, { token: admin }) }
    expect([await escanear(1), await escanear(2)].map((x) => [x.inversorId, x.idModbus])).toEqual([[null, 1], [null, 2]])
    expect((await e.ok<Api.Escaneo[]>('GET', `/sistemas/${s.id}/escaneos`, { token: admin })).map((x) => x.idModbus)).toEqual([2, 1])
    await l.cerrar()
  })
})
