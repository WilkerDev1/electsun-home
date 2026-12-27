/** Un solo Link que lee varios inversores en el mismo cable: cada dirección es de uno, y lo de cada uno no se mezcla. */
import { asc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const INV = 'eq-inv-huawei-sun2000-20ktl-m3', MIN = 60_000
let e: Entorno, admin: string, panel: string, n = 0
beforeAll(async () => {
  e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador')
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())
beforeEach(() => { e.reloj.t += MIN })

const nave = async (cuantos: number, serie = 'CABLE-1') => {
  const I = Array.from({ length: cuantos }, () => randomUUID())
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Nave ${n}`, tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id, i) => ({ id, catalogoId: INV, cantidad: 1, serie: i ? null : `${serie}-${n}` })), { catalogoId: panel, cantidad: 30 * cuantos }],
  } })
  return { id: r.sistema.id, I, serie: `${serie}-${n}` }
}
const equipo = (serie: string | null, idModbus?: number) => ({ ...(idModbus && { idModbus }), origen: 'emulado', perfil: null, perfilVersion: null, marca: null, modelo: null, serie, firmware: null, puerto: { baudios: 9600, paridad: 'N', idModbus: idModbus ?? 1 }, candidatos: [] })
const cable = async (nombre: string) => {
  const l = await linkDePrueba(e, nombre)
  let seq = 0
  return {
    ...l,
    estado: (inversores?: number[]) => l.publicar('estado', { enLinea: true, ...(inversores && { inversores }) }),
    lee: (idModbus: number, pv: number) => l.publicar('telemetria', { idModbus, seq: seq++, origen: 'emulado', valores: { 'pv.potencia': pv, 'inversor.potencia': pv - 100 }, fallidas: [] }),
  }
}
type Respuesta = Api.Monitoreo & { codigo?: string }
const vincular = (sistema: string, l: { linkId: string; codigo: string }, mas: object = {}) => e.pedir<Respuesta>('POST', `/sistemas/${sistema}/vinculo`, { token: admin, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual', ...mas } })
const asignados = async (linkId: string) => (await e.ctx.bd.select().from(t.linkInversores).where(eq(t.linkInversores.linkId, linkId)).orderBy(asc(t.linkInversores.canal))).map((x) => [x.canal, x.inversorId])
const de = async (id: string) => (await e.ok<Api.EquipoDetalle>('GET', `/equipos/${id}`, { token: admin })).lecturas.find((x) => x.clave === 'pv.potencia')?.valor.valor ?? null
const lectura = (id: string) => e.ok<Api.Lectura>('GET', `/sistemas/${id}/ahora`, { token: admin })
const enlaces = async (id: string) => (await e.ok<Api.Sistema>('GET', `/sistemas/${id}`, { token: admin })).monitoreo!.links
const avisos = async (sistema: string) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${sistema}/alertas`, { token: admin })).filter((a) => !a.hasta)

describe('un Link, varios inversores', () => {
  it('cada dirección va con el suyo: por la serie, o dicho por quien vincula', async () => {
    const s = await nave(2), [a, b] = s.I as [string, string], l = await cable('EL-CAB1-0001')
    await l.estado([1, 2])
    await l.publicar('equipo', equipo(s.serie, 1))
    await l.publicar('equipo', equipo('OTRA', 2))
    const r = await vincular(s.id, l)
    expect(r.estado).toBe(200)
    // La serie dice cuál es el primero; del otro no hay con qué saberlo y no se inventa.
    expect(r.cuerpo.links!.map((x) => [x.linkId, x.idModbus, x.inversorId])).toEqual([[l.linkId, 1, a], [l.linkId, 2, null]])
    expect(await asignados(l.linkId)).toEqual([[1, a]])

    const puesto = await vincular(s.id, l, { canales: [{ idModbus: 1, inversorId: b }, { idModbus: 2, inversorId: a }] })
    expect(puesto.cuerpo.links!.map((x) => [x.idModbus, x.inversorId])).toEqual([[1, b], [2, a]])
    expect(await asignados(l.linkId)).toEqual([[1, b], [2, a]])

    // Lo que no puede ser no se hace, ni a medias.
    for (const [canales, codigo] of [
      [[{ idModbus: 1, inversorId: a }, { idModbus: 2, inversorId: a }], 'repetido'],
      [[{ idModbus: 7, inversorId: a }], 'direccion_desconocida'],
      [[{ idModbus: 1, inversorId: randomUUID() }], 'inversor_desconocido'],
    ] as const) expect(await vincular(s.id, l, { canales })).toMatchObject({ estado: 400, cuerpo: { codigo } })
    expect(await asignados(l.linkId)).toEqual([[1, b], [2, a]])

    const solo = await cable('EL-CAB1-0002'), otra = await nave(2)
    expect(await vincular(otra.id, solo, { canales: [{ idModbus: 1, inversorId: otra.I[0] }] })).toMatchObject({ estado: 400, cuerpo: { codigo: 'un_solo_inversor' } })
    await l.cerrar(); await solo.cerrar()
  })

  it('lo de cada uno aparte, el total de los dos, y uno que calla se dice cuál es', async () => {
    const s = await nave(2), [a, b] = s.I as [string, string], l = await cable('EL-CAB2-0001')
    await l.estado([1, 2])
    await vincular(s.id, l, { canales: [{ idModbus: 1, inversorId: a }, { idModbus: 2, inversorId: b }] })
    await l.lee(1, 9000)
    e.reloj.t += 1000
    await l.lee(2, 4000)
    expect([await de(a), await de(b)]).toEqual([9000, 4000])
    expect((await lectura(s.id)).valores['pv.potencia']).toBe(13000)
    expect((await enlaces(s.id))!.map((x) => !!x.ultimaLectura)).toEqual([true, true])

    // El segundo deja de contestar; el Link sigue y el primero también.
    for (let i = 0; i < 12; i++) { e.reloj.t += MIN; await l.lee(1, 9100) }
    await l.publicar('evento', { idModbus: 2, tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: 'Sin comunicación', gravedad: 'aviso', activo: true })
    await e.vigilar()
    const A = await avisos(s.id)
    expect(A.filter((x) => x.codigo === 'sin_comunicacion')).toEqual([])
    expect(A.filter((x) => x.titulo.includes('sin comunicación')).map((x) => x.titulo)).toEqual(['Inversor 2 sin comunicación'])

    await l.lee(2, 4100)
    expect((await avisos(s.id)).filter((x) => x.titulo.includes('sin comunicación'))).toEqual([])
    await l.cerrar()
  })

  it('en la ficha hay uno y en el cable dos: solo cuenta el de la ficha', async () => {
    const s = await nave(1), l = await cable('EL-CAB3-0001')
    await l.estado([1, 2])
    await l.publicar('equipo', equipo(s.serie, 1))
    await l.publicar('equipo', equipo('DE-SOBRA', 2))
    expect((await vincular(s.id, l)).estado).toBe(200)
    expect(await asignados(l.linkId)).toEqual([[1, s.I[0]]])
    await l.lee(1, 5000)
    e.reloj.t += 1000
    await l.lee(2, 7000)
    expect((await lectura(s.id)).valores['pv.potencia']).toBe(5000)
    // Que la serie del que sobra no parezca un cambio de equipo cada vez que habla.
    await l.publicar('equipo', equipo(s.serie, 1))
    await l.publicar('equipo', equipo('DE-SOBRA', 2))
    expect(await e.ctx.bd.select().from(t.relevos).where(eq(t.relevos.sistemaId, s.id))).toEqual([])
    await l.cerrar()
  })

  it('se escanea el que se diga, y la orden lleva su dirección', async () => {
    const s = await nave(2), [a, b] = s.I as [string, string], l = await cable('EL-CAB4-0001'), ordenes: { id: string; orden: string; idModbus?: number }[] = []
    await l.estado([1, 2])
    await vincular(s.id, l, { canales: [{ idModbus: 1, inversorId: a }, { idModbus: 2, inversorId: b }] })
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    l.cliente.on('message', (_t, carga) => { const o = JSON.parse(carga.toString()) as (typeof ordenes)[number]; ordenes.push(o); if (o.orden === 'escaneo_profundo') void l.publicar('respuesta', { idModbus: o.idModbus, id: o.id, ok: true, valores: { 'identidad.serie': `LA-DEL-${o.idModbus}` }, fallidas: [] }) })
    const escanear = async (cual = '') => { e.reloj.t += MIN; return e.ok<Api.Escaneo>('POST', `/sistemas/${s.id}/escaneos${cual}`, { token: admin }) }
    expect(await escanear('?idModbus=2')).toMatchObject({ estado: 'listo', inversorId: b })
    expect(await escanear()).toMatchObject({ estado: 'listo', inversorId: a })
    expect(ordenes.filter((o) => o.orden === 'escaneo_profundo').map((o) => o.idModbus)).toEqual([2, 1])
    expect(await e.pedir('POST', `/sistemas/${s.id}/escaneos?idModbus=9`, { token: admin })).toMatchObject({ estado: 404 })
    await l.cerrar()
  })

  it('al pasar a leer uno solo, o de uno a varios, no se olvida cuál era', async () => {
    const s = await nave(2), [, b] = s.I as [string, string], l = await cable('EL-CAB5-0001')
    await l.estado()
    await l.publicar('equipo', equipo('X'))
    await vincular(s.id, l, { inversorId: b })
    expect(await asignados(l.linkId)).toEqual([[0, b]])
    // Se arranca con los dos: el que leía era el de la dirección 1.
    await l.estado([1, 2])
    expect(await asignados(l.linkId)).toEqual([[1, b]])
    expect((await enlaces(s.id))!.map((x) => [x.idModbus, x.inversorId])).toEqual([[1, b], [2, null]])
    await l.estado()
    expect(await asignados(l.linkId)).toEqual([[0, b]])
    expect(await e.ctx.bd.select().from(t.linkCanales).where(eq(t.linkCanales.linkId, l.linkId))).toEqual([])
    expect(await enlaces(s.id)).toBeUndefined()
    await l.cerrar()
  })
})
