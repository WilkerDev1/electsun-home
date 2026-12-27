/** El puente con el binario de Android: qué hace en el navegador (nada nuevo) y qué manda dentro de la app. Y las cuentas del gesto, los bordes y el teclado. */
import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import type { Bordes, GestoAtras } from '../src/nativo/puente.ts'
import { fondoDe, luz } from '../src/nativo/barras.ts'
import { ponBordes } from '../src/nativo/bordes.ts'
import { pose } from '../src/nativo/gesto.ts'
import { cabe, deAviso } from '../src/nativo/tacto.ts'
import { cuanto } from '../src/nativo/teclado.ts'
import { conDedo } from '../src/nativo/tocar.ts'

type G = { __TAURI_INTERNALS__?: unknown; __movil?: { ordenes: { orden: string; con: Record<string, unknown> }[]; atiende: boolean; salio: number; atras: (f: string, p?: number, b?: string) => void; bordes: (b: object) => void }; localStorage?: unknown; addEventListener?: unknown; document?: unknown }
const g = globalThis as G, espera = () => new Promise((r) => setTimeout(r, 0))
afterEach(() => { delete g.__TAURI_INTERNALS__; delete g.__movil; vi.unstubAllGlobals(); vi.resetModules() })
const enApp = async () => { vi.stubGlobal('addEventListener', () => {}); vi.stubGlobal('document', { body: null, documentElement: null }); vi.resetModules(); (await import('../src/nativo/mentira.ts')).mentira({ pinta: false }); return import('../src/nativo/puente.ts') }

test('en el navegador no hay app: ninguna orden falla ni hace nada, y la sesión va donde siempre', async () => {
  const caja = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => caja.get(k) ?? null, setItem: (k: string, v: string) => caja.set(k, v), removeItem: (k: string) => caja.delete(k) }); vi.resetModules()
  const P = await import('../src/nativo/puente.ts'); assert.equal(P.esApp, false); assert.equal(await P.capa(), null); assert.equal(await P.actualiza.mira(), null)
  await Promise.all([P.listo(), P.barras('claro'), P.vibra('toque'), P.atras(true), P.actualiza.instala()]); let llego = 0; P.alAtras(() => llego++)(); P.alBordes(() => llego++)(); assert.equal(llego, 0)
  await P.secreto.guarda('k', 'v'); assert.equal(caja.get('k'), 'v'); assert.equal(await P.secreto.lee('k'), 'v'); await P.secreto.borra('k'); assert.equal(await P.secreto.lee('k'), null)
})
test('en la app, cada orden sale con su nombre y sus datos, y los avisos llegan', async () => {
  const P = await enApp(); assert.equal(P.esApp, true); assert.equal((await P.capa())?.capa, 1); await P.barras('oscuro'); await P.vibra('paso')
  assert.deepEqual(g.__movil!.ordenes.slice(-2), [{ orden: 'barras', con: { fondo: 'oscuro' } }, { orden: 'vibra', con: { tipo: 'paso' } }])
  const A: GestoAtras[] = [], B: Bordes[] = [], deja = P.alAtras((x) => A.push(x)); P.alBordes((x) => B.push(x)); await espera(); assert.equal(B.at(-1)?.arriba, 36)
  g.__movil!.atras('hecho'); assert.equal(A.length, 0); assert.equal(g.__movil!.salio, 1, 'sin nada que cerrar, el gesto es del sistema')
  await P.atras(true); g.__movil!.atras('avanza', 0.4, 'der'); assert.deepEqual(A, [{ fase: 'avanza', p: 0.4, borde: 'der' }]); deja(); g.__movil!.atras('cancela'); assert.equal(A.length, 1)
  await P.secreto.guarda('s', 'x'); assert.equal(await P.secreto.lee('s'), 'x'); await P.secreto.borra('s'); assert.equal(await P.secreto.lee('s'), null)
})
test('si el binario no conoce una orden, o falla, se sigue como en el navegador', async () => {
  vi.resetModules(); g.__TAURI_INTERNALS__ = { invoke: () => Promise.reject(new Error('no está')), transformCallback: () => 1 }; const P = await import('../src/nativo/puente.ts')
  assert.equal(await P.capa(), null); await P.vibra('toque'); assert.equal(await P.secreto.lee('k'), null); assert.equal(await P.actualiza.mira(), null)
})
test('los avisos se entregan en orden aunque lleguen cambiados', async () => {
  vi.resetModules(); let da: (x: unknown) => void = () => {}; g.__TAURI_INTERNALS__ = { invoke: () => Promise.resolve(null), transformCallback: (f: (x: unknown) => void) => { da = f; return 1 } }
  const P = await import('../src/nativo/puente.ts'), L: number[] = []; P.alAtras((x) => L.push(x.p)); da({ index: 1, message: { p: 0.2 } }); assert.deepEqual(L, []); da({ index: 0, message: { p: 0.1 } }); da({ index: 2, message: { p: 0.3 } }); assert.deepEqual(L, [0.1, 0.2, 0.3])
})
test('los bordes que lleguen mal no rompen nada: valen cero', () => {
  const E = new Map<string, string>(), r = { style: { setProperty: (k: string, v: string) => E.set(k, v) }, dataset: {} as Record<string, string> } as unknown as HTMLElement
  ponBordes({ arriba: 36, abajo: Number.NaN, izq: -4, der: undefined as unknown as number, teclado: 300 }, r); assert.deepEqual([...E], [['--arr', '36px'], ['--aba', '0px'], ['--izq', '0px'], ['--der', '0px'], ['--tec', '300px']]); assert.equal(r.dataset.teclado, 'si')
  ponBordes({ arriba: 36, abajo: 24, izq: 0, der: 0, teclado: 0 }, r); assert.ok(!('teclado' in r.dataset))
})
test('el gesto: en cero no se mueve nada, no pasa del 90 % y se aparta hacia donde va el dedo', () => {
  for (const q of ['hoja', 'izq', 'der', 'todo'] as const) { const a = pose(q, 0, 'izq', 390, 800); assert.ok(a.scale.split(' ').every((x) => +x === 1) && a.translate.split(' ').every((x) => Math.abs(parseFloat(x)) === 0), q) }
  const x = (b: 'izq' | 'der') => parseFloat(pose('todo', 1, b, 390, 800).translate); assert.equal(+pose('todo', 1, 'izq', 390, 800).scale, 0.9); assert.ok(x('izq') > 0 && x('der') === -x('izq')); assert.equal(pose('todo', 7, 'izq', 390, 800).scale, '0.9')
  const [a, b] = pose('hoja', 1, 'izq', 390, 600).scale.split(' ').map(Number); assert.ok(a! < b! && a! > 0.85); assert.ok(parseFloat(pose('izq', 1, 'der', 336, 800).translate) < 0, 'el menú se va por su lado, venga de donde venga el dedo')
})
test('la vibración es poca: seguidas se funden, y tras una de peso no va otra menuda', () => {
  assert.ok(cabe('paso', 0, null)); assert.ok(!cabe('paso', 10, { tipo: 'paso', t: 0 })); assert.ok(cabe('paso', 40, { tipo: 'paso', t: 0 })); assert.ok(!cabe('toque', 100, { tipo: 'confirma', t: 0 })); assert.ok(cabe('rechaza', 10, { tipo: 'toque', t: 0 })); assert.ok(!cabe('confirma', 100, { tipo: 'confirma', t: 0 }))
  for (const t of ['No se pudo guardar.', 'Hace falta señal para cambiar esto.', 'Esa imagen no se pudo abrir', 'Solo estás viendo esta planta']) assert.equal(deAviso(t), 'rechaza', t); for (const t of ['Guardado', 'Al día', 'Cotización enviada', 'Notas guardadas', 'Enlace copiado', 'Este mes, cobrado']) assert.equal(deAviso(t), 'confirma', t)
})
test('el campo queda entre lo de arriba y el teclado; si no cabe, se ve su principio', () => {
  assert.equal(cuanto({ top: 200, bottom: 260 }, 60, 500), 0); assert.equal(cuanto({ top: 480, bottom: 540 }, 60, 500), 56); assert.equal(cuanto({ top: 40, bottom: 90 }, 60, 500), -36); assert.equal(cuanto({ top: 300, bottom: 900 }, 60, 500), 224)
})
test('lo que se pulsa responde al apoyar el dedo, y lo de pasar por encima no se queda puesto', () => {
  assert.equal(conDedo('.bt'), null); assert.equal(conDedo('.bt:active'), '.bt:active, .bt[data-toca]'); assert.equal(conDedo('.bt:hover'), '.bt:where(:root:not([data-dedo]) *):hover')
})
test('los iconos de la hora se leen sobre cualquier cielo', () => {
  assert.equal(fondoDe('rgb(6,11,24)'), 'oscuro'); assert.equal(fondoDe('rgb(105,189,240)'), 'claro'); assert.ok(luz('rgb(255,255,255)') > 0.99)
  // El de más contraste, siempre: 4,5 a 1 o más en los dos lados del corte.
  for (let v = 0; v < 256; v++) { const l = luz(`rgb(${v},${v},${v})`), c = fondoDe(`rgb(${v},${v},${v})`) === 'claro' ? (l + 0.05) / 0.05 : 1.05 / (l + 0.05); assert.ok(c >= 4.5, `${v}: ${c}`) }
})
