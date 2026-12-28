/** Lo que se publica: se construye de verdad y se mira por dentro. Ni los datos del prototipo ni sus mandos pueden llegar a un cliente. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { build, type Rolldown } from 'vite'

const RAIZ = path.resolve(import.meta.dirname, '..')
/** Construye sin escribir y devuelve los módulos y el código. */
async function construye(mode: string) {
  const r = (await build({ root: RAIZ, mode, logLevel: 'silent', build: { write: false, minify: true } })) as Rolldown.RolldownOutput, T = r.output.filter((x): x is Rolldown.OutputChunk => x.type === 'chunk')
  return { modulos: T.flatMap((x) => Object.entries(x.modules).filter(([, m]) => m.renderedLength > 0).map(([id]) => path.relative(RAIZ, id))), codigo: T.map((x) => x.code).join('\n'), todo: r.output, html: String((r.output.find((x) => x.fileName === 'index.html') as Rolldown.OutputAsset | undefined)?.source ?? '') }
}
describe('lo que se publica', () => {
  let real: Awaited<ReturnType<typeof construye>>, ficticia: typeof real, antes: string | undefined
  beforeAll(async () => { antes = process.env.NODE_ENV; process.env.NODE_ENV = 'production'; real = await construye('production'); ficticia = await construye('ficticia') }, 60_000)
  afterAll(() => { process.env.NODE_ENV = antes })
  it('no lleva la fuente ficticia ni los mandos de la demostración', () => { expect(real.modulos.length).toBeGreaterThan(50); expect(real.modulos.filter((m) => /ficticia|Demo\.tsx/.test(m))).toEqual([]) })
  it('no lleva nombres del prototipo', async () => { const { FLOTA } = await import('../src/fuentes/ficticia/datos/flota.ts'), N = FLOTA.flatMap((s) => [s.nombre, s.cliente]); expect(N.length).toBeGreaterThan(40); expect(N.filter((n) => ficticia.codigo.includes(n)).length).toBeGreaterThan(40); expect(N.filter((n) => real.codigo.includes(n))).toEqual([]) })
  it('mientras nadie revise el corte, no lleva sus tablas, su orden ni sus textos', async () => {
    const { ANTES, MANIOBRAS, REVISADO, sitioDe, planDe } = await import('../src/datos/corte.ts'); if (REVISADO) return
    const S = (['calle', 'salida', 'dc', 'bat'] as const).map((k) => sitioDe(k, 'hibrido')), T = [...ANTES.map((q) => q[1]), ...MANIOBRAS.flatMap((m) => [m.fuente, m.modelo.source, ...(m.previos ?? []).flatMap((p) => [p.texto, p.porque])]), ...S.flatMap((s) => [s.puntas, s.en]), 'Probar el multímetro', 'Quitar el candado y encender', 'Abrir y poner candado', 'Abierto y con candado', 'con candado', 'Cuánto hay que esperar', 'Abrir: ', 'lo medido no vale']
    expect(planDe).toBeTypeOf('function'); expect(T.length).toBeGreaterThan(20); expect(T.filter((x) => real.codigo.includes(x))).toEqual([])
    // Las mismas búsquedas sí dan en el modo del diseñador: no pasan por estar mal escritas.
    expect(T.filter((x) => !ficticia.codigo.includes(x))).toEqual([]); expect(real.modulos.filter((m) => /datos\/corte\.ts|visita\/Corte\.tsx/.test(m))).toEqual([]); expect(real.codigo).toContain('El corte no está revisado')
  })
  it('no lleva nada de la máquina donde se construyó', () => expect(real.codigo.includes(os.homedir()) || real.html.includes(os.homedir())).toBe(false))
  it('no necesita permisos que el servidor no da: ni guiones en la página ni direcciones de fuera', () => { expect(real.html).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/); expect(real.html).not.toMatch(/(?:src|href)="https?:/); expect(real.codigo).not.toMatch(/\beval\(|new Function\(/) })
  it('para abrirse sin señal guarda la página y todo lo que nombra: código, estilos, letra y dibujos', async () => {
    const F = new Map(real.todo.map((x) => ['/' + x.fileName, x.type === 'chunk' ? x.code : Buffer.from(x.source)])), caja = new Map<string, Response>(), ruta = (k: string | { url: string }) => (typeof k === 'string' ? k : new URL(k.url).pathname), oye: Record<string, (e: unknown) => void> = {}
    caja.set('/assets/index-de-antes.js', new Response('viejo'))
    runInNewContext(fs.readFileSync(path.join(RAIZ, 'public/sw.js'), 'utf8'), { self: { addEventListener: (t: string, f: (e: unknown) => void) => { oye[t] = f }, skipWaiting: async () => {} }, caches: { open: async () => ({ match: async (k: string) => caja.get(ruta(k))?.clone(), put: async (k: string, r: Response) => { caja.set(ruta(k), r) }, keys: async () => [...caja.keys()].map((k) => ({ url: `https://app.test${k}` })), delete: async (k: { url: string }) => caja.delete(ruta(k)) }) }, fetch: async (u: string) => (F.has(u) ? new Response(F.get(u) as BodyInit) : new Response('', { status: 404 })), location: { origin: 'https://app.test' }, setTimeout, URL, Response, Promise, Set })
    let hecho: Promise<unknown> | undefined; oye.install!({ waitUntil: (p: Promise<unknown>) => { hecho = p } }); await hecho
    expect([...caja.keys()].sort()).toEqual([...F.keys()].filter((f) => f === '/index.html' || (f.startsWith('/assets/') && !/\/(Calles|maplibre-gl-worker)-/.test(f))).sort())
    // El motor de las calles se baja al abrir el mapa grande: ni se guarda de antemano ni viaja en el arranque.
    expect([...F.keys()].filter((f) => /\/(Calles|maplibre-gl-worker)-/.test(f))).toHaveLength(2); const arranque = real.todo.find((x) => x.type === 'chunk' && x.isEntry) as Rolldown.OutputChunk; expect(Object.keys(arranque.modules).filter((m) => /maplibre|pmtiles|calles\/|MapaGrande|mando\.ts|dedos\.ts/.test(m))).toEqual([])
  })
  it('el modo del diseñador sí la lleva, y no pide nada al servidor', () => { expect(ficticia.modulos.some((m) => m.includes('fuentes/ficticia/datos'))).toBe(true); expect(ficticia.modulos.filter((m) => m.includes('fuentes/real/api'))).toEqual([]) })
})
