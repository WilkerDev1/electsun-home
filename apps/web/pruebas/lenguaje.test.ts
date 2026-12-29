/**
 * La app habla de «la red», no de «la calle». Se recorren los textos del código (cadenas, plantillas y texto de JSX, no los
 * comentarios ni los identificadores) de todo lo que alguien llega a leer: web, consola, API y paquetes.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { parseSync } from 'vite'
import { expect, it } from 'vitest'

const RAIZ = join(import.meta.dirname, '../../..')
const PROHIBIDO = /\bla calle\b|se fue la luz|\bsuelt[oa] de\b/i
/** Lo que escribió una persona (inventada) en los datos de muestra: un cliente habla como habla. */
const DICHO_POR_ALGUIEN = ['Anoche se fue la luz y la nevera se apagó un momento. Las luces no.']
/** Resúmenes de la API: documentación de las rutas, no se enseñan en ninguna pantalla. Las `notas` de un perfil son de dónde sale cada registro. */
const SIN_PANTALLA = ['packages/contracts/src/rutas.ts']

const archivos = (dir: string): string[] => readdirSync(join(RAIZ, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? (['node_modules', 'generado', 'test'].includes(e.name) ? [] : archivos(`${dir}/${e.name}`)) : /\.(tsx?|json)$/.test(e.name) ? [join(RAIZ, dir, e.name)] : []))

function textos(archivo: string): string[] {
  const codigo = readFileSync(archivo, 'utf8'), L: string[] = []
  const anda = (n: unknown): void => {
    if (typeof n === 'string') { if (archivo.endsWith('.json')) L.push(n); return }
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(anda)
    const q = n as Record<string, unknown>
    if (q.type === 'Literal' && typeof q.value === 'string') L.push(q.value)
    if (q.type === 'JSXText') L.push(q.value as string)
    if (q.type === 'TemplateLiteral') L.push((q.quasis as { value: { cooked: string } }[]).map((x) => x.value.cooked).join('…'))
    for (const [k, x] of Object.entries(q)) if (!(archivo.endsWith('.json') && k === 'notas') && (archivo.endsWith('.json') || (x && typeof x === 'object'))) anda(x)
  }
  if (archivo.endsWith('.json')) anda(JSON.parse(codigo))
  else { const r = parseSync(archivo, codigo); expect(r.errors, archivo).toEqual([]); anda(r.program) }
  return L.map((t) => t.replace(/\s+/g, ' '))
}

it('ningún texto dice «la calle», «se fue la luz» ni «suelto de»', () => {
  const dirs = ['apps/web/src', 'apps/consola/src', 'apps/api/src', 'apps/emulador/src', ...readdirSync(join(RAIZ, 'packages'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => `packages/${e.name}`)]
  const F = dirs.flatMap(archivos).filter((f) => !SIN_PANTALLA.includes(relative(RAIZ, f)))
  expect(F.length).toBeGreaterThan(300)
  const malos = F.flatMap((f) => textos(f).filter((t) => PROHIBIDO.test(t) && !DICHO_POR_ALGUIEN.includes(t)).map((t) => `${relative(RAIZ, f)}: ${t.slice(0, 120)}`))
  expect(malos).toEqual([])
  // Lee todo el código: con la máquina cargada pasa de los 5 s de fábrica.
}, 30_000)
