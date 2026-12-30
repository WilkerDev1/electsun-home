/**
 * Publica la app de Android: construye las pantallas, las empaqueta, firma el manifiesto y lo deja todo en una carpeta lista
 * para copiar (al servidor, `MOVIL_DIR`, o a una publicación de GitHub). Los nombres son planos para que valga en los dos.
 *
 *   node scripts/movil-publica.ts clave <archivo>                    una clave nueva, fuera del repositorio
 *   ELECTSUN_CLAVE_FIRMA=<archivo> node scripts/movil-publica.ts     las pantallas
 *   … node scripts/movil-publica.ts --apk a.apk --apk b.apk          además, el APK (uno por arquitectura)
 *
 * Opciones: `--canal pruebas|estable`, `--salida <carpeta>`, `--sin-construir`, `--solo-apk`.
 *
 * Los dibujos (`escenas/`) son casi todo el peso y casi nunca cambian. Al publicar un APK se guarda qué dibujos lleva
 * (`base-<huella>.json`, que se queda en `--salida`) y cada publicación de pantallas hace, además del paquete entero, uno
 * ligero por cada APK de esos: solo con los dibujos que no tiene. Sin esa lista se publica entero, y nada más.
 * `--escenas <escenas.json>`: la lista de los dibujos del APK, si no se construyó aquí mismo.
 * `ELECTSUN_SERVIDOR` es la API contra la que se construyen las pantallas (la de verdad si no se dice).
 */
import { execFileSync } from 'node:child_process'
import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const RAIZ = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const APP = 'net.electsun.home'

// ── Firma minisign ─────────────────────────────────────────────────────────
// Clave secreta sin contraseña (`minisign -G -W` o `clave` de aquí): Ed, sin KDF, B2, sal y límites, número, semilla y pública.
const LARGO_SECRETA = 158
const PREFIJO_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex')

export interface Clave { numero: Buffer; privada: KeyObject }

/** Si está dentro del repositorio, una clave acaba en git algún día. */
function fueraDelRepo(ruta: string): string {
  const r = resolve(ruta), real = existsSync(r) ? realpathSync(r) : join(existsSync(dirname(r)) ? realpathSync(dirname(r)) : dirname(r), r.split(sep).at(-1)!)
  if (real === RAIZ || real.startsWith(RAIZ + sep)) throw new Error('La clave va fuera del repositorio.')
  return real
}

export function nuevaClave(ruta: string): string {
  const destino = fueraDelRepo(ruta)
  if (existsSync(destino)) throw new Error(`Ya hay un archivo en ${destino}: no se pisa una clave.`)
  const par = generateKeyPairSync('ed25519'), semilla = par.privateKey.export({ format: 'der', type: 'pkcs8' }).subarray(-32)
  const publica = par.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32), numero = randomBytes(8)
  const secreta = Buffer.concat([Buffer.from('Ed'), Buffer.alloc(2), Buffer.from('B2'), Buffer.alloc(48), numero, semilla, publica, Buffer.alloc(32)])
  const corta = Buffer.concat([Buffer.from('Ed'), numero, publica]).toString('base64')
  mkdirSync(dirname(destino), { recursive: true, mode: 0o700 })
  writeFileSync(destino, `untrusted comment: electsun, clave secreta sin contraseña\n${secreta.toString('base64')}\n`, { mode: 0o600 })
  writeFileSync(`${destino}.pub`, `untrusted comment: electsun, clave publica\n${corta}\n`)
  return corta
}

export function leerClave(ruta: string): Clave {
  const b = Buffer.from(readFileSync(fueraDelRepo(ruta), 'utf8').trim().split('\n').at(-1)!, 'base64')
  if (b.length !== LARGO_SECRETA || b.toString('latin1', 0, 2) !== 'Ed' || b.readUInt16BE(2) !== 0) throw new Error('No es una clave minisign sin contraseña (`minisign -G -W`).')
  return { numero: b.subarray(54, 62), privada: createPrivateKey({ key: Buffer.concat([PREFIJO_PKCS8, b.subarray(62, 94)]), format: 'der', type: 'pkcs8' }) }
}

export function firmar(datos: Buffer, clave: Clave, comentario: string): string {
  const firma = sign(null, createHash('blake2b512').update(datos).digest(), clave.privada)
  const global = sign(null, Buffer.concat([firma, Buffer.from(comentario)]), clave.privada)
  return `untrusted comment: firma de electsun\n${Buffer.concat([Buffer.from('ED'), clave.numero, firma]).toString('base64')}\ntrusted comment: ${comentario}\n${global.toString('base64')}\n`
}

// ── Publicar ───────────────────────────────────────────────────────────────
const sha256 = (ruta: string) => createHash('sha256').update(readFileSync(ruta)).digest('hex')
const capaActual = () => Number(readFileSync(join(RAIZ, 'apps/movil/capa'), 'utf8').trim())
const anterior = (ruta: string): number => (existsSync(ruta) ? Number(JSON.parse(readFileSync(ruta, 'utf8')).numero) || 0 : 0)

/** Primero a un archivo aparte: quien lo esté bajando no ve uno a medias. */
function deja(ruta: string, contenido: string): void {
  writeFileSync(`${ruta}.tmp`, contenido)
  renameSync(`${ruta}.tmp`, ruta)
}

function firmaManifiesto(salida: string, nombre: string, m: object, clave: Clave): void {
  const texto = `${JSON.stringify(m, null, 1)}\n`
  deja(join(salida, `${nombre}.minisig`), firmar(Buffer.from(texto), clave, `electsun ${nombre}`))
  deja(join(salida, nombre), texto)
}

/** El número solo sube: la hora, y si el reloj va atrás, el anterior más uno. */
export const numeroNuevo = (antes: number, ahora = Math.floor(Date.now() / 1000)) => Math.max(ahora, antes + 1)

/** Lo que nunca va en un paquete: la lista de dibujos solo la quieren el binario al compilarse y este guion. */
const LISTA = 'escenas.json'
/** De cuántos APK distintos se sigue haciendo paquete ligero. Los más viejos bajan el entero. */
const BASES = 3
const basesDe = (salida: string) => readdirSync(salida).filter((f) => /^base-[0-9a-f]{64}\.json$/.test(f))
  .sort((a, b) => statSync(join(salida, b)).mtimeMs - statSync(join(salida, a)).mtimeMs)

function empaqueta(dist: string, destino: string, sin: string[] = []) {
  const fuera = `${destino}.sin`
  writeFileSync(fuera, [LISTA, ...sin].map((f) => `./${f}\n`).join(''))
  try { execFileSync('tar', ['--sort=name', '--mtime=@0', '--owner=0', '--group=0', '--numeric-owner', '--anchored', '--no-wildcards', `--exclude-from=${fuera}`, '-C', dist, '-czf', `${destino}.tmp`, '.']) } finally { rmSync(fuera) }
  renameSync(`${destino}.tmp`, destino)
  return { archivo: basename(destino), bytes: statSync(destino).size, sha256: sha256(destino) }
}

/** El mismo paquete para quien ya tiene los dibujos de cada base. */
function empaquetaLigeros(dist: string, salida: string, raiz: string) {
  const lista = join(dist, LISTA)
  if (!existsSync(lista)) return []
  const ahora = JSON.parse(readFileSync(lista, 'utf8')) as Record<string, string>
  return basesDe(salida).slice(0, BASES).map((f) => {
    const suyos = JSON.parse(readFileSync(join(salida, f), 'utf8')) as Record<string, string>, base = f.slice(5, -5)
    const tiene = Object.keys(ahora).filter((d) => Object.hasOwn(suyos, d) && suyos[d] === ahora[d]).map((d) => `escenas/${d}`)
    return { base, ...empaqueta(dist, join(salida, `${raiz}-${base.slice(0, 8)}.tar.gz`), tiene) }
  })
}

/**
 * Cada `capa` tiene su manifiesto, `<canal>-pantallas-<capa>.json`: sacar pantallas de una no deja sin las suyas a quien sigue en otra. Los
 * binarios 0.1 y 0.2 piden el nombre sin número y son de la 2: mientras quede alguien en ellos, se escribe también para ellos, y solo con la 2.
 */
const CAPA_SIN_NOMBRE = 2
const manifiestosDe = (salida: string, canal: string) => readdirSync(salida).filter((f) => new RegExp(`^${canal}-pantallas(-\\d+)?\\.json$`).test(f))

export function publicaPantallas(o: { dist: string; salida: string; canal: string; clave: Clave; version: string; ahora?: number; capa?: number }) {
  if (!existsSync(join(o.dist, 'index.html'))) throw new Error(`No hay pantallas construidas en ${o.dist}.`)
  mkdirSync(o.salida, { recursive: true })
  const capa = o.capa ?? capaActual(), nombre = `${o.canal}-pantallas-${capa}.json`, viejo = `${o.canal}-pantallas.json`, nombres = capa === CAPA_SIN_NOMBRE ? [nombre, viejo] : [nombre]
  const numeroDe = (n: string) => anterior(join(o.salida, n)), antes = Math.max(...nombres.map(numeroDe))
  // Los paquetes no dicen su capa: el número sube sobre los de todas, o dos publicadas en el mismo segundo compartirían archivo.
  const numero = numeroNuevo(Math.max(0, ...manifiestosDe(o.salida, o.canal).map(numeroDe)), o.ahora), raiz = `pantallas-${o.canal}-${numero}`
  const entero = empaqueta(o.dist, join(o.salida, `${raiz}.tar.gz`)), ligeros = empaquetaLigeros(o.dist, o.salida, raiz)
  const m = { tipo: 'pantallas', canal: o.canal, numero, capa, version: o.version, ...entero, ...(ligeros.length && { ligeros }) }
  for (const n of nombres) firmaManifiesto(o.salida, n, m, o.clave)
  // Se quedan los que dice algún manifiesto, sea de la capa que sea, y el de antes: puede que alguien lo esté bajando.
  const suyo = new RegExp(`^pantallas-${o.canal}-(\\d+)(-[0-9a-f]{8})?\\.tar\\.gz$`), de = (f: string) => Number(suyo.exec(f)?.[1])
  const paquetes = readdirSync(o.salida).filter((f) => suyo.test(f)), quedan = [antes, ...manifiestosDe(o.salida, o.canal).map(numeroDe)]
  for (const f of paquetes) if (!quedan.includes(de(f))) rmSync(join(o.salida, f))
  return { ...m, manifiestos: nombres }
}

/** Lo que dice el APK de sí mismo, con `aapt2` del SDK. */
function miraApk(ruta: string): { versionCode: number; version: string; abi: string } {
  const sdk = process.env.ANDROID_HOME ?? join(process.env.HOME ?? '', 'Android/Sdk')
  const herramientas = readdirSync(join(sdk, 'build-tools')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const dice = (que: string) => execFileSync(join(sdk, 'build-tools', herramientas.at(-1)!, 'aapt2'), ['dump', que, ruta], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const t = dice('badging')
  const [, paquete, codigo, version] = /package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'/.exec(t) ?? []
  const abis = [...(/^native-code: (.*)$/m.exec(t)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((x) => x[1]!)
  if (paquete !== APP) throw new Error(`${ruta}: no es ${APP}.`)
  if (abis.length !== 1) throw new Error(`${ruta}: un APK por arquitectura (${abis.join(', ') || 'ninguna'}).`)
  // El recorte de recursos ya se lo llevó una vez, y sin eso ningún reloj encuentra al teléfono.
  if (!/array\/android_wear_capabilities\b[^]{0,200}"electsun_telefono"/.test(dice('resources'))) throw new Error(`${ruta}: falta el nombre con el que lo encuentra el reloj.`)
  return { versionCode: Number(codigo), version: version!, abi: abis[0]! }
}

/** `escenas`: la lista de los dibujos con los que se construyó ese APK. */
export function publicaApk(o: { apks: string[]; salida: string; canal: string; clave: Clave; escenas?: string; mira?: typeof miraApk }) {
  mkdirSync(o.salida, { recursive: true })
  const L = o.apks.map((ruta) => ({ ruta, ...(o.mira ?? miraApk)(ruta) })), nombre = `${o.canal}-apk.json`, uno = L[0]!
  if (L.some((a) => a.versionCode !== uno.versionCode || a.version !== uno.version)) throw new Error('Los APK no son de la misma versión.')
  if (uno.versionCode <= anterior(join(o.salida, nombre))) throw new Error(`versionCode ${uno.versionCode} no sube sobre el publicado.`)
  const apks: Record<string, { archivo: string; bytes: number; sha256: string }> = {}
  for (const a of L) {
    const archivo = `electsun-home-${uno.version}-${a.abi}.apk`, destino = join(o.salida, archivo)
    copyFileSync(a.ruta, `${destino}.tmp`)
    renameSync(`${destino}.tmp`, destino)
    apks[a.abi] = { archivo, bytes: statSync(destino).size, sha256: sha256(destino) }
  }
  const m = { tipo: 'apk', canal: o.canal, numero: uno.versionCode, capa: capaActual(), version: uno.version, apks }
  if (o.escenas && existsSync(o.escenas)) copyFileSync(o.escenas, join(o.salida, `base-${sha256(o.escenas)}.json`))
  firmaManifiesto(o.salida, nombre, m, o.clave)
  return m
}

function principal(): void {
  const { values: v, positionals: p } = parseArgs({
    allowPositionals: true,
    options: { canal: { type: 'string', default: 'pruebas' }, salida: { type: 'string' }, apk: { type: 'string', multiple: true }, 'sin-construir': { type: 'boolean' }, 'solo-apk': { type: 'boolean' }, escenas: { type: 'string' } },
  })
  if (p[0] === 'clave') {
    if (!p[1]) throw new Error('¿Dónde? node scripts/movil-publica.ts clave <archivo fuera del repositorio>')
    console.log(`Clave nueva en ${resolve(p[1])}. La pública, para compilar (ELECTSUN_CLAVE_PUBLICA):\n${nuevaClave(p[1])}`)
    return
  }
  const canal = v.canal!
  if (canal !== 'pruebas' && canal !== 'estable') throw new Error('--canal: pruebas o estable')
  if (!process.env.ELECTSUN_CLAVE_FIRMA) throw new Error('Falta ELECTSUN_CLAVE_FIRMA, el archivo de la clave secreta.')
  const clave = leerClave(process.env.ELECTSUN_CLAVE_FIRMA)
  const salida = resolve(RAIZ, v.salida ?? process.env.MOVIL_DIR ?? 'datos-locales/movil')
  const dist = join(RAIZ, 'apps/web/dist-movil')
  if (!v['solo-apk']) {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: RAIZ, encoding: 'utf8' }).trim()
    if (!v['sin-construir']) execFileSync('pnpm', ['--filter', '@electsun/web', 'build:movil'], { cwd: RAIZ, stdio: 'inherit' })
    const m = publicaPantallas({ dist, salida, canal, clave, version: git('rev-parse', '--short', 'HEAD') })
    console.log(`Pantallas ${m.numero} (${m.version}), ${[m, ...(m.ligeros || [])].map((x) => (x.bytes / 1e6).toFixed(1)).join(' y ')} MB, capa ${m.capa}.\nPara subir, en este orden: ${[m, ...(m.ligeros || [])].map((x) => x.archivo).concat(m.manifiestos.flatMap((n) => [`${n}.minisig`, n])).join(' ')}`)
  }
  if (v.apk?.length) console.log(`APK ${publicaApk({ apks: v.apk, salida, canal, clave, escenas: v.escenas ? resolve(v.escenas) : join(dist, LISTA) }).version}.`)
  console.log(`Listo en ${salida}: copia la carpeta a MOVIL_DIR del servidor, el manifiesto y su firma al final.`)
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(sep).join('/'))) {
  try { principal() } catch (e) { console.error((e as Error).message); process.exit(1) }
}
