/** Un aparato con la hora mal puesta: la visita se anota con la del servidor, también al abrir la app sin señal. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const tel = new Map<string, string>(), YO = { id: 'u1', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' } as never
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const H = 3_600_000, nueva = () => { vi.resetModules(); return import('../src/fuentes/real/tienda.ts') }
const abre = async (pedir: () => Promise<unknown>) => { const t = await nueva(); t.arrancar({ pedir } as never, YO); t.leer('flota'); await vi.waitFor(() => expect(t.leer('flota') !== undefined || !t.enLinea()).toBe(true)); return t }
const conSenal = (mas: number) => abre(async () => ({ ts: new Date(Date.now() + mas).toISOString(), sistemas: [], agenda: [], alertas: [] })), sinSenal = () => abre(async () => { const { ErrorDatos } = await import('../src/fuentes/real/fuente.ts'); throw new ErrorDatos(0, 'red', 'Sin señal.') })
const aparte = (t: { ahoraMs: () => number }) => Math.round((t.ahoraMs() - Date.now()) / H) + 0 // Sin el -0 de cuando pasa un milisegundo entre las dos.
beforeEach(() => tel.clear()); afterEach(() => vi.resetModules())

it('la hora del servidor se conserva al abrir sin señal', async () => {
  const a = await conSenal(-3 * H); expect(aparte(a)).toBe(-3); a.parar()
  const b = await sinSenal(); await vi.waitFor(() => expect(b.enLinea()).toBe(false)); expect(aparte(b)).toBe(-3); expect(Math.round((b.red.sinDesde! - Date.now()) / H)).toBe(-3); b.parar()
})
it('si el aparato vuelve a estar en hora, se olvida', async () => {
  (await conSenal(5 * H)).parar(); const b = await conSenal(0); expect(aparte(b)).toBe(0); expect(tel.has('electsun.reloj')).toBe(false); b.parar()
  const c = await sinSenal(); expect(aparte(c)).toBe(0); c.parar()
})
