/** Sumar los días cuesta por día, no por lectura: un Link que vuelve de un corte trae miles, y un archivo importado también. */
import { and, asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../src/bd/esquema.ts'
import { consolidar } from '../src/consultas/historia.ts'
import { importarHistoria } from '../src/datos/historico.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { consultas, crearEntorno, linkDePrueba, local, type Entorno } from './ayuda.ts'

const MIN = 60_000, DIA = 86_400_000
let e: Entorno, cliente: string
const sistema = async (nombre: string) => (await e.ctx.bd.insert(t.sistemas).values({ clienteId: cliente, nombre, tipo: 'hibrido', sector: 'X', latitud: 18.47, longitud: -69.93 }).returning())[0]!.id
/** 1 kW constante: cada día entero suma 24 kWh. */
function* historia(desde: Date, dias: number, pasoMin: number) {
  for (let ts = desde.getTime(); ts < desde.getTime() + dias * DIA; ts += pasoMin * MIN) yield { tipo: 'punto', ts: new Date(ts).toISOString(), valores: { 'pv.potencia': 1000, 'carga.potencia': 1000 } }
}
const dias = async (id: string) => (await e.ctx.bd.select({ dia: t.diarios.dia, pv: t.diarios.pv }).from(t.diarios).where(eq(t.diarios.sistemaId, id)).orderBy(asc(t.diarios.dia)))

beforeAll(async () => {
  e = await crearEntorno({ sembrar: false })
  cliente = (await e.ctx.bd.insert(t.clientes).values({ nombre: 'Cliente Ficticio' }).returning())[0]!.id
})
afterAll(() => e.cerrar())

describe('lo que cuesta', () => {
  it('importar: con seis veces más tramos en los mismos días, solo cambian las tandas que se insertan', async () => {
    const [a, b] = [await sistema('Cada media hora'), await sistema('Cada cinco minutos')]
    const desde = local('2026-12-10', '00:00')
    const pocas = await consultas(e, () => importarHistoria(e.ctx, a, historia(desde, 10, 30)))
    const muchas = await consultas(e, () => importarHistoria(e.ctx, b, historia(desde, 10, 5)))
    // 480 tramos caben en una tanda; 2.880, en seis.
    expect(muchas - pocas).toBe(5)
    expect(muchas).toBeLessThan(80)
    expect((await dias(b)).map((d) => [d.dia, d.pv])).toEqual(Array.from({ length: 10 }, (_, i) => [`2026-12-${10 + i}`, 24]))
  })

  it('un Link que vuelve con la cola llena: lo mismo por lectura aunque cruce días, y sumarlas cuesta por día', async () => {
    const id = await sistema('Vuelve de un corte'), l = await linkDePrueba(e, 'EL-COLA-0001')
    await e.ctx.bd.update(t.links).set({ sistemaId: id, vinculado: new Date(e.reloj.t - 20 * DIA) }).where(eq(t.links.linkId, 'EL-COLA-0001'))
    let ts = local('2026-12-24', '00:00').getTime()
    const manda = async (n: number) => { for (let i = 0; i < n; i++, ts += 5 * MIN) await l.publicar('telemetria', { ts: new Date(ts).toISOString(), seq: i, origen: 'real', valores: { 'pv.potencia': 1000, 'carga.potencia': 1000 }, fallidas: [] }) }
    await manda(3)
    const unas = await consultas(e, () => manda(60)), otras = await consultas(e, () => manda(513))
    // Su Link, la lectura, lo último visto y su tramo: siete y las dos de la transacción. Ninguna para saber de qué día es.
    expect(otras / 513).toBe(unas / 60)
    expect(unas / 60).toBe(process.env.PRUEBAS_PG ? 9 : 7)
    const sumar = await consultas(e, () => consolidar(e.ctx))
    expect(sumar).toBeLessThan(20)
    expect((await dias(id)).map((d) => [d.dia, d.pv])).toEqual([['2026-12-24', 24], ['2026-12-25', 24]])
    await l.cerrar()
  })
})

describe('sumar los días', () => {
  const lectura = (id: string, ts: Date, pv: number) => guardarLectura(e.ctx, id, ts, 'real', { 'pv.potencia': pv }, [])
  const pv = async (id: string, dia: string) => (await e.ctx.bd.select({ pv: t.diarios.pv }).from(t.diarios).where(and(eq(t.diarios.sistemaId, id), eq(t.diarios.dia, dia))))[0]?.pv ?? null

  it('lo que llega mientras se suma no se pierde', async () => {
    const id = await sistema('A la vez'), a = local('2026-12-25', '12:00'), n = (i: number) => new Date(a.getTime() + i * 5 * MIN)
    for (let i = 0; i < 6; i++) await lectura(id, n(i), 1000)
    const sumando = consolidar(e.ctx)
    // Mismo cuarto de hora y mismo día que se está sumando.
    const llega = (async () => { for (let i = 6; i < 12; i++) await lectura(id, n(i), 1000) })()
    await Promise.all([sumando, llega])
    await consolidar(e.ctx)
    expect(await pv(id, '2026-12-25')).toBeCloseTo(1, 1)
  })

  it('si la base falla a medias, se rehace la próxima vez', async () => {
    const id = await sistema('Falla'), a = local('2026-12-25', '12:00')
    for (let i = 0; i < 12; i++) await lectura(id, new Date(a.getTime() + i * 5 * MIN), 1000)
    const insertar = vi.spyOn(e.ctx.bd, 'insert').mockImplementation(() => { throw new Error('sin base') })
    await expect(consolidar(e.ctx)).rejects.toThrow('sin base')
    insertar.mockRestore()
    expect(await pv(id, '2026-12-25')).toBeNull()
    await consolidar(e.ctx)
    expect(await pv(id, '2026-12-25')).toBeCloseTo(1, 1)
  })

  it('la mañana vuelve a cerrar el día anterior; la tarde, no', async () => {
    for (const [hora, esperados] of [['09:00', ['2026-12-24', '2026-12-25']], ['13:59', ['2026-12-24', '2026-12-25']], ['14:00', ['2026-12-25']], ['23:55', ['2026-12-25']]] as const) {
      const id = await sistema(`A las ${hora}`)
      // Hay un tramo el día antes, guardado sin marcar: solo se suma si alguien lo pide.
      await e.ctx.bd.insert(t.cubos).values({ sistemaId: id, ts: local('2026-12-24', '12:00'), origen: 'real', pv: 1000, contadores: {}, medidas: {} })
      await lectura(id, local('2026-12-25', hora), 1000)
      await consolidar(e.ctx)
      expect((await dias(id)).map((d) => d.dia), hora).toEqual(esperados)
    }
  })

  it('un sistema borrado con días por sumar no frena a los demás', async () => {
    const [fuera, queda] = [await sistema('Se borra'), await sistema('Se queda')], ts = local('2026-12-25', '15:00')
    await lectura(fuera, ts, 1000)
    await lectura(queda, ts, 1000)
    await e.ctx.bd.delete(t.sistemas).where(eq(t.sistemas.id, fuera))
    await consolidar(e.ctx)
    expect((await dias(queda)).map((d) => d.dia)).toEqual(['2026-12-25'])
  })
})
