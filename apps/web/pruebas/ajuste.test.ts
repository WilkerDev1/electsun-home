/** El borrador de la oficina: nada sale hasta guardar, lo de otro no se pisa y la plantilla se lleva lo ajustado. */
import type { Cambios } from '@electsun/vistas'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ajuste } from '../src/panel/ajuste.ts'
import { ponMirando } from '../src/ui/mirar.ts'

const S = '00000000-0000-4000-8000-000000000001', OTRO = '00000000-0000-4000-8000-000000000002'
/** Lo que hay en el servidor. */
const hay = vi.hoisted(() => ({ ajuste: {} as Record<string, { cambios: object; version: number }>, plantilla: null as null | { id: string; nombre: string; cambios: Record<string, object>; version: number }, otras: [] as { id: string; nombre: string; cambios: Record<string, object>; version: number }[], puestas: [] as (string | null)[], de: [] as string[], suyos: [] as object[], guardados: [] as [string, object][] }))
vi.mock('../src/datos/vistas.ts', () => ({
  puedeAjustar: () => true,
  traeParaAjustar: async (_s: string, v: string) => ({ ok: { plantilla: hay.plantilla && { ...hay.plantilla, cambios: hay.plantilla.cambios[v] ?? {} }, ajuste: hay.ajuste[v] ?? { cambios: {}, version: 0 }, delCliente: v === 'energia-cliente' ? hay.suyos : [] } }),
  traePlantillas: async () => ({ ok: { plantillas: [...hay.otras, ...(hay.plantilla ? [hay.plantilla] : [])].map((q) => ({ id: q.id, nombre: q.nombre, vistas: q.cambios, version: q.version, sistemas: q === hay.plantilla ? hay.de : [] })), ajustados: [] } }),
  guardaAjuste: async (_s: string, v: string, cambios: object, version: number) => {
    const n = hay.ajuste[v]?.version ?? 0; if (n !== version) return { mal: 'x', cambiada: true }
    hay.guardados.push([v, cambios]); hay.ajuste[v] = { cambios, version: n + 1 }; return { ok: n + 1 }
  },
  crearPlantilla: async (nombre: string, vistas: Record<string, object>) => { hay.plantilla = { id: 'p', nombre, cambios: vistas, version: 1 }; return { ok: hay.plantilla } },
  cambiarPlantilla: async (_id: string, x: { vistas: Record<string, object> }, version: number) => { if (version !== hay.plantilla!.version) return { mal: 'Otro la cambió', cambiada: true }; hay.plantilla = { ...hay.plantilla!, cambios: x.vistas, version: version + 1 }; return { ok: hay.plantilla } },
  aplicarPlantilla: async (id: string | null, L: string[]) => { hay.puestas.push(id); hay.plantilla = id === null ? null : hay.otras.find((q) => q.id === id) ?? hay.plantilla; hay.de = [...new Set([...hay.de, ...L])]; return { ok: L.length } },
  borrarPlantilla: async () => { hay.plantilla = null; return { ok: hay.de.length } },
}))
let M: typeof import('../src/panel/ajuste.ts')
beforeEach(async () => {
  Object.assign(hay, { ajuste: {}, otras: [], puestas: [], plantilla: null, de: [], suyos: [], guardados: [] }); ponMirando({ como: 'cliente', sistema: S, sinDinero: false })
  delete (globalThis as { __ajuste?: unknown }).__ajuste; vi.resetModules(); (await import('../src/ui/mirar.ts')).ponMirando({ como: 'cliente', sistema: S, sinDinero: false }); M = await import('../src/panel/ajuste.ts')
})
/** El borrador, como lo ven la página y el teléfono del marco. */
const lee = () => (globalThis as unknown as { __ajuste: { e: Ajuste } }).__ajuste.e
const mio = () => lee().vistas['energia-cliente']!.mio

describe('el borrador', () => {
  it('lo colocado no sale hasta guardar, y solo sale la vista tocada', async () => {
    await M.empiezaAjuste(); expect(lee()).toMatchObject({ activo: true, editando: true })
    M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] }); expect(M.tocadas(lee())).toEqual(['energia-cliente']); expect(hay.guardados).toEqual([])
    expect(await M.guardaTodo()).toBe(true); expect(hay.guardados).toEqual([['energia-cliente', { ocultas: ['picos'] }]]); expect(M.tocadas(lee())).toEqual([])
  })
  it('descartar lo deja como estaba', async () => {
    hay.ajuste['energia-cliente'] = { cambios: { fijas: ['energia'] }, version: 3 }; await M.empiezaAjuste()
    M.cambiaAjuste('energia-cliente', {}); M.descartaAjuste(); expect(mio()).toEqual({ fijas: ['energia'] }); expect(M.tocadas(lee())).toEqual([])
  })
  it('si otro lo cambió antes, no se pisa: se juntan y se pide mirarlo', async () => {
    await M.empiezaAjuste(); M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] })
    hay.ajuste['energia-cliente'] = { cambios: { fijas: ['energia'] }, version: 1 }
    expect(await M.guardaTodo()).toBe(false); expect(lee().mal).toMatch(/Alguien lo cambió antes/); expect(hay.guardados).toEqual([])
    expect(mio()).toMatchObject({ ocultas: ['picos'], fijas: ['energia'] })
    expect(await M.guardaTodo()).toBe(true); expect(hay.ajuste['energia-cliente']!.cambios).toMatchObject({ ocultas: ['picos'], fijas: ['energia'] })
  })
})
describe('las plantillas', () => {
  const NEGOCIO = { id: 'n', nombre: 'Negocio', cambios: { 'energia-cliente': { ocultas: ['huella'] } }, version: 1 }
  it('elegir una se ve ya, pero al cliente no le llega hasta guardar', async () => {
    hay.otras = [NEGOCIO]; await M.empiezaAjuste(); M.eligePlantilla('n')
    expect(M.plantillaDe(lee(), 'energia-cliente')).toMatchObject({ nombre: 'Negocio', cambios: { ocultas: ['huella'] } }); expect([M.haySinGuardar(lee()), hay.puestas]).toEqual([true, []])
    // Volver a la que tenía es no haber tocado nada.
    M.eligePlantilla(null); expect(M.haySinGuardar(lee())).toBe(false)
    M.eligePlantilla('n'); M.descartaAjuste(); expect(M.haySinGuardar(lee())).toBe(false); expect(hay.puestas).toEqual([])
    M.eligePlantilla('n'); M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] }); expect(await M.guardaTodo()).toBe(true)
    expect(hay.puestas).toEqual(['n']); expect(hay.guardados).toEqual([['energia-cliente', { ocultas: ['picos'] }]]); expect(M.haySinGuardar(lee())).toBe(false)
    expect(lee().vistas['energia-cliente']!.de.plantilla).toMatchObject({ id: 'n' })
    M.eligePlantilla(null); expect(M.haySinGuardar(lee())).toBe(true); expect(await M.guardaTodo()).toBe(true); expect(hay.puestas).toEqual(['n', null])
  })
  it('si la elegida la borran mientras tanto, no se queda a medias', async () => {
    hay.otras = [NEGOCIO]; await M.empiezaAjuste(); M.eligePlantilla('n'); hay.otras = []; await M.quitaPlantilla('n')
    expect(lee().elegida).toBeUndefined(); expect(M.haySinGuardar(lee())).toBe(false)
  })
  it('guardarla se lleva lo ajustado, y aquí ya no queda aparte', async () => {
    await M.empiezaAjuste(); M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] })
    expect(await M.nuevaPlantilla('Negocio', [OTRO])).toBeNull()
    expect(hay.plantilla!.cambios).toEqual({ 'energia-cliente': { ocultas: ['picos'] } }); expect(hay.de).toEqual([S, OTRO]); expect(mio()).toEqual({})
    expect(lee().vistas['energia-cliente']!.de.plantilla).toMatchObject({ nombre: 'Negocio' })
  })
  it('corregirla suma lo de aquí a lo que ya tenía', async () => {
    hay.plantilla = { id: 'p', nombre: 'Negocio', cambios: { 'energia-cliente': { fijas: ['energia'] } }, version: 4 }; hay.de = [S, OTRO]
    await M.empiezaAjuste(); M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] }); expect(await M.corrigePlantilla('p')).toBeNull()
    expect(hay.plantilla!.cambios['energia-cliente']).toMatchObject({ fijas: ['energia'], ocultas: ['picos'] }); expect(mio()).toEqual({})
  })
  it('si otro la corrigió antes, no se pisa y lo de aquí sigue en el borrador', async () => {
    hay.plantilla = { id: 'p', nombre: 'Negocio', cambios: {}, version: 4 }; hay.de = [S]; await M.empiezaAjuste(); M.cambiaAjuste('energia-cliente', { ocultas: ['picos'] })
    hay.plantilla = { ...hay.plantilla, version: 5 }; expect(await M.corrigePlantilla('p')).toBe('Otro la cambió'); expect(hay.plantilla.version).toBe(5); expect(mio()).toEqual({ ocultas: ['picos'] })
  })
})
describe('lo que cambió el cliente, dicho', () => {
  const dice = (...L: Cambios[]) => M.loCambiado(L)
  it('cada cosa una vez, con el nombre que él ve', () => {
    expect(dice({ quitadas: ['picos'], conocidas: ['mes'] }, { recogidas: ['historico'], puestas: [{ id: 'huella' }] })).toEqual(['Añadió «Tu huella»', 'Quitó «Consumo por hora»', 'Recogió «Histórico»'])
    expect(dice({ orden: { movil: ['energia'] } })).toEqual(['Cambió el orden en el teléfono'])
  })
  it('haber visto una tarjeta no es haber cambiado nada', () => expect(dice({ conocidas: ['mes'] })).toEqual([]))
})
