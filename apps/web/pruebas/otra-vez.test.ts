/** Los dibujos que fallaron con el servidor caído llegan solos cuando vuelve, sin recargar. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const oyentes: Record<string, () => void> = {}, doc = { hidden: false, addEventListener: (t: string, f: () => void) => { oyentes[t] = f } }
let estado = 200, rota = '', pedidas: string[] = []
vi.stubGlobal('document', doc)
vi.stubGlobal('addEventListener', (t: string, f: () => void) => { oyentes[t] = f })
vi.stubGlobal('fetch', async (u: string) => { pedidas.push(u); if (!estado) throw new TypeError('sin red'); return new Response('x', { status: u === rota ? 500 : estado }) })
const carga = async () => { vi.resetModules(); return import('../src/escena/otraVez.ts') }
beforeEach(() => { vi.useFakeTimers(); estado = 200; rota = ''; pedidas = []; doc.hidden = false; return () => { vi.useRealTimers() } })

describe('los dibujos que no llegaron', () => {
  it('con el servidor caído se prueba uno solo, cada vez más espaciado, y al volver llegan todos', async () => {
    const { esperaDibujo } = await carga(), llego: string[] = []
    estado = 502
    for (const u of ['/a', '/b', '/c']) esperaDibujo(u, () => llego.push(u))
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(llego).toEqual([]); expect(pedidas.length).toBeLessThan(10)
    estado = 200; await vi.advanceTimersByTimeAsync(73_000)
    expect([...llego].sort()).toEqual(['/a', '/b', '/c'])
    pedidas = []; await vi.advanceTimersByTimeAsync(10 * 60_000); expect(pedidas).toEqual([])
  })
  it('al volver la señal no espera al reloj', async () => {
    const { esperaDibujo } = await carga(); let llego = 0
    estado = 0; esperaDibujo('/a', () => llego++); await vi.advanceTimersByTimeAsync(5 * 60_000)
    estado = 200; oyentes.online!(); await vi.advanceTimersByTimeAsync(0); expect(llego).toBe(1)
  })
  it('uno que no existe no se vuelve a pedir, ni para en él a los demás', async () => {
    const { esperaDibujo } = await carga(); let llego = 0
    estado = 404; esperaDibujo('/a', () => llego++); await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect([llego, pedidas.length]).toEqual([0, 1])
  })
  it('con la pestaña detrás no se pide nada; al volver, sí', async () => {
    const { esperaDibujo } = await carga(); let llego = 0
    doc.hidden = true; esperaDibujo('/a', () => llego++); await vi.advanceTimersByTimeAsync(10 * 60_000); expect(pedidas).toEqual([])
    doc.hidden = false; oyentes.visibilitychange!(); await vi.advanceTimersByTimeAsync(0); expect(llego).toBe(1)
  })
  it('llega pero no se puede pintar: no se pide para siempre', async () => {
    const { esperaDibujo } = await carga(); let veces = 0
    const otra = () => { esperaDibujo('/a', () => { veces++; otra() }) }
    otra(); await vi.advanceTimersByTimeAsync(20 * 60_000); expect(veces).toBe(5)
  })
  it('muchos cortes en un día: la foto vuelve en todos', async () => {
    const { esperaDibujo } = await carga(); let llego = 0
    for (let i = 0; i < 8; i++) { estado = 502; esperaDibujo('/a', () => llego++); await vi.advanceTimersByTimeAsync(3 * 60_000); estado = 200; await vi.advanceTimersByTimeAsync(80_000) }
    expect(llego).toBe(8)
  })
  it('un archivo que sigue fallando no deja esperando a los demás', async () => {
    const { esperaDibujo } = await carga(), llego: string[] = []
    rota = '/a'; for (const u of ['/a', '/b', '/c']) esperaDibujo(u, () => llego.push(u))
    await vi.advanceTimersByTimeAsync(20_000); expect(llego).toEqual(['/b', '/c'])
    rota = ''; await vi.advanceTimersByTimeAsync(73_000); expect(llego).toEqual(['/b', '/c', '/a'])
  })
})
