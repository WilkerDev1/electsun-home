/** Auditoría 4 (I5): los mismos cambios de la ficha dejan lo mismo, lleguen en el orden que lleguen. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { apuntar } from '../src/consultas/instalacion.ts'
import type { Quien, Sistema } from '../src/consultas/sistemas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno, u: Quien, base: Sistema
beforeAll(async () => {
  e = await crearEntorno({ flota: false })
  const [quien] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, idDemo('tecnico'))), [casa] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, idDemo('casa-hibrida')))
  ;[u, base] = [quien as unknown as Quien, casa!]
}, 120_000)
afterAll(() => e.cerrar())

type C = Record<string, unknown> & { que: string }
interface Queda { tipo: string; equipos: { id: string; tipo: string; marca: string; modelo: string; cantidad: number; serie: string | null; orden: number; conPinza: boolean }[]; strings: { id: string; nombre: string; mppt: number; enSerie: number; panelId: string; inversorId: string | null }[]; esperan: number[] }
const permuta = (n: number): number[][] => (n === 1 ? [[0]] : permuta(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])))

/** Cada cambio en su petición, en todos los órdenes. `deAntes`: un equipo que ya estaba en la ficha desde el alta. */
async function siempre(L: C[], deAntes?: { id: string; tipo: Api.EquipoInstalado['tipo'] }): Promise<Queda> {
  const D = L.map((c, i) => ({ id: randomUUID(), cuando: new Date(e.reloj.t - (L.length - i) * 60_000).toISOString(), ...c }) as unknown as Api.CambioInstalacion)
  const F = new Map<string, number[]>(), bd = e.ctx.bd
  for (const orden of permuta(L.length)) {
    const id = randomUUID()
    await bd.insert(t.sistemas).values({ ...base, id, circuito: null, plantaEmulada: null, creadoPor: null })
    if (deAntes) await bd.insert(t.equipos).values({ ...deAntes, sistemaId: id, marca: 'M', modelo: 'De antes', cantidad: 1 })
    for (const i of orden) { const [s] = await bd.select().from(t.sistemas).where(eq(t.sistemas.id, id)); await apuntar(e.ctx, s!, u, [D[i]!]) }
    const E = await bd.select().from(t.equipos).where(eq(t.equipos.sistemaId, id)), S = await bd.select().from(t.strings).where(eq(t.strings.sistemaId, id)), [s] = await bd.select().from(t.sistemas).where(eq(t.sistemas.id, id))
    const R = await bd.select().from(t.cambiosInstalacion).where(eq(t.cambiosInstalacion.sistemaId, id)), por = <T extends { id: string }>(x: T[]) => x.sort((a, b) => (a.id < b.id ? -1 : 1))
    const queda: Queda = {
      tipo: s!.tipo, equipos: por(E.map(({ id, tipo, marca, modelo, cantidad, serie, orden, conPinza }) => ({ id, tipo, marca, modelo, cantidad, serie, orden, conPinza }))),
      strings: por(S.map(({ id, nombre, mppt, enSerie, panelId, inversorId }) => ({ id, nombre, mppt, enSerie, panelId, inversorId }))),
      esperan: R.filter((x) => x.aplicado === false).map((x) => D.findIndex((c) => c.id === x.id)).sort(),
    }
    const x = JSON.stringify(queda)
    if (!F.has(x)) F.set(x, orden)
    await bd.delete(t.sistemas).where(eq(t.sistemas.id, id))
  }
  expect([...F].map(([x, orden]) => `${orden.join(',')} → ${x}`)).toHaveLength(1)
  return JSON.parse([...F.keys()][0]!)
}
const [q, p, p2, s] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const panel = (equipo = p, mas: object = {}): C => ({ que: 'equipo', equipo, datos: { es: { tipo: 'panel', modelo: 'P' }, cantidad: 9, ...mas } })
const string = (panelId = p): C => ({ que: 'string', string: s, datos: { mppt: 1, nombre: 'Uno', panelId, enSerie: 9 } })
const sinPanel: C = { que: 'quitar_equipo', equipo: p }, sinString: C = { que: 'quitar_string', string: s }

it('lo quitado no vuelve por una corrección posterior', async () => {
  expect(await siempre([{ que: 'equipo', equipo: q, datos: { es: { tipo: 'bateria', modelo: 'B' }, cantidad: 2 } }, { que: 'quitar_equipo', equipo: q }, { que: 'equipo', equipo: q, datos: { serie: 'S1' } }])).toMatchObject({ equipos: [], esperan: [] })
  expect(await siempre([panel(), string(), sinString, { que: 'string', string: s, datos: { enSerie: 8 } }])).toMatchObject({ equipos: [{ id: p }], strings: [], esperan: [] })
  expect((await siempre([{ que: 'equipo', equipo: q, datos: { serie: 'S1' } }, { que: 'quitar_equipo', equipo: q }, { que: 'equipo', equipo: q, datos: { es: { tipo: 'otro', modelo: 'X' } } }], { id: q, tipo: 'inversor' })).equipos).toEqual([])
}, 60_000)
it('de lo añadido aquí, el tipo es lo último dicho y conserva lo demás', async () => {
  const r = await siempre([{ que: 'equipo', equipo: q, datos: { es: { tipo: 'otro', modelo: 'A' } } }, { que: 'equipo', equipo: q, datos: { es: { tipo: 'bateria', modelo: 'B' }, serie: 'S1' } }, { que: 'equipo', equipo: q, datos: { cantidad: 3 } }])
  expect(r).toMatchObject({ equipos: [{ tipo: 'bateria', modelo: 'B', serie: 'S1', cantidad: 3 }], esperan: [] })
  expect((await siempre([{ que: 'equipo', equipo: q, datos: { es: { tipo: 'bateria', modelo: 'B' } } }, { que: 'equipo', equipo: q, datos: { es: { tipo: 'otro', modelo: 'C' } } }, { que: 'equipo', equipo: q, datos: { es: { tipo: 'inversor', modelo: 'I' } } }])).equipos).toMatchObject([{ tipo: 'inversor', modelo: 'I' }])
}, 60_000)
it('uno que estaba desde el alta no cambia de tipo: esa corrección espera entera', async () => {
  const r = await siempre([{ que: 'equipo', equipo: q, datos: { es: { tipo: 'bateria', modelo: 'Otra' }, cantidad: 2 } }, { que: 'equipo', equipo: q, datos: { es: { tipo: 'inversor', modelo: 'I' }, serie: 'S9' } }, { que: 'equipo', equipo: q, datos: { cantidad: 4 } }], { id: q, tipo: 'bateria' })
  expect(r).toMatchObject({ equipos: [{ tipo: 'bateria', modelo: 'Otra', cantidad: 4, serie: null }], esperan: [1] })
}, 60_000)
it('un panel cambiado por otro, y el tipo del sistema', async () => {
  expect(await siempre([panel(), panel(p2), string(), { que: 'string', string: s, datos: { panelId: p2 } }, sinPanel])).toMatchObject({ equipos: [{ id: p2 }], strings: [{ panelId: p2 }], esperan: [] })
  expect(await siempre([{ que: 'como', datos: { tipo: 'aislado' } }, { que: 'como', datos: { pinza: 'no' } }, { que: 'como', datos: { tipo: 'inyeccion' } }])).toMatchObject({ tipo: 'inyeccion' })
}, 90_000)
it('un panel con un string puesto no se quita: espera, aunque se quitara antes de que llegara el string', async () => {
  expect(await siempre([panel(), string(), sinPanel])).toMatchObject({ equipos: [{ id: p, cantidad: 9 }], strings: [{ panelId: p }], esperan: [2] })
  // Con lo que se le corrigió después, y sin el string se va.
  expect(await siempre([panel(), string(), sinPanel, { que: 'equipo', equipo: p, datos: { cantidad: 12, serie: 'S2' } }])).toMatchObject({ equipos: [{ cantidad: 12, serie: 'S2' }], esperan: [2] })
  expect(await siempre([panel(), string(), sinPanel, sinString])).toMatchObject({ equipos: [], strings: [], esperan: [] })
  // El que ya estaba en la ficha vuelve como era.
  expect(await siempre([sinPanel, string()], { id: p, tipo: 'panel' })).toMatchObject({ equipos: [{ modelo: 'De antes' }], strings: [{ panelId: p }], esperan: [0] })
}, 90_000)
it('ni deja de ser panel mientras haya un string que lo use', async () => {
  const otro: C = { que: 'equipo', equipo: p, datos: { es: { tipo: 'otro', modelo: 'X' }, serie: 'S3' } }
  expect(await siempre([panel(), string(), otro, { que: 'equipo', equipo: p, datos: { cantidad: 7 } }])).toMatchObject({ equipos: [{ tipo: 'panel', modelo: 'P', cantidad: 7, serie: null }], strings: [{ panelId: p }], esperan: [2] })
  expect(await siempre([panel(), string(), otro, sinString])).toMatchObject({ equipos: [{ tipo: 'otro', modelo: 'X', serie: 'S3' }], strings: [], esperan: [] })
}, 90_000)
it('de qué inversor es un string, y de quién es la pinza', async () => {
  const [a, b] = [randomUUID(), randomUUID()], inversor = (equipo: string): C => ({ que: 'equipo', equipo, datos: { es: { tipo: 'inversor', modelo: 'I' } } }), pinza = (pinzaDe: string | null): C => ({ que: 'como', datos: { pinzaDe } })
  const suyo = (inversorId: string): C => ({ que: 'string', string: s, datos: { mppt: 1, nombre: 'Uno', panelId: p, enSerie: 9, inversorId } })
  const con = (r: Queda) => r.equipos.filter((x) => x.conPinza).map((x) => x.id)
  expect(await siempre([inversor(a), inversor(b), suyo(a), { que: 'string', string: s, datos: { inversorId: b } }], { id: p, tipo: 'panel' })).toMatchObject({ strings: [{ inversorId: b }], esperan: [] })
  // Se quita el inversor: el string se queda, sin decir de cuál es.
  expect(await siempre([inversor(a), suyo(a), { que: 'quitar_equipo', equipo: a }], { id: p, tipo: 'panel' })).toMatchObject({ equipos: [{ id: p }], strings: [{ inversorId: null }], esperan: [] })
  expect(con(await siempre([inversor(a), inversor(b), pinza(a), pinza(b)]))).toEqual([b])
  expect(con(await siempre([inversor(a), inversor(b), pinza(a), pinza(b), { que: 'quitar_equipo', equipo: b }]))).toEqual([])
  expect(con(await siempre([inversor(a), pinza(a), pinza(null)]))).toEqual([])
}, 90_000)
