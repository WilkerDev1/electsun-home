/** Entrar sin clave existe solo en la demostración, y eso lo dice el servidor. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { uuid } from '../src/fuentes/real/uuid.ts'

const tel = vi.hoisted(() => new Map<string, string>())
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const servidor = vi.hoisted(() => ({ demo: false, red: true, n: 0, pedidos: [] as { ruta: string; init: RequestInit }[] }))
vi.stubGlobal('fetch', async (ruta: string, init: RequestInit = {}) => {
  servidor.pedidos.push({ ruta, init }); if (!servidor.red) throw new TypeError('sin red')
  if (init.method === 'DELETE') return new Response(null, { status: 204 })
  if (ruta !== '/api/sesion/demo') return new Promise<Response>(() => {})
  if (!servidor.demo) return new Response(JSON.stringify({ codigo: 'sin_demo', mensaje: 'La entrada de demostración está apagada.' }), { status: 403 })
  const { rol } = JSON.parse(init.body as string) as { rol: string }
  return new Response(JSON.stringify({ token: `t-${++servidor.n}`, vence: '2027-01-01T00:00:00Z', usuario: { id: '00000000-0000-4000-8000-00000000000' + rol.length % 10, nombre: rol, correo: `${rol}@demo.electsun.test`, rol } }))
})
const nueva = async () => { vi.resetModules(); return import('../src/fuentes/real/entrada.ts') }
beforeEach(() => { tel.clear(); Object.assign(servidor, { demo: false, red: true, n: 0, pedidos: [] }) })

describe('entrar en la demostración', () => {
  it('fuera de ella no se ofrece, y si alguien lo intenta no entra', async () => {
    const E = await nueva(); await E.mirarDemo(); expect(E.leeEntrada().demo).toBe(false)
    expect(await E.entrarDemo('administrador')).toBe('La entrada de demostración está apagada.'); expect(E.leeEntrada().usuario).toBeNull(); expect([...tel.keys()]).toEqual([])
  })
  it('sin respuesta del servidor tampoco se ofrece', async () => { servidor.red = false; const E = await nueva(); await E.mirarDemo(); expect(E.leeEntrada().demo).toBe(false) })
  it('dentro de ella sí, y preguntarlo no deja a nadie dentro', async () => {
    servidor.demo = true; const E = await nueva(); await E.mirarDemo(); expect(E.leeEntrada()).toMatchObject({ demo: true, usuario: null }); expect([...tel.keys()]).toEqual([])
    const [pregunta, cierre] = servidor.pedidos; expect(pregunta!.init.credentials).toBe('omit'); expect(cierre).toMatchObject({ ruta: '/api/sesion', init: { method: 'DELETE', headers: { authorization: 'Bearer t-1' }, credentials: 'omit' } })
    await E.mirarDemo(); expect(servidor.pedidos).toHaveLength(2)
  })
  it('se entra con el papel que se toca', async () => { servidor.demo = true; const E = await nueva(); expect(await E.entrarDemo('tecnico')).toBeNull(); expect(E.leeEntrada()).toMatchObject({ fase: 'dentro', usuario: { rol: 'tecnico' }, vencida: false }); expect(tel.get('electsun.sesion')).toBe('t-1'); await E.salir() })
})
it('por http no hay `crypto.randomUUID`: el identificador sale igual', () => {
  const azar = crypto.getRandomValues.bind(crypto); vi.stubGlobal('crypto', { getRandomValues: azar })
  const L = Array.from({ length: 50 }, uuid); expect(new Set(L).size).toBe(50); for (const u of L) expect(u).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  vi.unstubAllGlobals()
})
