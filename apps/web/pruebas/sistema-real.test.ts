/** Lo que se vio con un sistema de verdad: strings con paneles distintos, el modo que dice el equipo y una entrada sin nada conectado. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { electricoDe, solDe, textoPaneles } from '../src/datos/app.ts'
import { puestosDe, revisionesDe } from '../src/datos/ficha.ts'
import { diaFlota, estadoDe, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { pistaDe } from '../src/datos/parametros.ts'
import { limitesDe, momentoDe } from '../src/datos/sistemas.ts'
import { circuito } from '../src/diagrama/circuito.ts'
import { entradasDe, textoPanelesDe } from '../src/fuentes/real/adaptar/sistema.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('tecnico-flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id, j = FICHA.sistema.equipos.findIndex((e) => e.tipo === 'panel')
const OTRO = '00000000-0000-4000-8000-000000000595', P0 = FICHA.sistema.equipos[j]!
/** Dos entradas de 6: la primera con paneles de 550 W y la segunda, de 595. */
function monta(valores: Api.Lectura['valores'] = {}, strings: { mppt: number; panelId: string; enSerie: number }[] = [{ mppt: 1, panelId: P0.id, enSerie: 6 }, { mppt: 2, panelId: OTRO, enSerie: 6 }]) {
  const t550 = { tipo: 'panel' as const, potenciaW: 550, vocV: 49.6, iscA: 14, vmpV: 41.96, impA: 13.11 }, t595 = { ...t550, potenciaW: 595, vocV: 52, vmpV: 43.7, impA: 13.62 }, eq = [...FICHA.sistema.equipos], fi = [...FICHA.equipos]
  eq[j] = { ...P0, modelo: 'A-550', cantidad: 6 }; fi[j] = { ...fi[j]!, tecnica: t550 }; eq.push({ ...P0, id: OTRO, modelo: 'B-595', cantidad: 6 }); fi.push({ ...fi[j]!, id: OTRO, tecnica: t595 })
  const f = Api.FichaSistema.parse({ ...FICHA, casos: [], equipos: fi, sistema: { ...FICHA.sistema, equipos: eq, strings: strings.map((q, i) => ({ ...FICHA.sistema.strings[0]!, id: `00000000-0000-4000-8000-00000000000${i}`, nombre: `String ${i + 1}`, ...q })) }, lectura: { ...FICHA.lectura!, valores: { ...Object.fromEntries(Object.entries(FICHA.lectura!.valores).filter(([k]) => !/^pv\.\d|modoTrabajo/.test(k))), ...valores } } })
  arrancar({ pedir: () => new Promise(() => {}) } as never, { id: FLOTA0.agenda.find((v) => v.tecnicoId)!.tecnicoId!, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, f); ponerAhora(Date.parse(f.lectura!.ts) + 1000)
  const x = FLOTA.find((q) => q.id === ID)!, s = sistemaDe(x), d = diaFlota(x, hora.h), e = estadoDe(x); return { x, s, e, C: circuito(s, d, hora.h, e, momentoDe(d, hora.h, hora.h, e)) }
}
afterEach(parar)

describe('cada string, con su panel', () => {
  it('dice sus vatios, no los del primero', () => { const { s } = monta(); expect([textoPaneles(s, 0), textoPaneles(s, 1)]).toEqual(['6 × 550 W', '6 × 595 W']) })
  it('su curva es la suya', () => { const { s } = monta(); expect([electricoDe(s, 0)!.vmp, electricoDe(s, 1)!.vmp]).toEqual([41.96, 43.7]) })
  it('la tensión más alta es la del string que más llega', () => { const { s } = monta(); expect(limitesDe(s).vPanel).toBe(312); expect(pistaDe(s, 'V strings').hasta).toBe(Math.min(limitesDe(s).vMax ?? Infinity, 400)) })
  it('el sol se saca con el panel de cada uno', () => { const { s } = monta(); expect(solDe(s, [13.11, 13.62], 12)).toBeCloseTo(1000) })
  it('dos paneles distintos en la misma entrada: se dicen los dos y no hay una curva', () => { const { s } = monta({}, [{ mppt: 1, panelId: P0.id, enSerie: 6 }, { mppt: 1, panelId: OTRO, enSerie: 6 }]); expect(textoPaneles(s, 0)).toBe('6 × 550 W y 6 × 595 W'); expect(electricoDe(s, 0)).toBeNull() })
  it('sin saber el panel, no se dicen vatios', () => expect(textoPanelesDe(entradasDe(FICHA.sistema)[0])).toMatch(/^\d+ × panel$/))
  it('son dos equipos, y cada uno lleva a su string', () => { const { x } = monta(); expect(puestosDe(x).filter((p) => p.id === 'paneles').map((p) => [p.e.modelo, p.e.cantidad, p.cuerdas])).toEqual([['A-550', 6, ['s0']], ['B-595', 6, ['s1']]]) })
})
describe('las rayas de límite', () => {
  const rayas = (curvas: string[]) => pistaDe(monta().s, '°C', curvas).limite?.map((l) => l.t) ?? []
  it('cada una sale solo con su curva marcada', () => {
    expect(rayas([])).toEqual([])
    expect(rayas(['tinv'])).not.toContain('Límite de la batería')
    expect(rayas(['tbat'])).not.toContain('Límite del inversor')
    expect(rayas(['tdis'])).toEqual([])
    expect(rayas(['tbat', 'tinv'])).toEqual([...rayas(['tbat']), ...rayas(['tinv'])])
    expect(rayas(['tbat', 'tinv']).length).toBeGreaterThan(0)
  })
})

describe('el modo del inversor', () => {
  it('es el que dice el equipo', () => expect(monta({ 'config.modoTrabajo': 'Prioridad a la batería' }).C.modo).toBe('Prioridad a la batería'))
  it('si no se leyó, no se deduce', () => { const { C } = monta(); expect(C.modo).toBeNull(); expect(C.sin).toBe(false) })
  it('un número sin nombre no es un modo', () => expect(monta({ 'config.modoTrabajo': 7 }).C.modo).toBeNull())
})
it('una entrada sin string no es un grupo ni una falla', () => {
  const { x, e, C } = monta({ 'pv.1.tension': 235, 'pv.1.corriente': 8, 'pv.2.tension': 255, 'pv.2.corriente': 8.2, 'pv.3.tension': 0, 'pv.3.corriente': 0, 'pv.3.potencia': 0 })
  expect(C.strings.map((t) => t.v)).toEqual([235, 255]); expect(C.strings.some((t) => t.string!.caido)).toBe(false); expect(e).not.toBe('falla')
  for (const r of revisionesDe(x, hora.h)) if (r.id === 'mppt') expect(r.v).not.toBe(0)
})
