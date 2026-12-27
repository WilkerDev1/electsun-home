/**
 * Trae a esta app lo que el diseñador cambió en el prototipo, con una fusión a tres bandas palabra a palabra. El porqué, en `LEEME.md`.
 *
 *   node herramientas/traer-diseno.mjs [--escribe] [--a <commit>] [--base <commit>] [--en <carpeta de la app>]
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? undefined : process.argv[i + 1] }
const APP = path.resolve(arg('en') ?? path.join(import.meta.dirname, '..')), RAIZ = path.resolve(import.meta.dirname, '../../..')
const ficha = JSON.parse(fs.readFileSync(path.join(APP, 'diseno.json'), 'utf8')), DE = ficha.carpeta
const escribe = process.argv.includes('--escribe'), base = arg('base') ?? ficha.base, hasta = arg('a')
const git = (...a) => execFileSync('git', a, { cwd: RAIZ, maxBuffer: 1 << 28 })

// ── Lo que hay en cada lado ──
const SUYO = /^(src\/|fuentes\/)/, FICTICIA = 'src/fuentes/ficticia/datos/', sinTokens = path.posix.dirname(DE) + '/tokens.ts'
const lista = (c) => git('ls-tree', '-r', '--name-only', '-z', c, '--', DE, sinTokens).toString().split('\0').filter(Boolean)
const enDisco = () => git('ls-files', '-co', '--exclude-standard', '-z', '--', DE, sinTokens).toString().split('\0').filter((f) => f && fs.existsSync(path.join(RAIZ, f)))
const lee = (c, f) => (c ? git('show', `${c}:${f}`) : fs.readFileSync(path.join(RAIZ, f)))
/** Lo que el prototipo tiene junto a las pantallas de la visita y aquí son datos, con su gemelo real. */
const APARTE = { 'src/pantallas/visita/almacen.ts': 'trabajos.ts', 'src/pantallas/visita/datos.ts': 'visitaActiva.ts', 'src/instalacion/perfil.ts': 'instalacion.ts', 'src/instalacion/demo.ts': 'instalacionDemo.ts' }
/** Dónde vive aquí un archivo del prototipo; nulo si no se trae. */
export const destino = (f) => {
  if (f === sinTokens) return 'tokens.ts'
  const r = f.slice(DE.length + 1)
  if (!SUYO.test(r)) return null
  return r.startsWith('src/datos/') ? r.replace('src/datos/', FICTICIA) : APARTE[r] ? FICTICIA + APARTE[r] : r
}
/** Un archivo que cambió de carpeta: sus importaciones se rehacen desde donde vive ahora. */
export const recoloca = (t, f) => {
  const a = destino(f); if (!a?.startsWith(FICTICIA)) return t
  return t.replace(/(from ')(\.[^']+)'/g, (_, d, q) => { const s = path.posix.join(path.posix.dirname(f), q), r = path.posix.relative(path.posix.dirname(`apps/web/${a}`), s.startsWith(DE) ? `apps/web/${destino(s)}` : s); return `${d}${r.startsWith('.') ? r : `./${r}`}'` })
}
/** Las diferencias sabidas se igualan antes de comparar: así no cuentan como cambio de nadie. */
export const iguala = (t) => t.replace(/'((?:\.\.\/)+)\.\.\/tokens'/g, "'$1tokens'").replace(/'(?:\.\.\/)+apps\/(?:app\/assets|web)\/marca\//g, "'../../marca/")

// ── Fusión palabra a palabra ──
const FICHAS = /[\p{L}\p{N}_$]+|\s+|./gsu, TEXTO = /\.(tsx?|css|json|html|mjs)$/
const parte = (t) => (t.match(FICHAS) ?? []).map((x) => x.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r')).join('\n') + '\n'
const junta = (t) => t.replace(/\n$/, '').split('\n').map((l) => (/^(<{7}|\|{7}|={7}|>{7})( |$)/.test(l) ? `\n${l}\n` : l.replace(/\\(\\|n|r)/g, (_, c) => (c === 'n' ? '\n' : c === 'r' ? '\r' : '\\')))).join('')
export function fusiona(nuestro, antes, suyo) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'diseno-')), f = (n, t) => { const p = path.join(d, n); fs.writeFileSync(p, parte(t)); return p }
  try {
    const r = spawnSync('git', ['merge-file', '-p', '--diff3', '--diff-algorithm=histogram', '-L', 'aqui', '-L', 'antes', '-L', 'diseno', f('n', nuestro), f('b', antes), f('s', suyo)], { maxBuffer: 1 << 28 })
    if (r.status === null || r.status > 127) throw new Error(r.stderr.toString() || 'git merge-file no pudo')
    return { texto: junta(r.stdout.toString()), choques: r.status }
  } finally { fs.rmSync(d, { recursive: true, force: true }) }
}

function traer() {
  const antes = new Set(lista(base)), ahora = new Set(hasta ? lista(hasta) : enDisco()), cuenta = { nuevo: [], igual: 0, entra: [], fusion: [], choque: [], borrado: [] }
  const pon = (a, x) => { if (!escribe) return; fs.mkdirSync(path.dirname(path.join(APP, a)), { recursive: true }); fs.writeFileSync(path.join(APP, a), x) }
  for (const f of new Set([...antes, ...ahora])) {
    const a = destino(f)
    if (!a) continue
    const aqui = path.join(APP, a), hay = fs.existsSync(aqui)
    if (!ahora.has(f)) { cuenta.borrado.push(a); continue }
    const texto = TEXTO.test(f), limpia = (b) => (texto ? Buffer.from(iguala(recoloca(b.toString(), f))) : b)
    const s = limpia(lee(hasta, f))
    if (!antes.has(f)) { if (hay && !fs.readFileSync(aqui).equals(s)) cuenta.choque.push(`${a} (ya existe aquí y es otro)`); else { cuenta.nuevo.push(a); pon(a, s) } continue }
    const b = limpia(lee(base, f))
    if (b.equals(s)) { cuenta.igual++; continue }
    if (!hay) { cuenta.choque.push(`${a} (aquí ya no está)`); continue }
    const n = fs.readFileSync(aqui)
    if (n.equals(b)) { cuenta.entra.push(a); pon(a, s); continue }
    if (n.equals(s)) { cuenta.igual++; continue }
    if (!texto) { cuenta.choque.push(`${a} (binario)`); continue }
    const r = fusiona(n.toString(), b.toString(), s.toString())
    r.choques ? cuenta.choque.push(`${a} (${r.choques})`) : cuenta.fusion.push(a)
    pon(a, r.texto)
  }
  const di = (t, L) => L.length && console.log(`${t}\n${L.map((x) => `  ${x}`).join('\n')}`)
  console.log(`${base} → ${hasta ?? 'lo que hay en la carpeta'}${escribe ? '' : ' (sin escribir)'}`)
  di('Nuevos:', cuenta.nuevo); di('Entran tal cual:', cuenta.entra); di('Fusionados:', cuenta.fusion); di('Borrados allí, siguen aquí:', cuenta.borrado); di('Chocan:', cuenta.choque)
  if (escribe && hasta && !cuenta.choque.length) fs.writeFileSync(path.join(APP, 'diseno.json'), JSON.stringify({ ...ficha, base: git('rev-parse', '--short', hasta).toString().trim() }, null, 2) + '\n')
  if (cuenta.choque.length) process.exitCode = 1
}
if (process.argv[1] === import.meta.filename) traer()
