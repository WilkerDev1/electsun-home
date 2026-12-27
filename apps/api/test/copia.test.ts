/**
 * La copia de seguridad y su vuelta, con datos inventados. Siempre en la base embebida; en PostgreSQL además si hay
 * Docker: en el servidor de `PRUEBAS_PG` o, sin él, en un contenedor propio que se borra al terminar.
 */
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import mqtt from 'mqtt'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { docker } from '../../../scripts/docker.ts'
import { hacerCopia, limpiar, restaurar, type Lugar, type Manifiesto } from '../../../scripts/copia.ts'
import { abrirCruda } from '../src/bd/cruda.ts'
import * as t from '../src/bd/esquema.ts'
import { leerConfig } from '../src/config.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { crearServidor } from '../src/servidor.ts'
import { ALTA, CLAVE } from './ayuda.ts'

const raiz = mkdtempSync(join(tmpdir(), 'electsun-copia-'))
afterAll(() => rmSync(raiz, { recursive: true, force: true }))
let n = 0
const lugar = (url?: string, datos = join(raiz, `datos-${++n}`)): Lugar => ({ datos, url, copias: join(raiz, `copias-${++n}`) })

async function servidor(l: Lugar) {
  const config = { ...leerConfig({ DATOS_DIR: l.datos, MQTT_PUERTO: '0', MODO_DEMO: '1', CLAVE_ALTA: ALTA, EMULADOR_URL: 'http://127.0.0.1:9' }), databaseUrl: l.url }
  return crearServidor(config, { ahora: () => new Date('2026-12-26T16:00:00Z'), tareas: false })
}
async function sembrado(l: Lugar) {
  const s = await servidor(l)
  await sembrar(s.ctx, { claveDemo: CLAVE, dias: 3 })
  await contados(s, l)
  return s
}

type Servidor = Awaited<ReturnType<typeof servidor>>
/** Dos cosas contadas desde la app: una con su foto y otra sin ninguna, que no nombra ningún archivo. */
async function contados(s: Servidor, l: Lugar) {
  const foto = Buffer.from('foto de prueba'), uno = { quien: 'Persona Ficticia', rol: 'tecnico' as const, texto: 'Prueba', pantalla: '/', cuando: s.ctx.ahora(), recibido: s.ctx.ahora(), errores: [], aparato: { agente: '', ancho: 390, alto: 844, tema: 'dia' as const, conSenal: true, version: 'sin versión' } }
  mkdirSync(join(l.datos, 'problemas'), { recursive: true })
  writeFileSync(join(l.datos, 'problemas', 'prueba.jpg'), foto)
  await s.ctx.bd.insert(t.problemas).values([{ ...uno, id: idDemo('problema:con'), archivo: 'prueba.jpg', sha256: createHash('sha256').update(foto).digest('hex') }, { ...uno, id: idDemo('problema:sin') }]).onConflictDoNothing()
}
const LINK = { linkId: 'EL-PRUE-0001', clave: 'clave-del-link', codigo: '123456' }
const casa = idDemo('casa-hibrida')

async function pedir(s: Servidor, method: 'GET' | 'POST', url: string, x: { token?: string; cuerpo?: object; cabeceras?: Record<string, string> } = {}) {
  const r = await s.app.inject({
    method, url: `/api${url}`, payload: x.cuerpo && JSON.stringify(x.cuerpo),
    headers: { ...(x.token && { authorization: `Bearer ${x.token}` }), ...(x.cuerpo && { 'content-type': 'application/json' }), ...x.cabeceras },
  })
  return { estado: r.statusCode, cuerpo: r.json() as Record<string, string> }
}
async function conectaElLink(s: Servidor) {
  const c = await mqtt.connectAsync(`mqtt://127.0.0.1:${s.broker.puerto}`, { username: LINK.linkId, password: LINK.clave, clientId: LINK.linkId, reconnectPeriod: 0 })
  expect(c.connected).toBe(true)
  await c.endAsync()
  await s.broker.vaciar()
}
/** Antes de copiar: una sesión que entra, un enlace para poner la clave sin usar y un Link dado de alta, vinculado y que conecta. */
async function abrirPuertas(s: Servidor) {
  const token = (await pedir(s, 'POST', '/sesion/demo', { cuerpo: { rol: 'administrador' } })).cuerpo.token!
  expect((await pedir(s, 'GET', '/yo', { token })).estado).toBe(200)
  const acceso = await pedir(s, 'POST', `/sistemas/${casa}/acceso`, { token })
  expect(acceso.estado).toBe(200)
  expect((await pedir(s, 'POST', '/links/alta', { cuerpo: LINK, cabeceras: { 'x-clave-alta': ALTA } })).estado).toBe(200)
  expect((await pedir(s, 'POST', `/sistemas/${casa}/vinculo`, { token, cuerpo: { linkId: LINK.linkId, codigo: LINK.codigo, metodo: 'manual' } }))).toMatchObject({ estado: 200 })
  await conectaElLink(s)
  return { token, codigo: new URL(acceso.cuerpo.enlace!).searchParams.get('c')! }
}
/** Después de restaurar: ni la sesión ni el enlace valen; la clave de la cuenta y el Link, sí. */
async function comprobarPuertas(l: Lugar, p: Awaited<ReturnType<typeof abrirPuertas>>) {
  const s = await servidor(l)
  try {
    expect((await pedir(s, 'GET', '/yo', { token: p.token })).estado).toBe(401)
    expect((await pedir(s, 'POST', '/acceso', { cuerpo: { codigo: p.codigo, clave: 'otra-clave-distinta' } })).estado).toBeGreaterThanOrEqual(400)
    expect((await pedir(s, 'POST', '/sesion', { cuerpo: { correo: 'admin@demo.electsun.test', clave: CLAVE } })).estado).toBe(200)
    await conectaElLink(s)
  } finally { await s.cerrar() }
  expect(await sql(l, `select sistema_id::text as s from links where link_id = '${LINK.linkId}'`)).toEqual([{ s: casa }])
}
/** Lo que debe quedar al restaurar: todo menos lo que no vuelve. */
const sinPuertas = <T>(x: Record<string, T[]>) => ({ ...x, sesiones: [] as T[], accesos: [] as T[] })

/** Cada fila de cada tabla, tal como la escribe la base: para comparar contenidos, no solo cuentas. */
async function contenido(l: Lugar) {
  const bd = await abrirCruda({ url: l.url, carpeta: join(l.datos, 'bd') })
  try {
    const tablas = await bd.consultar<{ t: string }>(`select table_name as t from information_schema.tables where table_schema = 'public' order by 1`)
    const x: Record<string, string[]> = {}
    for (const { t } of tablas) x[t] = (await bd.consultar<{ f: string }>(`select row_to_json(x)::text as f from public."${t}" x`)).map((r) => r.f).sort()
    return x
  } finally { await bd.cerrar() }
}
async function sql(l: Lugar, consulta: string) {
  const bd = await abrirCruda({ url: l.url, carpeta: join(l.datos, 'bd') })
  try { return await bd.consultar<Record<string, string>>(consulta) } finally { await bd.cerrar() }
}
const archivosDe = (l: Lugar) => ['fotos', 'documentos', 'problemas'].flatMap((c) =>
  (existsSync(join(l.datos, c)) ? readdirSync(join(l.datos, c)) : []).map((f) => `${c}/${f} ${readFileSync(join(l.datos, c, f)).toString('base64')}`)).sort()
const sobras = (carpeta: string) => readdirSync(carpeta).filter((f) => f.startsWith('.') || f.endsWith('.parcial'))
const modo = (f: string) => statSync(f).mode & 0o777

/** La misma copia con algo cambiado por dentro. */
function retocar(copia: string, cambio: (carpeta: string, m: Manifiesto) => void) {
  const carpeta = mkdtempSync(join(raiz, 'retoque-')), salida = `${carpeta}.tar.gz`
  expect(spawnSync('tar', ['-xzf', copia, '-C', carpeta]).status).toBe(0)
  const m = JSON.parse(readFileSync(join(carpeta, 'manifiesto.json'), 'utf8')) as Manifiesto
  cambio(carpeta, m)
  writeFileSync(join(carpeta, 'manifiesto.json'), JSON.stringify(m))
  expect(spawnSync('tar', ['-czf', salida, '-C', carpeta, '.']).status).toBe(0)
  return salida
}

describe('con la base embebida', () => {
  const origen = lugar()
  let copia = '', m: Manifiesto, filas: Awaited<ReturnType<typeof contenido>>, ficheros: string[]
  let puertas: Awaited<ReturnType<typeof abrirPuertas>>

  beforeAll(async () => {
    const s = await sembrado(origen)
    puertas = await abrirPuertas(s).finally(() => s.cerrar())
    ;({ archivo: copia, manifiesto: m } = await hacerCopia(origen))
    filas = await contenido(origen)
    ficheros = archivosDe(origen)
  }, 120_000)

  it('lleva la fecha, la migración, las filas y la huella de cada archivo, y solo la lee quien la hizo', () => {
    expect([modo(copia), modo(origen.copias)]).toEqual([0o600, 0o700])
    expect(Date.parse(m.creada)).toBeGreaterThan(0)
    expect(m).toMatchObject({ base: 'pglite', problemas: [] })
    expect(m.migracion).toMatch(/^\d{4}_/)
    expect(m.filas).toEqual(Object.fromEntries(Object.entries(filas).map(([t, f]) => [t, f.length])))
    expect(m.archivos.length).toBe(ficheros.length)
    expect(m.archivos.length).toBeGreaterThan(3)
    expect(m.archivos.every((a) => /^[0-9a-f]{64}$/.test(a.sha256))).toBe(true)
    expect(sobras(origen.copias)).toEqual([])
    const lista = spawnSync('tar', ['-tzf', copia], { encoding: 'utf8' }).stdout
    expect(lista).not.toMatch(/\.env|identidad|demo\.json/)
  })

  it('ida y vuelta: queda lo mismo, sin las sesiones ni los enlaces pendientes, y el Link sigue conectando', async () => {
    expect(Math.min(m.filas.sesiones!, m.filas.accesos!)).toBeGreaterThan(0)
    const destino = lugar()
    const r = await restaurar(copia, destino)
    expect(r.previa).toBeUndefined()
    expect(await contenido(destino)).toEqual(sinPuertas(filas))
    expect(archivosDe(destino)).toEqual(ficheros)
    expect(sobras(destino.copias)).toEqual([])
    await comprobarPuertas(destino, puertas)
  }, 90_000)

  it('de un servidor a otro, con las sesiones: nadie tiene que volver a entrar', async () => {
    const destino = lugar()
    await restaurar(copia, destino, { sesiones: true })
    expect(await contenido(destino)).toEqual(filas)
  }, 90_000)

  it('cortada a medias: no vale y no toca nada', async () => {
    const cortada = join(raiz, 'cortada.tar.gz')
    writeFileSync(cortada, readFileSync(copia))
    truncateSync(cortada, Math.floor(statSync(cortada).size / 2))
    const destino = lugar()
    await expect(restaurar(cortada, destino)).rejects.toThrow(/cortada/)
    expect(existsSync(destino.datos)).toBe(false)
    expect(sobras(destino.copias)).toEqual([])
  })

  it('una huella cambiada o un archivo que falta: tampoco', async () => {
    const uno = join('archivos', m.archivos[0]!.ruta)
    const casos: [RegExp, (c: string, x: Manifiesto) => void][] = [
      [/ha cambiado/, (c) => appendFileSync(join(c, uno), 'x')],
      [/ha cambiado/, (c) => appendFileSync(join(c, 'base.tar'), 'x')],
      [/falta archivos/, (c) => unlinkSync(join(c, uno))],
      [/ruta no admitida/, (_c, x) => { x.archivos[0]!.ruta = 'fotos/../../fuera' }],
      [/no conoce/, (_c, x) => { x.migraciones.push(9_999_999_999_999); x.migracion = 'la_del_futuro' }],
    ]
    for (const [error, cambio] of casos) {
      const destino = lugar()
      await expect(restaurar(retocar(copia, cambio), destino)).rejects.toThrow(error)
      expect(existsSync(destino.datos)).toBe(false)
    }
  }, 90_000)

  it('con datos en el destino se niega; con --encima guarda antes lo que había', async () => {
    const destino = lugar()
    await restaurar(copia, destino)
    await sql(destino, `update clientes set nombre = 'Cliente Inventado Después'`)
    const despues = await contenido(destino)
    await expect(restaurar(copia, destino)).rejects.toThrow(/ya tiene datos/)
    expect(await contenido(destino)).toEqual(despues)

    const { previa } = await restaurar(copia, destino, { encima: true })
    expect(previa).toMatch(/electsun-antes-de-restaurar-[\d_-]+\.tar\.gz$/)
    expect(modo(previa!)).toBe(0o600)
    expect(await contenido(destino)).toEqual(sinPuertas(filas))
    // Y lo de antes se puede recuperar.
    const otro = lugar()
    await restaurar(previa!, otro)
    expect(await contenido(otro)).toEqual(sinPuertas(despues))
    expect(readdirSync(destino.datos).filter((f) => f.startsWith('bd.'))).toEqual([])
  }, 120_000)

  it('un sitio con solo archivos también cuenta como con datos', async () => {
    const destino = lugar()
    mkdirSync(join(destino.datos, 'fotos'), { recursive: true })
    writeFileSync(join(destino.datos, 'fotos', 'suelta.jpg'), 'x')
    await expect(restaurar(copia, destino)).rejects.toThrow(/ya tiene datos/)
  })

  it('un archivo que la base nombra y no está: lo dice, hace la copia y no borra ninguna vieja', async () => {
    const l = lugar()
    await restaurar(copia, l)
    const [perdido] = await sql(l, 'select archivo from documentos order by archivo limit 1')
    unlinkSync(join(l.datos, 'documentos', perdido!.archivo!))
    const vieja = join(l.copias, 'electsun-2020-01-01_000000.tar.gz')
    writeFileSync(vieja, '')
    let intentos = 0
    const r = await hacerCopia(l, { enMedio: async () => { intentos++ } })
    expect(intentos).toBe(3)
    expect(r).toMatchObject({ sospechosa: true, borradas: [] })
    expect(r.manifiesto.problemas).toEqual([`falta documentos/${perdido!.archivo}`])
    expect(existsSync(vieja)).toBe(true)
    await restaurar(r.archivo, lugar())
  }, 90_000)

  it('si algo falla a medias no queda ninguna copia, y la siguiente limpia lo que dejó una matada', async () => {
    const l = lugar(undefined, origen.datos)
    await expect(hacerCopia(l, { enMedio: async () => { throw new Error('corte') } })).rejects.toThrow('corte')
    expect(readdirSync(l.copias)).toEqual([])
    mkdirSync(join(l.copias, '.preparando-abc123'))
    writeFileSync(join(l.copias, 'electsun-2026-12-01_030000.tar.gz.parcial'), 'resto')
    await hacerCopia(l)
    expect(readdirSync(l.copias)).toEqual([expect.stringMatching(/^electsun-[\d_-]+\.tar\.gz$/)])
  }, 90_000)

  it('donde no hay base no inventa una copia vacía', async () => {
    const l = lugar()
    await expect(hacerCopia(l)).rejects.toThrow(/ninguna base/)
    expect(existsSync(join(l.datos, 'bd'))).toBe(false)
    expect(readdirSync(l.copias)).toEqual([])
  })
})

describe('las viejas', () => {
  it('quedan 7 diarias y 4 semanales, y no toca nada que no creó con ese nombre', async () => {
    const carpeta = mkdtempSync(join(raiz, 'viejas-'))
    const dia = (i: number) => new Date(Date.UTC(2026, 11, 26) - i * 86_400_000).toISOString().slice(0, 10)
    // Dos por día durante 60 días.
    for (let i = 0; i < 60; i++) for (const h of ['033000', '180000']) writeFileSync(join(carpeta, `electsun-${dia(i)}_${h}.tar.gz`), '')
    const ajenos = ['fotos.zip', 'electsun-2025-01-01.tar.gz', 'electsun-2025-01-01_000000.tar.gz.bak', 'mi-electsun-2025-01-01_000000.tar.gz', 'electsun-antes-de-restaurar-2025-01-01_000000.tar.gz']
    for (const f of ajenos) writeFileSync(join(carpeta, f), '')
    mkdirSync(join(carpeta, 'electsun-2025-02-02_000000.tar.gz'))
    await limpiar(carpeta)
    // 2026-12-26 es sábado: las semanas anteriores acaban en los domingos 20, 13 y 6.
    const quedan = [...[26, 25, 24, 23, 22, 21, 20].map((d) => `2026-12-${d}`), '2026-12-13', '2026-12-06'].map((d) => `electsun-${d}_180000.tar.gz`)
    expect(readdirSync(carpeta).sort()).toEqual([...quedan, ...ajenos, 'electsun-2025-02-02_000000.tar.gz'].sort())
  })
})

const hayDocker = (() => { try { docker(['info'], { capturar: true }); return true } catch { return false } })()

describe.skipIf(!hayDocker)('con PostgreSQL', () => {
  const contenedor = `electsun-prueba-copias-${process.pid}`
  let admin = process.env.PRUEBAS_PG ?? '', propio = false
  const bases: string[] = []
  const enAdmin = async (consulta: string) => {
    const c = await abrirCruda({ url: admin, carpeta: '' })
    try { await c.consultar(consulta) } finally { await c.cerrar() }
  }
  async function baseNueva() {
    const nombre = `copia_${randomBytes(6).toString('hex')}`
    await enAdmin(`create database ${nombre}`)
    bases.push(nombre)
    const u = new URL(admin)
    u.pathname = `/${nombre}`
    return u.href
  }

  beforeAll(async () => {
    if (admin) return
    const clave = randomBytes(12).toString('hex')
    docker(['run', '-d', '--rm', '--name', contenedor, '--tmpfs', '/var/lib/postgresql', '--memory', '384m',
      '-e', `POSTGRES_PASSWORD=${clave}`, '-p', '127.0.0.1::5432', 'postgres:18-alpine', '-c', 'fsync=off', '-c', 'shared_buffers=32MB'], { capturar: true })
    propio = true
    const puerto = docker(['port', contenedor, '5432'], { capturar: true }).split(':').at(-1)
    admin = `postgres://postgres:${clave}@127.0.0.1:${puerto}/postgres`
    for (const limite = Date.now() + 60_000; ;) {
      try { docker(['exec', contenedor, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { capturar: true }); break } catch (e) {
        if (Date.now() > limite) throw e
        await new Promise((ok) => setTimeout(ok, 500))
      }
    }
  }, 90_000)
  afterAll(async () => {
    if (propio) docker(['stop', contenedor], { capturar: true })
    else for (const b of bases) await enAdmin(`drop database ${b} with (force)`)
  }, 60_000)

  it('ida y vuelta con la API en marcha, y las negativas no tocan nada', async () => {
    const origen = lugar(await baseNueva())
    const s = await sembrado(origen)
    const puertas = await abrirPuertas(s)
    const cabeceras = { authorization: `Bearer ${puertas.token}` }
    const [borrado, nueva] = await sql(origen, 'select id, archivo from documentos order by archivo limit 2')
    let intentos = 0
    // Mientras se copia, con la API atendiendo: se quita un documento y aparece un archivo aún sin apuntar.
    const enMedio = async () => {
      if (intentos++) return
      expect((await s.app.inject({ method: 'DELETE', url: `/api/documentos/${borrado!.id}`, headers: cabeceras })).statusCode).toBe(200)
      writeFileSync(join(origen.datos, 'documentos', 'recien-subido.pdf'), '%PDF- a medias')
    }
    const { archivo, manifiesto: m, sospechosa } = await hacerCopia(origen, { enMedio }).finally(() => s.cerrar())
    expect(intentos).toBe(2)
    expect(m).toMatchObject({ base: 'postgres', problemas: [] })
    const rutas = m.archivos.map((a) => a.ruta)
    expect(rutas).toContain(`documentos/${nueva!.archivo}`)
    expect(rutas).not.toContain(`documentos/${borrado!.archivo}`)
    expect(rutas).not.toContain('documentos/recien-subido.pdf')
    unlinkSync(join(origen.datos, 'documentos', 'recien-subido.pdf'))
    expect(sospechosa).toBe(false)
    expect(modo(archivo)).toBe(0o600)
    const filas = await contenido(origen)
    expect(m.filas).toEqual(Object.fromEntries(Object.entries(filas).map(([t, f]) => [t, f.length])))

    // A una base recién creada, sin nada.
    const destino = lugar(await baseNueva())
    await restaurar(archivo, destino)
    expect(await contenido(destino)).toEqual(sinPuertas(filas))
    expect(archivosDe(destino)).toEqual(archivosDe(origen))
    await (await servidor(destino)).cerrar()
    expect(await contenido(destino)).toEqual(sinPuertas(filas))
    // Los contadores también vuelven: apuntar algo nuevo no choca con lo restaurado.
    const antes = await sql(origen, 'select last_value::text as v from registro_id_seq')
    expect(await sql(destino, 'select last_value::text as v from registro_id_seq')).toEqual(antes)
    await comprobarPuertas(destino, puertas)

    await sql(destino, `update clientes set nombre = 'Cliente Inventado Después'`)
    await sql(destino, 'create table de_una_version_nueva (id int)')
    const despues = await contenido(destino)
    await expect(restaurar(archivo, destino)).rejects.toThrow(/ya tiene datos/)

    const usando = await abrirCruda({ url: destino.url, carpeta: '' })
    await expect(restaurar(archivo, destino, { encima: true })).rejects.toThrow(/Apaga la API/)
    await usando.cerrar()

    // Si las filas no cuadran, la transacción entera se deshace.
    const descuadrada = retocar(archivo, (_c, x) => { x.filas.clientes! += 1 })
    await expect(restaurar(descuadrada, destino, { encima: true })).rejects.toThrow()
    expect(await contenido(destino)).toEqual(despues)

    const { previa } = await restaurar(archivo, destino, { encima: true })
    expect(previa).toBeDefined()
    expect(await contenido(destino)).toEqual(sinPuertas(filas))

    await expect(restaurar(archivo, lugar())).rejects.toThrow(/es de PostgreSQL/)
  }, 100_000)
})
