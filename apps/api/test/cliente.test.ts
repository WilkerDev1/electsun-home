/**
 * Lo que la pantalla del cliente pide y no estaba: cuánto de su energía es propia, de dónde sale su tarifa, los días corridos,
 * el reloj de la casa y qué cortes cubrió la batería. Contra una historia hecha a mano: diez días de 16 kWh (4 kW de 10 a 14),
 * 500 W de consumo constante y dos cortes de 95 y 30 minutos que cubre la batería.
 */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { deEvento } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { rango } from '../src/consultas/historia.ts'
import { importarHistoria } from '../src/datos/historico.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { destinoDe, type DiaGuardado } from '../src/dominio/energia.ts'
import { rangoDias } from '../src/dominio/tiempo.ts'
import { crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const casa = idDemo('casa-hibrida')
const DIAS = rangoDias('2026-12-16', '2026-12-25')
const CORTES: [string, string, number][] = [['2026-12-20', '19:00', 95], ['2026-12-22', '02:00', 30]]
const pedir = <T>(ruta: string, token = cliente) => e.ok<T>('GET', `/sistemas/${casa}/${ruta}`, { token })
const poner = (cuerpo: object, token = cliente) => e.pedir<Api.Dinero>('PUT', `/sistemas/${casa}/dinero`, { token, cuerpo })
/** Los kWh que dio la batería en los cortes: 125 minutos a 500 W. Como nunca consta que cargara, no se sabe de dónde salieron. */
const DE_BATERIA = 125 / 120

beforeAll(async () => {
  e = await crearEntorno()
  await vaciar(e, casa)
  await importarHistoria(e.ctx, casa, DIAS.flatMap((dia) => {
    const inicio = local(dia, '00:00').getTime()
    return Array.from({ length: 288 }, (_, i) => {
      const ts = inicio + i * 300_000
      const sinLuz = CORTES.some(([d, h, min]) => ts >= local(d, h).getTime() && ts < local(d, h).getTime() + min * 60_000)
      const pv = i >= 120 && i < 168 ? 4000 : 0
      return { ts: new Date(ts).toISOString(), valores: {
        'pv.potencia': pv, 'carga.potencia': 500, 'red.potencia': sinLuz ? 0 : 500 - pv, 'bateria.potencia': sinLuz ? 500 : 0, 'bateria.soc': 80,
        'red.tension': sinLuz ? 0 : 121, 'red.frecuencia': sinLuz ? 0 : 60, 'crudo.bateria.celda.temperaturaMax': 33, 'crudo.bateria.celda.temperaturaMin': 30, 'crudo.otro': 7,
      } }
    })
  }))
  for (const [d, h, min] of CORTES) {
    const desde = local(d, h).getTime()
    for (const [activo, ts] of [[true, desde], [false, desde + min * 60_000]] as const) {
      await deEvento(e.ctx, casa, { v: 1, ts: new Date(ts).toISOString(), activo, tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'info', clase: 'red', asunto: 'apagon' })
    }
  }
  ;[cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
}, 60_000)
afterAll(() => e.cerrar())

describe('energía propia', () => {
  it('trae hoy, mes, año y siempre a la vez, pidas el periodo que pidas', async () => {
    const [mes, dia] = [await pedir<Api.Ahorro>('ahorro'), await pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-20')]
    expect(dia.propia).toEqual(mes.propia)
    const { hoy, mes: m, anio, siempre } = mes.propia!
    // Hoy no ha llegado nada: ausente, no cero.
    const nada = { valor: null, motivo: 'sin_datos' }
    expect(hoy).toEqual({ autosuficiencia: nada, autoconsumo: nada, propioKwh: nada, sinSaberKwh: nada, desde: null, dias: 0 })
    for (const x of [m, anio, siempre]) {
      expect(x).toMatchObject({ desde: '2026-12-16', dias: 10 })
      expect(x.autosuficiencia.valor).toBeCloseTo(20 / 120, 2)
      expect([x.propioKwh!.valor, x.sinSaberKwh!.valor]).toEqual([expect.closeTo(20, 1), expect.closeTo(DE_BATERIA, 1)])
      expect(x.autoconsumo.valor).toBeCloseTo(20 / 160, 2)
    }
    // Es la misma cuenta que la del periodo.
    expect([m.autosuficiencia, m.autoconsumo]).toEqual([mes.actual.autosuficiencia, mes.actual.autoconsumo])
  })

  it('un día sin saber lo entregado no hace parecer que todo se quedó en casa', async () => {
    const uno = eq(t.diarios.dia, '2026-12-17')
    await e.ctx.bd.update(t.diarios).set({ exportada: null }).where(uno)
    expect((await pedir<Api.Ahorro>('ahorro')).propia!.siempre.autoconsumo.valor).toBeCloseTo(20 / 160, 2)
    await e.ctx.bd.update(t.diarios).set({ exportada: 14 }).where(uno)
  })

  it('sin calle no hay sol que se vaya: no se da un 100 % que no dice nada', async () => {
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'aislado' }).where(eq(t.sistemas.id, casa))
    expect((await pedir<Api.Ahorro>('ahorro')).propia!.siempre.autoconsumo).toEqual({ valor: null, motivo: 'sin_calle' })
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'hibrido' }).where(eq(t.sistemas.id, casa))
  })

  it('cada día trae lo comprado y lo entregado sin restar, y suman lo del mes', async () => {
    const h = await pedir<Api.Historia>('historia?periodo=mes')
    for (const k of ['importada', 'exportada', 'cargaBateria', 'descargaBateria'] as const) {
      const V = h.puntos.flatMap((p) => (p[k] === null ? [] : [p[k]!]))
      expect(V.length, k).toBeGreaterThan(0)
      expect(V.reduce((a, v) => a + v, 0), k).toBeCloseTo(h.totales[k]!, 1)
    }
    expect((await pedir<Api.Historia>('historia?periodo=dia')).puntos[0]).not.toHaveProperty('importada')
  })

  it('adónde fue el sol sale de una sola cuenta', async () => {
    const h = await pedir<Api.Historia>('historia?periodo=mes')
    expect(h.destinoSolar!.casa).toBeCloseTo(20, 0)
    expect(h.destinoSolar!.calle).toBeCloseTo(140, 0)
    expect(h.destinoSolar!.bateria).toBeCloseTo(0, 1)
    expect((await pedir<Api.Historia>('historia?periodo=dia')).destinoSolar).toBeNull()
  })

  it('lo que entró a la batería de noche desde la calle no se le apunta al sol', () => {
    const dia: DiaGuardado = { dia: '2026-01-01', pv: 10, carga: 8, importada: 6, exportada: 2, cargaBateria: 9, descargaBateria: 4, origenSolar: 3, origenBateria: 4, origenRed: 1, cobertura: 1 }
    expect(destinoDe([dia], { bateria: true, calle: true })).toEqual({ casa: 3, calle: 2, bateria: 5, resto: 0 })
    expect(destinoDe([{ ...dia, exportada: null }], { bateria: true, calle: true })).toBeNull()
    expect(destinoDe([{ ...dia, exportada: null, cargaBateria: null }], { bateria: false, calle: false })).toEqual({ casa: 3, calle: 0, bateria: 0, resto: 7 })
  })
})

describe('la tarifa y su fuente', () => {
  it('dice quién la puso, cuándo y de dónde la sacó', async () => {
    const d = (await poner({ tarifaKwh: 13, notaTarifa: ' Factura de noviembre ' })).cuerpo
    expect(d).toMatchObject({ tarifaKwh: { valor: 13 }, fuenteTarifa: { quien: 'cliente', nota: 'Factura de noviembre', anotada: '2026-12-26' } })
    // Confirmarla sin nota no borra la que tenía; cambiarla, sí.
    expect((await poner({ tarifaKwh: 13 }, admin)).cuerpo.fuenteTarifa).toMatchObject({ quien: 'oficina', nota: 'Factura de noviembre' })
    expect((await poner({ tarifaKwh: 14 })).cuerpo.fuenteTarifa).toEqual({ quien: 'cliente', nota: null, anotada: '2026-12-26' })
    // El costo no toca la tarifa.
    expect((await poner({ costoInstalacion: 1_180_000 })).cuerpo).toMatchObject({ tarifaKwh: { valor: 14 }, fuenteTarifa: { quien: 'cliente' } })
    for (const mal of [{ notaTarifa: 'Factura' }, { tarifaKwh: null, notaTarifa: 'Factura' }, { tarifaKwh: 12, notaTarifa: 'x' }]) expect((await poner(mal)).estado, JSON.stringify(mal)).toBe(400)
  })

  it('una guardada sin saber de quién viene no da un solo peso, y confirmarla basta', async () => {
    await e.ctx.bd.update(t.sistemas).set({ tarifaKwh: 11.5, tarifaFuente: null }).where(eq(t.sistemas.id, casa))
    const a = await pedir<Api.Ahorro>('ahorro'), sin = { valor: null, motivo: 'sin_tarifa' }
    expect([a.actual.ahorro, a.actual.costoCalle, a.dinero!.tarifaKwh, a.dinero!.ahorroAcumulado, a.dinero!.retorno, a.dinero!.fuenteTarifa]).toEqual([sin, sin, sin, sin, sin, null])
    expect(a.dinero!.porMes).toEqual([])
    expect((await pedir<Api.Historia>('historia?periodo=mes')).totales.ahorroEstimado).toBeNull()
    // Lo guardado se sigue viendo, para ofrecer confirmarlo.
    expect((await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: cliente })).tarifaKwh).toBe(11.5)
    await poner({ tarifaKwh: 11.5 })
    const b = await pedir<Api.Ahorro>('ahorro')
    expect(b.actual.ahorro!.valor).toBeCloseTo(20 * 11.5, 0)
    expect(b.actual.costoCalle!.valor).toBeCloseTo((100 - DE_BATERIA) * 11.5, 0)
  })

  it('la que corrige la oficina en la ficha también queda firmada, y al técnico no le llega nada', async () => {
    await e.ok('PUT', `/sistemas/${casa}`, { token: admin, cuerpo: { tarifaKwh: 12 } })
    expect((await pedir<Api.Ahorro>('ahorro')).dinero!.fuenteTarifa).toEqual({ quien: 'oficina', nota: null, anotada: '2026-12-26' })
    const a = await pedir<Api.Ahorro>('ahorro', tecnico)
    expect([a.dinero, a.actual.costoCalle, a.anterior.costoCalle]).toEqual([null, null, null])
    expect(a.propia!.siempre.autosuficiencia.valor).toBeGreaterThan(0)
    await e.ok('PUT', `/sistemas/${casa}`, { token: admin, cuerpo: { nombre: 'Villa Naco' } })
    expect((await pedir<Api.Ahorro>('ahorro')).dinero!.tarifaKwh).toMatchObject({ valor: 12 })
  })
})

describe('días corridos', () => {
  it('son los que terminan ese día, no los del calendario', () => {
    expect(rango('semana', '2026-12-26', true)).toEqual(['2026-12-20', '2026-12-26'])
    expect(rango('mes', '2026-03-10', true)).toEqual(['2026-02-09', '2026-03-10'])
    expect(rango('anio', '2026-03-10', true)).toEqual(['2025-04-01', '2026-03-31'])
    expect(rango('dia', '2026-03-10', true)).toEqual(['2026-03-10', '2026-03-10'])
    expect(rango('semana', '2026-12-26')).toEqual(['2026-12-21', '2026-12-27'])
  })

  it('en cada ruta, y comparados con los de justo antes', async () => {
    const q = 'periodo=semana&fecha=2026-12-25&corridos=true'
    const a = await pedir<Api.Ahorro>(`ahorro?${q}`)
    expect(a.actual).toMatchObject({ desde: '2026-12-19', hasta: '2026-12-25', generacionKwh: { valor: 112 } })
    expect(a.anterior).toMatchObject({ desde: '2026-12-12', hasta: '2026-12-18', generacionKwh: { valor: 48 } })
    expect(a.puntos.map((p) => p.fecha)).toEqual(rangoDias('2026-12-19', '2026-12-25'))
    expect(a.puntos[0]).toMatchObject({ compradoKwh: { valor: 10 }, entregadoKwh: { valor: 14 } })
    expect((await pedir<Api.Rendimiento>(`rendimiento?${q}`)).puntos).toHaveLength(7)
    expect((await pedir<Api.Bateria>(`bateria?${q}`)).puntos).toHaveLength(7)
    expect((await pedir<Api.Historia>(`historia?${q}`)).puntos).toHaveLength(7)
    const anio = await pedir<Api.Rendimiento>('rendimiento?periodo=anio&corridos=true')
    expect([anio.desde, anio.hasta, anio.puntos.length, anio.generacionKwh.valor]).toEqual(['2026-01-01', '2026-12-31', 12, 160])
  })
})

describe('la casa por dentro', () => {
  it('el reloj dice qué gasta a cada hora y quién se lo da, y las partes suman', async () => {
    const r = await pedir<Api.RelojCasa>('reloj')
    expect(r).toMatchObject({ desde: '2026-12-12', hasta: '2026-12-25', dias: 10, origen: 'emulado' })
    expect(r.horas.map((h) => h.hora)).toEqual(Array.from({ length: 24 }, (_, i) => i))
    expect(r.horas[11]).toEqual({ hora: 11, kwh: 0.5, origenConsumo: { solar: 0.5, bateria: 0, red: 0 } })
    expect(r.horas[5]).toEqual({ hora: 5, kwh: 0.5, origenConsumo: { solar: 0, bateria: 0, red: 0.5 } })
    // Un corte de media hora en diez días: la veinteava parte de esa hora.
    expect(r.horas[2]!.origenConsumo!.bateria).toBeCloseTo(0.025, 3)
    for (const h of r.horas) expect(h.origenConsumo!.solar + h.origenConsumo!.bateria + h.origenConsumo!.red).toBeCloseTo(h.kwh!, 2)
    const poco = await pedir<Api.RelojCasa>('reloj?dias=1')
    expect([poco.desde, poco.dias]).toEqual(['2026-12-25', 1])
    expect((await e.pedir('GET', `/sistemas/${casa}/reloj?dias=60`, { token: cliente })).estado).toBe(400)
    expect((await e.pedir('GET', `/sistemas/${idDemo('casa-deye')}/reloj`, { token: cliente })).estado).toBe(404)
  })

  it('sin lecturas, las horas quedan vacías', async () => {
    const finca = idDemo('casa-deye')
    await vaciar(e, finca)
    const r = await e.ok<Api.RelojCasa>('GET', `/sistemas/${finca}/reloj`, { token: admin })
    expect(r).toMatchObject({ dias: 0, origen: null })
    expect(r.horas.every((h) => h.kwh === null && h.origenConsumo === null)).toBe(true)
  })

  it('cuenta los cortes que cubrió la batería, y los que no se sabe', async () => {
    /** Corte a corte, y que sumen lo mismo que la cuenta. */
    const deCada = async () => {
      const c = await pedir<Api.Calle>('calle'), n = (x: 'si' | 'no' | null) => c.cortes.filter((y) => y.cubrio === x).length
      expect(c.cubrio).toEqual({ si: n('si'), no: n('no'), noSeSabe: n(null) })
      return c.cortes.map((x) => x.cubrio)
    }
    expect((await pedir<Api.Calle>('calle')).cubrio).toEqual({ si: 2, no: 0, noSeSabe: 0 })
    expect(await deCada()).toEqual(['si', 'si'])
    const suyos = eq(t.cubos.ts, local('2026-12-22', '02:10'))
    await e.ctx.bd.update(t.cubos).set({ carga: 0 }).where(suyos)
    expect((await pedir<Api.Calle>('calle')).cubrio).toEqual({ si: 1, no: 1, noSeSabe: 0 })
    expect(await deCada()).toEqual(['no', 'si'])
    await e.ctx.bd.update(t.cubos).set({ carga: 500 }).where(suyos)
    const corto = local('2026-12-23', '08:01').getTime()
    for (const [activo, ts] of [[true, corto], [false, corto + 120_000]] as const) {
      await deEvento(e.ctx, casa, { v: 1, ts: new Date(ts).toISOString(), activo, tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'info', clase: 'red', asunto: 'apagon' })
    }
    expect((await pedir<Api.Calle>('calle')).cubrio).toEqual({ si: 2, no: 0, noSeSabe: 1 })
    expect(await deCada()).toEqual([null, 'si', 'si'])
    expect((await e.ok<Api.Calle>('GET', `/sistemas/${idDemo('casa-inyeccion')}/calle`, { token: admin })).cubrio).toBeNull()
  })
})

describe('las temperaturas de las celdas', () => {
  const q = 'series?claves=crudo.bateria.celda.temperaturaMax,crudo.bateria.celda.temperaturaMin,crudo.otro&desde=2026-12-24T00:00:00Z&hasta=2026-12-25T00:00:00Z'
  it('salen en las series del técnico; las demás crudas siguen sin salir', async () => {
    const { series } = await pedir<Api.Series>(q, tecnico)
    expect(series.map((x) => [x.motivo, x.min, x.max, x.unidad])).toEqual([[null, 33, 33, '°C'], [null, 30, 30, '°C'], ['sin_medida', null, null, null]])
    const dias = await pedir<Api.Series>(`${q}&intervalo=dia`, tecnico)
    expect(dias.series[0]).toMatchObject({ motivo: null, max: 33 })
  })
  it('al cliente no le llegan: su sentido está por confirmar', async () => {
    const { series, disponibles } = await pedir<Api.Series>(q)
    expect(series[0]).toMatchObject({ motivo: 'sin_permiso', max: null })
    expect(disponibles.map((x) => x.clave).filter((k) => k.startsWith('crudo.'))).toEqual([])
  })
})
