/** Auditoría interna 1: C3, I1, I2, I3 e I4. Cada prueba reproduce lo que decía el informe. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { generar } from '../src/datos/generador.ts'
import { importarHistoria } from '../src/datos/historico.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let token: string
const inyeccion = idDemo('casa-inyeccion'), hibrida = idDemo('casa-hibrida'), finca = idDemo('casa-deye')

beforeAll(async () => {
  e = await crearEntorno()
  token = await e.entrar('administrador')
  for (const s of [inyeccion, hibrida, finca]) await vaciar(e, s)
})
afterAll(() => e.cerrar())

const historia = (s: string, periodo: string, fecha: string) =>
  e.ok<Api.Historia>('GET', `/sistemas/${s}/historia?periodo=${periodo}&fecha=${fecha}`, { token })
async function lectura(s: string, ts: Date, valores: Record<string, number>, origen: 'emulado' | 'real' = 'emulado') {
  e.reloj.t = ts.getTime() + 1000
  await guardarLectura(e.ctx, s, ts, origen, valores, [])
}

/**
 * La casa de inyección: consume 625 W las 24 horas, los paneles dan 1200 W de 8 a 4 y el inversor solo contesta de 7 a 6.
 * El medidor sigue contando de noche, así que el día real es: 15 kWh consumidos, 10 comprados y 4,6 entregados.
 */
function* diasDeInyeccion(dias: string[]) {
  let importada = 500, exportada = 100, solar = 2000
  for (const dia of dias) {
    let hoy = 0
    for (let m = 0; m < 24 * 60; m += 5) {
      const h = m / 60, ts = new Date(local(dia, '00:00').getTime() + m * 60_000)
      const pv = h >= 8 && h < 16 ? 1200 : 0, red = 625 - pv
      importada += Math.max(red, 0) / 12_000
      exportada += Math.max(-red, 0) / 12_000
      hoy += pv / 12_000
      solar += pv / 12_000
      if (h < 7 || h >= 18) continue
      yield {
        tipo: 'punto' as const, origen: 'emulado', ts: ts.toISOString(),
        valores: {
          'pv.potencia': pv, 'carga.potencia': 625, 'red.potencia': red, 'red.tension': 122,
          'energia.hoy.pv': hoy, 'energia.total.pv': solar, 'energia.total.importada': importada, 'energia.total.exportada': exportada,
        },
      }
    }
  }
}

describe('de los paneles a la casa, si el equipo lo cuenta', () => {
  const contadores = { 'energia.hoy.pv': 3, 'energia.hoy.carga': 5, 'energia.hoy.importada': 4, 'energia.hoy.exportada': 1 }
  it('se usa en vez de deducirlo, y el de siempre no entra en ninguna cuenta', async () => {
    const dia = '2026-12-24', potencias = { 'pv.potencia': 1200, 'carga.potencia': 625, 'red.potencia': -575, 'red.tension': 122 }
    await lectura(inyeccion, local(dia, '12:00'), { ...potencias, ...contadores, 'crudo.energia.total.autoconsumoKwh': 700 })
    const deducido = await historia(inyeccion, 'dia', dia)
    expect(deducido.origenConsumo).toEqual({ solar: 1, bateria: 0, red: 4 })
    await lectura(inyeccion, local(dia, '12:06'), { ...potencias, ...contadores, 'crudo.energia.hoy.autoconsumoKwh': 2, 'crudo.energia.total.autoconsumoKwh': 702 })
    const contado = await historia(inyeccion, 'dia', dia)
    expect(contado.origenConsumo).toEqual({ solar: 2, bateria: 0, red: 3 })
    expect(contado.destinoSolar).toMatchObject({ casa: 2, calle: 1 })
    await vaciar(e, inyeccion)
  })
})

describe('C3: inyección, consumo y autonomía del balance del día', () => {
  it('no suma solo las horas de sol: cuenta lo comprado de noche', async () => {
    e.reloj.t = local('2026-12-22', '08:00').getTime()
    await importarHistoria(e.ctx, inyeccion, diasDeInyeccion(['2026-12-19', '2026-12-20', '2026-12-21']))
    const h = await historia(inyeccion, 'dia', '2026-12-20')
    expect(h.totales.pv).toBeCloseTo(9.6, 1)
    expect(h.totales.importada).toBeCloseTo(10, 0)
    expect(h.totales.exportada).toBeCloseTo(4.6, 1)
    expect(h.totales.carga).toBeCloseTo(15, 0)
    expect(h.totales.autonomia).toBeGreaterThan(0.28)
    expect(h.totales.autonomia).toBeLessThan(0.38)
    expect(h.origenConsumo!.red).toBeCloseTo(10, 0)
    expect(h.origenConsumo!.solar).toBeCloseTo(5, 0)
  })
  it('tras un día entero sin conexión no reparte lo que pasó en el hueco: falta', async () => {
    await vaciar(e, inyeccion)
    await importarHistoria(e.ctx, inyeccion, diasDeInyeccion(['2026-12-18', '2026-12-20']))
    const h = await historia(inyeccion, 'dia', '2026-12-20')
    expect(h.totales).toMatchObject({ importada: null, exportada: null, carga: null })
    expect(h.totales.pv).toBeCloseTo(9.6, 1)
  })
  it('sin un término del balance, el consumo falta: no se completa con las horas de sol', async () => {
    await vaciar(e, inyeccion)
    const sinMedidor = [...diasDeInyeccion(['2026-12-20'])].map((p) => ({ ...p, valores: { 'pv.potencia': p.valores['pv.potencia'], 'carga.potencia': 625, 'energia.hoy.pv': p.valores['energia.hoy.pv'] } }))
    await importarHistoria(e.ctx, inyeccion, sinMedidor)
    const h = await historia(inyeccion, 'dia', '2026-12-20')
    expect(h.totales).toMatchObject({ carga: null, importada: null, autonomia: null })
    expect(h.origenConsumo).toBeNull()
  })
})

describe('I1: la inyección tiene salud', () => {
  it('un mes de sol completo, sin datos de noche, da puntaje de producción', async () => {
    await vaciar(e, inyeccion)
    e.reloj.t = local('2026-12-26', '12:00').getTime()
    const deDia = [...generar({ zona: 'America/Santo_Domingo', latitud: 18.47, longitud: -69.93, strings: [{ kwp: 6, azimut: 180, inclinacion: 15 }], bateriaKwh: 0, base: 600, rendimiento: 0.95, semilla: 7 },
      local('2026-11-26', '00:00'), local('2026-12-26', '00:00'))].filter((p) => {
      const h = (Date.parse(p.ts) / 3_600_000 - 4) % 24
      return h >= 7 && h < 18
    })
    await importarHistoria(e.ctx, inyeccion, deDia)
    const salud = await e.ok<Api.Salud>('GET', `/sistemas/${inyeccion}/salud`, { token })
    expect(salud.componentes.find((c) => c.clave === 'produccion')!.puntaje).toBeTypeOf('number')
    expect(salud.puntaje).toBeTypeOf('number')
  })
})

describe('I2: el contador del día no depende del reloj del inversor', () => {
  /** Lecturas cada 5 minutos de `desde` a `hasta` con el valor que dé la función (horas locales desde las 00:00). */
  async function contador(dia: string, desde: string, hasta: string, valor: (h: number) => number) {
    const cero = local(dia, '00:00').getTime()
    for (let t = local(dia, desde).getTime(); t <= local(dia, hasta).getTime(); t += 5 * 60_000) {
      await lectura(finca, new Date(t), { 'energia.hoy.carga': Math.round(valor((t - cero) / 3_600_000) * 10) / 10 })
    }
  }
  const delDia = async (dia: string) => (await historia(finca, 'dia', dia)).totales.carga

  it('40 min atrasado, a las 00:20: el día va en cero, no en lo de ayer', async () => {
    await contador('2026-11-01', '23:00', '23:55', () => 28.4)
    await contador('2026-11-02', '00:00', '00:20', () => 28.4)
    expect(await delDia('2026-11-02')).toBe(0)
  })
  it('90 min atrasado: el reinicio tardío no suma el día anterior', async () => {
    await contador('2026-11-05', '23:00', '23:55', () => 28.4)
    await contador('2026-11-06', '00:00', '01:30', () => 28.4)
    await contador('2026-11-06', '01:35', '03:00', (h) => (h - 1.5) * (10 / 1.5))
    expect(await delDia('2026-11-06')).toBe(10)
  })
  it('12 horas corrido: cuenta solo lo de este día', async () => {
    await contador('2026-11-09', '23:00', '23:55', (h) => 15 - (24 - h) * 1.25)
    await contador('2026-11-10', '00:00', '12:00', (h) => 15 + h * (10 / 12))
    await contador('2026-11-10', '12:05', '23:55', (h) => (h - 12) * 1.25)
    expect(await delDia('2026-11-10')).toBeCloseTo(25, 0)
  })
})

describe('I3: la cobertura de un día pasado no se congela con el último dato', () => {
  it('diez horas de un día son diez horas, no el día entero', async () => {
    for (let m = 0; m < 600; m += 5) await lectura(hibrida, new Date(local('2026-10-01', '00:00').getTime() + m * 60_000), { 'pv.potencia': 100 })
    // Alguien lo mira a las 10, y el día siguiente otra vez.
    expect((await historia(hibrida, 'dia', '2026-10-01')).cobertura).toBeCloseTo(1, 1)
    e.reloj.t = local('2026-10-03', '09:00').getTime()
    token = await e.entrar('administrador')
    expect((await historia(hibrida, 'dia', '2026-10-01')).cobertura).toBeCloseTo(600 / 1440, 1)
    const [guardado] = (await e.ctx.bd.select().from(t.diarios)).filter((d) => d.dia === '2026-10-01')
    expect(guardado!.cobertura).toBeLessThan(0.5)
  })
})

describe('I4: la historia no mezcla emulado y real', () => {
  it('al pasar a un equipo real, la historia empieza ahí y lo dice', async () => {
    await vaciar(e, hibrida)
    e.reloj.t = local('2026-12-26', '12:00').getTime()
    token = await e.entrar('administrador')
    await importarHistoria(e.ctx, hibrida, [
      { tipo: 'dia', fecha: '2026-12-10', origen: 'emulado', valores: { 'energia.hoy.pv': 500 } },
      { tipo: 'punto', origen: 'emulado', ts: local('2026-12-10', '12:00').toISOString(), valores: { 'pv.potencia': 4000 } },
    ])
    expect((await historia(hibrida, 'mes', '2026-12-10')).totales.pv).toBe(500)
    await lectura(hibrida, local('2026-12-25', '12:00'), { 'pv.potencia': 1000, 'energia.hoy.pv': 7 }, 'real')
    e.reloj.t = local('2026-12-26', '12:00').getTime()
    const mes = await historia(hibrida, 'mes', '2026-12-10')
    expect(mes.origen).toBe('real')
    expect(mes.totales.pv).toBe(7)
    expect((await historia(hibrida, 'dia', '2026-12-10')).puntos.every((p) => p.pv === null)).toBe(true)
  })
})
