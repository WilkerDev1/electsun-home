/** Las migraciones sobre una base con datos del esquema anterior. */
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { sql } from 'drizzle-orm'
import { drizzle as enPg } from 'drizzle-orm/node-postgres'
import { migrate as migrarPg } from 'drizzle-orm/node-postgres/migrator'
import { drizzle as enPglite } from 'drizzle-orm/pglite'
import { migrate as migrarPglite } from 'drizzle-orm/pglite/migrator'
import pg from 'pg'
import { afterAll, describe, expect, it } from 'vitest'
import { baseTemporal } from './ayuda.ts'

const todas = fileURLToPath(new URL('../migraciones', import.meta.url))
const copias: string[] = []
/** Una carpeta con solo las `n` primeras migraciones: el esquema de entonces. */
function hasta(n: number) {
  const carpeta = mkdtempSync(join(tmpdir(), 'migraciones-'))
  copias.push(carpeta)
  cpSync(todas, carpeta, { recursive: true })
  const diario = JSON.parse(readFileSync(join(carpeta, 'meta/_journal.json'), 'utf8'))
  writeFileSync(join(carpeta, 'meta/_journal.json'), JSON.stringify({ ...diario, entries: diario.entries.slice(0, n) }))
  return carpeta
}
afterAll(async () => { for (const c of copias) await rm(c, { recursive: true, force: true }) })

async function abrir() {
  const base = await baseTemporal()
  if (base.url) {
    const pool = new pg.Pool({ connectionString: base.url, max: 1 })
    const bd = enPg(pool)
    return { bd, migrar: (carpeta: string) => migrarPg(bd, { migrationsFolder: carpeta }), cerrar: async () => { await pool.end(); await base.borrar() } }
  }
  const cliente = await PGlite.create()
  const bd = enPglite(cliente)
  return { bd, migrar: (carpeta: string) => migrarPglite(bd, { migrationsFolder: carpeta }), cerrar: () => cliente.close() }
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('migración 0003', () => {
  it('pasa sobre datos existentes y los completa', async () => {
    const x = await abrir()
    await x.migrar(hasta(3))
    const [cliente, usuario, sistema, inversor, a1, a2, cerrada, abierta, empezada, hallazgo, s1, s2, s3, s4] = Array.from({ length: 14 }, (_, n) => id(n + 1))
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash, cliente_id) values ('${usuario}', 'Cliente Ficticio', 'viejo@ejemplo.test', 'cliente', 'x', '${cliente}')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into equipos (id, sistema_id, tipo, marca, modelo, cantidad) values ('${inversor}', '${sistema}', 'inversor', 'M', 'X', 1)`)
    for (const [n, a] of [a1, a2].entries()) await hacer(`insert into alertas (id, sistema_id, codigo, clase, gravedad, titulo, detalle, desde) values ('${a}', '${sistema}', 'f.${n}', 'equipo', 'aviso', 't', 'd', '2026-01-0${n + 1}')`)
    const visita = (v: string, estado: string, alerta: string, extra = `'[]'`) =>
      hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, cerrada, plantilla, alerta_id, cambios) values ('${v}', '${sistema}', 'correctiva', '${estado}', '2026-02-01', ${estado === 'cerrada' ? `'2026-02-02'` : 'null'}, '{}', '${alerta}', ${extra})`)
    await visita(cerrada!, 'cerrada', a1!)
    await visita(abierta!, 'programada', a2!)
    await visita(empezada!, 'en_curso', a1!, `'[{"accion":"agregado","descripcion":"uno"},{"accion":"retirado","descripcion":"dos"}]'`)
    await hacer(`insert into hallazgos (id, visita_id, tipo, severidad, titulo, descripcion, campo) values ('${hallazgo}', '${empezada}', 'averia', 'media', 't', 'd', 'sin_fallas')`)
    for (const [s, alerta, tipo] of [[s1, a1, 'problema'], [s2, a2, 'revision'], [s3, a2, 'expansion'], [s4, a1, 'problema']]) {
      await hacer(`insert into solicitudes (id, sistema_id, tipo, detalle, creada, alerta_id) values ('${s}', '${sistema}', '${tipo}', '', '${s === s4 ? '2026-03-01' : '2026-01-15'}', '${alerta}')`)
    }

    await x.migrar(todas)

    const filas = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, any>[]
    expect((await filas('select clave_puesta from usuarios'))[0]!.clave_puesta).not.toBeNull()
    expect(Object.fromEntries((await filas('select id, trabajada from visitas')).map((v) => [v.id, v.trabajada]))).toEqual({ [cerrada!]: true, [abierta!]: false, [empezada!]: true })
    const [v] = await filas(`select cambios from visitas where id = '${empezada}'`)
    expect(v!.cambios.map((c: any) => [c.descripcion, typeof c.id])).toEqual([['uno', 'string'], ['dos', 'string']])
    const solicitudes = Object.fromEntries((await filas('select id, estado, visita_id from solicitudes')).map((s) => [s.id, [s.estado, s.visita_id]]))
    // La del aviso ya atendido se cierra; la del que tiene visita puesta se enlaza; lo demás sigue como estaba.
    expect(solicitudes).toEqual({ [s1!]: ['cerrada', cerrada], [s2!]: ['en_proceso', abierta], [s3!]: ['enviada', null], [s4!]: ['en_proceso', empezada] })
    expect((await filas('select equipo_id from hallazgos'))[0]!.equipo_id).toBe(inversor)
    await x.cerrar()
  })
})

describe('migración 0004', () => {
  it('añade el detalle, los episodios y las tablas nuevas sin tocar lo que había', async () => {
    const x = await abrir()
    await x.migrar(hasta(4))
    const [cliente, sistema, alerta] = [id(1), id(2), id(3)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud, tarifa_kwh) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69, 11.5)`)
    await hacer(`insert into alertas (id, sistema_id, codigo, clase, gravedad, titulo, detalle, desde, hasta) values ('${alerta}', '${sistema}', 'red.apagon', 'red', 'info', 't', 'd', '2026-01-01T10:00:00Z', '2026-01-01T11:00:00Z')`)
    await hacer(`insert into cubos (sistema_id, ts, origen, pv) values ('${sistema}', '2026-01-01T10:00:00Z', 'emulado', 1200)`)
    await hacer(`insert into diarios (sistema_id, dia, origen, cobertura, pv) values ('${sistema}', '2026-01-01', 'emulado', 1, 20)`)

    await x.migrar(todas)

    const filas = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, any>[]
    expect((await filas('select pv, medidas from cubos'))[0]).toEqual({ pv: 1200, medidas: {} })
    expect((await filas('select pv, medidas from diarios'))[0]).toEqual({ pv: 20, medidas: null })
    expect((await filas('select episodios from alertas'))[0]!.episodios).toBeNull()
    expect((await filas('select nombre, tarifa_kwh, provincia, costo_instalacion, inversor_visto from sistemas'))[0])
      .toEqual({ nombre: 'Viejo', tarifa_kwh: 11.5, provincia: null, costo_instalacion: null, inversor_visto: null })
    for (const tabla of ['clima_horas', 'clima_zonas', 'pronosticos', 'relevos']) expect(await filas(`select * from ${tabla}`), tabla).toEqual([])
    await x.cerrar()
  })
})

describe('migración 0005', () => {
  it('los Links que ya había quedan como estaban, sin historia inventada', async () => {
    const x = await abrir()
    await x.migrar(hasta(5))
    const [cliente, sistema] = [id(1), id(2)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into links (link_id, clave_hash, codigo_hash, sistema_id, metodo, en_linea, ultima_lectura, visto) values ('EL-VIEJ-0001', 'x', 'y', '${sistema}', 'qr', true, '2026-01-01T10:00:00Z', '2026-01-01T10:00:00Z')`)

    await x.migrar(todas)

    const filas = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, any>[]
    expect((await filas('select link_id, en_linea, registrado_desde from links'))[0]).toEqual({ link_id: 'EL-VIEJ-0001', en_linea: true, registrado_desde: null })
    for (const tabla of ['link_cortes', 'ordenes_link']) expect(await filas(`select * from ${tabla}`), tabla).toEqual([])
    const corte = (desde: string) => hacer(`insert into link_cortes (link_id, sistema_id, desde) values ('EL-VIEJ-0001', '${sistema}', '${desde}')`)
    await corte('2026-01-02T00:00:00Z')
    // Nunca dos abiertos del mismo equipo.
    await expect(corte('2026-01-03T00:00:00Z')).rejects.toThrow()
    await hacer(`delete from links`)
    expect(await filas('select * from link_cortes')).toEqual([])
    await x.cerrar()
  })
})

describe('migración 0006', () => {
  it('las visitas con lectura la conservan como vigente, sin anteriores', async () => {
    const x = await abrir()
    await x.migrar(hasta(6))
    const [cliente, sistema, visita] = [id(1), id(2), id(3)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, plantilla, respuestas, lectura) values ('${visita}', '${sistema}', 'preventiva', 'en_curso', '2026-02-01', '{}', '{"potencia_fv":2.4}', '{"ts":"2026-02-01T13:00:00Z","valores":{"pv.potencia":2400}}')`)

    await x.migrar(todas)

    const [v] = (await x.bd.execute(sql.raw(`select respuestas, lectura, lecturas_anteriores, del_inversor from visitas`))).rows as Record<string, any>[]
    expect(v).toMatchObject({ respuestas: { potencia_fv: 2.4 }, lectura: { valores: { 'pv.potencia': 2400 } }, lecturas_anteriores: [], del_inversor: null })
    await x.cerrar()
  })
})

describe('migración 0007', () => {
  it('las visitas que ya había quedan sin duración ni lista guardadas', async () => {
    const x = await abrir()
    await x.migrar(hasta(7))
    const [cliente, sistema, visita] = [id(1), id(2), id(3)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, plantilla) values ('${visita}', '${sistema}', 'preventiva', 'programada', '2026-02-01', '{}')`)

    await x.migrar(todas)

    expect((await x.bd.execute(sql.raw(`select duracion_min, llevar from visitas`))).rows[0]).toEqual({ duracion_min: null, llevar: null })
    await x.cerrar()
  })
})

describe('migración 0008', () => {
  it('lo que ya había no se inventa quién lo instaló, cuándo se envió, si llegó tarde ni lo que duró', async () => {
    const x = await abrir()
    await x.migrar(hasta(8))
    const [cliente, sistema, visita, equipo, cotizacion] = [id(1), id(2), id(3), id(4), id(5)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into equipos (id, sistema_id, tipo, marca, modelo, cantidad) values ('${equipo}', '${sistema}', 'inversor', 'M', 'X', 1)`)
    await hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, plantilla) values ('${visita}', '${sistema}', 'preventiva', 'en_curso', '2026-02-01', '{}')`)
    await hacer(`insert into cubos (sistema_id, ts, pv) values ('${sistema}', '2026-02-01T13:00:00Z', 1200)`)
    await hacer(`insert into cotizaciones (id, numero, sistema_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, vence) values ('${cotizacion}', 'COT-1', '${sistema}', 'DOP', '[]', 1, 0, 1, 'm', 'enviada', '2026-03-01')`)

    await x.migrar(todas)

    const una = async (consulta: string) => (await x.bd.execute(sql.raw(consulta))).rows[0]
    expect(await una('select circuito from sistemas')).toEqual({ circuito: null })
    expect(await una('select instalado_por, reemplaza_a from equipos')).toEqual({ instalado_por: null, reemplaza_a: null })
    expect(await una('select empezada, enviada from visitas')).toEqual({ empezada: null, enviada: null })
    expect(await una('select pv, tarde from cubos')).toEqual({ pv: 1200, tarde: null })
    expect(await una('select enviada from cotizaciones')).toEqual({ enviada: null })
    await x.cerrar()
  })
})

describe('migración 0010', () => {
  it('la red queda sin anotar y los strings que un aviso nombraba pasan a su columna', async () => {
    const x = await abrir()
    await x.migrar(hasta(9))
    const [cliente, sistema, con, sin] = [id(1), id(2), id(3), id(4)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    for (const [a, tecnico] of [[con, 'PV1: Pérdida de string · Sin corriente: String 1, String 3'], [sin, 'red.tension = 0']]) {
      await hacer(`insert into alertas (id, sistema_id, codigo, clase, gravedad, titulo, detalle, desde, tecnico) values ('${a}', '${sistema}', '${a}', 'equipo', 'aviso', 't', 'd', '2026-01-01', '${tecnico}')`)
    }

    await x.migrar(todas)

    const filas = async (consulta: string) => (await x.bd.execute(sql.raw(consulta))).rows
    expect(await filas('select red from sistemas')).toEqual([{ red: null }])
    expect(await filas('select strings from alertas order by id')).toEqual([{ strings: ['String 1', 'String 3'] }, { strings: null }])
    expect(await filas('select * from avisos_leidos')).toEqual([])
    await x.cerrar()
  })
})

describe('migración 0011', () => {
  it('los cobros de antes toman el nombre de su cotización, sin período, y nada queda anulado ni duplicado', async () => {
    const x = await abrir()
    await x.migrar(hasta(10))
    const [cliente, sistema, cotizacion, deCotizacion, suelta, solicitud] = [id(1), id(2), id(3), id(4), id(5), id(6)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud, contrato) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69, '{"nombre":"Plan","vence":"2027-01-01","cubreMantenimiento":true}')`)
    await hacer(`insert into cotizaciones (id, numero, sistema_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, vence) values ('${cotizacion}', 'COT-1', '${sistema}', 'DOP', '[]', 1, 0, 1, 'Cambio de cable', 'aceptada', '2026-01-01')`)
    for (const [f, numero, de] of [[deCotizacion, 'FAC-1', `'${cotizacion}'`], [suelta, 'FAC-2', 'null']]) {
      await hacer(`insert into facturas (id, numero, sistema_id, moneda, lineas, subtotal, impuesto, total, estado, emitida, cotizacion_id) values ('${f}', '${numero}', '${sistema}', 'DOP', '[]', 1, 0, 1, 'pendiente', '2026-01-01', ${de})`)
    }
    await hacer(`insert into solicitudes (id, sistema_id, tipo, detalle, creada, estado) values ('${solicitud}', '${sistema}', 'otro', '', '2026-01-01', 'cerrada')`)
    await hacer(`insert into diarios (sistema_id, dia, carga, cobertura) values ('${sistema}', '2026-01-01', 12, 1)`)

    await x.migrar(todas)

    const filas = async (consulta: string) => (await x.bd.execute(sql.raw(consulta))).rows
    expect(await filas('select concepto, periodo_desde, anulada, comprobante from facturas order by numero')).toEqual([
      { concepto: 'Cambio de cable', periodo_desde: null, anulada: null, comprobante: null }, { concepto: null, periodo_desde: null, anulada: null, comprobante: null }])
    expect(await filas('select cerrada from solicitudes')).toEqual([{ cerrada: null }])
    expect(await filas('select duracion_min from cotizaciones')).toEqual([{ duracion_min: null }])
    // De lo guardado antes no se sabe si lo contó el equipo.
    expect(await filas('select carga, carga_calculada from diarios')).toEqual([{ carga: 12, carga_calculada: null }])
    // Varios sin período no chocan; dos cobros del mismo período, sí.
    const periodo = (n: number) => `update facturas set periodo_desde = '2026-01-01' where id = '${[deCotizacion, suelta][n]}'`
    await hacer(periodo(0))
    await expect(hacer(periodo(1))).rejects.toThrow()
    await x.cerrar()
  })
})
