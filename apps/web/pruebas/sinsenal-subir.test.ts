/** Al volver la señal: si la oficina ya la había tocado, se dice y no se pisa. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import type { Pendiente } from '../src/fuentes/real/cola.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { crearSubidas } from '../src/fuentes/real/subidas.ts'

const tel = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => tel.get(k) ?? null, setItem: (k: string, v: string) => void tel.set(k, v), removeItem: (k: string) => void tel.delete(k), key: (i: number) => [...tel.keys()][i] ?? null, get length() { return tel.size } })
const YO = 'tec', OTRO = 'otro'
const visita = (x: Partial<Api.VisitaResumen> = {}) => ({ id: 'v', sistemaId: 's', tipo: 'preventiva', estado: 'programada', dia: '2026-12-28', dicho: null, confirmada: false, tecnicoId: YO, tecnico: 'Persona Uno', cancelada: null, programada: '2026-12-28T13:00:00.000Z', ...x }) as Api.VisitaResumen
const mover = { tipo: 'mover' as const, visitaId: 'v', dia: '2026-12-30', programada: '2026-12-30T13:00:00.000Z', era: { dia: '2026-12-28', tecnico: YO, dicho: null, confirmada: false } }
const agendar = { tipo: 'agendar' as const, visitaId: 'aqui', dia: '2026-12-29', sistema: 's', entrada: { tipo: 'correctiva' as const, programada: '2026-12-29T13:00:00.000Z' }, habia: ['vieja'] }
const un = () => new Promise((ok) => setTimeout(ok, 5))

let cierra: () => Promise<void> = async () => {}
/** Sube una cosa contra un servidor que contesta esto. Devuelve lo que se le pidió y lo que no entró. */
async function sube(p: typeof mover | typeof agendar, contesta: { visita?: Api.VisitaResumen | ErrorDatos; visitas?: Api.VisitaResumen[] }) {
  const pedidos: string[] = [], chocadas: Pendiente[] = []
  const s = crearSubidas({ pedir: async (ruta: string) => { pedidos.push(ruta); if (ruta === 'visita') { const v = contesta.visita!; if (v instanceof ErrorDatos) throw v; return v } return ruta === 'visitas' ? contesta.visitas : visita({ id: 'alli', dia: p.dia }) } } as unknown as Fuente)
  s.alChocar((q) => chocadas.push(q)); s.cola.sesion(YO)
  cierra = async () => { for (const r of s.cola.estado().rechazos) await s.cola.olvidarRechazo(r); await s.cola.retirar(() => true); s.cola.sesion(null); s.cola.cerrar() }
  await s.cola.agregar(p); await un()
  return { pedidos, chocadas, rechazos: s.cola.estado().rechazos, quedan: s.cola.estado().pendientes, s }
}
afterEach(async () => { await cierra(); tel.clear() })

describe('un cambio de día', () => {
  it('si sigue como estaba, se manda', async () => { const r = await sube(mover, { visita: visita() }); expect(r.pedidos).toEqual(['visita', 'moverVisita']); expect(r.rechazos).toEqual([]); expect(r.quedan).toEqual([]) })
  it('quien acompaña también la puede pasar: lo que cuenta es que la siga llevando el mismo', async () => { const r = await sube({ ...mover, era: { ...mover.era, tecnico: OTRO } }, { visita: visita({ tecnicoId: OTRO }) }); expect(r.pedidos).toEqual(['visita', 'moverVisita']) })
  it('si la oficina hizo el mismo cambio, o ya había llegado, no se repite ni se queja', async () => { const r = await sube(mover, { visita: visita({ dia: '2026-12-30' }) }); expect(r.pedidos).toEqual(['visita']); expect(r.rechazos).toEqual([]) })
  it.each([
    ['la pasó a otro día', { visita: visita({ dia: '2026-12-31' }) }, 'No se cambió de día: la oficina ya la cambió. Ahora está el jueves 31, con Persona Uno.'],
    ['se la dio a otro', { visita: visita({ tecnicoId: OTRO, tecnico: 'Persona Dos' }) }, 'No se cambió de día: la oficina ya la cambió. Ahora está el lunes 28, con Persona Dos.'],
    ['el cliente la confirmó', { visita: visita({ confirmada: true }) }, 'No se cambió de día: la oficina habló con el cliente sobre el lunes 28 y lo confirmó.'],
    ['se le dijo una hora', { visita: visita({ dicho: { desde: 540, hasta: 660 } }) }, 'No se cambió de día: la oficina habló con el cliente sobre el lunes 28.'],
    ['la canceló', { visita: visita({ estado: 'cancelada', cancelada: { motivo: 'Lo pidió el cliente', fecha: '2026-12-27T12:00:00.000Z' } }) }, 'No se cambió de día: la oficina la canceló (Lo pidió el cliente).'],
    ['se la quitó', { visita: new ErrorDatos(404, 'no_existe', 'No existe.') }, 'No se cambió de día: la oficina la quitó de tu agenda.'],
  ])('si la oficina %s, no se pisa: se dice', async (_que, contesta, dice) => {
    const r = await sube(mover, contesta); expect(r.pedidos).not.toContain('moverVisita'); expect(r.rechazos.map((q) => q.motivo)).toEqual([dice]); expect(r.quedan).toEqual([]); expect(r.chocadas).toHaveLength(1)
  })
  it('sin señal no se pierde ni se da por rechazado', async () => { const r = await sube(mover, { visita: new ErrorDatos(0, 'sin_internet', 'No hay conexión a internet.') }); expect(r.quedan).toHaveLength(1); expect(r.rechazos).toEqual([]); expect(r.chocadas).toEqual([]) })
})

describe('una visita nueva', () => {
  it('se crea si la casa no tiene otra que no se conocía', async () => { const r = await sube(agendar, { visitas: [visita({ id: 'vieja' }), visita({ id: 'pasada', estado: 'cerrada' })] }); expect(r.pedidos).toEqual(['visitas', 'crearVisita']); expect(r.rechazos).toEqual([]); expect(await r.s.alla('aqui')).toBe('alli') })
  it('si la suya ya había llegado y se perdió la respuesta, no se crea otra', async () => { const r = await sube(agendar, { visitas: [visita({ id: 'alli', tipo: 'correctiva', dia: '2026-12-29' })] }); expect(r.pedidos).toEqual(['visitas']); expect(r.rechazos).toEqual([]); expect(await r.s.alla('aqui')).toBe('alli') })
  it('si la oficina ya puso una, no se duplica: se dice', async () => { const r = await sube(agendar, { visitas: [visita({ id: 'oficina', dia: '2026-12-31', tecnicoId: OTRO, tecnico: 'Persona Dos' })] }); expect(r.pedidos).toEqual(['visitas']); expect(r.rechazos.map((q) => q.motivo)).toEqual(['No se creó: la oficina ya le puso una visita, el jueves 31, con Persona Dos.']) })
})
