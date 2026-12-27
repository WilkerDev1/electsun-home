/** Auditoría 4 (I3): lo solar no pasa de lo que dieron los paneles, y lo que falta no se le apunta a nadie. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { consolidarDia, rehacerRepartos } from '../src/consultas/historia.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { columnasDe, repartir, repartoDe, resumirDia, sumarTotales, type Cubo, type DiaGuardado } from '../src/dominio/energia.ts'
import { crearEntorno, vaciar, type Entorno } from './ayuda.ts'

const inicio = new Date('2026-06-01T04:00:00Z')
/** Un día entero de tramos: `f` da las potencias a cada hora. */
const dia = (f: (h: number) => Partial<Cubo>, contadores: (h: number) => Record<string, number> = () => ({})) => Array.from({ length: 288 }, (_, i): Cubo => ({ ts: new Date(inicio.getTime() + i * 300_000), pv: 0, carga: 0, red: null, bateria: null, soc: null, contadores: contadores(i / 12), ...f(i / 12) }))
const ver = (cubos: Cubo[], calle: boolean) => {
  const { origen, ...d } = resumirDia(cubos, inicio, 288, { conBateria: true }), fila: DiaGuardado = { ...d, dia: '2026-06-01', ...columnasDe(origen, d.generador) }
  return { ...sumarTotales([fila], 10), r: repartoDe([fila], { bateria: true, calle })!, fila }
}
const suma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

describe('la cuenta', () => {
  it('cada fuente, hasta lo que dio; lo demás, sin origen', () => {
    expect(repartir({ pv: 300, carga: 1000, red: 200, bateria: 100, generador: 150 })).toEqual({ solar: 300, bateria: 100, red: 200, generador: 150, sinOrigen: 250 })
    expect(repartir({ pv: 0, carga: 500, red: 0, bateria: 0 })).toEqual({ solar: 0, bateria: 0, red: 0, sinOrigen: 500 })
    expect(repartir({ pv: 900, carga: 500, red: -400, bateria: 0, generador: 0 })).toEqual({ solar: 500, bateria: 0, red: 0 })
    expect(repartir({ pv: 900, carga: 500, red: null, bateria: null })).toBeNull()
  })
  it('aislado con planta eléctrica y sin sol: la planta sale como lo que es, y nada es solar', () => {
    const x = ver(dia((h) => (h < 12 ? { carga: 1000, generador: 1500, bateria: -500 } : { carga: 500, generador: 0, bateria: 500 })), false)
    expect(x.origenConsumo).toEqual({ solar: 0, bateria: 6, red: 0, generador: 12 })
    expect(x.totales).toMatchObject({ pv: 0, carga: 18, autonomia: 0.333, ahorroEstimado: 60 })
    expect(x.totales.motivo).toBeUndefined()
    expect(x.r).toMatchObject({ sol: { casa: 0, bateria: 0 }, generador: { casa: 12, bateria: 6, resto: 0 }, sinOrigen: { casa: 0, bateria: 0 } })
  })
  it('lo mismo si nadie mide la planta: queda sin origen, sin autonomía ni ahorro y con el motivo', () => {
    const x = ver(dia((h) => (h < 12 ? { carga: 1000, bateria: 0 } : { carga: 500, bateria: 500 })), false)
    expect(x.origenConsumo).toEqual({ solar: 0, bateria: 6, red: 0, sinOrigen: 12 })
    expect(x.totales).toMatchObject({ carga: 18, autonomia: null, ahorroEstimado: null, motivo: 'sin_origen' })
    expect(x.r.sinOrigen.casa).toBe(12)
    expect(x.r).not.toHaveProperty('generador')
  })
  it('contadores que no cuadran: ninguno pasa de lo suyo', () => {
    const c = (h: number) => ({ 'energia.hoy.pv': h * 2 / 24, 'energia.hoy.carga': h * 10 / 24, 'energia.hoy.importada': h / 24, 'energia.hoy.exportada': 0, 'energia.hoy.cargaBateria': 0, 'energia.hoy.descargaBateria': h * 3 / 24 })
    const { origenConsumo: o, totales: s } = ver(dia(() => ({ carga: 416, pv: 83, red: 41, bateria: 125 }), c), true)
    expect(o!.solar).toBeLessThanOrEqual(s.pv!)
    expect(o!.red).toBeLessThanOrEqual(s.importada!)
    expect(o!.bateria).toBeLessThanOrEqual(s.descargaBateria!)
    expect(o!.sinOrigen).toBeCloseTo(4, 0)
    expect(suma(o as unknown as Record<string, number>)).toBeCloseTo(s.carga!, 6)
    expect(s).toMatchObject({ autonomia: null, motivo: 'sin_origen' })
  })
  it.each([[0.04, false], [0.06, true]])('le falta un %f de lo gastado: ausente %s', (parte, ausente) => {
    const x = sumarTotales([{ dia: '2026-06-01', pv: 10, carga: 10, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0, origenSolar: 10 * (1 - parte), origenBateria: 0, origenRed: 0, cobertura: 1 }], 10)
    expect([x.totales.autonomia === null, x.totales.ahorroEstimado === null, x.totales.motivo === 'sin_origen']).toEqual([ausente, ausente, ausente])
    expect(x.origenConsumo!.sinOrigen).toBeCloseTo(10 * parte, 3)
  })
  it('pase lo que pase con las medidas, ninguna fuente pasa de lo suyo y las partes suman el consumo', () => {
    let semilla = 11
    const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647, w = (tope: number, falta = 0.05) => (azar() < falta ? null : Math.round(azar() * tope))
    for (let n = 0; n < 60; n++) {
      const [sol, casa, calle, planta] = [azar() * 5000, azar() * 4000, azar() < 0.3 ? 0 : azar() * 3000, azar() < 0.5 ? null : azar() * 3000]
      const cubos = dia((h) => ({ pv: h > 6 && h < 18 ? w(sol) : 0, carga: w(casa, 0.02), red: calle ? w(calle) : null, bateria: (azar() - 0.5) * 3000, generador: planta === null ? null : w(planta, 0) }),
        n % 2 ? (h) => ({ 'energia.hoy.importada': h * calle / 3000, 'energia.hoy.descargaBateria': h / 4 }) : undefined)
      const d = resumirDia(cubos, inicio, 288, { conBateria: true }), o = d.origen
      if (!o) continue
      expect(o.solar, `vuelta ${n}`).toBeLessThanOrEqual((d.pv ?? 0) + 0.001)
      if (d.importada !== null) expect(o.red).toBeLessThanOrEqual(d.importada + 0.001)
      if (d.descargaBateria !== null) expect(o.bateria).toBeLessThanOrEqual(d.descargaBateria + 0.001)
      if (d.generador !== null) expect(o.generador ?? 0).toBeLessThanOrEqual(d.generador + 0.001)
      expect(suma(o as unknown as Record<string, number>)).toBeCloseTo(d.carga!, 2)
      expect(Math.min(...Object.values(o))).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('por la API', () => {
  const casa = idDemo('casa-inyeccion')
  let e: Entorno, admin: string, ayer: string, ini: number
  beforeAll(async () => {
    e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador')
    ini = Date.parse(`${new Date(e.reloj.t - 4 * 3_600_000).toISOString().slice(0, 10)}T04:00:00Z`) - 86_400_000; ayer = new Date(ini).toISOString().slice(0, 10)
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'aislado', tarifaKwh: 10, costoInstalacion: 100_000 }).where(eq(t.sistemas.id, casa))
  }, 120_000)
  afterAll(() => e.cerrar())
  const llenar = async (x: { carga: number; generador: number | null; bateria: number }) => {
    await vaciar(e, casa)
    await e.ctx.bd.insert(t.cubos).values(Array.from({ length: 288 }, (_, i) => ({ sistemaId: casa, ts: new Date(ini + i * 300_000), origen: 'emulado' as const, pv: 0, red: null, soc: 50, contadores: {}, medidas: {}, ...x })))
  }
  const historia = () => e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=dia&fecha=${ayer}`, { token: admin })
  const ahorro = () => e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=dia&fecha=${ayer}`, { token: admin })
  const guardado = async () => (await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, casa)))[0]!

  it('la planta que se mide sale en la historia, y no cuenta como propia ni como ahorro', async () => {
    await llenar({ carga: 1000, generador: 1000, bateria: 0 }); await consolidarDia(e.ctx, casa, ayer)
    const h = await historia()
    expect([h.totales.pv, h.totales.autonomia, h.origenConsumo]).toEqual([0, 0, { solar: 0, bateria: 0, red: 0, generador: 24 }])
    expect(h.puntos[0]!.origen).toEqual({ solar: 0, bateria: 0, red: 0, generador: 1000 })
    expect((await ahorro()).actual).toMatchObject({ autosuficiencia: { valor: 0 }, ahorro: { valor: 0 } })
    const reloj = await e.ok<Api.RelojCasa>('GET', `/sistemas/${casa}/reloj?dias=30`, { token: admin })
    expect(reloj.horas[3]!.origenConsumo).toMatchObject({ generador: 1 })
  })
  it('la que no se mide deja autonomía y ahorro ausentes con su motivo, en todas partes', async () => {
    await llenar({ carga: 1000, generador: null, bateria: 0 }); await consolidarDia(e.ctx, casa, ayer)
    const h = await historia(), no = { valor: null, motivo: 'sin_origen' }, a = await ahorro()
    expect(h.totales).toMatchObject({ autonomia: null, ahorroEstimado: null, motivo: 'sin_origen' })
    expect(h.origenConsumo).toMatchObject({ solar: 0, sinOrigen: 24 })
    expect(a.actual).toMatchObject({ autosuficiencia: no, ahorro: no })
    expect(a.puntos.find((p) => p.fecha === ayer)).toMatchObject({ propioKwh: no, ahorro: no })
    expect(a.propia!.siempre.autosuficiencia).toEqual(no)
    expect(a.dinero).toMatchObject({ ahorroAcumulado: no, ahorroAnual: no, retorno: no, recuperacionAnios: no, recuperacion: { fecha: null, motivo: 'sin_origen' }, porMes: [] })
  })
  it('un día ya guardado se vuelve a repartir con sus tramos y sus totales mandan; sin tramos, se queda con el tope', async () => {
    await llenar({ carga: 1000, generador: 1000, bateria: 0 }); await consolidarDia(e.ctx, casa, ayer)
    const viejo = { origenSolar: 0, origenBateria: 0, origenRed: 0, generador: null, origenGenerador: null, regla: null }
    // El total lo trajo un archivo: no se toca.
    await e.ctx.bd.update(t.diarios).set({ ...viejo, carga: 20, cargaCalculada: false }).where(eq(t.diarios.sistemaId, casa))
    expect((await historia()).totales.motivo).toBe('sin_origen')
    expect(await rehacerRepartos(e.ctx)).toBeGreaterThan(0)
    expect(await guardado()).toMatchObject({ carga: 20, origenSolar: 0, origenGenerador: 20, generador: 24, regla: 1 })
    // Lo calculado sin contar la planta decía cero.
    await e.ctx.bd.update(t.diarios).set({ ...viejo, carga: 0, cargaCalculada: true, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0 }).where(eq(t.diarios.sistemaId, casa))
    await rehacerRepartos(e.ctx)
    expect(await guardado()).toMatchObject({ carga: 24, origenGenerador: 24, regla: 1 })
    await e.ctx.bd.delete(t.cubos).where(eq(t.cubos.sistemaId, casa))
    await e.ctx.bd.update(t.diarios).set({ ...viejo, carga: 20 }).where(eq(t.diarios.sistemaId, casa))
    await rehacerRepartos(e.ctx)
    expect(await guardado()).toMatchObject({ carga: 20, origenSolar: 0, generador: null, regla: 0 })
    while (await rehacerRepartos(e.ctx));
    expect(await rehacerRepartos(e.ctx)).toBe(0)
  })
})
