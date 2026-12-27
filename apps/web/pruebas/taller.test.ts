/** El taller: qué falta, los equipos y los strings. Todo con los mismos cambios que admite la API. */
import fs from 'node:fs'
import path from 'node:path'
import { Api } from '@electsun/contratos'
import { EN_SERIE_MAX, faltas } from '@electsun/instalacion'
import { beforeAll, describe, expect, it } from 'vitest'
import catalogo from '../../../packages/catalog/data/equipment.json'
import { atajosDe, conHuecos, deVerdad, equiposDe, esHueco, igualesA, incompleto, pendientesDe, ponEquipo, ponIguales, ponServicio, ponStrings, quitaEquipo, stringsDe, tensionDe, totales } from '../src/datos/taller.ts'
import type { Item } from '../src/datos/flota.ts'
import type { Perfil } from '../src/datos/instalacion.ts'
import { leidaDe } from '../src/fuentes/real/adaptar/instalacion.ts'
import { recibir } from '../src/fuentes/real/tienda.ts'
import { esquema } from '../src/instalacion/grupos.ts'

const lee = (n: string) => Api.InstalacionSistema.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8')))
const ZONA = 'America/Santo_Domingo', INV = { catalogoId: 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2', modelo: 'x' }, PAN = { catalogoId: 'eq-mod-cs-590', modelo: 'x' }, X = { id: 'x', tipo: 'hibrido', sinLink: true } as Item
const de = (r: Api.InstalacionSistema): Perfil => ({ ...leidaDe(r, 400, ZONA), r })
/** Recién creado: se sabe cómo es y nada más. */
const vacio = (): Perfil => { const r = lee('naco-instalacion'); let p = de({ ...r, strings: [], fotos: [], sueltos: [] }); for (const e of [...p.inst.equipos]) p = quitaEquipo(p, e.id); return p }
const valen = (p: Perfil) => expect((p.hechos ?? []).map((h) => Api.CambioInstalacion.safeParse(h.cambio).error?.issues).filter(Boolean)).toEqual([])
const queda = (p: Perfil) => { const i = conHuecos(p), e = esquema(i); return pendientesDe(X, p, e, deVerdad(p, faltas(i, {}))) }
beforeAll(() => recibir('catalogo', {}, catalogo as never))

describe('un sistema recién creado', () => {
  it('enseña el sitio de lo que falta, y nada de eso se guarda', () => {
    const p = vacio(), n = p.hechos?.length, i = conHuecos(p); expect(p.inst.equipos.filter((e) => ['inversor', 'panel', 'bateria'].includes(e.tipo))).toEqual([]); expect(new Set(i.equipos.map((e) => e.tipo))).toEqual(new Set(['inversor', 'panel', 'bateria'])); expect(p.hechos?.length).toBe(n); expect(incompleto(p)).toBe(true)
    expect(esHueco(p, 'bateria')).toBe('bateria'); expect(esHueco(p, 'string:+string')).toBe('panel'); expect(esHueco(p, 'medidor')).toBeNull(); expect(totales(p)).toEqual({ kwp: null, kw: null, kwh: null })
  })
  it('lo primero es qué lleva; de lo que aún no está no se pide nada más', () => { const L = queda(vacio()); expect(L.filter((q) => q.momento === 'oficina').map((q) => q.donde)).toEqual(['inversor', 'panel', 'bateria']); expect(L.at(-1)!.id).toBe('monitoreo'); expect(L.some((q) => /^(casa:)?(bateria|string|fusible|seccionador)/.test(q.donde) && q.momento === 'casa')).toBe(false); expect(L.every((q) => q.t && q.gana)).toBe(true) })
  it('se llena con cambios que la API admite', () => {
    let p = vacio(), id = ''; [p, id] = ponEquipo(p, 'inversor', null, INV); let pan = ''; [p, pan] = ponEquipo(p, 'panel', null, PAN, { cantidad: 16, desde: '2026-01-15' }); valen(p); expect(totales(p)).toMatchObject({ kw: 8, kwp: 9.44 })
    const A = atajosDe(p, pan); for (const L of A) { expect(L.reduce((s, q) => s + q.enSerie, 0)).toBe(16); for (const q of L) { const t = tensionDe(p, pan, q); expect(t.frio!).toBeLessThanOrEqual(t.tope!) } }
    p = ponStrings(p, pan, [{ id: null, enSerie: 8, mppt: 1, inversorId: id }, { id: null, enSerie: 8, mppt: 2, inversorId: id }]); valen(p); expect(p.inst.strings.map((s) => [s.nombre, s.enSerie, s.mppt])).toEqual([['String 1', 8, 1], ['String 2', 8, 2]])
    const antes = p.hechos!.length; p = ponStrings(p, pan, stringsDe(p, pan)); expect(p.hechos!.length).toBe(antes)
    p = ponStrings(p, pan, stringsDe(p, pan).map((s, i) => (i ? s : { ...s, enSerie: 7 }))); expect(p.hechos!.length).toBe(antes + 1); expect(queda(p).some((q) => q.t === 'Cuántos en cada string')).toBe(true)
  })
  it('un panel escrito a mano no ofrece repartos', () => { let p = vacio(), id = ''; p = ponEquipo(p, 'inversor', null, INV)[0]; [p, id] = ponEquipo(p, 'panel', null, { catalogoId: null, modelo: 'Panel sin ficha' }, { cantidad: 12 }); valen(p); expect(atajosDe(p, id)).toEqual([]); expect(totales(p).kwp).toBeNull() })
})
describe('una planta', () => {
  it('los inversores se cuentan y cada uno es un equipo; dos modelos de panel, cada uno con sus strings', () => {
    let p = vacio(), id = '', a = '', b = ''; [p, id] = ponEquipo(p, 'inversor', null, INV); p = ponIguales(p, 'x', id, 12); expect(igualesA(p, id)).toHaveLength(12); expect(totales(p).kw).toBe(96); p = ponIguales(p, 'x', id, 3); expect(equiposDe(p, 'inversor')).toHaveLength(3); expect(igualesA(p, id)).toContain(id)
    ;[p, a] = ponEquipo(p, 'panel', null, PAN, { cantidad: 200 }); [p, b] = ponEquipo(p, 'panel', null, { catalogoId: null, modelo: 'Otro' }, { cantidad: 10 }); p = ponStrings(p, b, [{ id: null, enSerie: 10, mppt: 1, inversorId: null }]); valen(p)
    expect(stringsDe(p, a)).toEqual([]); expect(stringsDe(p, b)).toMatchObject([{ enSerie: 10, inversorId: null }]); p = quitaEquipo(p, b); expect(p.inst.strings).toEqual([]); expect(equiposDe(p, 'panel')).toHaveLength(1); valen(p)
  })
  it('el voltaje va con sus fases', () => { const p = ponServicio(vacio(), { voltaje: '120/240', fases: 1 }); valen(p); expect(p.inst.servicio).toMatchObject({ voltaje: '120/240', fases: 1 }) })
})
it('el tope de paneles por string es el que acepta el servidor', () => {
  const vale = (enSerie: number) => Api.CambioInstalacion.safeParse({ id: '00000000-0000-4000-8000-000000000001', cuando: '2026-12-27T12:00:00Z', que: 'string', string: '00000000-0000-4000-8000-000000000002', datos: { enSerie } }).success
  expect([vale(EN_SERIE_MAX), vale(EN_SERIE_MAX + 1)]).toEqual([true, false])
})
