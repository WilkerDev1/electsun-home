/** Las clases son de toda la app: dos hojas que definan la misma se pisan sin que nadie lo vea. Y una que ya no usa nadie, sobra. */
import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'

const SRC = path.join(import.meta.dirname, '../src'), todo = fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' }).map((f) => f.split(path.sep).join('/'))
const lee = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8'), HOJAS = todo.filter((f) => f.endsWith('.css')).map((f) => [f, lee(f).replace(/\/\*[\s\S]*?\*\//g, '')] as const)
/** Lo que está escrito en las pantallas, para saber si una clase vive: entera, o armada como `ad-${x}` o `n${3}`. */
const CODIGO = [...todo.filter((f) => /\.tsx?$/.test(f)).map(lee), ...['index.html', 'subir.html'].map((f) => fs.readFileSync(path.join(SRC, '..', f), 'utf8'))].join('\n')
const palabras = new Set(CODIGO.match(/[A-Za-z][\w-]*/g)), armadas = new Set([...CODIGO.matchAll(/(?<![\w-])([A-Za-z][\w-]*)\$\{/g)].map((m) => m[1]!)), finales = new Set([...CODIGO.matchAll(/\}(-[a-z][\w-]*)/g)].map((m) => m[1]!))
const vive = (c: string) => palabras.has(c) || c.startsWith('maplibregl') || armadas.has(c.replace(/\d+$/, '')) || [...armadas].some((p) => p.endsWith('-') && c.startsWith(p)) || [...finales].some((z) => c.endsWith(z))

/** Las que retocan a propósito lo de otra hoja: su nombre de clase no es una definición nueva. */
const RETOCAN = new Set(['remates.css', 'movil.css', 'repaso.css', 'gestos.css'])

it('ninguna clase se define en dos hojas', () => {
  const donde = new Map<string, Set<string>>(), sueltas = (sel: string) => { let q = sel; while (/\([^()]*\)/.test(q)) q = q.replace(/\([^()]*\)/g, ''); return q.split(',').map((x) => x.trim()) }
  for (const [f, css] of HOJAS) if (!RETOCAN.has(f)) for (const m of css.matchAll(/([^{};]*)\{/g)) for (const x of sueltas(m[1]!)) if (/^\.[A-Za-z][\w-]*$/.test(x)) donde.set(x, (donde.get(x) ?? new Set()).add(f))
  expect([...donde].filter(([, F]) => F.size > 1).map(([c, F]) => `${c}: ${[...F].sort().join(', ')}`).sort()).toEqual([])
})
it('ni dos animaciones llevan el mismo nombre', () => {
  const N = HOJAS.flatMap(([f, css]) => [...css.matchAll(/@keyframes ([\w-]+)/g)].map((m) => [m[1]!, f] as const))
  expect(N.filter(([n], i) => N.findIndex(([q]) => q === n) !== i).map(([n, f]) => `${n}: ${f}`)).toEqual([])
})
it('no queda ninguna clase que las pantallas ya no usen', () => {
  const C = new Set(HOJAS.flatMap(([, css]) => [...css.replace(/url\([^)]*\)|"[^"]*"|'[^']*'/g, '').matchAll(/\.([A-Za-z][\w-]*)(?=[^{};]*\{)/g)].map((m) => m[1]!)))
  expect([...C].filter((c) => !vive(c)).sort()).toEqual([])
})
