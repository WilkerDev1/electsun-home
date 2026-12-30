/** Los relojes que se conectan solos con el teléfono: lo que dice el binario, y nada cuando no lo sabe. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { juntaRelojes, nombreReloj } from '../src/nativo/relojes.ts'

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

describe('cada reloj sale una vez', () => {
  const P = { id: 'n1', nombre: 'Reloj de prueba (AB12)', conectado: true, vinculo: 'c1', quitado: false }, C = { id: 'c1', nombre: 'SM-X', visto: 'En uso' }
  const uno = (p: Partial<typeof P>, c = [C]) => juntaRelojes([{ ...P, ...p }], c).map((r) => [r.nombre, r.estado, r.cuenta])
  it('el del teléfono y su sesión son el mismo', () => { expect(uno({})).toEqual([['Reloj de prueba', 'Conectado a este teléfono', 'c1']]) })
  it('lejos del teléfono dice cómo sigue', () => {
    expect(uno({ conectado: false })[0]![1]).toBe('Por wifi'); expect(uno({ conectado: false }, [{ ...C, visto: 'ayer, 3:00 pm' }])[0]![1]).toBe('Visto ayer, 3:00 pm')
    expect(uno({ conectado: false }, [{ ...C, visto: 'Sin usar todavía' }])[0]![1]).toBe('Sin conexión'); expect(uno({ conectado: false }, [])[0]).toEqual(['Reloj de prueba', 'Sin conexión', null])
  })
  it('quitado sigue a la vista, para volver a conectarlo', () => { expect(uno({ quitado: true, vinculo: null as never }, [])[0]![1]).toBe('Quitado') })
  it('el que entró desde otro sitio también sale', () => { expect(juntaRelojes([], [C])).toEqual([{ id: 'c1', nombre: 'SM-X', estado: 'Por wifi', bien: true, quitado: false, puesto: null, cuenta: 'c1' }]) })
})
