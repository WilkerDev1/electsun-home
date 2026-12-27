/** Los VA del respaldo llegan cada minuto y los vatios cada pocos segundos: la lectura no junta unos de hace rato con los de ahora. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const S = 1000, MIN = 60 * S
let e: Entorno, admin: string, panel: string, n = 0
beforeAll(async () => {
  e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador')
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())

const casa = async (inversores = 1) => {
  const I = Array.from({ length: inversores }, () => randomUUID())
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Casa ${n}`, tipo: 'hibrido', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id) => ({ id, catalogoId: 'eq-inv-weco-xts-8k', cantidad: 1 })), { catalogoId: panel, cantidad: 12 }],
    strings: I.map((inversorId) => ({ nombre: 'A', mppt: 1, panelCatalogoId: panel, enSerie: 6, inversorId })),
  } })
  return { id: r.sistema.id, I }
}
const lee = (w: number, va?: number) => ({ 'pv.potencia': 0, 'respaldo.tension': 240, 'crudo.respaldo.1.potencia': w, 'crudo.respaldo.2.potencia': 300, ...(va !== undefined && { 'crudo.respaldo.1.potenciaAparente': va }) })
const ahora = async (id: string) => (await e.ok<Api.Lectura>('GET', `/sistemas/${id}/ahora`, { token: admin }))
const linea = (v: Record<string, unknown>) => ['potenciaAparente', 'aparente.potencia', 'aparente.haceS'].map((k) => v[`crudo.respaldo.1.${k}`])
const manda = (id: string, v: Record<string, number>, pasan: number, inversorId?: string) => { e.reloj.t += pasan; return guardarLectura(e.ctx, id, new Date(e.reloj.t), 'emulado', v, [], inversorId ? { inversorId } : undefined as never) }

describe('la potencia aparente en la lectura', () => {
  it('lleva de cuándo es, y deja de ir cuando la carga ya es otra o pasan seis minutos', async () => {
    const { id } = await casa()
    await manda(id, lee(600, 1000), MIN)
    expect(linea((await ahora(id)).valores)).toEqual([1000, 600, 0])
    await manda(id, lee(612), 5 * S)
    expect(linea((await ahora(id)).valores)).toEqual([1000, 600, 5])
    // Entra un motor: hasta los VA siguientes no se sabe, aunque los vatios vuelvan.
    await manda(id, lee(1500), 5 * S)
    expect(linea((await ahora(id)).valores)).toEqual([undefined, undefined, undefined])
    await manda(id, lee(600), 5 * S)
    expect(linea((await ahora(id)).valores)).toEqual([undefined, undefined, undefined])
    await manda(id, lee(600, 900), 5 * S)
    await manda(id, lee(600), 7 * MIN)
    expect(linea((await ahora(id)).valores)).toEqual([undefined, undefined, undefined])
    // Lo que decía entonces, igual.
    await manda(id, lee(600, 900), 5 * MIN)
    await manda(id, lee(1500), 5 * S)
    const { lecturaDeEntonces } = await import('../src/consultas/vivo.ts')
    expect(linea((await lecturaDeEntonces(e.ctx, id, new Date(e.reloj.t)))!.valores)).toEqual([undefined, undefined, undefined])
  })
  it('con la red anotada, los amperios son lo mínimo que pasa', async () => {
    const { id } = await casa()
    await e.ctx.bd.update(t.sistemas).set({ red: { fases: 1, hilos: 3, tensionFasesV: 240, tensionNeutroV: 120, frecuenciaHz: 60, origen: 'anotada', anotadaPor: null, fecha: null } as never }).where(eq(t.sistemas.id, id))
    await manda(id, { 'red.tension': 240, 'red.potencia': 2400, 'carga.potencia': 1200 }, MIN)
    expect((await ahora(id)).corrientesCalculadas).toEqual({ calle: 10, casa: 5, inversor: null, alMenos: true })
  })
  it('con varios inversores, cada uno los suyos', async () => {
    const { id, I } = await casa(2)
    await manda(id, lee(600, 1000), MIN, I[0]); await manda(id, lee(600, 700), 0, I[1])
    await manda(id, lee(612), 5 * S, I[0]); await manda(id, lee(1500), 0, I[1])
    const l = await ahora(id)
    expect(I.map((i) => linea(l.porInversor![i]!.valores))).toEqual([[1000, 600, 5], [undefined, undefined, undefined]])
  })
})
