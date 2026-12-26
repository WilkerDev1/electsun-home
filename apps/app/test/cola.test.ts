import { describe, expect, it, vi } from 'vitest'
import { conPendientes, crearCola, type Correo, type Pendiente } from '../src/datos/cola.ts'
import type { Api } from '@electsun/contratos'

const r = (respuestas: Record<string, Api.Respuesta>, visitaId = 'v'): Pendiente => ({ tipo: 'respuestas', visitaId, respuestas })
const foto = (clienteId: string): Pendiente => ({ tipo: 'foto', visitaId: 'v', foto: { uri: 'blob:x', tipo: 'antes', rotulo: 'Paneles', campo: 'antes_paneles', clienteId } })
class SinRed extends Error {}
function montar(inicial: Pendiente[] = []) {
  let red = true, disco = inicial; const enviados: Pendiente[] = []
  const c: Correo = { enviar: async (p) => { await Promise.resolve(); if (!red) throw new SinRed(); if (p.tipo === 'hallazgo') throw new Error('No vale.'); enviados.push(p) }, guardar: async (p) => { disco = [...p] }, leer: async () => disco, esRed: (e) => e instanceof SinRed }
  return { cola: crearCola(c), enviados, disco: () => disco, red: (x: boolean) => { red = x } }
}
const quieto = async (m: ReturnType<typeof montar>) => { await vi.waitFor(() => { if (m.cola.estado().enviando) throw new Error('sigue') }) }

describe('guardado sin internet', () => {
  it('sin red queda guardado en el teléfono y sale entero al volver', async () => {
    const m = montar(); m.red(false)
    await m.cola.agregar(r({ a: 1 })); await m.cola.agregar(r({ a: 2, b: true })); await m.cola.agregar(foto('f1')); await quieto(m)
    expect(m.cola.estado().sinInternet).toBe(true); expect(m.disco()).toHaveLength(m.cola.estado().pendientes.length); expect(m.enviados).toEqual([])
    m.red(true); await m.cola.vaciar(); await quieto(m)
    expect(m.disco()).toEqual([]); expect(Object.assign({}, ...m.enviados.flatMap((p) => (p.tipo === 'respuestas' ? [p.respuestas] : [])))).toEqual({ a: 2, b: true }); m.cola.cerrar()
  })
  it('recupera lo que quedó de otro día', async () => { const m = montar([r({ a: 1 })]); await m.cola.abrir(); await vi.waitFor(() => expect(m.enviados).toHaveLength(1)); m.cola.cerrar() })
  it('una foto quitada antes de subir no sale', async () => {
    const m = montar(); m.red(false); await m.cola.agregar(r({ a: 1 })); await quieto(m); await m.cola.agregar(foto('f1')); await quieto(m); await m.cola.agregar({ tipo: 'quitarFoto', visitaId: 'v', id: 'f1' }); await quieto(m)
    expect(m.disco()).toEqual([r({ a: 1 })]); m.cola.cerrar()
  })
  it('lo que el servidor no acepta no atasca lo demás, y se dice', async () => {
    const m = montar(); await m.cola.agregar({ tipo: 'hallazgo', visitaId: 'v', hallazgo: { tipo: 'averia', severidad: 'alta', titulo: 'x', descripcion: '', clienteId: 'h' } }); await m.cola.agregar(r({ a: 1 })); await quieto(m)
    await vi.waitFor(() => expect(m.enviados).toHaveLength(1)); expect(m.cola.estado().rechazos[0]!.motivo).toBe('No vale.')
  })
  it('la visita se ve con lo pendiente encima, y solo lo suyo', () => {
    const v = { id: 'v', respuestas: { a: 0, c: 3 }, fotos: [{ id: 'vieja' }], hallazgos: [] } as unknown as Api.Visita
    const x = conPendientes(v, [r({ a: 1 }), r({ a: 9 }, 'otra'), foto('f1'), { tipo: 'quitarFoto', visitaId: 'v', id: 'vieja' }], '2026-12-26T12:00:00Z')
    expect(x.respuestas).toEqual({ a: 1, c: 3 }); expect(x.fotos.map((f) => f.id)).toEqual(['f1'])
  })
})
