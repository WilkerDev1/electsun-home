/** La versión puesta en el teléfono y lo que se dice de la que espera. */
import assert from 'node:assert/strict'
import { afterEach, test, vi } from 'vitest'
import { dicho, publicado, type Version } from '../src/nativo/novedad.ts'

const T = Date.parse('2026-12-27T23:50:00Z')
const v = (x: Partial<Version> = {}): Version => ({ capa: { capa: 1, version: '0.1.0', paquete: null, canal: 'pruebas' }, n: { pantallas: null, apk: null, fallo: null }, cuando: T, hace: 'nada', mal: null, ...x })
const apk = { version: '0.2.0', bytes: 38_800_000 }, pantallas = { numero: 1_798_415_400, version: 'abc1234' }

test('al día, con cuándo se miró, y siempre se puede buscar', () => {
  assert.deepEqual(dicho(v(), T + 20_000), { estado: 'bien', t: 'Estás al día', d: 'Recién mirado', boton: 'buscar' })
  assert.equal(dicho(v(), T + 5 * 60_000).d, 'Mirado hace 5 min'); assert.equal(dicho(v(), T + 26 * 3_600_000).d, 'Mirado hace 1 d')
  // Sin haber mirado no se dice que está al día.
  assert.equal(dicho(v({ cuando: null, n: null }), T).estado, 'nada')
})
test('lo que espera manda: el APK antes que las pantallas, y los dos antes que un fallo al volver a mirar', () => {
  assert.deepEqual(dicho(v({ n: { pantallas, apk: null, fallo: null } }), T), { estado: 'pantallas', t: 'Actualización lista', d: 'Entra sola la próxima vez que abras la app', boton: 'poner' })
  const q = dicho(v({ n: { pantallas, apk, fallo: null }, mal: { al: 'mirar', que: 'red' } }), T); assert.equal(q.boton, 'instalar'); assert.match(q.t, /0\.2\.0/); assert.match(q.d, /39 MB.*se cierra la app/)
})
test('un fallo no se hace pasar por estar al día, y se dice en cristiano', () => {
  assert.deepEqual(dicho(v({ mal: { al: 'mirar', que: 'red' } }), T), { estado: 'mal', t: 'No se pudo buscar', d: 'No hay conexión con Electsun', boton: 'buscar' })
  assert.match(dicho(v({ mal: { al: 'mirar', que: 'firma' } }), T).d, /comprobación \(firma\)/)
  const q = dicho(v({ n: { pantallas: null, apk, fallo: null }, mal: { al: 'poner', que: 'INSTALL_FAILED_ABORTED: User rejected permissions' } }), T); assert.equal(q.d, 'No se le dio permiso'); assert.equal(q.boton, 'instalar')
})
test('el número del paquete es su hora, en la de aquí', () => {
  assert.equal(publicado(Date.parse('2026-12-27T23:50:00Z') / 1000), '27 dic, 7:50 pm'); assert.equal(publicado(Date.parse('2026-12-28T04:05:00Z') / 1000), '28 dic, 12:05 am')
  assert.equal(publicado(null), null); assert.equal(publicado(3), null)
})

type G = { electsunNativo?: unknown }
afterEach(() => { delete (globalThis as G).electsunNativo; vi.resetModules() })
const conApp = async (mira: () => Promise<unknown>, instala: () => Promise<unknown> = () => Promise.resolve({ que: 'nada' })) => {
  vi.resetModules(); (globalThis as G).electsunNativo = { capa: () => Promise.resolve({ capa: 1, version: '0.1.0', paquete: null, canal: 'pruebas' }), actualiza: { mira, instala }, al: () => () => {} }
  const R = await import('react'), M = await import('../src/nativo/novedad.ts'), { renderToString } = await import('react-dom/server'); let ve: Version | null = null
  return { M, ve: () => { vi.spyOn(R, 'useSyncExternalStore'); renderToString(R.createElement(() => { ve = M.useVersion(); return null })); return ve! } }
}
test('dos toques seguidos piden una sola vez; si el binario no contesta, se dice y no se borra lo que ya se sabía', async () => {
  let n = 0, da: unknown = { pantallas, apk: null, fallo: null }; const { M } = await conApp(() => { n++; return da ? Promise.resolve(da) : Promise.reject(new Error('no')) })
  await Promise.all([M.mira(), M.mira()]); assert.equal(n, 1); da = null; await M.mira(); assert.equal(n, 2)
})
