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
import type { Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { gemelo } from '../src/consultas/equipos.ts'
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

/**
 * Una para todas las pruebas. Una por prueba llega a gigabyte y medio, porque la memoria de las cerradas no vuelve a tiempo: con
 * un tope, el sistema mata el proceso y Vitest se queda esperándolo.
 */
let pglite: PGlite | undefined
afterAll(() => pglite?.close())

async function abrir() {
  const base = await baseTemporal()
  if (base.url) {
    const pool = new pg.Pool({ connectionString: base.url, max: 1 })
    const bd = enPg(pool)
    return { bd, migrar: (carpeta: string) => migrarPg(bd, { migrationsFolder: carpeta }), cerrar: async () => { await pool.end(); await base.borrar() } }
  }
  const cliente = (pglite ??= await PGlite.create())
  // Como recién creada: también se va el diario de las migraciones.
  await cliente.exec('drop schema if exists drizzle cascade; drop schema public cascade; create schema public;')
  const bd = enPglite(cliente)
  return { bd, migrar: (carpeta: string) => migrarPglite(bd, { migrationsFolder: carpeta }), cerrar: async () => {} }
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

describe('migración 0012', () => {
  it('las visitas que ya había pasan a la agenda: su día, su motivo y lo que ya pasó, sin perder ninguna', async () => {
    const x = await abrir()
    await x.migrar(hasta(11))
    const [cliente, tecnico, otra, casa, sinHistoria, aviso, pedida, deOtra, averia, aceptada] = Array.from({ length: 10 }, (_, n) => id(n + 1))
    const [cerrada, vieja, porAviso, lejana, enCurso, enviada, suelta, nueva, cancelada, tocada] = Array.from({ length: 10 }, (_, n) => id(n + 101))
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    for (const [u, nombre] of [[tecnico, 'Ana Ficticia'], [otra, 'Zoe Ficticia']]) await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash) values ('${u}', '${nombre}', '${u}@ejemplo.test', 'tecnico', 'x')`)
    for (const s of [casa, sinHistoria]) {
      await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${s}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
      await hacer(`insert into asignaciones (tecnico_id, sistema_id) values ('${tecnico}', '${s}')`)
    }
    await hacer(`insert into alertas (id, sistema_id, codigo, clase, gravedad, titulo, detalle, desde) values ('${aviso}', '${casa}', 'f.1', 'equipo', 'critica', 't', 'd', now())`)
    // A las 9:30 de la noche de Santo Domingo ya es el día siguiente en UTC: el día es el de allí.
    const visita = (v: string, s: string, tipo: string, estado: string, programada: string, extra: Record<string, string> = {}) =>
      hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, plantilla${Object.keys(extra).map((k) => `, ${k}`).join('')}) values ('${v}', '${s}', '${tipo}', '${estado}', ${programada}, '{}'${Object.values(extra).map((d) => `, ${d}`).join('')})`)
    const local = (dias: number, hora: string) => `(((now() at time zone 'America/Santo_Domingo')::date + ${dias})::text || ' ${hora}')::timestamp at time zone 'America/Santo_Domingo'`
    await visita(vieja!, casa!, 'preventiva', 'cerrada', local(-300, '09:00'), { cerrada: local(-300, '11:00'), tecnico_id: `'${otra}'`, proxima: `'2020-01-01'` })
    await visita(cerrada!, casa!, 'correctiva', 'cerrada', local(-3, '09:00'), { cerrada: local(-2, '09:00'), empezada: local(-3, '09:10'), enviada: local(-3, '11:00'), tecnico_id: `'${otra}'` })
    await visita(porAviso!, casa!, 'correctiva', 'programada', local(1, '21:30'), { alerta_id: `'${aviso}'`, solicitud_id: `'${pedida}'`, tecnico_id: `'${otra}'` })
    await visita(lejana!, casa!, 'preventiva', 'programada', local(90, '09:00'), { motivo: `'Mantenimiento periódico'` })
    await visita(tocada!, casa!, 'preventiva', 'programada', local(95, '09:00'), { llevar: `'[]'` })
    await visita(enCurso!, casa!, 'preventiva', 'en_curso', local(0, '00:00'), { empezada: `now() - interval '1 minute'` })
    await visita(enviada!, casa!, 'correctiva', 'pendiente_validacion', local(-1, '09:00'), { hallazgo_id: `'${averia}'` })
    await visita(suelta!, casa!, 'correctiva', 'programada', local(2, '08:00'), { motivo: `'Mirar un ruido'` })
    await visita(nueva!, sinHistoria!, 'puesta_en_marcha', 'programada', local(30, '10:15'))
    await visita(cancelada!, casa!, 'correctiva', 'cancelada', local(-5, '09:00'), { cancelada: 'now()', motivo_cancelada: `'No hacía falta'` })
    for (const [s, v, estado] of [[pedida, 'null', 'en_proceso'], [deOtra, `'${porAviso}'`, 'en_proceso']]) await hacer(`insert into solicitudes (id, sistema_id, tipo, detalle, creada, visita_id, estado) values ('${s}', '${casa}', 'problema', '', now(), ${v}, '${estado}')`)
    await hacer(`insert into hallazgos (id, visita_id, tipo, severidad, titulo, descripcion) values ('${averia}', '${vieja}', 'averia', 'media', 't', 'd')`)
    await hacer(`insert into cotizaciones (id, numero, sistema_id, hallazgo_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, vence) values ('${aceptada}', 'COT-1', '${casa}', '${averia}', 'DOP', '[]', 1, 0, 1, 'm', 'aceptada', '2026-03-01')`)
    const filas = async (consulta: string) => (await x.bd.execute(sql.raw(consulta))).rows as Record<string, any>[]
    const antes = await filas('select id, programada, estado, cerrada from visitas order by id')

    await x.migrar(todas)

    // La que puso el sistema para dentro de tres meses queda deshecha: su fecha es la del próximo mantenimiento.
    expect(await filas('select id, programada, estado, cerrada from visitas order by id')).toEqual(antes.map((f) => (f.id === lejana ? { ...f, estado: 'cancelada' } : f)))
    const dias = await filas(`select id, (dia - (now() at time zone 'America/Santo_Domingo')::date) as falta, orden, tecnico_id, motivos, confirmada, dicho_desde from visitas`)
    const v = Object.fromEntries(dias.map((f) => [f.id, f]))
    const de = (i: string) => [v[i]!.falta, v[i]!.orden, v[i]!.tecnico_id]
    expect(de(porAviso!)).toEqual([1, 21 * 60 + 30, otra])
    expect(de(suelta!)).toEqual([2, 480, tecnico])
    expect(de(nueva!)).toEqual([30, 615, tecnico])
    expect(de(cerrada!)).toEqual([-3, 540, otra])
    expect(de(cancelada!)).toEqual([-5, 540, null])
    expect(de(tocada!)).toEqual([null, 0, tecnico])
    const [{ proxima, falta }] = await filas(`select proxima::text, (proxima - (now() at time zone 'America/Santo_Domingo')::date) as falta from visitas where id = '${vieja}'`) as [any]
    expect(falta).toBe(90)
    expect(Object.fromEntries(dias.map((f) => [f.id, f.motivos]))).toEqual({
      [vieja!]: [], [cerrada!]: [], [cancelada!]: [], [lejana!]: [],
      [porAviso!]: [`alerta:${aviso}:critica:0`, `solicitud:${pedida}`, `solicitud:${deOtra}`],
      [tocada!]: [`mantenimiento:${casa}:${proxima}`], [enCurso!]: [`mantenimiento:${casa}:${proxima}`],
      [enviada!]: [`cotizacion:${aceptada}`], [suelta!]: [`visita:${suelta}`], [nueva!]: [`visita:${nueva}`],
    })
    // Nadie dijo una hora al cliente ni confirmó: no se inventa.
    expect(dias.every((f) => f.confirmada === null && f.dicho_desde === null)).toBe(true)
    const hechos = await filas('select visita_id, tecnico_id, que, resueltos, cuando <= now() as pasado from hechos_visita order by visita_id, que')
    expect(hechos.map((h) => [h.visita_id, h.que, h.tecnico_id, h.resueltos, h.pasado])).toEqual([
      [cerrada, 'llegue', otra, null, true], [cerrada, 'termine', otra, [], true],
      [enCurso, 'llegue', tecnico, null, true],
      [enviada, 'llegue', tecnico, null, true], [enviada, 'termine', tecnico, [`cotizacion:${aceptada}`], true],
    ])
    await x.cerrar()
  })
})

describe('migración 0013', () => {
  it('las visitas sin enviar admiten «no revisado»; las enviadas y cerradas quedan como estaban', async () => {
    const x = await abrir()
    await x.migrar(hasta(12))
    const [cliente, casa] = [id(1), id(2)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${casa}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    // La hoja de entonces: la de hoy, sin la marca.
    const vieja = structuredClone(PLANTILLA) as Api.Plantilla
    vieja.version = 1
    for (const p of vieja.pasos) for (const c of p.campos) delete c.noRevisado
    const hojas: Record<string, unknown> = { programada: vieja, en_curso: vieja, pendiente_validacion: vieja, cerrada: vieja, otra: { ...vieja, id: 'otra-hoja' }, vacia: {}, sinPasos: { ...vieja, pasos: [] } }
    for (const [n, [clave, hoja]] of Object.entries(hojas).entries()) {
      await x.bd.execute(sql`insert into visitas (id, sistema_id, tipo, estado, plantilla, respuestas) values (${id(100 + n)}, ${casa}, 'preventiva', ${clave in { programada: 1, en_curso: 1, pendiente_validacion: 1, cerrada: 1 } ? clave : 'programada'}, ${JSON.stringify(hoja)}::jsonb, '{"bornes_ok": true}'::jsonb)`)
    }
    await x.migrar(todas)
    const filas = (await x.bd.execute(sql.raw('select plantilla, respuestas from visitas order by id'))).rows as { plantilla: unknown; respuestas: unknown }[]
    const [programada, enCurso, ...resto] = filas.map((f) => f.plantilla)
    expect(programada).toEqual(PLANTILLA)
    expect(enCurso).toEqual(PLANTILLA)
    expect(resto).toEqual(Object.values(hojas).slice(2))
    expect(filas.every((f) => (f.respuestas as { bornes_ok: boolean }).bornes_ok === true)).toBe(true)
    await x.cerrar()
  })
})

describe('migración 0014', () => {
  it('el contacto que había queda de principal y las cotizaciones siguen en su sistema', async () => {
    const x = await abrir()
    await x.migrar(hasta(13))
    const cliente = id(1), casa = id(2), cot = id(3)
    const hacer = (q: string) => x.bd.execute(sql.raw(q))
    await hacer(`insert into clientes (id, nombre, correo, telefono) values ('${cliente}', 'Cliente Ficticio', 'ficticio@ejemplo.test', '809-555-0100')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud, instalado) values ('${casa}', '${cliente}', 'Casa', 'hibrido', 'Naco', 18.47, -69.93, '2025-03-01')`)
    await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash, cliente_id) values ('${id(4)}', 'Cliente Ficticio', 'ficticio@ejemplo.test', 'cliente', 'x', '${cliente}')`)
    await hacer(`insert into cotizaciones (id, numero, sistema_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, vence) values ('${cot}', 'COT-0001', '${casa}', 'DOP', '[]', 0, 0, 0, 'Prueba', 'enviada', '2026-12-31')`)
    await x.migrar(todas)
    const filas = async (q: string) => (await hacer(q)).rows as Record<string, unknown>[]
    expect(await filas('select nombre, correo, telefono, contacto, contacto_que, desde from clientes')).toEqual([
      { nombre: 'Cliente Ficticio', correo: 'ficticio@ejemplo.test', telefono: '809-555-0100', contacto: null, contacto_que: null, desde: null },
    ])
    expect(await filas('select sistema_id, cliente_id, estado from cotizaciones')).toEqual([{ sistema_id: casa, cliente_id: null, estado: 'enviada' }])
    // Cuándo entró antes de esto no se sabe: no se inventa.
    expect(await filas('select ultima_entrada from usuarios')).toEqual([{ ultima_entrada: null }])
    // Una cotización es de un sistema o de un cliente: ni de los dos ni de nadie.
    for (const [s, c] of [['null', 'null'], [`'${casa}'`, `'${cliente}'`]]) await expect(hacer(`update cotizaciones set sistema_id = ${s}, cliente_id = ${c}`)).rejects.toThrow()
    await hacer(`update cotizaciones set sistema_id = null, cliente_id = '${cliente}'`)
    await x.cerrar()
  })
})

describe('migración 0015', () => {
  it('las cotizaciones ya enviadas se dan por vistas; los borradores, no', async () => {
    const x = await abrir()
    await x.migrar(hasta(14))
    const hacer = (q: string) => x.bd.execute(sql.raw(q))
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    const cotizar = (n: number, estado: string, enviada: string) => hacer(`insert into cotizaciones (id, numero, cliente_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, enviada, vence)
      values ('${id(n)}', 'COT-${n}', '${id(1)}', 'DOP', '[]', 0, 0, 0, 'Prueba', '${estado}', ${enviada}, '2026-12-31')`)
    await cotizar(2, 'enviada', `'2026-12-20T12:00:00Z'`)
    await cotizar(3, 'borrador', 'null')
    await cotizar(4, 'enviada', 'null')
    await x.migrar(hasta(15))
    expect((await hacer(`select numero, vista = enviada as vista from cotizaciones order by numero`)).rows).toEqual([{ numero: 'COT-2', vista: true }, { numero: 'COT-3', vista: null }, { numero: 'COT-4', vista: null }])
    await x.cerrar()
  })
})

describe('migración 0016', () => {
  it('lo que era «vista» pasa a entregada; de las enviadas antes de anotarlo no se dice nada', async () => {
    const x = await abrir()
    await x.migrar(hasta(14))
    const hacer = (q: string) => x.bd.execute(sql.raw(q)), enviada = `'2026-12-20T12:00:00Z'`
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    const cotizar = (n: number) => hacer(`insert into cotizaciones (id, numero, cliente_id, moneda, lineas, subtotal, impuesto, total, motivo, estado, enviada, vence)
      values ('${id(n)}', 'COT-${n}', '${id(1)}', 'DOP', '[]', 0, 0, 0, 'Prueba', 'enviada', ${enviada}, '2026-12-31')`)
    await cotizar(2)
    await x.migrar(hasta(15))
    for (const n of [3, 4]) {
      await cotizar(n)
      await hacer(`insert into registro (que, de, cuando, quien, antes) values ('enviada', '${id(n)}', ${enviada}, 'Oficina', '{"estado": "borrador", "vista": "2026-12-01T12:00:00Z"}')`)
    }
    await hacer(`update cotizaciones set vista = '2026-12-21T12:00:00Z' where id = '${id(4)}'`)
    await x.migrar(todas)
    expect((await hacer(`select numero, seguida, entregada = '2026-12-21T12:00:00Z' as entregada, vista from cotizaciones order by numero`)).rows).toEqual([
      { numero: 'COT-2', seguida: false, entregada: null, vista: null },
      { numero: 'COT-3', seguida: true, entregada: null, vista: null },
      { numero: 'COT-4', seguida: true, entregada: true, vista: null },
    ])
    expect((await hacer('select distinct antes from registro')).rows).toEqual([{ antes: { estado: 'borrador' } }])
    await x.cerrar()
  })
})

describe('migración 0017', () => {
  it('lo que ya había queda igual: sin reserva, sin soltar y sin decir si se arregló', async () => {
    const x = await abrir()
    await x.migrar(hasta(16))
    const hacer = (q: string) => x.bd.execute(sql.raw(q))
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${id(2)}', '${id(1)}', 'Casa', 'hibrido', 'Naco', 18.47, -69.93)`)
    await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash) values ('${id(3)}', 'Técnico Ficticio', 'ficticio@ejemplo.test', 'tecnico', 'x')`)
    await hacer(`insert into visitas (id, sistema_id, tipo, estado, tecnico_id, dia, plantilla) values ('${id(4)}', '${id(2)}', 'preventiva', 'en_curso', '${id(3)}', '2026-12-26', '{}')`)
    await hacer(`insert into hallazgos (id, visita_id, tipo, severidad, titulo, descripcion) values ('${id(5)}', '${id(4)}', 'averia', 'media', 't', 'd')`)
    await hacer(`insert into ausencias (id, tecnico_id, desde, hasta) values ('${id(6)}', '${id(3)}', '2026-12-28', '2026-12-28')`)
    await x.migrar(todas)
    expect((await hacer('select s.reserva_pct, v.soltada, v.quitados, h.queda, a.nota from sistemas s, visitas v, hallazgos h, ausencias a')).rows).toEqual([{ reserva_pct: null, soltada: null, quitados: [], queda: null, nota: null }])
    await x.cerrar()
  })
})

describe('migración 0018', () => {
  it('la tarifa que había se conserva, sin inventarle una fuente', async () => {
    const x = await abrir()
    await x.migrar(hasta(17))
    const hacer = (q: string) => x.bd.execute(sql.raw(q))
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud, tarifa_kwh) values ('${id(2)}', '${id(1)}', 'Casa', 'hibrido', 'Naco', 18.47, -69.93, 11.5)`)
    await x.migrar(todas)
    expect((await hacer('select tarifa_kwh, tarifa_fuente from sistemas')).rows).toEqual([{ tarifa_kwh: 11.5, tarifa_fuente: null }])
    await x.cerrar()
  })
})

describe('migración 0019', () => {
  it('los técnicos quedan sin teléfono ni provincias, y la tabla de documentos, vacía', async () => {
    const x = await abrir()
    await x.migrar(hasta(18))
    const hacer = (q: string) => x.bd.execute(sql.raw(q))
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${id(2)}', '${id(1)}', 'Casa', 'hibrido', 'Naco', 18.47, -69.93)`)
    await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash) values ('${id(3)}', 'Técnico Ficticio', 'ficticio@ejemplo.test', 'tecnico', 'x')`)
    await x.migrar(todas)
    expect((await hacer('select telefono, provincias from usuarios')).rows).toEqual([{ telefono: null, provincias: [] }])
    const poner = () => hacer(`insert into documentos (sistema_id, nombre, tipo, ve, formato, bytes, sha256, archivo, subido, subido_por, cliente_id) values ('${id(2)}', 'Plano', 'plano', 'todos', 'pdf', 1, 'x', 'x.pdf', now(), '${id(3)}', '${id(4)}')`)
    await poner()
    await expect(poner()).rejects.toThrow()
    // Se va quien lo subió y el documento se queda; se va el sistema y se va con él.
    await hacer(`delete from usuarios`)
    expect((await hacer('select subido_por from documentos')).rows).toEqual([{ subido_por: null }])
    await hacer(`delete from sistemas`)
    expect((await hacer('select * from documentos')).rows).toEqual([])
    await x.cerrar()
  })
})

describe('migración 0020', () => {
  it('lo que el servidor supuso al enviar se distingue de lo que dijo el técnico; de las fotos no se inventa cuándo llegaron', async () => {
    const x = await abrir()
    await x.migrar(hasta(19))
    const [cliente, sistema, tecnico, a, b, c, foto] = Array.from({ length: 7 }, (_, n) => id(n + 1))
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash) values ('${tecnico}', 'Técnico Ficticio', 'tecnico@ejemplo.test', 'tecnico', 'x')`)
    const [envio, antes] = ['2026-05-10T15:00:00.123Z', '2026-05-10T14:58:00Z']
    for (const v of [a, b, c]) await hacer(`insert into visitas (id, sistema_id, tipo, estado, tecnico_id, plantilla, respuestas, enviada) values ('${v}', '${sistema}', 'correctiva', 'pendiente_validacion', '${tecnico}', '{}', '{"cielo":"claro"}', '${envio}')`)
    const hecho = (n: number, v: string, cuando: string, nota = 'null') => hacer(`insert into hechos_visita (id, visita_id, tecnico_id, que, cuando, resueltos, nota, recibido) values ('${id(n)}', '${v}', '${tecnico}', 'termine', '${cuando}', '[]', ${nota}, '${envio}')`)
    await hecho(11, a!, envio); await hecho(12, b!, antes); await hecho(13, c!, envio, `'Falta el fusible'`)
    await hacer(`insert into fotos (id, visita_id, tipo, rotulo, tomada, sha256, archivo) values ('${foto}', '${a}', 'antes', '', '${antes}', 'x', 'x.jpg')`)

    await x.migrar(todas)

    const filas = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, any>[]
    expect((await filas('select visita_id, dijo from hechos_visita order by id')).map((h) => [h.visita_id, h.dijo])).toEqual([[a, 'nadie'], [b, 'tecnico'], [c, 'tecnico']])
    expect(await filas('select distinct respuestas, respondidas, terminada, llego, aparte_de from visitas')).toEqual([{ respuestas: { cielo: 'claro' }, respondidas: {}, terminada: null, llego: null, aparte_de: null }])
    expect(await filas('select recibida, tomada is not null as tomada from fotos')).toEqual([{ recibida: null, tomada: true }])
    await x.cerrar()
  })
})

describe('migración 0021', () => {
  it('las fotos de una visita siguen siendo suyas, y ninguna visita cerrada vuelve a la agenda', async () => {
    const x = await abrir()
    await x.migrar(hasta(20))
    const [cliente, sistema, visita, foto] = [id(1), id(2), id(3), id(4)]
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud, red) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69, '{"fases":1}')`)
    await hacer(`insert into visitas (id, sistema_id, tipo, estado, dia, motivos, plantilla) values ('${visita}', '${sistema}', 'correctiva', 'cerrada', '2026-02-01', '["visita:${visita}"]', '{}')`)
    await hacer(`insert into fotos (id, visita_id, tipo, rotulo, tomada, sha256, archivo) values ('${foto}', '${visita}', 'antes', 'r', '2026-02-01', 'x', 'a.jpg')`)

    await x.migrar(todas)

    const una = async (consulta: string) => (await x.bd.execute(sql.raw(consulta))).rows[0]
    expect(await una('select visita_id, sistema_id, pieza from fotos')).toEqual({ visita_id: visita, sistema_id: null, pieza: null })
    expect(await una('select sin_resolver from visitas')).toEqual({ sin_resolver: false })
    expect(await una('select red_puesta, creado_por, red from sistemas')).toEqual({ red_puesta: null, creado_por: null, red: { fases: 1 } })
    // O es de una visita o de una pieza: ni de las dos ni de ninguna.
    for (const [v, s, p] of [['null', 'null', 'null'], [`'${visita}'`, `'${sistema}'`, `'salida'`], ['null', `'${sistema}'`, 'null']]) {
      await expect(hacer(`insert into fotos (visita_id, sistema_id, pieza, tipo, rotulo, tomada, sha256, archivo) values (${v}, ${s}, ${p}, 'otro', '', now(), 'x', 'b.jpg')`)).rejects.toThrow()
    }
    // La del sistema es una sola por forma, aunque no tenga usuario.
    const dibuja = () => hacer(`insert into dibujos (sistema_id, forma, cuando) values ('${sistema}', 'alta', now())`)
    await dibuja()
    await expect(dibuja()).rejects.toThrow()
    await x.cerrar()
  })
})

describe('migración 0022', () => {
  it('los días ya sumados se quedan como estaban: nadie contó lo que fue de la calle a la batería', async () => {
    const x = await abrir()
    await x.migrar(hasta(21))
    const [cliente, sistema] = [id(1), id(2)]
    const hacer = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    await hacer(`insert into diarios (sistema_id, dia, pv, carga_bateria, cobertura) values ('${sistema}', '2026-02-01', 10, 4, 1)`)
    await x.migrar(todas)
    expect(await hacer('select pv, carga_bateria, bateria_de_calle, cobertura from diarios')).toEqual([{ pv: 10, carga_bateria: 4, bateria_de_calle: null, cobertura: 1 }])
    await x.cerrar()
  })
})

describe('migración 0023', () => {
  it('quien tuvo una visita la dejó, como tarde, al enviarse, y el sol de los días guardados no pasa de lo que dieron los paneles', async () => {
    const x = await abrir()
    await x.migrar(hasta(22))
    const [cliente, sistema, v1, v2, v3, u1, u2] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)]
    const hacer = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    const visita = (v: string, tuvieron: string, enviada: string) => hacer(`insert into visitas (id, sistema_id, tipo, estado, dia, motivos, plantilla, tuvieron, enviada) values ('${v}', '${sistema}', 'correctiva', 'programada', '2026-02-01', '[]', '{}', '${tuvieron}', ${enviada})`)
    await visita(v1, `["${u1}", "${u2}"]`, `'2026-02-01T18:00:00Z'`)
    await visita(v2, `["${u1}"]`, 'null')
    await visita(v3, '[]', 'null')
    await hacer(`insert into diarios (sistema_id, dia, pv, carga, origen_solar, origen_bateria, origen_red, cobertura) values ('${sistema}', '2026-02-01', 2, 10, 6, 3, 1, 1), ('${sistema}', '2026-02-02', 9, 10, 6, 3, 1, 1), ('${sistema}', '2026-02-03', null, 10, 6, 3, 1, 1), ('${sistema}', '2026-02-04', 5, null, null, null, null, 1)`)
    await x.migrar(todas)
    const filas = await hacer('select id, dejaron from visitas order by id') as { dejaron: Record<string, string> }[]
    expect(filas[0]!.dejaron).toEqual({ [u1]: '2026-02-01T18:00:00.000Z', [u2]: '2026-02-01T18:00:00.000Z' })
    // Sin fecha de nada, desde ahora: tiene una semana.
    expect(Math.abs(Date.parse(filas[1]!.dejaron[u1]!) - Date.now())).toBeLessThan(10 * 60_000)
    expect(filas[2]!.dejaron).toEqual({})
    expect((await hacer('select origen_solar, origen_bateria, origen_red, generador, regla from diarios order by dia')).map((d) => Object.values(d))).toEqual([[2, 3, 1, null, null], [6, 3, 1, null, null], [0, 3, 1, null, null], [null, null, null, null, null]])
    await x.cerrar()
  })
})

describe('migraciones 0024 a 0026', () => {
  it('con un inversor, sus lecturas no se tocan; una línea de doce son doce, y lo anotado de cada uno le sigue', async () => {
    const x = await abrir()
    await x.migrar(hasta(23))
    const hacer = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, unknown>[]
    const [cliente, casa, nave, inv, panel, viejo, linea, otro, paneles, string, suelto, foto, cambio] = Array.from({ length: 13 }, (_, n) => id(n + 1)) as [string, string, string, string, string, string, string, string, string, string, string, string, string]
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${casa}', '${cliente}', 'Casa', 'hibrido', 'Naco', 18, -69), ('${nave}', '${cliente}', 'Nave', 'inyeccion', 'Haina', 18, -69)`)
    const equipo = (i: string, s: string, tipo: string, n: number, orden: number, serie: string | null, mas = 'null, null') => `('${i}', '${s}', '${tipo}', 'M', 'X', ${n}, ${serie ? `'${serie}'` : 'null'}, ${orden}, ${mas})`
    await hacer(`insert into equipos (id, sistema_id, tipo, marca, modelo, cantidad, serie, orden, retirado, reemplaza_a) values ${[
      equipo(inv, casa, 'inversor', 1, 0, 'S-1'), equipo(panel, casa, 'panel', 12, 1, null),
      // Doce iguales que un día sustituyeron a otros, y uno distinto detrás.
      equipo(viejo, nave, 'inversor', 12, 0, null, "'2026-01-01', null"), equipo(linea, nave, 'inversor', 12, 0, 'N-1', `null, '${viejo}'`), equipo(otro, nave, 'inversor', 1, 1, 'N-2'), equipo(paneles, nave, 'panel', 90, 2, null),
    ].join()}`)
    await hacer(`insert into strings (id, sistema_id, mppt, nombre, panel_id, en_serie) values ('${string}', '${casa}', 1, 'Uno', '${panel}', 12), ('${suelto}', '${nave}', 1, 'Uno', '${paneles}', 15)`)
    await hacer(`insert into links (link_id, clave_hash, codigo_hash, sistema_id) values ('EL-AAAA-0001', 'x', 'x', '${casa}'), ('EL-AAAA-0002', 'x', 'x', '${nave}'), ('EL-AAAA-0003', 'x', 'x', null)`)
    await hacer(`insert into crudo (sistema_id, ts, origen, valores, fallidas) select '${casa}', '2026-02-01T12:00:00Z'::timestamptz + g * interval '5 seconds', 'real', jsonb_build_object('pv.potencia', g, 'pv.1.tension', 300.5), '[]' from generate_series(1, 200) g`)
    await hacer(`insert into cubos (sistema_id, ts, origen, pv, contadores, medidas) select '${casa}', '2026-02-01T12:00:00Z'::timestamptz + g * interval '5 minutes', 'real', g, jsonb_build_object('energia.hoy.pv', g), '{}' from generate_series(1, 200) g`)
    await hacer(`insert into ultimos (sistema_id, ts, origen, ritmo, fallidas, valores) values ('${casa}', '2026-02-01T12:30:00Z', 'real', 5, '[]', '{"pv.potencia": [200, 1]}')`)
    await hacer(`insert into diarios (sistema_id, dia, pv, carga, cobertura, origen) values ('${casa}', '2026-02-01', 20.5, 11, 0.9, 'real')`)
    const pieza = (k: number) => `inversor:${viejo}:${k}`
    await hacer(`insert into cambios_instalacion (id, sistema_id, cambio, cuando, recibido, quien) values ('${cambio}', '${nave}', '${JSON.stringify({ que: 'armar', piezas: [1, 2, 12].map((k) => ({ id: pieza(k) })), cables: [{ id: `${pieza(12)}>salidas:respaldo` }] })}', now(), now(), 'X')`)
    await hacer(`insert into dibujos (sistema_id, forma, cuando, sitios) values ('${nave}', 'alta', now(), '${JSON.stringify({ [pieza(1)]: [0, 0], [pieza(11)]: [1, 1] })}')`)
    await hacer(`insert into fotos (id, sistema_id, pieza, tipo, rotulo, tomada, sha256, archivo) values ('${foto}', '${nave}', '${pieza(3)}', 'otro', '', now(), 'x', 'a.jpg')`)
    await hacer(`insert into alertas (sistema_id, codigo, asunto, clase, gravedad, titulo, detalle, desde) values ('${casa}', 'inversor_caliente', 'inversor_caliente', 'equipo', 'aviso', 'X', 'Y', now())`)
    const leidas = async () => Promise.all(['crudo', 'cubos', 'ultimos', 'diarios'].map((t) => hacer(`select md5(string_agg(y::text, '|' order by y::text)) h, count(*)::int n from (select to_jsonb(x) - array['van', 'pv_estimado', 'bateria_estimada', 'planta'] y from ${t} x) z`)))
    const antes = await leidas()

    await x.migrar(todas)

    expect(await leidas()).toEqual(antes)
    expect(antes.map(([f]) => f!.n)).toEqual([200, 200, 1, 1])
    // Lo nuevo nace vacío: había uno solo, y nada de lo suyo se copia a otra parte.
    for (const [de, columnas] of [['cubos', ['van', 'pv_estimado']], ['diarios', ['van', 'pv_estimado', 'bateria_estimada']], ['alertas', ['afectados']], ['ultimos', ['planta']], ['sistemas', ['varios_desde', 'historia_de']]] as const) expect(await hacer(`select count(*)::int n from ${de} where ${columnas.map((c) => `${c} is not null`).join(' or ')}`)).toEqual([{ n: 0 }])
    for (const de of ['crudo', 'cubos', 'ultimos', 'diarios']) expect(await hacer(`select count(*)::int n from ${de}_inversor`)).toEqual([{ n: 0 }])
    // El mismo cálculo que hace el servidor.
    const n = (k: number) => (k === 1 ? linea : gemelo(linea, k)), dibujada = (k: number) => `inversor:${k === 1 ? viejo : n(k)}`
    expect((await hacer(`select id, tipo, cantidad, serie, orden from equipos where sistema_id = '${nave}' and retirado is null order by orden`)).map((f) => Object.values(f))).toEqual([
      ...Array.from({ length: 12 }, (_, i) => [n(i + 1), 'inversor', 1, i ? null : 'N-1', i]), [otro, 'inversor', 1, 'N-2', 12], [paneles, 'panel', 90, null, 13],
    ])
    expect(await hacer(`select cantidad from equipos where id = '${viejo}'`)).toEqual([{ cantidad: 12 }])
    expect(await hacer(`select id, inversor_id from strings order by id`)).toEqual([{ id: string, inversor_id: inv }, { id: suelto, inversor_id: null }])
    expect(await hacer('select link_id, canal, inversor_id from link_inversores')).toEqual([{ link_id: 'EL-AAAA-0001', canal: 0, inversor_id: inv }])
    expect((await hacer('select cambio from cambios_instalacion'))[0]!.cambio).toEqual({ que: 'armar', piezas: [1, 2, 12].map((k) => ({ id: dibujada(k) })), cables: [{ id: `${dibujada(12)}>salidas:respaldo` }] })
    expect((await hacer('select sitios from dibujos'))[0]!.sitios).toEqual({ [dibujada(1)]: [0, 0], [dibujada(11)]: [1, 1] })
    expect(await hacer('select pieza from fotos')).toEqual([{ pieza: dibujada(3) }])
    expect(await hacer('select bool_or(con_pinza) p from equipos')).toEqual([{ p: false }])
    await x.cerrar()
  })
})

describe('migración 0033', () => {
  it('las cuentas de oficina que había siguen dando accesos, también las que no lo tienen ahora; las demás no', async () => {
    const x = await abrir()
    await x.migrar(hasta(32))
    const hacer = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows
    await hacer(`insert into clientes (id, nombre) values ('${id(1)}', 'Cliente Ficticio')`)
    for (const [n, rol, fuera] of [[2, 'administrador', 'null'], [3, 'administrador', `'2026-02-01'`], [4, 'tecnico', 'null'], [5, 'cliente', 'null']] as const) {
      await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash, cliente_id, sin_acceso) values ('${id(n)}', 'Persona Ficticia', 'p${n}@ejemplo.test', '${rol}', 'x', ${rol === 'cliente' ? `'${id(1)}'` : 'null'}, ${fuera})`)
    }
    await x.migrar(todas)
    expect((await hacer('select rol, da_accesos from usuarios order by id')).map((f) => Object.values(f as object))).toEqual([['administrador', true], ['administrador', true], ['tecnico', false], ['cliente', false]])
    // Lo que se dé de alta después sin decirlo no da accesos.
    await hacer(`insert into usuarios (nombre, correo, rol, clave_hash) values ('Nueva', 'n@ejemplo.test', 'administrador', 'x')`)
    expect(Object.values((await hacer(`select da_accesos from usuarios where correo = 'n@ejemplo.test'`))[0] as object)).toEqual([false])
    await x.cerrar()
  })
})

describe('migración 0036', () => {
  it('los avisos guardados y las visitas que copiaron su título pasan al lenguaje de ahora; lo escrito por una persona no', async () => {
    const x = await abrir()
    await x.migrar(hasta(35))
    const hacer = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows
    const cliente = id(1), sistema = id(2)
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    await hacer(`insert into sistemas (id, cliente_id, nombre, tipo, sector, latitud, longitud) values ('${sistema}', '${cliente}', 'Viejo', 'hibrido', 'Naco', 18, -69)`)
    // [n, código, asunto, título, detalle, terminado]
    const avisos: [number, string, string, string, string, boolean][] = [
      [10, 'red.sin_red', 'apagon', 'Se fue la luz', 'No tienes que hacer nada.', false],
      [11, 'red.sin_red', 'apagon', 'Se fue la luz', 'No tienes que hacer nada.', true],
      [12, 'red.voltaje', 'voltaje_calle', 'La luz de la calle llega mal', 'El voltaje está fuera de lo normal. No tienes que hacer nada.', true],
      [13, 'red.suelto', 'suelto_de_calle', 'Hay luz en la calle, pero el inversor va por su cuenta', 'Si sigue así, escríbenos.', true],
      [14, 'bateria_caliente', 'bateria_caliente', 'La batería está muy caliente', 'Que tenga aire y no le dé el sol.', true],
      [15, 'inversor_caliente', 'inversor_caliente', 'Inversor caliente', 'Revisa que tenga ventilación libre.', true],
      [16, 'inversor_sin_lectura', 'aviso_equipo', 'Inversor 1 y Inversor 2 no contestan', 'Los demás sí. Lo que produzca no está en el total.', true],
      [17, 'red.golpe', 'aviso_equipo', 'Inestabilidad en la red', '1 salto de tensión de 9.0 V, sin que la casa cambiara lo que gasta. A 3:10 pm el inversor se soltó de la calle.', true],
      [18, 'sin_comunicacion', 'sin_conexion', 'Sin conexión con tu sistema', 'No nos llegan datos. Revisa el internet de la casa.', true],
    ]
    for (const [n, codigo, asunto, titulo, detalle, fin] of avisos) {
      await hacer(`insert into alertas (id, sistema_id, codigo, asunto, clase, gravedad, titulo, detalle, desde, hasta) values ('${id(n)}', '${sistema}', '${codigo}', '${asunto}', 'red', 'aviso', '${titulo}', '${detalle}', '2026-02-01T10:00:00Z', ${fin ? `'2026-02-01T11:00:00Z'` : 'null'})`)
    }
    // [n, aviso, motivo]
    const visitas: [number, number | null, string][] = [
      [30, 10, 'Se fue la luz'], [31, 14, 'La batería está muy caliente'], [32, 11, 'Se fue la luz. Vas con el sol y la batería hasta las 8:00 pm'],
      [33, 13, 'Hay luz en la calle, pero la casa va con el sol'], [34, 11, 'Se fue la luz anoche y la nevera se apagó'], [35, null, 'Se fue la luz'],
    ]
    for (const [n, aviso, motivo] of visitas) {
      await hacer(`insert into visitas (id, sistema_id, tipo, estado, programada, cerrada, plantilla, alerta_id, motivo) values ('${id(n)}', '${sistema}', 'correctiva', 'cerrada', '2026-02-01', '2026-02-02', '{}', ${aviso ? `'${id(aviso)}'` : 'null'}, '${motivo}')`)
    }
    const plantilla = JSON.stringify({ ayuda: 'Sin luz de la calle, marca «No medido».', titulo: 'El voltaje de la calle está fuera de lo normal', otro: 'Lo escrito' })
    await hacer(`update visitas set plantilla = '${plantilla}' where id = '${id(30)}'`)
    await hacer(`insert into hallazgos (id, visita_id, tipo, severidad, titulo, descripcion) values ('${id(40)}', '${id(30)}', 'otro', 'media', 'Las cargas se apagaron al faltar la calle', ''), ('${id(41)}', '${id(30)}', 'otro', 'media', 'Se fue la luz al faltar la calle, dice', '')`)
    await x.migrar(todas)

    expect((await hacer('select titulo, detalle from alertas order by id')).map((f) => Object.values(f as object))).toEqual([
      ['Sin red eléctrica', 'No tienes que hacer nada.'],
      ['Corte de red', 'No tienes que hacer nada.'],
      ['Tensión de red fuera de rango', 'La tensión está fuera del rango normal. No tienes que hacer nada.'],
      ['Inversor desconectado de la red', 'Si sigue así, escríbenos.'],
      ['Temperatura alta en la batería', 'Revisa que esté ventilada y sin sol directo.'],
      ['Temperatura alta en el inversor', 'Revisa que esté ventilado.'],
      ['Inversor 1 y Inversor 2 sin comunicación', 'Los demás sí responden. Lo que produzca no está en el total.'],
      ['Inestabilidad en la red', '1 salto de tensión de 9.0 V, sin cambios en el consumo. A 3:10 pm el inversor se desconectó de la red.'],
      ['Sin conexión con tu sistema', 'No nos llegan datos. Revisa el internet de la casa.'],
    ])
    expect((await hacer('select motivo from visitas order by id')).map((f) => (f as { motivo: string }).motivo)).toEqual([
      'Sin red eléctrica', 'Temperatura alta en la batería', 'Sin red eléctrica. Con energía solar y la batería hasta las 8:00 pm',
      'Hay red, pero el inversor no está conectado. Con energía solar', 'Se fue la luz anoche y la nevera se apagó', 'Se fue la luz',
    ])
    expect((await hacer(`select plantilla from visitas where id = '${id(30)}'`))[0]).toEqual({ plantilla: { ayuda: 'Sin red eléctrica, marca «No medido».', titulo: 'Tensión de red fuera de rango', otro: 'Lo escrito' } })
    expect((await hacer('select titulo from hallazgos order by id')).map((f) => (f as { titulo: string }).titulo)).toEqual(['Las cargas se apagaron al faltar la red', 'Se fue la luz al faltar la calle, dice'])
    await x.cerrar()
  })
})

describe('migración 0043', () => {
  it('lo callado pasa a la regla general, y el teléfono pasa a ser su sesión', async () => {
    const x = await abrir()
    await x.migrar(hasta(42))
    const hacer = async (texto: string) => void (await x.bd.execute(sql.raw(texto)))
    const filas = async (texto: string) => (await x.bd.execute(sql.raw(texto))).rows as Record<string, any>[]
    const [cliente, c, tecnico, oficina] = [1, 2, 3, 4].map(id)
    await hacer(`insert into clientes (id, nombre) values ('${cliente}', 'Cliente Ficticio')`)
    for (const [u, rol, suyo] of [[c, 'cliente', `'${cliente}'`], [tecnico, 'tecnico', 'null'], [oficina, 'administrador', 'null']] as const) {
      await hacer(`insert into usuarios (id, nombre, correo, rol, clave_hash, cliente_id) values ('${u}', 'Ficticio', '${rol}@ejemplo.test', '${rol}', 'x', ${suyo})`)
    }
    const callados = (u: string, valor: string) => hacer(`insert into preferencias (usuario_id, clave, valor, puesta) values ('${u}', 'avisos.callados', '${valor}', now())`)
    await callados(c!, '{"canales": ["apagones", "visitas", "inventado"]}')
    await callados(tecnico!, '{"canales": []}')
    await callados(oficina!, '{"canales": ["fallas"]}')
    const aparato = (ficha: string, u: string, sesion: string, puesto: string) => hacer(`insert into aparatos (ficha, usuario_id, sesion, plataforma, puesto) values ('${ficha}', '${u}', '${sesion}', 'android', '${puesto}')`)
    await aparato('ficha-vieja', c!, 's1', '2026-12-01')
    await aparato('ficha-nueva', c!, 's1', '2026-12-02')
    await aparato('ficha-otra', oficina!, 's2', '2026-12-01')

    await x.migrar(todas)

    expect(await filas('select usuario_id, general, noche from avisos_ajustes order by usuario_id')).toEqual([
      { usuario_id: c, general: { nivel: 'todo', cambios: { apagones: 'no', visitas: 'no' }, noche: false }, noche: { desde: 1260, hasta: 420 } },
      { usuario_id: oficina, general: { nivel: 'grave', cambios: { fallas: 'no' }, noche: false }, noche: { desde: 1260, hasta: 420 } },
    ])
    expect((await filas('select ficha, sesion from aparatos order by sesion')).map((f) => [f.sesion, f.ficha])).toEqual([['s1', 'ficha-nueva'], ['s2', 'ficha-otra']])
    await hacer(`insert into aparatos (ficha, usuario_id, sesion, plataforma, puesto) values (null, '${c}', 's3', 'android', now()), (null, '${c}', 's4', 'android', now())`)
    // Con la cuenta se va lo suyo.
    await hacer(`delete from usuarios where id = '${oficina}'`)
    expect(await filas('select * from avisos_ajustes')).toHaveLength(1)
    await x.cerrar()
  })
})
