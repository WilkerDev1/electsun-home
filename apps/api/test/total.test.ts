/** La energía desde siempre, lo que evitó y los hitos de la empresa. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { huella } from '../src/dominio/huella.ts'
import { rangoDias } from '../src/dominio/tiempo.ts'
import { consultas, crearEntorno, local, type Entorno } from './ayuda.ts'

const HOY = '2026-12-26'
let e: Entorno, admin: string

type Dia = Partial<typeof t.diarios.$inferInsert>
async function sistema(nombre: string, dias: string[], de: (dia: string) => Dia, contador: Record<string, number> | null, origen: 'real' | 'emulado' = 'real') {
  const id = (await e.ok('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente ${nombre}`, correo: null, telefono: null }, nombre, tipo: 'hibrido', sector: 'Sector de prueba', latitud: 18.47, longitud: -69.93, equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
  } })).sistema.id as string
  if (contador) await e.ctx.bd.insert(t.ultimos).values({ sistemaId: id, ts: new Date(e.reloj.t), origen, ritmo: 5, fallidas: [], valores: Object.fromEntries(Object.entries(contador).map(([k, v]) => [`energia.total.${k}`, [v, e.reloj.t]])) })
  if (dias.length) await e.ctx.bd.insert(t.diarios).values(dias.map((dia) => ({ sistemaId: id, dia, origen, cobertura: 1, ...de(dia) })))
  return id
}
const total = (id: string) => e.ok<Api.EnergiaTotal>('GET', `/sistemas/${id}/total`, { token: admin })
const hitos = () => e.ok<Api.HitosEmpresa>('GET', '/flota/hitos', { token: admin })

beforeAll(async () => {
  e = await crearEntorno({ flota: false, ahora: local(HOY, '12:00').toISOString() })
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())
// Solo lo que ponga cada prueba.
beforeEach(async () => { for (const x of [t.diarios, t.cubos, t.crudo, t.ultimos]) await e.ctx.bd.delete(x) })

describe('la huella', () => {
  it('sale del factor de la red dominicana y de las equivalencias de la EPA', () => {
    const h = huella(1000)
    expect(h.co2Kg).toBeCloseTo(627.7, 1)
    // 9.00 × 10⁻⁴ t de CO₂ por libra de carbón.
    expect(h.carbonKg).toBeCloseTo(627.7 / 0.9 * 0.45359237, 0)
    expect(h.arboles).toBe(10)
  })
})

describe('la energía desde siempre', () => {
  const DESDE = '2026-10-20', DIAS = rangoDias(DESDE, '2026-12-25')
  const dia = (): Dia => ({ pv: 20, carga: 15, cargaCalculada: true, importada: 5, exportada: 8, cargaBateria: 3, descargaBateria: 2 })

  it('va por meses desde la primera lectura, y lo que no se leyó no es cero', async () => {
    // En noviembre no se leyó nada.
    const id = await sistema('Con hueco', DIAS.filter((d) => !d.startsWith('2026-11')), dia, { pv: 100 })
    const r = await total(id)
    expect(r).toMatchObject({ desde: DESDE, origen: 'real', cada: 'mes' })
    expect(r.puntos.map((p) => p.ts.slice(0, 7))).toEqual(['2026-10', '2026-11', '2026-12'])
    expect(r.puntos[0]).toMatchObject({ pv: 240, carga: 180, cargaCalculada: true, importada: 60, exportada: 96, cargaBateria: 36, descargaBateria: 24 })
    expect(r.puntos[1]).toMatchObject({ pv: null, carga: null, importada: null, exportada: null })
    // El contador dice menos de lo que se sumó: es que empezó de cero.
    expect(r.contador).toEqual({ pv: 100, importada: null, exportada: null, cargaBateria: null, descargaBateria: null })
    expect(r.huella!.kwh).toBe(740)
  })
  it('cuenta también lo de antes de leerlo, si el inversor lo sabe', async () => {
    const r = await total(await sistema('Recién leído', ['2026-12-25'], dia, { pv: 3400, importada: 1250.5 }))
    expect(r.contador).toMatchObject({ pv: 3400, importada: 1250.5 })
    expect(r.huella).toEqual(huella(3400))
  })
  it('lo que se dedujo se dice, en su mes y en ningún otro', async () => {
    const id = await sistema('Con dos', ['2026-11-30', '2026-12-01', '2026-12-02'], (d) => ({ pv: 20, cargaBateria: 3, pvEstimado: d === '2026-12-02', bateriaEstimada: d === '2026-12-01' }), null)
    const p = (await total(id)).puntos
    expect(p[0]).not.toHaveProperty('pvEstimado'); expect(p[0]).not.toHaveProperty('bateriaEstimada')
    expect(p[1]).toMatchObject({ pvEstimado: true, bateriaEstimada: true })
    const mes = (await e.ok<Api.Historia>('GET', `/sistemas/${id}/historia?periodo=mes`, { token: admin })).puntos
    expect(mes.map((q) => [!!q.pvEstimado, !!q.bateriaEstimada]).slice(0, 3)).toEqual([[false, true], [true, false], [false, false]])
  })
  it('con más de tres años, por años', async () => {
    const r = await total(await sistema('Viejo', ['2023-05-10', '2024-01-01', '2024-12-31', '2026-12-25'], dia, { pv: 1 }))
    expect(r.cada).toBe('anio')
    expect(r.puntos.map((p) => [p.ts.slice(0, 4), p.pv])).toEqual([['2023', 20], ['2024', 40], ['2025', null], ['2026', 20]])
  })
  it('al que le falta un inversor se le nota, y sin nada leído no hay nada que decir', async () => {
    const r = await total(await sistema('A medias', ['2026-12-24', '2026-12-25'], (d) => (d.endsWith('25') ? { pv: null, van: { pv: { valor: 7, leidos: 1, de: 2 } } } : { pv: 20 }), { pv: 1 }))
    expect(r.puntos[0]).toMatchObject({ pv: 27, diasIncompletos: 1 })
    expect(await total(await sistema('Nuevo', [], dia, null))).toEqual({ desde: null, origen: null, cada: 'mes', puntos: [], contador: null, huella: null })
  })
  it('lo emulado de antes no se suma a lo real', async () => {
    const id = await sistema('Cambió', ['2026-12-25'], dia, { pv: 1 })
    await e.ctx.bd.insert(t.diarios).values({ sistemaId: id, dia: '2026-12-20', origen: 'emulado', cobertura: 1, pv: 500 })
    expect(await total(id)).toMatchObject({ desde: '2026-12-25', huella: { kwh: 20 } })
    expect((await hitos()).huella!.kwh).toBe(20)
  })
})

describe('los hitos de la empresa', () => {
  it('suman lo de cada uno, dicen de cuántos y a qué ritmo van', async () => {
    await sistema('Uno', rangoDias('2026-10-01', '2026-12-25'), () => ({ pv: 10 }), { pv: 5000 })
    await sistema('Dos', rangoDias('2026-12-01', '2026-12-26'), () => ({ pv: 30 }), { pv: 100 })
    const h = await hitos(), cuantos = (await e.ok<Api.Flota>('GET', '/flota', { token: admin })).sistemas.length
    expect(h.huella).toEqual(huella(5000 + 26 * 30))
    expect(h).toMatchObject({ desde: '2026-10-01', sistemas: 2, sinDato: cuantos - 2 })
    // Lo de cada uno en sus días leídos: los de antes de conectarse no son días sin sol, y el de hoy va a medias.
    expect(h.porDiaKwh).toBeCloseTo(10 + 30, 1)
  })
  it('con pocos días leídos no se dice a qué ritmo van', async () => {
    const id = await sistema('Recién puesto', ['2026-12-25'], () => ({ pv: 30 }), { pv: 1 })
    expect(await hitos()).toMatchObject({ sistemas: 1, porDiaKwh: null })
    // Con una semana leída y huecos en medio, la media es la de lo leído.
    await e.ctx.bd.insert(t.diarios).values([2, 4, 6, 8, 10, 12].map((k) => ({ sistemaId: id, dia: `2026-12-${String(k).padStart(2, '0')}`, origen: 'real' as const, cobertura: 1, pv: 30 })))
    expect((await hitos()).porDiaKwh).toBeCloseTo(30, 1)
    // Y si de la mitad no se sabe, tampoco se dice.
    await sistema('Sin señal', ['2026-08-01'], () => ({ pv: 10 }), { pv: 1 })
    expect(await hitos()).toMatchObject({ sistemas: 2, porDiaKwh: null })
  })
  it('sin nada leído no inventa un cero', async () => {
    expect(await hitos()).toMatchObject({ desde: null, sistemas: 0, huella: null, porDiaKwh: null })
  })
  it('una sola consulta para todos, y solo la oficina los ve', async () => {
    const antes = await consultas(e, hitos)
    for (const n of ['A', 'B', 'C']) await sistema(`Más ${n}`, ['2026-12-25'], () => ({ pv: 1 }), { pv: 1 })
    expect(await consultas(e, hitos)).toBe(antes)
    for (const rol of ['cliente', 'tecnico'] as const) expect((await e.pedir('GET', '/flota/hitos', { token: await e.entrar(rol) })).estado).toBe(403)
  })
})
