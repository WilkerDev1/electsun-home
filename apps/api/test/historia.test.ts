/** Huecos, cobertura, cambio de día, reinicio de contador e importación, contra la base. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../src/bd/esquema.ts'
import { importarHistoria } from '../src/datos/historico.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { purgar } from '../src/consultas/historia.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let token: string
const sistema = idDemo('casa-inyeccion')
beforeAll(async () => {
  e = await crearEntorno()
  token = await e.entrar('administrador')
  for (const tabla of [t.diarios, t.cubos, t.crudo, t.ultimos]) await e.ctx.bd.delete(tabla)
})
afterAll(() => e.cerrar())

const historia = (periodo: string, fecha: string) => e.ok('GET', `/sistemas/${sistema}/historia?periodo=${periodo}&fecha=${fecha}`, { token })
async function lectura(ts: string, valores: Record<string, number>) {
  e.reloj.t = Date.parse(ts) + 1000
  await guardarLectura(e.ctx, sistema, new Date(ts), 'emulado', valores, [])
}

describe('historia', () => {
  it('un hueco es nulo, no cero, y la cobertura lo dice', async () => {
    // Con batería se esperan datos todo el día: 26-12 de 00:00 a 00:30 locales, saltando dos cubos.
    const casa = idDemo('casa-hibrida')
    await e.ctx.bd.delete(t.alertas)
    for (const m of ['00', '05', '10', '25']) {
      e.reloj.t = Date.parse(`2026-12-26T04:${m}:30Z`) + 1000
      await guardarLectura(e.ctx, casa, new Date(`2026-12-26T04:${m}:30Z`), 'emulado', { 'pv.potencia': 0, 'carga.potencia': 600 }, [])
    }
    e.reloj.t = Date.parse('2026-12-26T04:30:00Z')
    const h = await e.ok('GET', `/sistemas/${casa}/historia?periodo=dia&fecha=2026-12-26`, { token })
    expect(h.puntos).toHaveLength(288)
    expect(h.puntos.slice(0, 6).map((p: any) => p.carga)).toEqual([600, 600, 600, null, null, 600])
    expect(h.puntos[100]).toMatchObject({ pv: null, carga: null, red: null, soc: null })
    expect(h.cobertura).toBeCloseTo(4 / 6, 2)
    // Con un tercio del rato sin leer, el consumo sería de menos: no se da.
    expect(h.totales).toMatchObject({ pv: 0, carga: null, importada: null, cargaBateria: null })
    expect(h.origenConsumo).toBeNull()
  })

  it('cada lectura cae en el día local y el contador aguanta un reinicio', async () => {
    await lectura('2026-12-27T03:00:00Z', { 'energia.hoy.pv': 20, 'energia.hoy.carga': 10 })
    await lectura('2026-12-27T03:30:00Z', { 'energia.hoy.pv': 0.5, 'energia.hoy.carga': 10.5 })
    await lectura('2026-12-27T03:55:00Z', { 'energia.hoy.pv': 1.5, 'energia.hoy.carga': 11 })
    await lectura('2026-12-27T04:05:00Z', { 'energia.hoy.pv': 0.1, 'energia.hoy.carga': 0.2 })
    const semana = await historia('semana', '2026-12-27')
    const [sabado, domingo] = semana.puntos.slice(5)
    expect(sabado.pv).toBe(21.5)
    expect(sabado.carga).toBe(11)
    expect(domingo).toMatchObject({ pv: 0.1, carga: 0.2 })
    // Los días sin datos quedan vacíos.
    expect(semana.puntos[0]).toMatchObject({ pv: null, carga: null })
  })

  it('importa el formato del historico del emulador y los totales del día mandan', async () => {
    e.reloj.t = Date.parse('2026-12-27T12:00:00Z')
    const punto = (ts: string) => ({ tipo: 'punto', planta: 'x', origen: 'emulado', ts, valores: { 'pv.potencia': 1200, 'carga.potencia': 600, 'red.potencia': -600, 'inversor.estado': 'en_red' } })
    const r = await importarHistoria(e.ctx, sistema, [
      punto('2026-11-10T16:00:00.000Z'), punto('2026-11-10T16:05:00.000Z'),
      { tipo: 'dia', planta: 'x', origen: 'emulado', fecha: '2026-11-10', completo: true, valores: { 'energia.hoy.pv': 30, 'energia.hoy.carga': 20, 'energia.hoy.importada': 4, 'energia.hoy.exportada': 14, 'energia.total.pv': 900 } },
    ])
    expect(r).toEqual({ puntos: 2, dias: 1 })
    const h = await historia('dia', '2026-11-10')
    expect(h.totales).toMatchObject({ pv: 30, carga: 20, importada: 4, exportada: 14 })
    expect(h.puntos.filter((p: any) => p.pv !== null)).toHaveLength(2)
    const o = h.origenConsumo
    expect(o.solar + o.bateria + o.red).toBeCloseTo(20, 9)
    const mes = await historia('mes', '2026-11-10')
    expect(mes.totales.pv).toBe(30)
    expect((await historia('anio', '2026-11-10')).puntos[10].pv).toBe(30)
  })

  it('cada punto dice de dónde salió la luz y cuánto faltó la de la calle', async () => {
    e.reloj.t = Date.parse('2026-12-27T12:00:00Z')
    const [a] = await e.ctx.bd.insert(t.alertas).values({
      sistemaId: sistema, codigo: 'sin_red', clase: 'red', asunto: 'apagon', gravedad: 'info', titulo: 'Se fue la luz', detalle: '',
      desde: new Date('2026-11-10T16:03:00Z'), hasta: new Date('2026-11-10T16:43:00Z'),
    }).returning()
    const dia = await historia('dia', '2026-11-10')
    const de = (ts: string) => dia.puntos.find((p: any) => p.ts === ts)
    expect(de('2026-11-10T16:00:00.000Z')).toMatchObject({ carga: 600, origen: { solar: 600, bateria: 0, red: 0 }, sinLuzMin: 2 })
    expect(de('2026-11-10T16:05:00.000Z').sinLuzMin).toBe(5)
    // Sin lectura no se opina, ni siquiera de lo que duró el apagón.
    expect(de('2026-11-10T16:10:00.000Z')).toMatchObject({ origen: null, sinLuzMin: null })
    const mes = await historia('mes', '2026-11-10')
    expect(mes.puntos[9]).toMatchObject({ sinLuzMin: 40, red: 4 - 14 })
    expect(mes.puntos[9].origen).toEqual(mes.origenConsumo)
    expect(mes.puntos[10]).toMatchObject({ origen: null, sinLuzMin: null })
    expect((await historia('anio', '2026-11-10')).puntos[10].sinLuzMin).toBe(40)
    await e.ctx.bd.delete(t.alertas).where(eq(t.alertas.id, a!.id))
  })

  it('la limpieza borra lo viejo y los totales del día se conservan', async () => {
    e.reloj.t = Date.parse('2028-06-01T12:00:00Z')
    await purgar(e.ctx)
    expect(await e.ctx.bd.select().from(t.crudo)).toEqual([])
    expect(await e.ctx.bd.select().from(t.cubos)).toEqual([])
    // La sesión anterior ya venció con el salto de fecha.
    token = await e.entrar('administrador')
    const h = await historia('dia', '2026-11-10')
    expect(h.totales.pv).toBe(30)
    expect(h.puntos.every((p: any) => p.pv === null)).toBe(true)
  })
})
