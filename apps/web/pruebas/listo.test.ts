/** Un paquete de pantallas se da por bueno solo cuando sirve: ni durante la espera ni con el fallo delante. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let dichos = 0, hay: string | null = null
beforeEach(() => {
  vi.useFakeTimers(); vi.resetModules(); dichos = 0; hay = null
  vi.stubGlobal('electsunNativo', { listo: async () => { dichos++ } })
  vi.stubGlobal('document', { getElementById: () => ({ firstElementChild: {} }), querySelector: (q: string) => (hay && q.split(', ').includes(hay) ? {} : null) })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const carga = async () => (await import('../src/nativo/listo.ts')).yaSirve

it('lo dice una vez, cuando ya sirve', async () => {
  const yaSirve = await carga(); yaSirve(); vi.advanceTimersByTime(1000); expect(dichos).toBe(0)
  vi.advanceTimersByTime(1000); expect(dichos).toBe(1)
  yaSirve(); vi.advanceTimersByTime(5000); expect(dichos).toBe(1)
})
it.each(['.pu-espera', '.pronto-s'])('con %s delante no lo dice', async (q) => {
  const yaSirve = await carga(); yaSirve(); hay = q; vi.advanceTimersByTime(5000); expect(dichos).toBe(0)
})
it('si se quita antes de tiempo, tampoco; y en el navegador no hace nada', async () => {
  const yaSirve = await carga(); yaSirve()!(); vi.advanceTimersByTime(5000); expect(dichos).toBe(0)
  vi.stubGlobal('electsunNativo', undefined); expect(yaSirve()).toBeUndefined()
})
