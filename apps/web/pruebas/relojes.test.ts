/** Vincular un reloj desde el teléfono: el código sale de la dirección, no se guarda, y lo que diga el servidor se dice. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'

const tel = vi.hoisted(() => new Map<string, string>())
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const CODIGO = '482137', ID = '00000000-0000-4000-8000-000000000001'

async function prepara(falla?: [number, string, string]) {
  vi.resetModules()
  const T = await import('../src/fuentes/real/tienda.ts'), R = await import('../src/datos/relojes.ts'), { ErrorDatos } = await import('../src/fuentes/real/fuente.ts'), pidio: [string, unknown][] = []
  T.arrancar({ pedir: (r: string, p: unknown) => { if (!/Reloj$/.test(r)) return new Promise(() => {}); pidio.push([r, p]); return falla ? Promise.reject(new ErrorDatos(...falla)) : Promise.resolve(r === 'mirarReloj' ? { nombre: 'Reloj de prueba' } : null) } } as never)
  return { T, R, pidio }
}
beforeEach(() => tel.clear())

describe('vincular un reloj', () => {
  it('primero dice cuál es, y el código va solo en el cuerpo y no queda en el aparato', async () => {
    const { R, pidio } = await prepara()
    expect(await R.miraReloj(CODIGO)).toEqual({ nombre: 'Reloj de prueba' }); expect(await R.emparejaReloj(CODIGO)).toBeNull()
    expect(pidio).toEqual([['mirarReloj', { entrada: { codigo: CODIGO } }], ['vincularReloj', { entrada: { codigo: CODIGO } }]]); expect(JSON.stringify([...tel])).not.toContain(CODIGO)
  })
  it('si ya no vale, lo dice con las palabras del servidor', async () => {
    const { R } = await prepara([410, 'codigo_vencido', 'Ese código ya no vale.'])
    expect(await R.miraReloj(CODIGO)).toEqual({ mal: 'Ese código ya no vale.' }); expect(await R.emparejaReloj(CODIGO)).toBe('Ese código ya no vale.')
  })
  it('quitar uno va a su dirección', async () => { const { R, pidio } = await prepara(); expect(await R.quitaReloj(ID)).toBeNull(); expect(pidio).toEqual([['quitarReloj', { id: ID }]]) })
  it('el que nunca pidió nada no dice una hora inventada', async () => {
    const { T, R } = await prepara(), fila: Api.Reloj = { id: ID, nombre: 'Reloj de prueba', desde: '2026-12-29T12:00:00.000Z', visto: null }
    T.poner('misRelojes', {}, [fila]); expect(R.misRelojes()).toEqual([{ id: ID, nombre: 'Reloj de prueba', visto: 'Sin usar todavía' }])
  })
})
