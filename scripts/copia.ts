/**
 * `pnpm copia` guarda la base, las fotos y los documentos en un solo archivo de `COPIAS_DIR`.
 * `pnpm copia:restaurar <archivo> [--encima] [--con-sesiones]` lo devuelve. Explicado en docs/copias.md.
 * El .env no entra: sus claves se guardan aparte.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, existsSync, fsyncSync, openSync, realpathSync } from 'node:fs'
import { chmod, copyFile, link, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { turnoDeBd } from '../apps/api/src/bd/conexion.ts'
import { abrirCruda, hayPglite, migracionesDelCodigo, type Cruda } from '../apps/api/src/bd/cruda.ts'
import { tomarTurno } from '../apps/api/src/bd/turno.ts'
import { leerConfig } from '../apps/api/src/config.ts'
import { docker, RAIZ } from './docker.ts'

/** La misma imagen que compose.yaml: de ella salen `pg_dump` y `psql`, que no están en la máquina. */
const IMAGEN = 'postgres:18-alpine'
/** Carpetas de DATOS_DIR con archivos. Cada una se llama como la tabla que apunta los suyos en la columna `archivo`. */
export const CARPETAS = ['fotos', 'documentos', 'problemas']
/**
 * Las tablas que se vacían al restaurar: con ellas volvería a valer una sesión cerrada, o un enlace para poner la clave que
 * ya se usó o se anuló. La clave y el código de cada Link sí vuelven: sin ellos habría que ir casa por casa.
 * Al pasar el servicio de un servidor a otro con una copia de hace minutos sí se conservan: nadie tiene que volver a entrar.
 */
const NO_VUELVEN = ['sesiones', 'accesos']
const NOMBRE = /^electsun-(\d{4})-(\d{2})-(\d{2})_\d{6}\.tar\.gz$/
const A_MEDIAS = /^(electsun-(antes-de-restaurar-)?[\d_-]+\.tar\.gz\.parcial|\.(preparando|restaurando)-\w+)$/

export interface Lugar { datos: string; url?: string; copias: string }
interface Huella { sha256: string; bytes: number }
export interface Manifiesto {
  formato: 1
  creada: string
  base: 'postgres' | 'pglite'
  /** La última aplicada en la base, y la marca de todas. */
  migracion: string
  migraciones: number[]
  filas: Record<string, number>
  volcado: Huella & { nombre: string }
  archivos: (Huella & { ruta: string })[]
  /** Archivos que la base nombra y que no estaban, o no eran los que se subieron. */
  problemas: string[]
}
/** Solo para las pruebas: corre cuando la base ya está fijada y los archivos aún no se han copiado. */
export interface Ganchos { enMedio?: () => Promise<void> }

export function lugarDe(env: NodeJS.ProcessEnv = process.env): Lugar {
  const c = leerConfig(env)
  return { datos: c.datos, url: c.databaseUrl, copias: resolve(RAIZ, (env.COPIAS_DIR || '~/electsun-copias').replace(/^~(?=\/|$)/, homedir())) }
}

async function huella(archivo: string): Promise<Huella> {
  const h = createHash('sha256')
  let bytes = 0
  for await (const trozo of createReadStream(archivo)) { h.update(trozo as Buffer); bytes += (trozo as Buffer).length }
  return { sha256: h.digest('hex'), bytes }
}

async function contar(bd: Cruda) {
  const tablas = await bd.consultar<{ t: string }>(`select table_name as t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`)
  const filas: Record<string, number> = {}
  for (const { t } of tablas) filas[t] = Number((await bd.consultar<{ n: string }>(`select count(*)::text as n from public."${t}"`))[0]!.n)
  return filas
}
/** Las filas que debe haber al terminar de restaurar. */
const alRestaurar = (filas: Record<string, number>, sesiones: boolean) => Object.fromEntries(Object.entries(filas).map(([t, n]) => [t, !sesiones && NO_VUELVEN.includes(t) ? 0 : n]))
const vaciados = (filas: Record<string, number>, sesiones: boolean) => (sesiones ? [] : NO_VUELVEN).filter((t) => t in filas).map((t) => `delete from public."${t}"`)
const hayFilas = (filas: Record<string, number>) => Object.values(filas).some((n) => n > 0)
const distintas = (copia: Record<string, number>, base: Record<string, number>) =>
  [...new Set([...Object.keys(copia), ...Object.keys(base)])].filter((t) => copia[t] !== base[t]).map((t) => `${t}: ${copia[t] ?? '—'} en la copia, ${base[t] ?? '—'} en la base`)

async function aplicadas(bd: Cruda): Promise<number[]> {
  const [x] = await bd.consultar<{ hay: boolean }>(`select to_regclass('drizzle.__drizzle_migrations') is not null as hay`)
  if (!x!.hay) return []
  return (await bd.consultar<{ m: string }>('select created_at::text as m from drizzle.__drizzle_migrations order by created_at')).map((f) => Number(f.m))
}

/** `pg_dump` o `psql` en un contenedor de un solo uso que solo ve la carpeta de trabajo, montada en /copia. */
function enPostgres(url: string, trabajo: string, programa: 'pg_dump' | 'psql', args: string[]) {
  const u = new URL(url)
  // La clave va por el entorno: en los argumentos la vería cualquiera con `ps`.
  const clave = decodeURIComponent(u.password)
  u.password = ''
  const antes = process.env.PGPASSWORD
  process.env.PGPASSWORD = clave
  try {
    docker(['run', '--rm', '--network', 'host', '--memory', '256m', '--user', `${process.getuid!()}:${process.getgid!()}`, '-e', 'PGPASSWORD', '-v', `${trabajo}:/copia`, IMAGEN, programa, '-w', '-d', u.href, ...args], { capturar: true })
  } catch {
    throw new Error(programa === 'pg_dump'
      ? 'No se pudo copiar la base: pg_dump falló (el error está encima). No se ha escrito ninguna copia.'
      : 'PostgreSQL no aceptó la copia (el error está encima). La base queda como estaba.')
  } finally {
    if (antes === undefined) delete process.env.PGPASSWORD
    else process.env.PGPASSWORD = antes
  }
}

async function conTurno<T>(carpeta: string, f: () => Promise<T>): Promise<T> {
  await mkdir(carpeta, { recursive: true, mode: 0o700 })
  await chmod(carpeta, 0o700)
  const soltar = tomarTurno(join(carpeta, '.turno'))
  if (!soltar) throw new Error(`Ya hay otra copia o restauración en marcha en ${carpeta}.`)
  try {
    // Lo que dejó una que mataron a medias.
    for (const x of await readdir(carpeta)) if (A_MEDIAS.test(x)) await rm(join(carpeta, x), { recursive: true, force: true })
    return await f()
  } finally { soltar() }
}

/**
 * Primero la base, fijada en un instante, y después los archivos que ese instante nombra. La API escribe el archivo antes
 * de apuntarlo y borra la fila antes que el archivo: todo lo nombrado está entero, y lo que se suba mientras tanto no
 * entra. Solo puede faltar uno borrado justo ahora, y repitiendo con un instante nuevo ya no se nombra.
 */
async function tomar(lugar: Lugar, trabajo: string, g: Ganchos): Promise<Manifiesto> {
  const carpetaBd = join(lugar.datos, 'bd')
  const vacia = () => new Error(`Aquí no hay ninguna base de Electsun que copiar. Revisa BD_CLAVE, DATABASE_URL y DATOS_DIR (${lugar.datos}).`)
  if (!lugar.url && !hayPglite(carpetaBd)) throw vacia()
  const bd = await abrirCruda({ url: lugar.url, carpeta: carpetaBd })
  try {
    let instante = ''
    if (lugar.url) {
      await bd.consultar('begin isolation level repeatable read')
      instante = (await bd.consultar<{ id: string }>('select pg_export_snapshot() as id'))[0]!.id
    }
    const migraciones = await aplicadas(bd)
    if (!migraciones.length) throw vacia()

    const tablas = (await bd.consultar<{ t: string }>(`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'archivo' order by 1`)).map((x) => x.t)
    const sinCarpeta = tablas.filter((t) => !CARPETAS.includes(t))
    if (sinCarpeta.length) throw new Error(`La tabla ${sinCarpeta.join(', ')} apunta archivos que esta copia no sabe guardar. Añádela a CARPETAS en scripts/copia.ts.`)
    const nombrados: { carpeta: string; archivo: string; sha256: string }[] = []
    for (const t of tablas) nombrados.push(...await bd.consultar<{ carpeta: string; archivo: string; sha256: string }>(`select '${t}' as carpeta, archivo, sha256 from public."${t}" where archivo is not null order by archivo`))
    await g.enMedio?.()

    const archivos: Manifiesto['archivos'] = [], problemas: string[] = []
    for (const c of CARPETAS) await mkdir(join(trabajo, 'archivos', c), { recursive: true })
    for (const n of nombrados) {
      const ruta = `${n.carpeta}/${n.archivo}`
      if (!/^\w[\w.-]*$/.test(n.archivo)) throw new Error(`Nombre de archivo raro en la base: ${ruta}`)
      const origen = join(lugar.datos, ruta), destino = join(trabajo, 'archivos', ruta)
      try {
        // Un enlace no ocupa sitio y aguanta que borren el original. Entre discos distintos, se copia.
        await link(origen, destino).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') throw e; return copyFile(origen, destino) })
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
        problemas.push(`falta ${ruta}`)
        continue
      }
      const h = await huella(destino)
      if (h.sha256 !== n.sha256) problemas.push(`${ruta} no es el que se subió (está dañado o cambiado)`)
      archivos.push({ ruta, ...h })
    }

    const filas = await contar(bd)
    const nombre = lugar.url ? 'base.sql' : 'base.tar'
    if (lugar.url) enPostgres(lugar.url, trabajo, 'pg_dump', [`--snapshot=${instante}`, '--no-owner', '--no-privileges', '-n', 'public', '-n', 'drizzle', '-f', '/copia/base.sql'])
    else await writeFile(join(trabajo, nombre), await bd.volcar!(), { mode: 0o600 })
    if (lugar.url) await bd.consultar('commit')

    const ultima = migraciones.at(-1)!
    return {
      formato: 1, creada: new Date().toISOString(), base: lugar.url ? 'postgres' : 'pglite',
      migracion: migracionesDelCodigo().get(ultima) ?? `desconocida (${ultima})`, migraciones, filas,
      volcado: { nombre, ...await huella(join(trabajo, nombre)) }, archivos, problemas,
    }
  } finally {
    await bd.cerrar()
  }
}

const dos = (n: number) => String(n).padStart(2, '0')
const sello = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}`

/** Escribe la copia con nombre provisional y la renombra al final: o sale entera o no sale. */
async function escribir(lugar: Lugar, prefijo: string, g: Ganchos & { ahora?: Date }) {
  const trabajo = await mkdtemp(join(lugar.copias, '.preparando-'))
  let parcial = ''
  try {
    let m: Manifiesto
    for (let intento = 1; ; intento++) {
      await rm(join(trabajo, 'archivos'), { recursive: true, force: true })
      m = await tomar(lugar, trabajo, g)
      if (!m.problemas.length || intento === 3) break
    }
    await writeFile(join(trabajo, 'manifiesto.json'), JSON.stringify(m, null, 2), { mode: 0o600 })
    let cuando = g.ahora ?? new Date(), archivo: string
    while (existsSync(archivo = join(lugar.copias, `${prefijo}-${sello(cuando)}.tar.gz`))) cuando = new Date(cuando.getTime() + 1000)
    parcial = `${archivo}.parcial`
    const fd = openSync(parcial, 'wx', 0o600)
    try {
      const r = spawnSync('tar', ['-czf', '-', '-C', trabajo, 'manifiesto.json', m.volcado.nombre, 'archivos'], { stdio: ['ignore', fd, 'inherit'] })
      if (r.status !== 0) throw new Error('No se pudo escribir la copia (tar falló). ¿Queda sitio en el disco?')
      fsyncSync(fd)
    } finally { closeSync(fd) }
    await chmod(parcial, 0o600)
    await rename(parcial, archivo)
    const carpeta = openSync(lugar.copias, 'r')
    try { fsyncSync(carpeta) } finally { closeSync(carpeta) }
    return { archivo, manifiesto: m }
  } finally {
    if (parcial) await rm(parcial, { force: true })
    await rm(trabajo, { recursive: true, force: true })
  }
}

/** Quedan la última de cada uno de los 7 días más recientes y la última de cada una de las 4 semanas más recientes. */
export async function limpiar(carpeta: string, recien?: string): Promise<string[]> {
  const nuestras = (await readdir(carpeta, { withFileTypes: true })).filter((x) => x.isFile() && NOMBRE.test(x.name)).map((x) => x.name).sort().reverse()
  const dias = new Set<string>(), semanas = new Set<number>(), quedan = new Set<string>(recien ? [recien] : [])
  for (const n of nuestras) {
    const [, a, m, d] = NOMBRE.exec(n)!
    const fecha = new Date(Date.UTC(Number(a), Number(m) - 1, Number(d)))
    const dia = fecha.toISOString(), lunes = fecha.getTime() - ((fecha.getUTCDay() + 6) % 7) * 86_400_000
    if (!dias.has(dia) && dias.size < 7) { dias.add(dia); quedan.add(n) }
    if (!semanas.has(lunes) && semanas.size < 4) { semanas.add(lunes); quedan.add(n) }
  }
  const sobran = nuestras.filter((n) => !quedan.has(n))
  for (const n of sobran) await rm(join(carpeta, n))
  return sobran
}

export function hacerCopia(lugar: Lugar, g: Ganchos & { ahora?: Date } = {}) {
  return conTurno(lugar.copias, async () => {
    const { archivo, manifiesto } = await escribir(lugar, 'electsun', g)
    // Con algo que falla no se borra nada: una copia vieja puede tener lo que a esta le falta.
    const sospechosa = manifiesto.problemas.length > 0 || !hayFilas(manifiesto.filas)
    return { archivo, manifiesto, sospechosa, borradas: sospechosa ? [] : await limpiar(lugar.copias, basename(archivo)) }
  })
}

/** Desempaqueta y comprueba todo antes de que se toque el destino. */
async function abrirCopia(archivo: string, trabajo: string): Promise<Manifiesto> {
  const mala = (por: string) => new Error(`${archivo} no vale: ${por}. No se ha tocado nada.`)
  if (spawnSync('tar', ['-xzf', archivo, '-C', trabajo, '--no-same-owner'], { stdio: 'ignore' }).status !== 0) throw mala('está cortada, dañada o no es una copia')
  let m: Manifiesto
  try { m = JSON.parse(await readFile(join(trabajo, 'manifiesto.json'), 'utf8')) as Manifiesto } catch { throw mala('no lleva su lista de contenido') }
  if (m.formato !== 1) throw mala('es de un formato que este código no conoce')
  if (m.volcado.nombre !== (m.base === 'postgres' ? 'base.sql' : 'base.tar')) throw mala('la base no tiene el nombre esperado')
  if (Object.entries(m.filas).some(([t, n]) => !/^[a-z0-9_]+$/.test(t) || !Number.isSafeInteger(n))) throw mala('la cuenta de filas está mal escrita')
  const comprobar = async (ruta: string, x: Huella) => {
    const s = await lstat(join(trabajo, ruta)).catch(() => null)
    if (!s?.isFile()) throw mala(`falta ${ruta}`)
    if ((await huella(join(trabajo, ruta))).sha256 !== x.sha256) throw mala(`${ruta} ha cambiado desde que se copió`)
  }
  await comprobar(m.volcado.nombre, m.volcado)
  for (const a of m.archivos) {
    const [carpeta, nombre, ...resto] = a.ruta.split('/')
    if (!CARPETAS.includes(carpeta!) || !/^\w[\w.-]*$/.test(nombre ?? '') || resto.length) throw mala(`ruta no admitida ${a.ruta}`)
    await comprobar(join('archivos', a.ruta), a)
  }
  const codigo = migracionesDelCodigo()
  if (m.migraciones.some((x) => !codigo.has(x))) throw mala(`trae migraciones que este código no conoce (la copia llega a «${m.migracion}»). Actualiza el programa`)
  return m
}

/** Qué hay ahora donde se va a restaurar. */
async function mirar(lugar: Lugar) {
  const carpeta = join(lugar.datos, 'bd')
  let filas: Record<string, number> = {}
  if (lugar.url || hayPglite(carpeta)) {
    const bd = await abrirCruda({ url: lugar.url, carpeta })
    try {
      filas = await contar(bd)
      if (Object.keys(filas).length && !(await aplicadas(bd)).length) throw new Error('La base de destino tiene tablas que no son de Electsun. No se toca.')
      if (lugar.url) {
        const [x] = await bd.consultar<{ n: string }>(`select count(*)::text as n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid() and backend_type = 'client backend'`)
        if (x!.n !== '0') throw new Error('Hay un programa usando la base. Apaga la API antes de restaurar. No se ha tocado nada.')
      }
    } finally { await bd.cerrar() }
  }
  let archivos = 0
  for (const c of CARPETAS) archivos += (await readdir(join(lugar.datos, c)).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; return [] })).length
  return { filas, archivos }
}

async function reponerPostgres(url: string, trabajo: string, m: Manifiesto, sesiones: boolean) {
  await writeFile(join(trabajo, 'antes.sql'), `set client_min_messages = warning;\nset lock_timeout = '20s';\ndrop schema if exists drizzle cascade;\ndrop schema if exists public cascade;\n`)
  // La cuenta va dentro de la misma transacción: si no cuadra, la base se queda como estaba.
  await writeFile(join(trabajo, 'despues.sql'), 'grant usage on schema public to public;\n' + Object.entries(m.filas).map(([t, n]) =>
    `do $$ begin if (select count(*) from public."${t}") <> ${n} then raise exception 'La tabla ${t} no tiene las ${n} filas de la copia'; end if; end $$;\n`).join('') +
    // Después de contar y en la misma transacción: restauradas no llegan a verse nunca.
    vaciados(m.filas, sesiones).map((q) => `${q};\n`).join(''))
  enPostgres(url, trabajo, 'psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '/copia/antes.sql', '-f', '/copia/base.sql', '-f', '/copia/despues.sql'])
  const bd = await abrirCruda({ url, carpeta: '' })
  try { return await contar(bd) } finally { await bd.cerrar() }
}

async function reponerPglite(datos: string, trabajo: string, m: Manifiesto, sesiones: boolean) {
  const soltar = turnoDeBd(join(datos, 'bd'))
  try {
    const carpeta = realpathSync(join(datos, 'bd')), nueva = `${carpeta}.nueva`, vieja = `${carpeta}.vieja-${Date.now()}`
    await rm(nueva, { recursive: true, force: true })
    const bd = await abrirCruda({ carpeta: nueva, desde: await readFile(join(trabajo, m.volcado.nombre)) })
    let filas: Record<string, number>
    try {
      const mal = distintas(m.filas, await contar(bd))
      if (mal.length) throw new Error(`La base recuperada no cuadra y no se ha puesto: ${mal.join('; ')}`)
      for (const q of vaciados(m.filas, sesiones)) await bd.consultar(q)
      filas = await contar(bd)
    } finally { await bd.cerrar() }
    await rename(carpeta, vieja)
    await rename(nueva, carpeta).catch(async (e) => { await rename(vieja, carpeta); throw e })
    await rm(vieja, { recursive: true, force: true })
    return filas
  } finally { soltar() }
}

export function restaurar(archivo: string, lugar: Lugar, o: { encima?: boolean; sesiones?: boolean } = {}) {
  return conTurno(lugar.copias, async () => {
    if (!(await stat(archivo).catch(() => null))?.isFile()) throw new Error(`No existe el archivo ${archivo}`)
    const trabajo = await mkdtemp(join(lugar.copias, '.restaurando-'))
    try {
      const m = await abrirCopia(archivo, trabajo)
      if (m.base !== (lugar.url ? 'postgres' : 'pglite')) {
        throw new Error(m.base === 'postgres'
          ? 'La copia es de PostgreSQL y aquí se usa la base embebida. Levanta PostgreSQL con `pnpm base`. No se ha tocado nada.'
          : 'La copia es de la base embebida (PGlite): vacía BD_CLAVE y DATABASE_URL para restaurarla. No se ha tocado nada.')
      }
      const hay = await mirar(lugar)
      if (!o.encima && (hayFilas(hay.filas) || hay.archivos)) throw new Error('El destino ya tiene datos. Con --encima se copia primero lo que hay y luego se reemplaza. No se ha tocado nada.')
      const previa = hayFilas(hay.filas) ? await escribir(lugar, 'electsun-antes-de-restaurar', {}) : null
      if (previa) console.log(`Lo que había queda en ${previa.archivo}`)

      // Los archivos primero: si la base falla después, solo sobran archivos que nadie nombra.
      for (const a of m.archivos) {
        const destino = join(lugar.datos, a.ruta), provisional = `${destino}.parcial`
        await mkdir(join(destino, '..'), { recursive: true })
        await copyFile(join(trabajo, 'archivos', a.ruta), provisional)
        await rename(provisional, destino)
      }
      const filas = lugar.url ? await reponerPostgres(lugar.url, trabajo, m, !!o.sesiones) : await reponerPglite(lugar.datos, trabajo, m, !!o.sesiones)
      const mal = distintas(alRestaurar(m.filas, !!o.sesiones), filas)
      if (mal.length) throw new Error(`Restaurada, pero las filas no cuadran: ${mal.join('; ')}`)
      return { manifiesto: m, previa: previa?.archivo }
    } finally {
      await rm(trabajo, { recursive: true, force: true })
    }
  })
}

const total = (f: Record<string, number>) => Object.values(f).reduce((a, b) => a + b, 0)

async function principal(args: string[]) {
  const [orden, ...resto] = args
  if (orden === 'restaurar') {
    const archivos = resto.filter((a) => !['--encima', '--con-sesiones', '--'].includes(a))
    if (archivos.length !== 1 || archivos[0]!.startsWith('-')) throw new Error('Uso: pnpm copia:restaurar <archivo> [--encima] [--con-sesiones]')
    const sesiones = resto.includes('--con-sesiones')
    // pnpm cambia a la raíz del repo: la ruta es respecto a donde se escribió la orden.
    const { manifiesto: m } = await restaurar(resolve(process.env.INIT_CWD || '.', archivos[0]!), lugarDe(), { encima: resto.includes('--encima'), sesiones })
    console.log(`Restaurada la copia del ${new Date(m.creada).toLocaleString('es-DO')}: ${total(m.filas)} filas en ${Object.keys(m.filas).length} tablas, todas cuadran, y ${m.archivos.length} archivos.`)
    if (m.problemas.length) console.log(`Ya le faltaba al copiar: ${m.problemas.join('; ')}`)
    if (!sesiones) console.log(`Todos tendrán que volver a entrar.${m.filas.accesos ? ' Los enlaces para poner la clave ya no valen: hay que mandarlos otra vez.' : ''}`)
  } else if (orden === undefined) {
    const lugar = lugarDe()
    const { archivo, manifiesto: m, sospechosa, borradas } = await hacerCopia(lugar)
    console.log(`Copia hecha: ${archivo} (${((await stat(archivo)).size / 1e6).toFixed(1)} MB)`)
    console.log(`${total(m.filas)} filas en ${Object.keys(m.filas).length} tablas, ${m.archivos.length} archivos, hasta la migración ${m.migracion}.`)
    if (borradas.length) console.log(`Borradas ${borradas.length} copias viejas.`)
    console.log('La copia NO lleva el .env ni sus claves: guárdalo aparte.')
    if (sospechosa) {
      console.error(`ATENCIÓN: ${m.problemas.length ? m.problemas.join('; ') : 'la base está vacía'}. No se ha borrado ninguna copia vieja.`)
      process.exitCode = 2
    }
  } else throw new Error('Uso: pnpm copia  |  pnpm copia:restaurar <archivo> [--encima] [--con-sesiones]')
}

if (import.meta.main) await principal(process.argv.slice(2)).catch((e: Error) => { console.error(e.message); process.exitCode = 1 })
