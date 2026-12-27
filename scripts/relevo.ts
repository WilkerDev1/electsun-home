/**
 * El servidor de respaldo, en otra casa y con otra conexión. Mira si el principal responde, trae su copia cada poco y, si pasa
 * demasiado rato caído, atiende él con la última copia. Explicado en docs/relevo.md. Sin dependencias: `node scripts/relevo.ts`.
 *
 *   relevo.ts            se queda mirando
 *   relevo.ts estado     dice cómo está
 *   relevo.ts traer      trae ahora una copia y el programa
 *   relevo.ts ensayo     restaura la última copia y comprueba que la app abre con ella, sin atender a nadie
 *   relevo.ts entrega    tras un relevo: deja de atender, saca la copia para el principal y espera a que la tenga para devolverle el nombre
 *   relevo.ts normal     devuelve el nombre al principal sin más: lo que se hizo aquí se queda aquí
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

// ── Lo que se decide (puro) ─────────────────────────────────────────────────
/** `normal`: atiende el principal. `espera`: cayó hace poco y aquí solo se enseña la página de «ya volvemos». `relevo`: atiende este. */
export type Fase = 'normal' | 'espera' | 'relevo'
export interface Estado { fase: Fase; /** Desde cuándo no responde, sin contar los ratos en que el que no tenía internet era este. */ caidoMs: number; visto: number; /** Con el relevo hecho: desde cuándo atiende este y de qué hora es lo que tenía. */ desde?: string; copia?: string; /** Atiende, pero la dirección aún no se pudo cambiar. */ sinNombre?: boolean }
/** `aislado`: este equipo no tiene internet, así que no puede decir nada del otro. */
export type Salud = 'bien' | 'mal' | 'aislado'
export interface Umbrales { avisoMs: number; relevoMs: number }
export const UMBRALES: Umbrales = { avisoMs: 2 * 60_000, relevoMs: 30 * 60_000 }

export function decidir(e: Estado, salud: Salud, ahora: number, u: Umbrales = UMBRALES): Estado {
  // Con el relevo hecho no se vuelve solo: aquí ya hay cosas nuevas que el principal no tiene.
  if (e.fase === 'relevo') return { ...e, visto: ahora }
  if (salud === 'bien') return { fase: 'normal', caidoMs: 0, visto: ahora }
  if (salud === 'aislado') return { ...e, visto: ahora }
  // Un salto grande es que este equipo estuvo dormido o apagado: ese rato no se vio nada.
  const rato = ahora - e.visto, caidoMs = e.caidoMs + (rato > 0 && rato <= 5 * 60_000 ? rato : 0)
  return { fase: caidoMs >= u.relevoMs ? 'relevo' : caidoMs >= u.avisoMs ? 'espera' : e.fase, caidoMs, visto: ahora }
}

const NOMBRE = /^electsun-(\d{4}-\d{2}-\d{2})_(\d{6})\.tar\.gz$/
/** De cuándo es una copia, por su nombre. Van en hora UTC. */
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

function correr(orden: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv; a?: string; segundos?: number } = {}): Promise<string> {
  return new Promise((ok, mal) => {
    const p = spawn(orden, args, { cwd: o.cwd, env: { ...process.env, ...o.env }, stdio: ['ignore', 'pipe', 'pipe'], timeout: (o.segundos ?? 120) * 1000 })
    let dicho = '', error = ''
    p.stderr.on('data', (d) => { error = (error + d).slice(-2000) })
    const fin = (codigo: number | null) => (codigo === 0 ? ok(dicho.trim()) : mal(new Error(`${orden} ${args[0] ?? ''}: ${codigo ?? 'cortado'} ${error.trim().split('\n').slice(-3).join(' · ')}`)))
    p.on('error', mal)
    if (!o.a) { p.stdout.on('data', (d) => { dicho += d }); p.on('close', fin); return }
    const s = createWriteStream(o.a, { mode: 0o600 })
    p.stdout.pipe(s)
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

class Relevo {
  readonly casa = env('RELEVO_DIR')
  readonly secretos = env('RELEVO_SECRETOS')
  readonly app = join(this.casa, 'app')
  readonly copias = join(this.casa, 'copias')
  readonly puerto = Number(env('RELEVO_PUERTO', '8090'))
  readonly #archivo = join(this.casa, 'estado.json')
  #dicho = ''
  #pagina: Server | null = null
  #cierre: NodeJS.Timeout | undefined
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

  // El otro solo entiende estas palabras: su llave no abre nada más (docs/relevo.md).
  pide(que: string, a?: string) {
    return correr('ssh', ['-F', join(this.secretos, 'ssh.conf'), '-o', 'BatchMode=yes', 'principal', que], { ...(a && { a }), segundos: 300 })
  }
  ultima(): string | undefined { return readdirSync(this.copias).filter((n) => NOMBRE.test(n)).sort().at(-1) }

  async traerCopia() {
    // Una por proceso: `traer` a mano no pisa la que esté llegando. Las que quedaron a medias se quitan.
    for (const n of readdirSync(this.copias)) if (n.startsWith('.llegando') && Date.now() - statSync(join(this.copias, n)).mtimeMs > 3_600_000) rmSync(join(this.copias, n))
    const parcial = join(this.copias, `.llegando-${process.pid}`)
    await this.pide('copia', parcial)
    // Entera, y con lo que ella misma dice que lleva: una a medias no puede pasar por buena.
    await correr('tar', ['-tzf', parcial])
    const nombre = `electsun-${new Date().toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '')}.tar.gz`
    renameSync(parcial, join(this.copias, nombre))
    const si = quedan(readdirSync(this.copias), new Date())
    for (const n of readdirSync(this.copias)) if (NOMBRE.test(n) && !si.has(n)) rmSync(join(this.copias, n))
    return nombre
  }
  /** Los ajustes y el programa del otro, ya compilado: el día que haga falta no se depende de nadie. */
  async traerPrograma() {
    await this.pide('ajustes', join(this.secretos, 'ajustes.n'))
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
    await this.pide('programa', bulto)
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
      const reciente = sabe && Date.now() - Date.parse(horaDe(copia)!) < 3_600_000 + Number(env('RELEVO_MIN', '30')) * 60_000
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
    return join(vuelta, readdirSync(vuelta).filter((n) => NOMBRE.test(n)).sort().at(-1)!)
  }
  async parar(puerto: number) { await correr('systemctl', ['--user', 'stop', `electsun-respaldo-${puerto}`]).catch(() => {}) }

  /** A qué túnel va el nombre de la app: es el único interruptor, y nunca pueden atender los dos. */
  async nombreA(tunel: string) {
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
    this.estado = { ...antes, fase: 'relevo', desde: new Date().toISOString(), copia: horaDe(nombre)!, sinNombre: true }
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

async function mirar(r: Relevo) {
  const u: Umbrales = { avisoMs: Number(env('RELEVO_AVISO_MIN', '2')) * 60_000, relevoMs: Number(env('RELEVO_MIN', '30')) * 60_000 }
  const cadaCopia = Number(env('RELEVO_COPIA_MIN', '10')) * 60_000, cada = Number(env('RELEVO_CADA_S', '30')) * 1000
  // Tras un reinicio se sigue donde iba: la página, o la app si ya atendía.
  if (r.estado.fase === 'espera') await r.abrirPagina()
  if (r.estado.fase === 'relevo' && !(await abre(`http://127.0.0.1:${r.puerto}`))) {
    await correr('docker', ['compose', 'up', '-d', '--wait', 'bd'], { cwd: r.app, env: r.ajustes(r.puerto) })
    await r.atender(r.estado)
  }
  let trajo = 0, antes: Salud | '' = ''
  for (;;) {
    r.leer()
    const salud = r.estado.fase === 'relevo' ? 'mal' : await r.salud(), sigue = decidir(r.estado, salud, Date.now(), u)
    if (salud !== antes && r.estado.fase !== 'relevo') di(`Principal: ${salud}`)
    antes = salud
    if (sigue.fase !== r.estado.fase) {
      di(`${r.estado.fase} → ${sigue.fase}`)
      // Si el cambio no sale, se queda en la fase de antes y se vuelve a intentar en la próxima vuelta.
      try { const hecho = await r.pasarA(sigue.fase); r.estado = { ...sigue, ...(sigue.fase === 'relevo' && hecho), fase: sigue.fase } } catch (e) { di(`No se pudo: ${(e as Error).message}`); r.estado = { ...sigue, fase: r.estado.fase } }
    } else { r.estado = sigue; if (sigue.sinNombre) await r.ponerNombre() }
    r.guardar()
    if (salud === 'bien' && Date.now() - trajo >= cadaCopia) {
      trajo = Date.now()
      await r.traer().catch((e: Error) => di(`No llegó la copia: ${e.message}`))
    }
    await dormir(cada)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = new Relevo(), que = process.argv[2] ?? ''
  if (!que) await mirar(r)
  else if (que === 'estado') { const c = r.ultima(); console.log(JSON.stringify({ ...r.estado, principal: await r.salud(), copia: c ?? null, copiaHace: c ? `${Math.round((Date.now() - statSync(join(r.copias, c)).mtimeMs) / 60_000)} min` : null, copias: readdirSync(r.copias).length }, null, 1)) }
  else if (que === 'traer') console.log(await r.traer())
  else if (que === 'normal' || que === 'entrega') {
    if (que === 'entrega') {
      if (r.estado.fase !== 'relevo') throw new Error('Aquí no se ha atendido a nadie: no hay nada que entregar.')
      // Desde antes de parar nada: un Ctrl-C o una conexión que se corta no pueden dejar esto a medias.
      const corte = new AbortController()
      for (const x of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(x, () => corte.abort())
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
          try { await r.pasarA('normal'); break } catch (e) { console.log(`La dirección no cambió: ${(e as Error).message}\nPulsa Intro para probar otra vez, o Ctrl-C para que siga atendiendo este.`) }
        }
      } catch (e) {
        // Falle lo que falle, no se deja a nadie fuera: vuelve a atender este.
        await r.cerrarPagina(); await r.atender(r.estado)
        throw new Error(`${(e as Error).message} Sigue atendiendo este servidor.`)
      }
      process.stdin.pause()
    } else {
      if (await r.salud() !== 'bien') throw new Error('El principal no responde: no le devuelvo el nombre.')
      try { await r.pasarA('normal') } catch (e) { await r.cerrarPagina(); if (r.estado.fase === 'relevo') await r.atender(r.estado); throw e }
    }
    r.estado = { fase: 'normal', caidoMs: 0, visto: Date.now() }; r.guardar(); console.log('Atiende el principal.')
  }
  else if (que === 'ensayo') {
    if (r.estado.fase === 'relevo') throw new Error('Está atendiendo: un ensayo pisaría lo que hay.')
    const copia = await r.restaurar(), puerto = r.puerto + 5
    try { await r.arrancar(puerto); console.log(`La app abre con ${copia} (${createHash('sha256').update(readFileSync(join(r.copias, copia))).digest('hex').slice(0, 12)}).`) } finally { await r.parar(puerto) }
  } else { console.error('No conozco esa orden.'); process.exitCode = 2 }
}
