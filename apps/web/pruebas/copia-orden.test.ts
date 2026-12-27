/** Dos personas con el mismo papel en un aparato: el orden que una dejó sin subir la espera, y la otra no lo ve. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { de, lee, local, pon, recupera, suya } from '../src/ui/copiaOrden.ts'

const A = 'ana', B = 'berto', P = 'admin', suyo = JSON.stringify([{ id: 'mapa', t: 2 }]), otro = JSON.stringify([{ id: 'avisos', t: 1 }])
beforeEach(() => {
  const m = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } })
})

describe('el orden del inicio en un aparato compartido', () => {
  it.each([['que no tiene nada guardado', null], ['que ya tenía el suyo', otro]])('lo de una espera aunque entre otra %s', (_t, delServidor) => {
    pon(P, A, suyo, true)
    expect(suya(P, B)).toBe(false)
    expect(recupera(P, B)).toBe(false)
    pon(P, B, delServidor, false)
    expect(lee(local(P))).toBe(delServidor)
    // Vuelve la primera: lo suyo sigue ahí y sigue pendiente de subir.
    expect(recupera(P, A)).toBe(true)
    expect(lee(local(P))).toBe(suyo)
    expect(de(P)).toEqual({ u: A, p: true })
    expect(recupera(P, A)).toBe(false)
  })
  it('las dos con algo sin subir: cada una recupera lo suyo', () => {
    pon(P, A, suyo, true); pon(P, B, otro, true)
    expect(recupera(P, A)).toBe(true); expect(lee(local(P))).toBe(suyo)
    expect(recupera(P, B)).toBe(true); expect(lee(local(P))).toBe(otro)
  })
  it('volver al de fábrica sin señal tampoco se pierde', () => {
    pon(P, A, null, true); pon(P, B, otro, false)
    expect(recupera(P, A)).toBe(true)
    expect(lee(local(P))).toBeNull(); expect(de(P)).toEqual({ u: A, p: true })
  })
  it('lo que ya subió no se aparta: manda el servidor', () => {
    pon(P, A, suyo, false); pon(P, B, null, false)
    expect(recupera(P, A)).toBe(false)
  })
  it('lo último que ordena una vale más que lo que tenía apartado', () => {
    pon(P, A, suyo, true); pon(P, B, null, false); pon(P, A, otro, true)
    expect(recupera(P, A)).toBe(false); expect(lee(local(P))).toBe(otro)
  })
})
