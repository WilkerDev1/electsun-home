/** Dos servidores sobre el mismo PostgreSQL, decidiendo a la vez. PGlite tiene una sola conexión: ahí esto no se puede probar. */
import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inArray } from 'drizzle-orm'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearServidor } from '../src/servidor.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casas = [idDemo('casa-hibrida'), idDemo('casa-inyeccion'), idDemo('casa-deye')] as const
const rafael = idDemo('tecnico'), yeison = randomUUID(), LUNES = Date.parse('2027-01-11T12:00:00Z')

describe.skipIf(!process.env.PRUEBAS_PG)('dos oficinas a la vez', () => {
  let e: Entorno, otro: Awaited<ReturnType<typeof crearServidor>>, llave: pg.Client, carpeta: string
  let admin: string, tecnico: string
  type Lado = Pick<Entorno, 'app'>
  const pedir = async (lado: Lado, ruta: string, cuerpo: object, token = admin) => {
    const r = await lado.app.inject({ method: 'POST', url: `/api${ruta}`, headers: { authorization: `Bearer ${token}` }, payload: cuerpo })
    return { estado: r.statusCode, cuerpo: r.json() }
  }
  const poner = async (casa: string, tecnicoId: string, dia: string) => (await pedir(e, '/agenda/poner', { casa, tecnico: tecnicoId, dia })).cuerpo.opcion as Api.Opcion
  const abiertas = async () => (await e.ctx.bd.select().from(t.visitas)).filter((v) => v.estado === 'programada')

  beforeAll(async () => {
    e = await crearEntorno({ ahora: new Date(LUNES).toISOString() })
    carpeta = mkdtempSync(join(tmpdir(), 'electsun-'))
    otro = await crearServidor({ ...e.config, datos: carpeta }, { ahora: () => new Date(e.reloj.t), tareas: false })
    llave = new pg.Client({ connectionString: e.config.databaseUrl })
    await llave.connect()
    ;[admin, tecnico] = [await e.entrar('administrador'), await e.entrar('tecnico')]
    await e.ctx.bd.insert(t.usuarios).values({ id: yeison, nombre: 'Yeison Demo', correo: 'yeison@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  })
  afterAll(async () => {
    if (!e) return
    await llave.end()
    await otro.cerrar()
    await e.cerrar()
    await rm(carpeta, { recursive: true, force: true })
  })
  beforeEach(async () => {
    await e.ctx.bd.delete(t.visitas).where(inArray(t.visitas.estado, ['programada', 'cancelada']))
    for (const tabla of [t.hechosVisita, t.solicitudes, t.alertas]) await e.ctx.bd.delete(tabla)
    for (const sistemaId of casas) await e.ctx.bd.insert(t.solicitudes).values({ sistemaId, tipo: 'problema', detalle: 'Suena raro', creada: e.ctx.ahora() })
  })
  /** Las lanza todas con la agenda tomada, espera a que cada una esté en la cola, en ese orden, y la suelta. */
  async function aLaVez<T>(peticiones: (() => Promise<T>)[]): Promise<T[]> {
    await llave.query('select pg_advisory_lock(7002)')
    const enMarcha: Promise<T>[] = []
    for (const p of peticiones) {
      enMarcha.push(p())
      for (;;) {
        const { rows } = await llave.query("select count(*)::int as n from pg_locks l join pg_database d on d.oid = l.database where l.locktype = 'advisory' and l.objid = 7002 and not l.granted and d.datname = current_database()")
        if (rows[0].n === enMarcha.length) break
        await new Promise((ok) => setTimeout(ok, 5))
      }
    }
    await llave.query('select pg_advisory_unlock(7002)')
    return Promise.all(enMarcha)
  }

  it('la misma casa, en días distintos: vale la primera, y la segunda se entera', async () => {
    const [a, b] = [await poner(casas[0], rafael, '2027-01-12'), await poner(casas[0], yeison, '2027-01-13')]
    const r = await aLaVez([() => pedir(e, '/agenda/decisiones', a.decision), () => pedir(otro, '/agenda/decisiones', b.decision)])
    expect(r.map((x) => [x.estado, x.cuerpo.codigo])).toEqual([[200, undefined], [409, 'cambio']])
    expect((await abiertas()).map((v) => [v.id, v.dia, v.tecnicoId])).toEqual([[a.visita, '2027-01-12', rafael]])
  })

  it('el mismo día del mismo técnico: la segunda decidió sobre un día que ya es otro', async () => {
    const [a, b] = [await poner(casas[0], rafael, '2027-01-12'), await poner(casas[1], rafael, '2027-01-12')]
    const r = await aLaVez([() => pedir(otro, '/agenda/decisiones', b.decision), () => pedir(e, '/agenda/decisiones', a.decision)])
    expect(r.map((x) => x.estado)).toEqual([200, 409])
    expect((await abiertas()).map((v) => v.id)).toEqual([b.visita])
  })

  it('si no se tocan, valen las dos', async () => {
    const [a, b] = [await poner(casas[0], rafael, '2027-01-12'), await poner(casas[1], yeison, '2027-01-12')]
    const r = await aLaVez([() => pedir(e, '/agenda/decisiones', a.decision), () => pedir(otro, '/agenda/decisiones', b.decision)])
    expect(r.map((x) => x.estado)).toEqual([200, 200])
    expect((await abiertas()).map((v) => v.id).sort()).toEqual([a.visita, b.visita].sort())
  })

  it('el técnico llega mientras la oficina la mueve: lo que pasó manda', async () => {
    const puesta = await poner(casas[0], rafael, '2027-01-11')
    await pedir(e, '/agenda/decisiones', puesta.decision)
    const mover = await poner(casas[0], yeison, '2027-01-13')
    const llegue = () => pedir(otro, '/agenda/hechos', { id: randomUUID(), visita: puesta.visita, que: 'llegue', cuando: new Date(LUNES).toISOString() }, tecnico)
    const r = await aLaVez([llegue, () => pedir(e, '/agenda/decisiones', mover.decision)])
    expect(r.map((x) => [x.estado, x.cuerpo?.codigo])).toEqual([[200, undefined], [409, 'empezada']])
    expect((await abiertas())[0]).toMatchObject({ dia: '2027-01-11', tecnicoId: rafael })
  })

  it('sin orden ninguno, treinta a la vez: nunca dos visitas en una casa, y cada «sí» está guardado', async () => {
    const opciones: Api.Opcion[] = []
    for (let n = 0; n < 30; n++) opciones.push(await poner(casas[n % 3]!, n % 2 ? rafael : yeison, `2027-01-${12 + (n % 4)}`))
    const r = await Promise.all(opciones.map((o, n) => pedir(n % 2 ? otro : e, '/agenda/decisiones', o.decision)))
    expect([...new Set(r.map((x) => x.estado))].sort()).toEqual([200, 409])
    const quedan = await abiertas()
    expect(quedan.map((v) => v.id).sort()).toEqual(opciones.filter((_, n) => r[n]!.estado === 200).map((o) => o.visita!).sort())
    expect(new Set(quedan.map((v) => v.sistemaId)).size).toBe(quedan.length)
  })
})
