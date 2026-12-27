/**
 * El servidor de respaldo, en otra casa y con otra conexión. Mira si el principal responde, trae su copia cada poco y, si pasa
 * demasiado rato caído, atiende él con la última copia. Cuando el principal lleva un rato bien, le pasa todo y se aparta.
 * Explicado en docs/relevo.md. Sin dependencias: `node scripts/relevo.ts`.
 *
 *   relevo.ts            se queda mirando
 *   relevo.ts estado     dice cómo está
 *   relevo.ts traer      trae ahora una copia y el programa
 *   relevo.ts ensayo     restaura la última copia y comprueba que la app abre con ella, sin atender a nadie
 *   relevo.ts entrega    tras un relevo: le pasa todo al principal y le devuelve el nombre, sin esperar a que le toque
 *   relevo.ts entrega --a-mano   lo mismo, pero la copia la lleva y la restaura una persona
 *   relevo.ts normal     devuelve el nombre al principal sin más: lo que se hizo aquí se queda aquí
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, createReadStream, createWriteStream, existsSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

// ── Lo que se decide (puro) ─────────────────────────────────────────────────
/** `normal`: atiende el principal. `espera`: cayó hace poco y aquí solo se enseña la página de «ya volvemos». `relevo`: atiende este. */
export type Fase = 'normal' | 'espera' | 'relevo'
export interface Estado { fase: Fase; /** Desde cuándo no responde, sin contar los ratos en que el que no tenía internet era este. */ caidoMs: number; visto: number; /** Con el relevo hecho: desde cuándo atiende este y de qué hora es lo que tenía. */ desde?: string; copia?: string; /** Atiende, pero la dirección aún no se pudo cambiar. */ sinNombre?: boolean
  /** Con el relevo hecho: cuánto lleva el principal respondiendo sin fallar, y cuántas veces se le quiso devolver y no salió. */ bienMs?: number; intentos?: number
  /** El principal ya tiene lo de aquí y solo falta la dirección. Desde ese momento aquí no se atiende más: lo nuevo se hace allí. */ entregado?: boolean
  /** Cuándo se le devolvió por última vez. */ vuelta?: number }
/** `aislado`: este equipo no tiene internet, así que no puede decir nada del otro. */
export type Salud = 'bien' | 'mal' | 'aislado'
/** `vueltaMs`: lo que tiene que aguantar bien el principal para devolverle el servicio. Con 0, solo a mano. */
export interface Umbrales { avisoMs: number; relevoMs: number; vueltaMs: number }
export const UMBRALES: Umbrales = { avisoMs: 2 * 60_000, relevoMs: 10 * 60_000, vueltaMs: 5 * 60_000 }
/** Cada intento es un corte: a la tercera que no sale, que lo mire una persona. */
export const INTENTOS = 3

export function decidir(e: Estado, salud: Salud, ahora: number, u: Umbrales = UMBRALES): Estado {
  // Un salto grande es que este equipo estuvo dormido o apagado: ese rato no se vio nada.
  const paso = ahora - e.visto, rato = paso > 0 && paso <= 5 * 60_000 ? paso : 0
  if (e.fase === 'relevo') {
    if (e.entregado) return { ...e, visto: ahora }
    // La dirección nunca llegó a venir y el principal ha vuelto: la gente está allí y aquí no hay nada nuevo.
    if (e.sinNombre && salud === 'bien') return { ...e, visto: ahora, fase: 'normal' }
    const bienMs = salud === 'bien' ? (e.bienMs ?? 0) + rato : 0
    // Si ya se cayó otra vez hoy, o si la vuelta no salió, se le pide que aguante más: cada ida y vuelta es un corte.
    const falta = u.vueltaMs * (e.intentos || (e.vuelta && ahora - e.vuelta < 86_400_000) ? 6 : 1)
    return { ...e, bienMs, visto: ahora, fase: u.vueltaMs > 0 && (e.intentos ?? 0) < INTENTOS && bienMs >= falta ? 'normal' : 'relevo' }
  }
  if (salud === 'bien') return { fase: 'normal', caidoMs: 0, visto: ahora, ...(e.vuelta && { vuelta: e.vuelta }) }
  if (salud === 'aislado') return { ...e, visto: ahora }
  const caidoMs = e.caidoMs + rato
  return { ...e, fase: caidoMs >= u.relevoMs ? 'relevo' : caidoMs >= u.avisoMs ? 'espera' : e.fase, caidoMs, visto: ahora }
}

const NOMBRE = /^electsun-(\d{4}-\d{2}-\d{2})_(\d{6})\.tar\.gz$/
/** El nombre de una copia dice de cuándo es, en hora UTC. */
export const nombreDe = (d: Date) => `electsun-${d.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '')}.tar.gz`
export const horaDe = (nombre: string) => { const m = NOMBRE.exec(nombre); return m ? `${m[1]}T${m[2]!.replace(/(..)(..)(..)/, '$1:$2:$3')}Z` : null }
/** Las que se quedan: todas las de las últimas 24 h, la última de cada día de dos semanas y la última de cada semana de dos meses. */
export function quedan(nombres: string[], ahora: Date): Set<string> {
  const c = nombres.flatMap((n) => { const h = horaDe(n); return h ? [{ n, dia: h.slice(0, 10), t: Date.parse(h) }] : [] }).sort((a, b) => b.t - a.t)
  const si = new Set(c.slice(0, 3).map((x) => x.n)), dias = new Set<string>(), semanas = new Set<number>()
  for (const x of c) {
    const edad = (ahora.getTime() - x.t) / 86_400_000, semana = Math.floor((x.t / 86_400_000 + 3) / 7)
    if (edad < 1) si.add(x.n)
    if (edad < 14 && !dias.has(x.dia)) { dias.add(x.dia); si.add(x.n) }
    if (edad < 60 && !semanas.has(semana)) { semanas.add(semana); si.add(x.n) }
  }
  return si
}

/** Un valor para un `EnvironmentFile`, tal cual: entre comillas dobles solo hay que escapar estas cuatro. */
export const paraSystemd = (v: string) => `"${v.replace(/["\\`$]/g, '\\$&')}"`

// ── Lo que se hace ──────────────────────────────────────────────────────────
const env = (k: string, d?: string) => process.env[k] || d || (() => { throw new Error(`Falta ${k}`) })()
const di = (t: string) => console.log(`${new Date().toISOString().slice(0, 19)}Z  ${t}`)

function correr(orden: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv; de?: string; a?: string; segundos?: number } = {}): Promise<string> {
  return new Promise((ok, mal) => {
    const entra = o.de ? openSync(o.de, 'r') : undefined
    const p = spawn(orden, args, { cwd: o.cwd, env: { ...process.env, ...o.env }, stdio: [entra ?? 'ignore', 'pipe', 'pipe'], timeout: (o.segundos ?? 120) * 1000 })
    if (entra !== undefined) closeSync(entra)
    let dicho = '', error = ''
    p.stderr!.on('data', (d) => { error = (error + d).slice(-2000) })
    const fin = (codigo: number | null) => (codigo === 0 ? ok(dicho.trim()) : mal(new Error(`${orden} ${args[0] ?? ''}: ${codigo ?? 'cortado'} ${error.trim().split('\n').slice(-3).join(' · ')}`)))
    p.on('error', mal)
    if (!o.a) { p.stdout!.on('data', (d) => { dicho += d }); p.on('close', fin); return }
    const s = createWriteStream(o.a, { mode: 0o600 })
    p.stdout!.pipe(s)
    let codigo: number | null | undefined, escrito = false
    const quiza = () => { if (codigo !== undefined && escrito) fin(codigo) }
    s.on('error', mal).on('close', () => { escrito = true; quiza() }); p.on('close', (c) => { codigo = c; quiza() })
  })
}

async function responde(url: string, vale: (r: Response) => boolean, sonda = false): Promise<boolean> {
  // La llave no es de nadie: obliga a la API a buscarla en su base. Sin ninguna contestaría aunque la base estuviera caída.
  try { return vale(await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'manual', cache: 'no-store', ...(sonda && { headers: { authorization: 'Bearer sonda-del-respaldo' } }) })) } catch { return false }
}
/** A quien no conoce la API le contesta 401 en JSON: con eso responden ella, su base y su túnel. */
export const abre = (base: string) => responde(`${base}/api/yo`, (r) => r.status === 401 && !!r.headers.get('content-type')?.includes('json'), true)

async function huella(archivo: string) {
  const h = createHash('sha256')
  for await (const x of createReadStream(archivo)) h.update(x as Buffer)
  return h.digest('hex')
}

export class Relevo {
  readonly casa = env('RELEVO_DIR')
  readonly secretos = env('RELEVO_SECRETOS')
  readonly app = join(this.casa, 'app')
  readonly copias = join(this.casa, 'copias')
  readonly puerto = Number(env('RELEVO_PUERTO', '8090'))
  readonly #archivo = join(this.casa, 'estado.json')
  #dicho = ''
  #pagina: Server | null = null
  #cierre: NodeJS.Timeout | undefined
  /** Miradas seguidas en que la app de aquí no contestó, con el relevo hecho. */
  sinAbrir = 0
  /** Cómo estaba el principal en la última mirada. */
  salio: Salud | '' = ''
  estado: Estado

  constructor() {
    for (const d of [this.casa, this.copias]) mkdirSync(d, { recursive: true, mode: 0o700 })
    this.estado = { fase: 'normal', caidoMs: 0, visto: Date.now() }
    this.leer()
  }
  /** `normal` y `entrega` corren aparte, con este programa mirando: lo que ellas dejen escrito es lo que vale. */
  leer() {
    const hay = existsSync(this.#archivo) ? readFileSync(this.#archivo, 'utf8') : ''
    if (hay && hay !== this.#dicho) { this.estado = JSON.parse(hay) as Estado; this.#dicho = hay }
  }
  guardar() { this.#dicho = JSON.stringify(this.estado); writeFileSync(`${this.#archivo}.n`, this.#dicho, { mode: 0o600 }); renameSync(`${this.#archivo}.n`, this.#archivo) }

  /** Uno a la vez: el que mira y una orden a mano no pueden mover las cosas al mismo tiempo. */
  tomar(): boolean {
    const f = join(this.casa, '.turno'), mio = `${f}-${process.pid}`
    // Con un enlace aparece ya escrito: nadie puede leerlo vacío y creerlo de un muerto.
    writeFileSync(mio, String(process.pid))
    try { linkSync(mio, f); return true } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e } finally { rmSync(mio) }
    const otro = Number(readFileSync(f, 'utf8'))
    // Lo dejó uno que mataron. El número puede ser ya de otro programa cualquiera.
    try { if (otro !== process.pid && readFileSync(`/proc/${otro}/cmdline`, 'utf8').includes('relevo.ts')) return false } catch { /* ya no está */ }
    rmSync(f, { force: true })
    return this.tomar()
  }
  soltar() { rmSync(join(this.casa, '.turno'), { force: true }) }

  // El otro solo entiende estas palabras: su llave no abre nada más (docs/relevo.md).
  pide(que: string, o: { de?: string; a?: string; segundos?: number } = {}) {
    return correr('ssh', ['-F', join(this.secretos, 'ssh.conf'), '-o', 'BatchMode=yes', 'principal', que], { segundos: 300, ...o })
  }
  ultima(): string | undefined { return readdirSync(this.copias).filter((n) => NOMBRE.test(n)).sort().at(-1) }

  async traerCopia() {
    // Una por proceso: `traer` a mano no pisa la que esté llegando. Las que quedaron a medias se quitan.
    for (const n of readdirSync(this.copias)) if (n.startsWith('.llegando') && Date.now() - statSync(join(this.copias, n)).mtimeMs > 3_600_000) rmSync(join(this.copias, n))
    const parcial = join(this.copias, `.llegando-${process.pid}`)
    await this.pide('copia', { a: parcial })
    // Entera, y con lo que ella misma dice que lleva: una a medias no puede pasar por buena.
    await correr('tar', ['-tzf', parcial])
    const nombre = nombreDe(new Date())
    renameSync(parcial, join(this.copias, nombre))
    const si = quedan(readdirSync(this.copias), new Date())
    for (const n of readdirSync(this.copias)) if (NOMBRE.test(n) && !si.has(n)) rmSync(join(this.copias, n))
    return nombre
  }
  /** Los ajustes y el programa del otro, ya compilado: el día que haga falta no se depende de nadie. */
  async traerPrograma() {
    await this.pide('ajustes', { a: join(this.secretos, 'ajustes.n') })
    renameSync(join(this.secretos, 'ajustes.n'), join(this.secretos, 'ajustes'))
    const suyo = await this.pide('commit')
    if (!/^[0-9a-f]{40}$/.test(suyo)) throw new Error('el principal no dijo qué versión tiene')
    const mio = existsSync(join(this.app, '.git')) ? await correr('git', ['rev-parse', 'HEAD'], { cwd: this.app }) : ''
    // Se apunta al acabar: una que se quedó a medias se prepara otra vez, aunque el código ya sea el nuevo.
    const listo = join(this.casa, 'preparado')
    if (mio === suyo && existsSync(listo) && readFileSync(listo, 'utf8') === suyo) return
    rmSync(listo, { force: true })
    di(`Programa nuevo: ${suyo.slice(0, 7)}`)
    const bulto = join(this.casa, 'programa.bundle')
    await this.pide('programa', { a: bulto })
    if (!mio) await correr('git', ['clone', '-q', '--no-checkout', bulto, this.app])
    else await correr('git', ['fetch', '-q', bulto, 'HEAD'], { cwd: this.app })
    await correr('git', ['checkout', '-q', '--detach', suyo], { cwd: this.app })
    rmSync(bulto)
    await correr('pnpm', ['install', '--frozen-lockfile'], { cwd: this.app, segundos: 900 })
    await correr('pnpm', ['--filter', '@electsun/web', 'build'], { cwd: this.app, segundos: 900 })
    writeFileSync(listo, suyo)
  }
  async traer() { await this.traerPrograma(); return this.traerCopia() }

  /** Los del principal, con lo de aquí encima. */
  ajustes(puerto: number, mas: Record<string, string> = {}): NodeJS.ProcessEnv {
    // Con las reglas de Node, que es quien los lee allí: unas comillas de más podrían abrir aquí lo que en el principal está cerrado.
    const e = parseEnv(readFileSync(join(this.secretos, 'ajustes'), 'utf8')) as Record<string, string>
    const bd = env('RELEVO_BD_PUERTO', '5433')
    return { ...e, API_HOST: '127.0.0.1', API_PUERTO: String(puerto), MQTT_PUERTO: String(puerto + 1000), WEB_DIR: 'apps/web/dist', DATOS_DIR: join(this.casa, 'datos'), COPIAS_DIR: join(this.casa, 'antes'), BD_PUERTO: bd,
      DATABASE_URL: `postgres://electsun:${encodeURIComponent(e.BD_CLAVE ?? '')}@127.0.0.1:${bd}/electsun`, ...mas }
  }
  /** La última que valga: una que llegó mal, o de una versión que aquí no se pudo preparar, no deja a nadie sin servicio. */
  async restaurar() {
    const copias = readdirSync(this.copias).filter((n) => NOMBRE.test(n)).sort().reverse().slice(0, 5)
    if (!copias.length) throw new Error('no hay ninguna copia')
    const a = this.ajustes(this.puerto)
    await correr('docker', ['compose', 'up', '-d', '--wait', 'bd'], { cwd: this.app, env: a, segundos: 180 })
    // Este archivo se instala a mano y el programa llega solo: puede ser de una versión que aún no sabe conservarlas.
    const sabe = readFileSync(join(this.app, 'scripts/copia.ts'), 'utf8').includes('--con-sesiones')
    for (const copia of copias) {
      // Recién copiada, quien estaba dentro sigue dentro. Con una vieja volverían a valer sesiones que ya se cerraron.
      const reciente = sabe && Date.now() - Date.parse(horaDe(copia)!) < 3_600_000 + Number(env('RELEVO_MIN', '10')) * 60_000
      try { await correr(process.execPath, ['scripts/copia.ts', 'restaurar', join(this.copias, copia), '--encima', ...(reciente ? ['--con-sesiones'] : [])], { cwd: this.app, env: a, segundos: 600 }) } catch (e) { di(`${copia} no vale: ${(e as Error).message}`); if (copia === copias.at(-1)) throw e; continue }
      // Cada restauración guarda lo que había. Aquí eso es la copia anterior: con las últimas basta.
      const antes = join(this.casa, 'antes')
      if (existsSync(antes)) for (const n of readdirSync(antes).filter((x) => x.startsWith('electsun-antes-de-restaurar-')).sort().slice(0, -5)) rmSync(join(antes, n))
      return copia
    }
    throw new Error('ninguna copia vale')
  }
  /** La app, como un servicio aparte: sigue aunque este programa se reinicie. */
  async arrancar(puerto: number, mas: Record<string, string> = {}) {
    const a = this.ajustes(puerto, mas), ajustes = join(this.secretos, `app-${puerto}.env`)
    writeFileSync(ajustes, Object.entries(a).map(([k, v]) => `${k}=${paraSystemd(String(v))}`).join('\n'), { mode: 0o600 })
    await this.parar(puerto)
    await correr('systemd-run', ['--user', `--unit=electsun-respaldo-${puerto}`, '--collect', `--working-directory=${this.app}`, '-p', `EnvironmentFile=${ajustes}`, '-p', 'Restart=always', '-p', 'RestartSec=5', process.execPath, 'apps/api/src/index.ts'])
    for (let i = 0; i < 60; i++) { if (await abre(`http://127.0.0.1:${puerto}`)) return; await dormir(1000) }
    throw new Error('la app no abre con la copia')
  }
  /** Lo que se hizo aquí, en una copia para el principal. Desde este momento nadie escribe en ningún lado. */
  async sacar() {
    await this.parar(this.puerto); await this.abrirPagina()
    const vuelta = join(this.casa, 'vuelta')
    // 2 es que falta el archivo de alguna foto: la copia vale y lo dice.
    await correr(process.execPath, ['scripts/copia.ts'], { cwd: this.app, env: { ...this.ajustes(this.puerto), COPIAS_DIR: vuelta }, segundos: 600 }).catch((e: Error) => { if (!/: 2 /.test(e.message)) throw e; di(e.message) })
    const copia = join(vuelta, readdirSync(vuelta).filter((n) => NOMBRE.test(n)).sort().at(-1)!)
    // También entre las que se restauran: si el principal cae nada más volver, la última que trajo de él sería la de antes de todo esto.
    linkSync(copia, join(this.copias, nombreDe(new Date())))
    return copia
  }
  /** Le pasa al principal todo lo que se hizo aquí. Si algo falla antes de que lo tenga, sigue atendiendo este. */
  async volver() {
    if (this.estado.sinNombre) await this.sacar().catch((e: Error) => di(`Sin copia de lo de aquí: ${e.message}`))
    else {
      // Lo que se puede saber sin parar nada: que se llega a él por dentro, que sabe recibir y que la dirección se deja cambiar.
      if (await this.pide('vuelta') !== 'listo') throw new Error('el principal no sabe recibir lo de aquí')
      await this.nombreA(env('RELEVO_TUNEL'))
      this.estado = { ...this.estado, intentos: (this.estado.intentos ?? 0) + 1, bienMs: 0 }; this.guardar()
      try {
        const copia = await this.sacar()
        await this.pide(`vuelta ${await huella(copia)}`, { de: copia, segundos: 900 })
        for (let i = 0; !(await abre(env('RELEVO_PRINCIPAL'))); i++) { if (i === 60) throw new Error('el principal no abre con lo de aquí'); await dormir(2000) }
      } catch (e) { await this.seguir(); throw e }
    }
    // Desde que cambie la dirección, lo nuevo se hace allí: volver a atender o a mandarle esta copia lo pisaría. Se apunta antes.
    this.estado = { ...this.estado, entregado: true }; this.guardar()
  }
  /** La dirección, al principal. Es lo último: ya tiene todo. */
  async devolver() {
    await this.pasarA('normal')
    this.estado = { fase: 'normal', caidoMs: 0, visto: Date.now(), vuelta: Date.now() }; this.guardar()
    di('Atiende el principal.')
  }
  /** Volver a atender con la base que hay. Si no abre, al menos la página. */
  async seguir() {
    await this.cerrarPagina()
    try {
      await correr('docker', ['compose', 'up', '-d', '--wait', 'bd'], { cwd: this.app, env: this.ajustes(this.puerto), segundos: 180 })
      await this.atender(this.estado)
    } catch (e) { await this.parar(this.puerto); await this.abrirPagina(); di(`Aquí tampoco abre: ${(e as Error).message}`) }
  }
  async parar(puerto: number) { await correr('systemctl', ['--user', 'stop', `electsun-respaldo-${puerto}`]).catch(() => {}) }

  /** A qué túnel va el nombre de la app: es el único interruptor, y nunca pueden atender los dos. */
  async nombreA(tunel: string): Promise<void> {
    for (let i = 1; ; i++) {
      try { return void await correr('cloudflared', ['tunnel', '--origincert', join(this.secretos, 'cert.pem'), 'route', 'dns', '--overwrite-dns', tunel, env('RELEVO_NOMBRE')]) } catch (e) { if (i === 3) throw e }
      await dormir(5000)
    }
  }
  async abrirPagina() {
    clearTimeout(this.#cierre)
    if (this.#pagina) return
    const ruta = join(this.app, 'apps/web/dist/fuera.html')
    const s = createServer((req, res) => {
      const api = req.url?.startsWith('/api') || req.url?.startsWith('/mqtt')
      res.writeHead(503, { 'content-type': api ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '30', 'x-robots-tag': 'noindex' })
      if (api) return void res.end('{"codigo":"fuera_de_servicio","mensaje":"Electsun no responde ahora."}')
      if (existsSync(ruta)) createReadStream(ruta).pipe(res)
      else res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Electsun</title><p style="font:18px system-ui;margin:20vh auto;max-width:20em;text-align:center">Electsun no responde ahora. Volvemos enseguida.</p>')
    })
    await new Promise<void>((ok, mal) => s.once('error', mal).listen(this.puerto, '127.0.0.1', ok))
    this.#pagina = s
  }
  async cerrarPagina() {
    clearTimeout(this.#cierre)
    const s = this.#pagina
    this.#pagina = null
    if (s) await new Promise<void>((ok) => { s.close(() => ok()); s.closeAllConnections() })
  }

  async pasarA(fase: Fase): Promise<Pick<Estado, 'desde' | 'copia' | 'sinNombre'>> {
    if (fase === 'normal') {
      await this.parar(this.puerto); await this.abrirPagina()
      await this.nombreA(env('RELEVO_TUNEL_PRINCIPAL'))
      // Durante un minuto largo hay quien sigue llegando aquí: que vea la página, que vuelve sola, y no un error.
      this.#cierre = setTimeout(() => void this.cerrarPagina(), 120_000)
      return {}
    }
    if (fase === 'espera') { await this.abrirPagina(); await this.nombreA(env('RELEVO_TUNEL')); return {} }
    // Puede estar vivo y sin salida a internet: si todavía se llega a él por dentro, se trae lo último.
    // Con su programa: si acaba de actualizarse, el de aquí no entendería esa copia.
    await this.traerCopia().then(async (n) => { di(`Copia de última hora: ${n}`); await this.traerPrograma() }).catch((e: Error) => di(`De última hora no llegó todo: ${e.message}`))
    // De un intento anterior que se quedó a medias.
    await this.parar(this.puerto)
    const nombre = await this.restaurar(), antes = this.estado
    // Se apunta antes de abrir: desde que abre puede haber cosas nuevas, y restaurar otra vez las pisaría.
    // Desde la página, la dirección ya venía aquí. `sinNombre` dice que aquí no pudo entrar nadie: no se pone si hay duda.
    this.estado = { ...antes, fase: 'relevo', desde: new Date().toISOString(), copia: horaDe(nombre)!, ...(antes.fase !== 'espera' && { sinNombre: true }) }
    this.guardar()
    await this.cerrarPagina()
    try { await this.atender(this.estado) } catch (e) {
      // No llegó a abrir. Mejor la página de «ya volvemos» que nada.
      await this.parar(this.puerto); this.estado = antes; this.guardar(); await this.abrirPagina()
      throw e
    }
    di(`Atiende este servidor, con la copia ${nombre}.`)
    await this.ponerNombre()
    return this.estado
  }
  /** Si falla se queda apuntado y se vuelve a probar: la app ya atiende y no se toca. */
  async ponerNombre() {
    try { await this.nombreA(env('RELEVO_TUNEL')); delete this.estado.sinNombre; di('La dirección ya viene aquí.') } catch (e) { di(`La dirección no cambió: ${(e as Error).message}`) }
  }
  atender(x: Pick<Estado, 'desde' | 'copia'>) { return this.arrancar(this.puerto, { RESPALDO_DESDE: x.desde ?? '', RESPALDO_COPIA: x.copia ?? '' }) }

  async salud(): Promise<Salud> {
    if (await abre(env('RELEVO_PRINCIPAL'))) return 'bien'
    const fuera = await Promise.all(['https://www.gstatic.com/generate_204', 'https://one.one.one.one/cdn-cgi/trace'].map((u) => responde(u, (r) => r.ok)))
    return fuera.some(Boolean) ? 'mal' : 'aislado'
  }
}

/** Una mirada: cómo está el principal, y lo que toque. */
export async function paso(r: Relevo, u: Umbrales): Promise<Salud> {
  r.leer()
  const de = r.estado.fase, salud = r.estado.entregado ? 'bien' : await r.salud(), sigue = decidir(r.estado, salud, Date.now(), u)
  if (salud !== r.salio) di(`Principal: ${salud}`)
  r.salio = salud
  try {
    if (r.estado.entregado) await r.devolver()
    else if (sigue.fase === de) {
      r.estado = sigue
      if (sigue.sinNombre) await r.ponerNombre()
      if (de === 'relevo') {
        r.sinAbrir = await abre(`http://127.0.0.1:${r.puerto}`) ? 0 : r.sinAbrir + 1
        if (r.sinAbrir === 3) { r.sinAbrir = 0; di('La app de aquí no contesta: se arranca otra vez.'); await r.seguir() }
      }
    } else {
      di(`${de} → ${sigue.fase}`)
      if (de === 'relevo') { await r.volver(); await r.devolver() }
      else { const hecho = await r.pasarA(sigue.fase); r.estado = { ...sigue, ...hecho, fase: sigue.fase } }
    }
  } catch (e) {
    // Se queda en la fase de antes y se vuelve a intentar.
    di(`No se pudo: ${(e as Error).message}`)
    r.estado = de === 'relevo' ? { ...r.estado, fase: de, bienMs: 0 } : { ...sigue, fase: de }
    if (r.estado.intentos === INTENTOS && !r.estado.entregado) di('No se intenta más: hace falta una persona. Sigue atendiendo este servidor.')
  }
  r.guardar()
  return salud
}

async function mirar(r: Relevo) {
  const min = (k: string, d: number) => Number(env(k, String(d))) * 60_000
  const u: Umbrales = { avisoMs: min('RELEVO_AVISO_MIN', 2), relevoMs: min('RELEVO_MIN', 10), vueltaMs: min('RELEVO_VUELTA_MIN', 5) }
  const cadaCopia = min('RELEVO_COPIA_MIN', 10), cada = Number(env('RELEVO_CADA_S', '30')) * 1000
  let trajo = 0
  for (;;) {
    if (r.tomar()) try {
      // Tras un reinicio se sigue donde iba: la página, o la app si ya atendía.
      if (!r.salio) {
        r.leer()
        if (r.estado.fase === 'espera' || r.estado.entregado) await r.abrirPagina()
        else if (r.estado.fase === 'relevo' && !(await abre(`http://127.0.0.1:${r.puerto}`))) await r.seguir()
      }
      const salud = await paso(r, u)
      // Solo mientras atiende él: con el relevo hecho, lo suyo es lo viejo.
      if (salud === 'bien' && r.estado.fase === 'normal' && Date.now() - trajo >= cadaCopia) {
        trajo = Date.now()
        await r.traer().catch((e: Error) => di(`No llegó la copia: ${e.message}`))
      }
    } finally { r.soltar() }
    await dormir(cada)
  }
}

/** Las órdenes a mano, con el turno cogido: el programa que mira espera a que acaben. */
async function orden(r: Relevo, que: string, aMano: boolean) {
  if (que === 'traer') {
    if (r.estado.fase === 'relevo') throw new Error('Atiende este servidor: la copia del principal es más vieja que lo de aquí.')
    console.log(await r.traer())
  } else if (que === 'normal') {
    if (await r.salud() !== 'bien') throw new Error('El principal no responde: no le devuelvo el nombre.')
    try { await r.devolver() } catch (e) { if (r.estado.fase === 'relevo' && !r.estado.entregado) await r.seguir(); else await r.cerrarPagina(); throw e }
  } else if (que === 'entrega') {
    if (r.estado.fase !== 'relevo' || r.estado.entregado) throw new Error('Aquí no se está atendiendo a nadie: no hay nada que entregar.')
    // Desde antes de parar nada: un Ctrl-C o una conexión que se corta no pueden dejar esto a medias.
    const corte = new AbortController()
    for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(x, () => corte.abort())
    if (!aMano) {
      if (await r.salud() !== 'bien') throw new Error('El principal no responde: sigue atendiendo este servidor.')
      await r.volver()
      try { await r.devolver() } catch (e) { await r.cerrarPagina(); throw new Error(`El principal ya lo tiene todo, pero la dirección no cambió: ${(e as Error).message}. Se sigue intentando solo.`) }
      return
    }
    const intro = () => new Promise<boolean>((ok) => {
      if (corte.signal.aborted) return ok(false)
      corte.signal.addEventListener('abort', () => ok(false), { once: true })
      process.stdin.resume(); process.stdin.once('data', () => ok(true)).once('end', () => ok(false))
    })
    try {
      console.log(`Copia para el principal: ${await r.sacar()}\nRestáurala allí y pulsa Intro. Mientras, se ve la página de «ya volvemos».`)
      for (;;) {
        if (!(await intro())) throw new Error('Sin entregar. La copia que se sacó ya no vale.')
        if (await r.salud() !== 'bien') { console.log('El principal no responde todavía. Arréglalo y pulsa Intro, o Ctrl-C para que siga atendiendo este.'); continue }
        // La página sigue puesta hasta que la dirección cambie de verdad.
        try { await r.devolver(); break } catch (e) { console.log(`La dirección no cambió: ${(e as Error).message}\nPulsa Intro para probar otra vez, o Ctrl-C para que siga atendiendo este.`) }
      }
    } catch (e) {
      // Falle lo que falle, no se deja a nadie fuera: vuelve a atender este.
      await r.seguir()
      throw new Error(`${(e as Error).message} Sigue atendiendo este servidor.`)
    }
    process.stdin.pause()
  } else {
    if (r.estado.fase === 'relevo') throw new Error('Está atendiendo: un ensayo pisaría lo que hay.')
    const copia = await r.restaurar(), puerto = r.puerto + 5
    try { await r.arrancar(puerto); console.log(`La app abre con ${copia} (${(await huella(join(r.copias, copia))).slice(0, 12)}).`) } finally { await r.parar(puerto) }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = new Relevo(), que = process.argv[2] ?? ''
  if (!que) await mirar(r)
  else if (que === 'estado') { const c = r.ultima(); console.log(JSON.stringify({ ...r.estado, principal: await r.salud(), copia: c ?? null, copiaHace: c ? `${Math.round((Date.now() - statSync(join(r.copias, c)).mtimeMs) / 60_000)} min` : null, copias: readdirSync(r.copias).length }, null, 1)) }
  else if (['traer', 'normal', 'entrega', 'ensayo'].includes(que)) {
    for (let i = 0; !r.tomar(); i++) { if (i === 90) { console.error('El programa que mira está a mitad de algo. Prueba en un rato.'); process.exit(1) } await dormir(2000) }
    r.leer()
    await orden(r, que, process.argv.includes('--a-mano')).catch((e: Error) => { console.error(e.message); process.exitCode = 1 }).finally(() => r.soltar())
  } else { console.error('No conozco esa orden.'); process.exitCode = 2 }
}
