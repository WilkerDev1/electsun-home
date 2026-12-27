/** La energía por meses, por años y desde siempre; los récords, la huella y los hitos. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { dentroDe, historialDe, hitosDe, huellaDe, type HistorialE } from '../src/datos/historial.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'
import { cuenta, enEje } from '../src/graficas/EntraSale.tsx'
import { trozoBarras } from '../src/graficas/ventana.ts'
import { aprox, recordesDe } from '../src/graficas/records.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
// Sábado 26 de diciembre, 6:23 pm.
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, FL = lee('cliente-flota') as Api.Flota
const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
const NADA = { pv: null, carga: null, cargaCalculada: true, importada: null, exportada: null, cargaBateria: null, descargaBateria: null }
const punto = (ts: string, x: object = {}) => ({ ts: `${ts}T04:00:00.000Z`, ...NADA, red: null, bateria: null, soc: null, origen: null, ...x })
const historia = (periodo: string, puntos: object[], totales: object = {}) => ({ periodo, desde: '2026-12-01T04:00:00.000Z', hasta: '2027-01-01T04:00:00.000Z', origen: 'real', unidad: 'kWh', cobertura: 1, puntos, totales: { ...NADA, autonomia: null, ahorroEstimado: null, ...totales }, origenConsumo: null }) as unknown as Api.Historia
const H = { kwh: 1000, co2Kg: 627.7, carbonKg: 316.4, arboles: 10 }
const total = (x: Partial<Api.EnergiaTotal> = {}): Api.EnergiaTotal => ({ desde: '2026-10-20', origen: 'real', cada: 'mes', contador: { pv: 1000, importada: 300, exportada: null, cargaBateria: null, descargaBateria: null }, huella: H, puntos: ['2026-10-01', '2026-11-01', '2026-12-01'].map((ts, i) => ({ ts: `${ts}T04:00:00.000Z`, ...NADA, ...(i === 1 ? {} : { pv: 40 + i, carga: 20, importada: 5 }) })), ...x }) as Api.EnergiaTotal
const s = () => SISTEMAS[0]!, ve = (que: 'semana' | 'mes' | 'anio' | 'total', paso = 0) => historialDe(s(), que, paso) as HistorialE

beforeEach(() => { arrancar(muda, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, { ...FL, sistemas: [{ ...FL.sistemas[0]!, id: ID }] }); poner('fichaSistema', { id: ID }, FICHA); poner('energiaTotal', { id: ID }, total()); publicar() })
afterEach(() => parar())

describe('el historial de energía', () => {
  it('el mes va por días; los que no han llegado no son días sin leer, y se puede ir atrás mientras haya algo', () => {
    poner('historia', { id: ID, consulta: { periodo: 'mes' } }, historia('mes', [punto('2026-12-25', { pv: 30, carga: 12, cargaCalculada: false }), punto('2026-12-26'), punto('2026-12-27')], { pv: 30, carga: 12, cargaCalculada: false }))
    const h = ve('mes'); expect(h).toMatchObject({ titulo: 'Diciembre 2026', antes: true, contador: null, total: { sol: 30, casa: 12, calculada: false } })
    expect(h.d.map((x) => [x.sol, x.futuro])).toEqual([[30, false], [null, false], [null, true]])
    poner('historia', { id: ID, consulta: { periodo: 'mes', fecha: '2026-10-01' } }, historia('mes', [])); expect(ve('mes', 2)).toMatchObject({ titulo: 'Octubre 2026', antes: false })
  })
  it('la semana son los 7 días que acaban hoy, y las de antes van seguidas', () => {
    poner('historia', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, historia('semana', [punto('2026-12-20', { pv: 21 }), punto('2026-12-26', { pv: 30 })]))
    const h = ve('semana'); expect(h).toMatchObject({ titulo: 'Últimos 7 días', antes: true }); expect(h.d.map((x) => [x.medio, x.abre, x.futuro])).toEqual([['dom 20', null, false], ['hoy', null, false]])
    poner('historia', { id: ID, consulta: { periodo: 'semana', corridos: 'true', fecha: '2026-12-19' } }, historia('semana', [])); expect(ve('semana', 1).titulo).toBe('13 dic a 19 dic')
  })
  it('del año se baja a su mes, y de uno sin lecturas no se baja a nada', () => {
    poner('historia', { id: ID, consulta: { periodo: 'anio' } }, historia('anio', [punto('2026-10-01', { pv: 40, carga: 20 }), punto('2026-11-01'), punto('2026-12-01', { pv: 42, carga: 20 })]))
    const h = ve('anio'); expect(h.titulo).toBe('2026'); expect(h.d.map((x) => x.abre)).toEqual([{ que: 'mes', paso: 2 }, null, { que: 'mes', paso: 0 }])
  })
  it('en total suma lo leído sin tomar el hueco por cero, y lo que cuenta el inversor va aparte', () => {
    const h = ve('total'); expect(h.titulo).toBe('Desde el 20 oct 2026'); expect(h.d.map((x) => x.sol)).toEqual([40, null, 42])
    expect(h.total).toMatchObject({ sol: 82, casa: 40, calculada: true, comprado: 10, vendido: null }); expect(h.contador).toMatchObject({ sol: 1000, comprado: 300, vendido: null })
    poner('energiaTotal', { id: ID }, total({ cada: 'anio' })); expect(ve('total').d[0]!.abre).toEqual({ que: 'anio', paso: 0 })
    poner('energiaTotal', { id: ID }, total({ puntos: [], huella: null })); expect(historialDe(s(), 'total', 0)).toBe('nada'); expect(huellaDe(s())).toBeNull()
  })
  it('lo que dedujo el servidor con varios inversores lleva su «≈», en su barra, en la suma y en los récords', () => {
    const P = total().puntos.map((p, i) => ({ ...p, pv: [40, 55, 42][i]!, cargaBateria: 3, ...(i === 1 && { pvEstimado: true }), ...(i === 2 && { bateriaEstimada: true }) }))
    poner('energiaTotal', { id: ID }, total({ puntos: P })); const h = ve('total')
    expect(h.d.map((x) => [aprox(x, 'sol'), aprox(x, 'carga'), aprox(x, 'comprado')])).toEqual([[false, false, false], [true, false, false], [false, true, false]]); expect([aprox(h.total, 'sol'), aprox(h.total, 'carga')]).toEqual([true, true])
    expect(recordesDe(h.d, ['sol'])).toMatchObject([{ v: 55, ca: true }])
    // De lo que no se leyó no hay nada que marcar.
    expect(aprox(h.total, 'descarga')).toBe(false)
  })
  it('mientras no llega lo dice, y no enseña un cero', () => { expect(historialDe(s(), 'mes', 0)).toBe('cargando'); expect(huellaDe(s())).toEqual(H) })
})

describe('los récords', () => {
  const d = () => ve('total').d
  it('hacen falta tres leídos, y solo salen los de lo que se está viendo', () => {
    expect(recordesDe(d(), ['sol'])).toEqual([])
    poner('energiaTotal', { id: ID }, total({ puntos: total().puntos.map((p, i) => ({ ...p, pv: [40, 55, 42][i]!, carga: [20, 18, 25][i]!, exportada: 0 })) }))
    expect(recordesDe(d(), ['sol', 'casa', 'red']).map((q) => [q.t, q.i, q.v, q.ca])).toEqual([['Más producido', 1, 55, false], ['Más consumido', 2, 25, true], ['Más comprado', 0, 5, false]])
    expect(recordesDe(d(), ['casa']).map((q) => q.t)).toEqual(['Más consumido'])
  })
})

describe('las barras', () => {
  it('lado a lado, las que caben: por lo último, y todas si hay sitio', () => {
    expect(trozoBarras(31, 40, 27)).toEqual([0, 31 * 24]); expect(trozoBarras(31, 8, 27)).toEqual([19 * 24, 27 * 24])
    // Sin salirse por ningún lado, y nunca menos de tres.
    expect(trozoBarras(31, 8, 3)).toEqual([0, 8 * 24]); expect(trozoBarras(31, 8, 90)).toEqual([23 * 24, 31 * 24]); expect(trozoBarras(31, 1, 10)).toEqual([7 * 24, 10 * 24]); expect(trozoBarras(2, 1, 2)).toEqual([0, 48])
  })
  it('los números grandes van en MWh, y un cero es un cero', () => {
    const p = enEje(40), g = enEje(80_000); expect([p.u, p.eje(20), p.cifra(18.44), p.cifra(3.26), p.cifra(0)]).toEqual(['kWh', '20', '18', '3.3', '0']); expect([g.u, g.eje(60_000), g.cifra(60_578), g.cifra(4_320)]).toEqual(['MWh', '60', '61', '4.3'])
  })
  it('se dice lo que hay de lo que se está viendo', () => {
    poner('energiaTotal', { id: ID }, total({ puntos: total().puntos.map((p) => ({ ...p, pvEstimado: true })) })); const d = ve('total').d
    expect(cuenta(d[0]!, ['sol', 'red'])).toBe('Octubre 2026: ≈ 40.0 kWh producido, 5.0 kWh comprado'); expect(cuenta(d[1]!, ['sol'])).toBe('Noviembre 2026: sin lecturas')
  })
})

describe('los hitos de la empresa', () => {
  it('dicen de cuántos salen; sin nada leído no hay hito', () => {
    expect(hitosDe()).toBe('cargando')
    poner('hitosEmpresa', {}, { desde: '2026-10-01', sistemas: 3, sinDato: 2, huella: H, porDiaKwh: 40 }); expect(hitosDe()).toEqual({ huella: H, sistemas: 3, de: 5, porDia: 40 })
    poner('hitosEmpresa', {}, { desde: null, sistemas: 0, sinDato: 5, huella: null, porDiaKwh: null }); expect(hitosDe()).toBe('nada')
  })
  it('el próximo se dice con día si está cerca y con mes si queda lejos', () => { expect(dentroDe(9.2)).toBe('el 5 ene'); expect(dentroDe(100)).toBe('hacia abr 2027') })
})
