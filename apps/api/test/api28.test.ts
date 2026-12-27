/**
 * API 28: la energía de la calle guardada en la batería no es ahorro. Números inventados y hechos a mano: en cada día,
 * sol + comprado + descarga = consumo + entregado + carga (salvo lo que la batería pierde de un día a otro).
 */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { conMezcla, sumarTotales, type DiaGuardado } from '../src/dominio/energia.ts'
import { crearEntorno, vaciar, type Entorno } from './ayuda.ts'

/** Un día: lo que contaron los equipos y de dónde salió lo gastado. */
const dia = (d: string, pv: number, carga: number, importada: number, exportada: number, cargaBateria: number, descargaBateria: number, origen: [sol: number, bateria: number, red: number]): DiaGuardado & { dia: string } =>
  ({ dia: d, pv, carga, importada, exportada, cargaBateria, descargaBateria, origenSolar: origen[0], origenBateria: origen[1], origenRed: origen[2], cobertura: 1 })
const HAY = { bateria: true, calle: true }
const cuentas = (dias: DiaGuardado[], desde = dias[0]!.dia) => sumarTotales(conMezcla(dias, HAY).filter((d) => d.dia >= desde), 10)

describe('de qué es lo que da la batería', () => {
  it('de respaldo: se mantiene de la calle, y lo que devuelve en el apagón no es ahorro', () => {
    const { deCasa, totales } = cuentas([
      // Un día normal: la calle pone 2 a la casa y 0.3 a la batería.
      dia('2026-05-01', 10, 12, 2.3, 0, 0.3, 0, [10, 0, 2]),
      // Apagón: la batería da 2.
      dia('2026-05-02', 10, 12, 0, 0, 0, 2, [10, 2, 0]),
    ])
    expect(deCasa).toEqual({ propio: 20, deCalleEnBateria: 2, sinSaber: 0 })
    expect(totales.ahorroEstimado).toBe(200)
    expect(totales.autonomia).toBeCloseTo(20 / 24, 3)
  })

  it('cargada de noche desde la calle: propio es solo el sol, y sin paneles se habría comprado lo comprado más eso', () => {
    // La calle: 3 a la casa y 10 a la batería, que devuelve 9.
    const { deCasa, totales } = cuentas([dia('2026-05-01', 8, 20, 13, 0, 10, 9, [8, 9, 3])])
    expect(deCasa).toEqual({ propio: 8, deCalleEnBateria: 9, sinSaber: 0 })
    // Sin paneles: 20 de la casa + 10 a la batería − 9 que devuelve = 21 = 13 comprados + 8 propios.
    expect(totales.importada! + deCasa!.propio!).toBe(21)
  })

  it('con las dos cargas, devuelve en la misma proporción; y sin paneles no cambia nada', () => {
    // 6 de sol y 2 de la calle entran; salen 4: una cuarta parte era de la calle.
    expect(cuentas([dia('2026-05-01', 18, 14, 2, 2, 8, 4, [10, 4, 0])]).deCasa).toEqual({ propio: 13, deCalleEnBateria: 1, sinSaber: 0 })
    expect(cuentas([dia('2026-05-01', 8, 10, 2, 0, 0, 0, [8, 0, 2])]).deCasa).toEqual({ propio: 8, deCalleEnBateria: 0, sinSaber: 0 })
  })

  /** Días enteros en los que la batería ni cargó ni dio. */
  const quieta = (desde: string, n: number) => Array.from({ length: n }, (_, i) => dia(new Date(Date.parse(`${desde}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10), 5, 5, 0, 0, 0, 0, [5, 0, 0]))
  const carga = dia('2026-05-01', 10, 4, 0, 0, 6, 0, [4, 0, 0])

  it('un día sin cargar devuelve lo de los días de antes, y pasado un mes ya no se sabe', () => {
    expect(cuentas([carga, ...quieta('2026-05-02', 10), dia('2026-05-12', 0, 5, 0, 0, 0, 5, [0, 5, 0])], '2026-05-12').deCasa).toEqual({ propio: 5, deCalleEnBateria: 0, sinSaber: 0 })
    const tarde = cuentas([carga, ...quieta('2026-05-02', 44), dia('2026-06-15', 0, 5, 0, 0, 0, 5, [0, 5, 0])], '2026-06-15')
    expect(tarde.deCasa).toEqual({ propio: null, deCalleEnBateria: 0, sinSaber: 5 })
    expect(tarde.totales).toMatchObject({ ahorroEstimado: null, motivo: 'sin_origen' })
  })

  it('un día sin leer lo que cargó no es un día sin cargar: no se sabe de dónde salió', () => {
    const nada = { propio: null, deCalleEnBateria: 0, sinSaber: 4 }, sinLeer = { ...dia('2026-05-02', 4, 8, 0, 0, 0, 4, [4, 4, 0]), cargaBateria: null }
    // Ese mismo día, aunque conste algo de la calle.
    expect(cuentas([carga, sinLeer], '2026-05-02').deCasa).toEqual(nada)
    expect(cuentas([carga, { ...sinLeer, bateriaDeCalle: 3 }], '2026-05-02').deCasa).toEqual(nada)
    // Uno de antes, sin leer o sin nada guardado, y aunque hoy haya cargado.
    const hoy = dia('2026-05-03', 4, 8, 0, 0, 0, 4, [4, 4, 0]), conCarga = dia('2026-05-03', 10, 8, 0, 0, 6, 4, [4, 4, 0])
    for (const d of [hoy, conCarga]) {
      expect(cuentas([carga, sinLeer, d], '2026-05-03').deCasa).toEqual(nada)
      expect(cuentas([carga, d], '2026-05-03').deCasa).toEqual(nada)
    }
    // Más atrás de los días que cuentan, ya da igual.
    expect(cuentas([carga, sinLeer, ...quieta('2026-05-03', 2), { ...conCarga, dia: '2026-05-05' }], '2026-05-05').deCasa).toEqual({ propio: 8, deCalleEnBateria: 0, sinSaber: 0 })
  })

  it('lo que no se sabe no cuenta, y si es poco se da el resto diciendo cuánto es', () => {
    // La batería entrega 1 sin que conste ninguna carga.
    const { deCasa, totales } = cuentas([dia('2026-05-01', 30, 40, 9, 0, 0, 1, [30, 1, 9])])
    expect(deCasa).toEqual({ propio: 30, deCalleEnBateria: 0, sinSaber: 1 })
    expect(totales.ahorroEstimado).toBe(300)
  })
})

describe('en la página de ahorro, todo cuadra', () => {
  let e: Entorno
  let cliente: string, tecnico: string, admin: string
  const casa = idDemo('casa-hibrida'), TARIFA = 10
  const pedir = <T>(ruta: string, token = cliente) => e.ok<T>('GET', `/sistemas/${casa}/${ruta}`, { token })

  beforeAll(async () => {
    e = await crearEntorno()
    await vaciar(e, casa)
    const dias = [
      // Noviembre acaba cargando de la calle; diciembre empieza gastándolo.
      dia('2026-11-30', 6, 6, 8, 0, 8, 0, [6, 0, 0]),
      dia('2026-12-01', 10, 17, 0, 0, 0, 7, [10, 7, 0]),
      // Dos días sin batería de por medio, para saber qué había cuando vuelve a dar.
      dia('2026-12-08', 0, 0, 0, 0, 0, 0, [0, 0, 0]),
      dia('2026-12-09', 0, 0, 0, 0, 0, 0, [0, 0, 0]),
      // Un día con las dos cargas y sol entregado.
      dia('2026-12-10', 20, 14, 3, 6, 9, 6, [8, 6, 0]),
      // Y uno sin batería de por medio.
      dia('2026-12-20', 12, 15, 5, 2, 0, 0, [10, 0, 5]),
    ]
    await e.ctx.bd.insert(t.diarios).values(dias.map((d) => ({ ...d, sistemaId: casa, origen: 'real' as const, cargaCalculada: false, regla: 0 })))
    ;[cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
    await e.ok('PUT', `/sistemas/${casa}/dinero`, { token: admin, cuerpo: { tarifaKwh: TARIFA, costoInstalacion: 100_000 } })
  }, 60_000)
  afterAll(() => e.cerrar())

  it('el mes, sus días, lo de siempre y la historia salen de la misma regla', async () => {
    const a = await pedir<Api.Ahorro>('ahorro')
    // 12-01: 10 de sol (lo de la batería era de la calle). 12-10: 6 de sol y 3 de la calle entran el 10; con nada más en los dos días de antes, un tercio de los 6 es de la calle: 8 + 4. 12-20: 10.
    const propio = 10 + 12 + 10
    expect(a.actual.propioKwh!.valor).toBeCloseTo(propio, 3)
    expect(a.actual.calleEnBateriaKwh!.valor).toBeCloseTo(7 + 2, 3)
    expect(a.actual.sinSaberKwh!.valor).toBe(0)
    expect(a.actual.ahorro!.valor).toBeCloseTo(propio * TARIFA, 1)
    // «Con paneles» es todo lo comprado, el mismo número que «Comprado a la calle».
    expect(a.actual.costoCalle!.valor).toBeCloseTo(a.actual.compradoKwh.valor! * TARIFA, 1)
    expect(a.puntos.reduce((s, p) => s + (p.propioKwh.valor ?? 0), 0)).toBeCloseTo(propio, 3)
    expect(a.puntos.reduce((s, p) => s + (p.ahorro?.valor ?? 0), 0)).toBeCloseTo(a.actual.ahorro!.valor!, 1)

    // Desde el primer día, con noviembre.
    expect(a.propia!.siempre.propioKwh!.valor).toBeCloseTo(6 + propio, 3)
    expect(a.propia!.mes.propioKwh).toEqual(a.actual.propioKwh)
    expect(a.dinero!.ahorroAcumulado.valor).toBeCloseTo((6 + propio) * TARIFA, 1)
    expect(a.dinero!.porMes.map((m) => [m.mes, m.ahorro, m.acumulado])).toEqual([['2026-11', 60, 60], ['2026-12', propio * TARIFA, (6 + propio) * TARIFA]])

    const h = await pedir<Api.Historia>('historia?periodo=mes')
    expect(h.totales.ahorroEstimado).toBeCloseTo(a.actual.ahorro!.valor!, 1)
    // De dónde salió sigue diciendo la batería: es por donde llegó.
    expect(h.origenConsumo!.bateria).toBeCloseTo(13, 3)
  })

  it('el técnico ve los kWh, sin pesos', async () => {
    const a = await pedir<Api.Ahorro>('ahorro', tecnico)
    expect([a.dinero, a.actual.ahorro, a.actual.costoCalle]).toEqual([null, null, null])
    expect(a.actual.propioKwh!.valor).toBeCloseTo(32, 3)
    expect(a.propia!.siempre.propioKwh!.valor).toBeCloseTo(38, 3)
  })

  it('un día suelto se cuenta igual que dentro del mes', async () => {
    const uno = await pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-01')
    expect([uno.actual.propioKwh!.valor, uno.actual.calleEnBateriaKwh!.valor]).toEqual([10, 7])
    await e.ctx.bd.delete(t.diarios).where(eq(t.diarios.dia, '2026-11-30'))
    // Sin saber con qué se cargó, esos 7 no cuentan y se dicen.
    const sin = await pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-01')
    expect(sin.actual.sinSaberKwh!.valor).toBe(7)
    expect(sin.actual.ahorro).toEqual({ valor: null, motivo: 'sin_origen' })
  })
})
