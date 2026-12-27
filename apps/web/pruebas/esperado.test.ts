/** «Contra lo esperado hoy»: manda el total del contador, sin pronóstico no juzga y una suma parcial no se compara. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { revisionesDe } from '../src/datos/ficha.ts'
import { FLOTA, rindeHasta, type Item } from '../src/datos/flota.ts'
import { sumaEntera, type Contador, type Dia } from '../src/datos/modelo.ts'
import { diaVacio, esperadoDe } from '../src/fuentes/real/adaptar/dia.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

/** Se esperan 1 kW toda la tarde; solo se leyó la primera mitad, a 1 kW. */
function dia(contador: Partial<Contador> | null, leidos = 36): Dia {
  const d = diaVacio()
  for (let i = 0; i < 72; i++) { d.esperado[i] = 1; if (i < leidos) d.pv[i] = 1 }
  if (contador) d.contador = { sol: null, casa: null, entregada: null, comprada: null, carga: null, descarga: null, origen: null, ...contador }
  return d
}
const x = (tipo: Item['tipo']) => ({ tipo }) as Item

describe('contra lo esperado', () => {
  it('con el total del contador, los tramos sin leer no quitan producción', () => { expect(rindeHasta(x('hibrido'), dia({ sol: 11.4 }), 72)).toBeCloseTo(0.95) })
  it('sin contador, va por los tramos leídos', () => { expect(rindeHasta(x('hibrido'), dia(null), 72)).toBeCloseTo(1) })
  it('un total sin nada que esperar todavía no se compara', () => { expect(rindeHasta(x('hibrido'), dia({ sol: 0.2 }), 2)).toBeNull() })
  it('un aislado va por tramos, sin los de batería llena', () => { const d = dia({ sol: 1 }); for (let i = 0; i < 72; i++) d.soc[i] = i < 18 ? 50 : 99; expect(rindeHasta(x('aislado'), d, 72)).toBeCloseTo(1) })
  it('si falta el pronóstico de la mañana no se compara, ni con el total ni por tramos', () => { for (const c of [{ sol: 30 }, null]) { const d = dia(c); for (let i = 0; i < 30; i++) d.esperado[i] = null; expect(rindeHasta(x('hibrido'), d, 72)).toBeNull() } })
  it('la suma de parte de los inversores no se compara', () => { for (const t of ['hibrido', 'aislado'] as const) expect(rindeHasta(x(t), dia({ sol: null, vanSol: { v: 9, leidos: 4, de: 5 } }), 72)).toBeNull() })
})

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const PRON = Api.Pronostico.parse(lee('cliente-pronostico'))
describe('de dónde sale lo esperado', () => {
  const de = (p: Api.Pronostico | undefined, real: boolean) => esperadoDe('2026-12-26', 'America/Santo_Domingo', 18.47, -69.9, p, 20, real)
  it('las horas sin pronóstico quedan vacías, no en una recta', () => {
    const horas = PRON.horas.map((h, i) => (i >= 6 && i < 12 ? { ...h, kwh: null } : h)), e = de({ ...PRON, horas }, false).esperado
    expect(e.slice(42, 66).every((v) => v === null)).toBe(true); expect(e[90]).not.toBeNull(); expect(sumaEntera(e)).toBeNull(); expect(sumaEntera(de(PRON, false).esperado)).not.toBeNull()
  })
  it('con pronóstico, sin marca', () => { expect(de(PRON, false).normal).toBeUndefined() })
  it('sin él, con su motivo o inventado para un equipo de verdad, es un día normal', () => { for (const e of [de(undefined, false), de({ ...PRON, motivo: 'sin_fuente' as Api.Pronostico['motivo'] }, false), de(PRON, true)]) { expect(e.normal).toBe(true); expect(e.esperado.some((v) => v !== null && v > 0)).toBe(true) } })
})

const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), HISTORIA = Api.Historia.parse(lee('naco-historia')), ID = FICHA.sistema.id
const callada = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
function revision(pronostico: boolean, totales: Partial<Api.Historia['totales']> = {}) {
  arrancar(callada, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, FICHA); poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: '2026-12-26' } }, { ...HISTORIA, totales: { ...HISTORIA.totales, ...totales } })
  if (pronostico) poner('pronostico', { id: ID }, PRON)
  ponerAhora(Date.parse(FICHA.lectura!.ts) + 5000)
  return revisionesDe(FLOTA.find((q) => q.id === ID)!, hora.h).find((r) => r.id === 'rinde')!
}
afterEach(parar)

describe('la revisión', () => {
  it('con pronóstico, juzga', () => { const r = revision(true); expect(r.v).not.toBeNull(); expect(r.nota).not.toBe('sin'); expect(r.ok).toEqual([85, 115]); expect(r.dice).toBeUndefined() })
  it('sin pronóstico, da la cifra sin juzgarla y dice con qué se compara', () => { const r = revision(false, { pv: 0.1 }); expect(r.v).not.toBeNull(); expect(r).toMatchObject({ nota: 'sin', ok: null }); expect(r.dice).toMatch(/día normal/) })
  it('con parte de los inversores, ni cifra ni marca, y dice cuántos', () => { const r = revision(true, { pv: null, van: { pv: { valor: 9, leidos: 4, de: 5 } } }); expect(r).toMatchObject({ v: null, nota: 'sin', pie: 'Solo 4 de 5 inversores' }); expect(r.dice).toBeUndefined() })
  it('nunca se enseña como cero lo que no se comparó', () => { expect(revision(false, { pv: null }).v === 0).toBe(false) })
})
