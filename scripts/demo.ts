/**
 * `pnpm demo`: la demostración entera. Base de datos, API con la web, emulador y un Electsun Link por casa, ya vinculados.
 * Vive en datos-locales/demo, aparte de los datos de trabajo. Ctrl-C lo apaga todo.
 *
 *   --pglite      sin Docker (base embebida)
 *   --sembrar     rehace las tres casas de ejemplo y la flota de otras provincias (solo lo que creó la siembra)
 *   --sin-web     no construye la app; queda solo la API
 *   --comprobar   arranca, comprueba que las tres casas responden, apaga y termina
 *   --ver         muestra la salida de cada proceso (siempre queda en datos-locales/demo/registros)
 *
 * Con DEMO_CON_CLAVE=1 no hay entrada de un toque: para tenerla en un servidor que ve todo internet.
 * La app y la API salen por el mismo puerto. Con WEB_DIR se sirve esa carpeta, ya construida, y aquí no se construye nada.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import { idDemo } from '../apps/api/src/datos/id-demo.ts'
import { docker, RAIZ } from './docker.ts'

const opcion = (n: string) => process.argv.includes(`--${n}`)
const cargarEnv = () => { const f = join(RAIZ, '.env'); if (existsSync(f)) process.loadEnvFile(f) }
cargarEnv()

const DATOS = resolve(RAIZ, process.env.DEMO_DIR || 'datos-locales/demo')
const PUERTOS = {
  API: Number(process.env.API_PUERTO || 8090), MQTT: Number(process.env.MQTT_PUERTO || 1883), emulador: Number(process.env.EMULADOR_PUERTO || 8091),
}
// Uno por casa, seguidos: la ventana de cada Link y su paso a internet, para verlo y cortarlo desde la consola.
const VENTANAS = Number(process.env.EMULADOR_VENTANAS || 8101), SALIDAS = Number(process.env.EMULADOR_SALIDAS || 8111)
const API = `http://127.0.0.1:${PUERTOS.API}/api`
const EMULADOR = `http://127.0.0.1:${PUERTOS.emulador}`
const CASAS = ['casa-hibrida', 'casa-inyeccion', 'casa-deye'] as const

class Fallo extends Error {}
const fallar = (t: string): never => { throw new Fallo(t) }
const di = (t: string) => console.log(t)

// ── Procesos ────────────────────────────────────────────────────────────────
interface Hijo { nombre: string; p: ChildProcess; ultimas: string[] }
const hijos: Hijo[] = []
let apagando = false
let alMorir: (h: Hijo) => void = () => {}

function lanzar(nombre: string, ejecutable: string, args: string[], env: NodeJS.ProcessEnv): Hijo {
  // Llevan el código de vinculación: solo los lee quien arranca la demo.
  mkdirSync(join(DATOS, 'registros'), { recursive: true })
  chmodSync(join(DATOS, 'registros'), 0o700)
  const registro = createWriteStream(join(DATOS, 'registros', `${nombre}.log`), { mode: 0o600 })
  // En su propio grupo: el Ctrl-C llega aquí y el apagado se hace en orden.
  const p = spawn(ejecutable, args, { cwd: RAIZ, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const h: Hijo = { nombre, p, ultimas: [] }
  for (const flujo of [p.stdout!, p.stderr!]) flujo.on('data', (d: Buffer) => {
    registro.write(d)
    for (const linea of d.toString().split('\n').filter(Boolean)) {
      h.ultimas = [...h.ultimas.slice(-14), linea]
      if (opcion('ver')) console.log(`[${nombre}] ${linea}`)
    }
  })
  p.on('exit', () => { if (!apagando) alMorir(h) })
  hijos.push(h)
  apuntar()
  return h
}

// Si a la demo la matan de golpe, lo que lanzó sigue vivo y ocupa los puertos. Queda apuntado para que la próxima lo cierre.
const APUNTES = join(DATOS, 'procesos.json')
/** Cuándo arrancó: Linux reutiliza los números de proceso. */
const nacio = (pid: number) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1]!.split(' ')[19]! } catch { return '' } }
interface Apunte { nombre: string; pid: number; nacio: string }
const apunte = (nombre: string, pid: number): Apunte => ({ nombre, pid, nacio: nacio(pid) })
const sigue = (x: Apunte) => x.nacio !== '' && nacio(x.pid) === x.nacio
const apuntar = () => writeFileSync(APUNTES, JSON.stringify({ demo: apunte('demo', process.pid), hijos: hijos.filter((h) => vivo(h.p)).map((h) => apunte(h.nombre, h.p.pid!)) }), { mode: 0o600 })
async function cerrarRestos() {
  let a: { demo: Apunte; hijos: Apunte[] }
  try { a = JSON.parse(readFileSync(APUNTES, 'utf8')) } catch { return }
  // Otra demo sana con esta misma carpeta: no se toca.
  if (sigue(a.demo)) return fallar(`Ya hay una demo en marcha en ${DATOS}. Ciérrala antes.`)
  const quedan = () => a.hijos.filter(sigue)
  if (!quedan().length) return
  di(`Cierro lo que quedó de la demo anterior: ${quedan().map((x) => x.nombre).join(', ')}.`)
  for (const s of ['SIGTERM', 'SIGKILL'] as const) {
    for (const x of quedan()) try { process.kill(-x.pid, s) } catch { /* ya no está */ }
    for (const fin = Date.now() + 8000; quedan().length && Date.now() < fin;) await dormir(200)
  }
}

const vivo = (p: ChildProcess) => p.exitCode === null && p.signalCode === null
async function parar(h: Hijo) {
  if (!vivo(h.p)) return
  const fin = new Promise((ok) => h.p.once('exit', ok))
  // pnpm no pasa la señal a lo que lanza: a la construcción de la web se le avisa al grupo entero.
  if (h.nombre === 'web') { try { process.kill(-h.p.pid!, 'SIGTERM') } catch { /* ya no está */ } }
  else h.p.kill('SIGTERM')
  if ((await Promise.race([fin, dormir(10_000, 'tarde')])) === 'tarde') {
    try { process.kill(-h.p.pid!, 'SIGKILL') } catch { /* ya no está */ }
    await fin
  }
}

let pararBase = false
async function apagar() {
  if (apagando) return
  apagando = true
  // Primero los Links, luego la API (guarda lo pendiente), al final el emulador.
  await Promise.all(hijos.filter((h) => h.nombre.startsWith('link')).map(parar))
  for (const n of ['api', 'emulador', 'siembra', 'web']) await Promise.all(hijos.filter((h) => h.nombre === n).map(parar))
  // Si no llegó a lanzar nada, los apuntes son de otra demo.
  if (hijos.length) rmSync(APUNTES, { force: true })
  if (pararBase) try { docker(['compose', 'stop', 'bd'], { capturar: true }) } catch { di('No se pudo parar la base; queda en marcha.') }
}

async function hasta<T>(que: string, f: () => Promise<T | undefined | false>, segundos = 90, h?: Hijo): Promise<T> {
  for (const fin = Date.now() + segundos * 1000; Date.now() < fin; await dormir(500)) {
    if (apagando) fallar('Apagando.')
    if (h && !vivo(h.p)) fallar(`${h.nombre} se cerró al arrancar:\n  ${h.ultimas.join('\n  ')}`)
    const x = await f().catch(() => undefined)
    if (x) return x
  }
  return fallar(`Se acabó la espera: ${que}.${h ? `\n  ${h.ultimas.join('\n  ')}` : ` Mira ${join(DATOS, 'registros')}`}`)
}

async function pedir<T = any>(metodo: string, ruta: string, token?: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`${API}${ruta}`, {
    method: metodo, signal: AbortSignal.timeout(20_000),
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(cuerpo !== undefined && { 'content-type': 'application/json' }) },
    ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
  })
  const x = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${(x as { mensaje?: string } | null)?.mensaje ?? ''}`)
  return x as T
}

// ── Preparación ─────────────────────────────────────────────────────────────
const libre = (puerto: number) => new Promise<boolean>((ok) => {
  const s = createServer().once('error', () => ok(false)).listen(puerto, '127.0.0.1', () => s.close(() => ok(true)))
})

/** Un paso que empieza y termina (la siembra, la construcción de la web). */
async function correr(nombre: string, ejecutable: string, args: string[], env: NodeJS.ProcessEnv) {
  const h = lanzar(nombre, ejecutable, args, env)
  h.p.removeAllListeners('exit')
  const codigo = await new Promise<number | null>((ok) => h.p.once('exit', ok))
  return { bien: codigo === 0, h }
}

/** Deja junto a cada archivo de texto su copia en brotli: el teléfono baja la quinta parte. */
async function comprimir(carpeta: string) {
  const br = promisify(brotliCompress)
  const archivos = (readdirSync(carpeta, { recursive: true }) as string[]).filter((f) => /\.(html|js|json|css|svg|ttf)$/.test(f)).map((f) => join(carpeta, f))
  await Promise.all(archivos.map(async (f) => writeFileSync(`${f}.br`, await br(readFileSync(f), { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }))))
}

/** La app construida, aparte de apps/web/dist. Devuelve su carpeta, o vacío si no hay web. */
async function construirWeb(env: NodeJS.ProcessEnv): Promise<string> {
  if (env.WEB_DIR) {
    const suya = resolve(RAIZ, env.WEB_DIR)
    return existsSync(join(suya, 'index.html')) ? suya : fallar(`WEB_DIR no tiene index.html: ${suya}`)
  }
  if (opcion('sin-web')) return ''
  const carpeta = join(DATOS, 'web')
  di('Web…')
  const { bien } = await correr('web', 'pnpm', ['--filter', '@electsun/web', 'run', 'build', '--outDir', carpeta, '--emptyOutDir'], env)
  if (bien) { await comprimir(carpeta); return carpeta }
  di(`La app no se pudo construir; sigo solo con la API. Mira ${join(DATOS, 'registros', 'web.log')}`)
  return ''
}

/** PostgreSQL de compose.yaml, en una base propia. Sin Docker, PGlite. */
function prepararBase(): { url: string; nueva: boolean } | null {
  if (opcion('pglite')) return null
  try {
    const corria = () => !!docker(['compose', 'ps', '--status', 'running', '-q', 'bd'], { capturar: true })
    // La primera vez compose.yaml pide una clave que aún no está: la crea `scripts/base.ts`.
    let yaEstaba = false
    try { yaEstaba = corria() } catch { /* sin BD_CLAVE todavía */ }
    const r = spawnSync(process.execPath, [join(RAIZ, 'scripts/base.ts')], { cwd: RAIZ, stdio: ['ignore', 'ignore', 'pipe'] })
    if (r.status !== 0) throw new Error(r.stderr.toString().trim().split('\n').at(-1))
    pararBase = !yaEstaba
    cargarEnv()
    const psql = (sql: string) => docker(['compose', 'exec', '-T', 'bd', 'psql', '-U', 'electsun', '-d', 'electsun', '-tAc', sql], { capturar: true })
    const nueva = !psql("select 1 from pg_database where datname = 'electsun_demo'")
    if (nueva) psql('create database electsun_demo')
    return { url: `postgres://electsun:${encodeURIComponent(process.env.BD_CLAVE!)}@127.0.0.1:${process.env.BD_PUERTO || 5432}/electsun_demo`, nueva }
  } catch (e) {
    di(`Sin PostgreSQL (${(e as Error).message}). Sigo con la base embebida.`)
    return null
  }
}

interface Estado { claveAlta: string; claveDemo: string; sembrado?: { cuando: string; base: 'postgres' | 'pglite' } }

// ── Arranque ────────────────────────────────────────────────────────────────
async function arrancar() {
  await cerrarRestos()
  const vecinos = CASAS.flatMap((c, i) => [[`ventana de ${c}`, VENTANAS + i], [`salida de ${c}`, SALIDAS + i]] as const)
  for (const [quien, puerto] of [...Object.entries(PUERTOS), ...vecinos]) {
    if (!(await libre(puerto))) fallar(`El puerto ${puerto} (${quien}) está ocupado. ¿Ya hay una demo, una API o un emulador en marcha? Ciérralo, o cambia el puerto en .env.`)
  }
  if (spawnSync('socat', ['-V'], { stdio: 'ignore' }).status !== 0) fallar('Falta socat, que el emulador usa para crear los puertos serie.')
  mkdirSync(DATOS, { recursive: true })
  const archivo = join(DATOS, 'demo.json')
  const estado: Estado = existsSync(archivo)
    ? (JSON.parse(readFileSync(archivo, 'utf8')) as Estado)
    : { claveAlta: randomBytes(18).toString('base64url'), claveDemo: randomBytes(9).toString('base64url') }
  if (process.env.CLAVE_DEMO) estado.claveDemo = process.env.CLAVE_DEMO
  const guardar = () => writeFileSync(archivo, JSON.stringify(estado, null, 2), { mode: 0o600 })
  guardar()

  di('Base de datos…')
  const base = prepararBase()
  const clase = base ? 'postgres' : 'pglite'
  const env: NodeJS.ProcessEnv = {
    ...process.env, DATOS_DIR: DATOS, MODO_DEMO: '1', CLAVE_ALTA: estado.claveAlta, CLAVE_DEMO: estado.claveDemo,
    API_HOST: '127.0.0.1', API_PUERTO: String(PUERTOS.API), MQTT_HOST: '127.0.0.1', MQTT_PUERTO: String(PUERTOS.MQTT),
    EMULADOR_PUERTO: String(PUERTOS.emulador), EMULADOR_URL: EMULADOR, EMULADOR_VENTANAS: String(VENTANAS), EMULADOR_SALIDAS: String(SALIDAS), API_URL: API, MQTT_URL: `mqtt://127.0.0.1:${PUERTOS.MQTT}`,
    DATABASE_URL: base?.url ?? '', BD_CLAVE: '',
  }

  if (opcion('sembrar') || base?.nueva || estado.sembrado?.base !== clase) {
    di('Sembrando las tres casas y la flota (un año de historia)…')
    const s = await correr('siembra', process.execPath, ['apps/api/src/datos/sembrar.ts'], env)
    if (!s.bien) fallar(`La siembra falló:\n  ${s.h.ultimas.join('\n  ')}`)
    estado.sembrado = { cuando: new Date().toISOString(), base: clase }
    guardar()
  } else if (Date.now() - Date.parse(estado.sembrado!.cuando) > 86_400_000) {
    di('Los datos de ejemplo tienen más de un día; `pnpm demo --sembrar` los rehace.')
  }

  env.WEB_DIR = await construirWeb(env)
  if (apagando) fallar('Apagando.')

  di('Emulador…')
  const emulador = lanzar('emulador', process.execPath, ['--max-semi-space-size=2', '--max-old-space-size=64', 'apps/emulador/src/index.ts'], env)
  const plantas = await hasta<{ nombre: string; puerto: string }[]>('el emulador no contesta', async () => {
    const r = await fetch(`${EMULADOR}/plantas`, { signal: AbortSignal.timeout(2000) })
    return r.ok && ((await r.json()) as { nombre: string; puerto: string }[])
  }, 180, emulador)

  di('API…')
  const api = lanzar('api', process.execPath, ['apps/api/src/index.ts'], env)
  await hasta('la API no contesta', async () => (await fetch(`${API}/yo`, { signal: AbortSignal.timeout(2000) })).status === 401, 90, api)
  // Con la puerta cerrada se entra como cualquiera. Si alguien cambió esa clave, los Links ya vinculados siguen igual: solo no se revisan.
  const conClave = process.env.DEMO_CON_CLAVE === '1'
  const sesion = conClave
    ? await pedir<{ token: string }>('POST', '/sesion', undefined, { correo: 'admin@demo.electsun.test', clave: estado.claveDemo }).catch(() => null)
    : await pedir<{ token: string }>('POST', '/sesion/demo', undefined, { rol: 'administrador' })
  if (!sesion) di('La cuenta de administrador de la demostración ya no abre con su clave. Sigo sin revisar los Links ni las casas.')
  const token = sesion?.token

  di('Links…')
  // El Link usa el Node que pnpm le asigna.
  const nodeDelLink = join(RAIZ, 'apps/link/node_modules/.bin/node')
  for (const [i, casa] of CASAS.entries()) {
    const puerto = plantas.find((p) => p.nombre === casa)?.puerto ?? fallar(`El emulador no tiene la planta ${casa}.`)
    const carpeta = join(DATOS, 'links', casa)
    const link = lanzar(`link-${casa}`, existsSync(nodeDelLink) ? nodeDelLink : process.execPath,
      ['apps/link/src/index.ts', '--origen', 'emulado', '--puerto', puerto, '--ventana', String(VENTANAS + i)], { ...env, DATOS_DIR: carpeta, MQTT_URL: `mqtt://127.0.0.1:${SALIDAS + i}` })
    const identidad = await hasta<{ linkId: string; codigo: string }>(`el Link de ${casa} no arranca`,
      async () => JSON.parse(readFileSync(join(carpeta, 'link', 'identidad.json'), 'utf8')), 60, link)
    if (!token) continue
    const sistema = idDemo(casa)
    const actual = (await pedir<{ monitoreo: { linkId: string } | null }>('GET', `/sistemas/${sistema}`, token)).monitoreo
    if (actual?.linkId === identidad.linkId) continue
    if (actual) await pedir('DELETE', `/sistemas/${sistema}/vinculo`, token)
    // Se espera a verlo en línea: cada intento con el código equivocado cuenta para el límite.
    await hasta(`el Link de ${casa} no llega a la API`, async () =>
      (await pedir<{ linkId: string }[]>('GET', '/links/cercanos', token)).some((l) => l.linkId === identidad.linkId), 90, link)
    await pedir('POST', `/sistemas/${sistema}/vinculo`, token, { linkId: identidad.linkId, codigo: identidad.codigo, metodo: 'manual' })
  }

  di('Comprobando…')
  const filas: string[] = []
  for (const casa of token ? CASAS : []) {
    const s = await hasta<{ nombre: string; situacion: { frase: string; tono: string }; monitoreo: { enLinea: boolean; ultimaLectura: string | null } }>(
      `${casa} no da datos`,
      async () => {
        const x = await pedir('GET', `/sistemas/${idDemo(casa)}`, token)
        const l = await pedir<{ antigua: boolean } | null>('GET', `/sistemas/${idDemo(casa)}/ahora`, token)
        // De noche el inversor de inyección duerme: basta con que su Link lo diga.
        return x.monitoreo?.enLinea && ((l && !l.antigua) || x.situacion.frase.startsWith('Es de noche')) && x
      }, 120)
    filas.push(`  ${s.nombre.padEnd(22)} ${s.situacion.frase}`)
  }

  if (env.WEB_DIR) await hasta('la web no abre', async () => (await fetch(`http://127.0.0.1:${PUERTOS.API}/`, { signal: AbortSignal.timeout(2000) })).ok, 20, api)

  di(`\nDemo en marcha (${clase === 'postgres' ? 'PostgreSQL' : 'PGlite'}).\n${filas.join('\n')}\n`)
  di(`API        ${API}${env.WEB_DIR ? `\nWeb        http://127.0.0.1:${PUERTOS.API}` : ''}\nEmulador   ${EMULADOR}/plantas`)
  di(`Cuentas    cliente@, tecnico@, tecnico2@ y admin@demo.electsun.test · clave ${estado.claveDemo}${conClave ? '' : ' (o el botón de entrar)'}`)
  di(`Registros  ${join(DATOS, 'registros')}`)
}

let salida = 0
const terminar = async (codigo: number) => {
  salida ||= codigo
  await apagar()
  process.exit(salida)
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => { di('\nApagando…'); void terminar(0) })
alMorir = (h) => {
  console.error(`\n${h.nombre} se cerró solo:\n  ${h.ultimas.join('\n  ')}`)
  void terminar(1)
}

try {
  await arrancar()
  if (opcion('comprobar')) await terminar(0)
  else di('\nCtrl-C para apagar.')
} catch (e) {
  if (!apagando) console.error(e instanceof Fallo ? `\n${e.message}` : e)
  await terminar(1)
}
