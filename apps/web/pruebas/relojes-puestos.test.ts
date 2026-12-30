/** Los relojes que se conectan solos con el teléfono: lo que dice el binario, y nada cuando no lo sabe. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nombreReloj } from '../src/nativo/relojes.ts'

const trae = async (nativo?: unknown) => { vi.resetModules(); vi.stubGlobal('electsunNativo', nativo); return (await import('../src/nativo/puente.ts')).relojesPuestos() }
afterEach(() => vi.unstubAllGlobals())

describe('los relojes puestos en el teléfono', () => {
  it('son los que dice el binario', async () => {
    const L = [{ id: 'a1', nombre: 'Reloj de prueba (AB12)', conectado: true }]
    expect(await trae({ reloj: { estado: async () => L } })).toEqual(L)
  })
  it('no se saben en el navegador, con una app de antes ni en un teléfono sin Wear OS', async () => {
    expect(await trae()).toBeNull(); expect(await trae({})).toBeNull(); expect(await trae({ reloj: { estado: () => Promise.reject(new Error('ApiException')) } })).toBeNull()
  })
  it('se llaman sin las letras que añade Wear OS', () => { expect(nombreReloj('Reloj de prueba (AB12)')).toBe('Reloj de prueba'); expect(nombreReloj('Mi reloj')).toBe('Mi reloj'); expect(nombreReloj('(AB12)')).toBe('Reloj') })
})
