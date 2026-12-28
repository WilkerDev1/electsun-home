/**
 * Rendimiento, ahorro, batería, la calle, pronóstico, series, mapa de calor y fichas, contra una historia hecha a mano
 * cuyas cuentas se saben: diez días de 16 kWh (4 kW de 10 a 14) y 500 W de consumo constante.
 */
import { existsSync, readFileSync } from 'node:fs'
import { and, eq, gte, lt } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { deEvento } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { fijarUltimo, importarHistoria } from '../src/datos/historico.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { rangoDias } from '../src/dominio/tiempo.ts'
import { facturaLuzDe } from '../src/consultas/factura.ts'
import type { Sistema } from '../src/consultas/sistemas.ts'
import type { DiaGuardado } from '../src/dominio/energia.ts'
import { crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const casa = idDemo('casa-hibrida'), inyeccion = idDemo('casa-inyeccion')
const DIAS = rangoDias('2026-12-16', '2026-12-25')
const CORTES: [string, string, number][] = [['2026-12-20', '19:00', 95], ['2026-12-22', '02:00', 30]]

const pedir = <T>(ruta: string, token = cliente) => e.ok<T>('GET', `/sistemas/${casa}/${ruta}`, { token })
const estado = async (ruta: string, token = cliente) => (await e.pedir('GET', `/sistemas/${casa}/${ruta}`, { token })).estado

beforeAll(async () => {
  e = await crearEntorno()
  await vaciar(e, casa)
  const lineas = DIAS.flatMap((dia) => {
    const inicio = local(dia, '00:00').getTime()
    return Array.from({ length: 288 }, (_, i) => {
      const ts = inicio + i * 300_000
      const sinLuz = CORTES.some(([d, h, min]) => ts >= local(d, h).getTime() && ts < local(d, h).getTime() + min * 60_000)
      const pv = i >= 120 && i < 168 ? 4000 : 0
      return { ts: new Date(ts).toISOString(), valores: {
        'pv.potencia': pv, 'carga.potencia': 500, 'red.potencia': sinLuz ? 0 : 500 - pv, 'bateria.potencia': sinLuz ? 500 : 0,
        'bateria.soc': 80, 'red.tension': sinLuz ? 0 : 121, 'red.frecuencia': sinLuz ? 0 : 60,
      } }
    })
  })
  await importarHistoria(e.ctx, casa, lineas)
  const apagon = { tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'info', clase: 'red', asunto: 'apagon' } as const
  for (const [d, h, min] of CORTES) {
    const desde = local(d, h).getTime()
    for (const [activo, ts] of [[true, desde], [false, desde + min * 60_000]] as const) await deEvento(e.ctx, casa, { v: 1, ts: new Date(ts).toISOString(), activo, ...apagon })
  }
  ;[cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
}, 60_000)
afterAll(() => e.cerrar())

describe('rendimiento', () => {
  it('suma el periodo y deja en blanco los días sin datos', async () => {
    const r = await pedir<Api.Rendimiento>('rendimiento')
    expect(r).toMatchObject({ periodo: 'mes', desde: '2026-12-01', hasta: '2026-12-31', potenciaKwp: 11.8 })
    expect(r.generacionKwh).toEqual({ valor: 160, tipo: 'medido' })
    expect(r.kwhPorKwp.valor).toBeCloseTo(160 / 11.8, 1)
    expect(r.pico!.w).toBe(4000)
    expect(r.record).toEqual({ fecha: expect.stringMatching(/^2026-12-/), kwh: 16 })
    expect(r.puntos).toHaveLength(31)
    expect(r.puntos[0]).toMatchObject({ fecha: '2026-12-01', kwh: null, kwhPorKwp: null })
    expect(r.puntos[0]!.esperadoKwh).toBeGreaterThan(20)
    expect(r.puntos[17]).toMatchObject({ fecha: '2026-12-18', kwh: 16 })
    expect(r.frenteADespejado).toMatchObject({ tipo: 'estimado' })
    expect(r.frenteADespejado.valor).toBeGreaterThan(0.1)
    expect(r.horasSolPico.valor).toBeGreaterThan(10)
    const anio = await pedir<Api.Rendimiento>('rendimiento?periodo=anio')
    expect(anio.puntos).toHaveLength(12)
    expect(anio.puntos[11]!.kwh).toBe(160)
    expect(anio.puntos[0]!.kwh).toBeNull()
  })

  it('un periodo sin una lectura no vale cero', async () => {
    const r = await pedir<Api.Rendimiento>('rendimiento?fecha=2025-03-01')
    expect(r.generacionKwh).toEqual({ valor: null, motivo: 'sin_datos' })
    expect(r.kwhPorKwp.valor).toBeNull()
    expect(r.horasSolPico.valor).toBeNull()
    expect([r.pico, r.origen, r.cobertura]).toEqual([null, null, 0])
  })
})

describe('ahorro', () => {
  it('cuenta lo propio, el CO₂ con su factor citado y el dinero con la tarifa', async () => {
    const a = await pedir<Api.Ahorro>('ahorro')
    expect(a.actual.generacionKwh.valor).toBe(160)
    expect(a.actual.consumoKwh.valor).toBe(120)
    expect(a.actual.entregadoKwh.valor).toBeCloseTo(140, 0)
    expect(a.actual.autoconsumo.valor).toBeCloseTo(20 / 160, 2)
    expect(a.actual.co2EvitadoKg).toEqual({ valor: 100.4, tipo: 'estimado' })
    expect(a.factorCo2).toMatchObject({ kgPorKwh: 0.6277, anio: 2024, fuente: expect.stringContaining('Ministerio de Energía y Minas') })
    // Lo propio es lo que dio el sol: en esta historia la batería entrega 125 minutos a 500 W en los cortes sin que conste
    // ninguna carga, así que de eso no se sabe de dónde salió y no cuenta.
    expect(a.actual.sinSaberKwh!.valor).toBeCloseTo(125 / 120, 1)
    const propio = a.actual.consumoKwh.valor! - a.actual.compradoKwh.valor! - a.actual.sinSaberKwh!.valor!
    expect(a.actual.ahorro!.valor).toBeCloseTo(propio * 11.5, -1)
    expect(a.dinero).toMatchObject({ tarifaKwh: { valor: 11.5 }, desde: '2026-12-16', costo: { valor: 1_180_000 }, ahorroAnual: { valor: null, motivo: 'sin_historia' } })
    expect(a.dinero!.ahorroAcumulado.valor).toBeCloseTo(a.actual.ahorro!.valor!, 0)
    // Noviembre no tiene datos: no se compara contra el vacío.
    expect(a.cambio.generacion).toEqual({ valor: null, motivo: 'incompleto' })
    expect(a.anterior.generacionKwh.valor).toBeNull()
  })

  it('el consumo que no contó el equipo va como calculado, también en los totales de la historia', async () => {
    const dia = () => pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-25')
    const totales = async () => (await pedir<Api.Historia>('historia?periodo=dia&fecha=2026-12-25')).totales
    const a = await dia()
    expect([a.actual.consumoKwh, a.puntos[0]!.consumoKwh]).toMatchObject([{ valor: 12, tipo: 'calculado' }, { valor: 12, tipo: 'calculado' }])
    expect((await totales()).cargaCalculada).toBe(true)
    const contar = (cargaCalculada: boolean) => e.ctx.bd.update(t.diarios).set({ cargaCalculada }).where(and(eq(t.diarios.sistemaId, casa), eq(t.diarios.dia, '2026-12-25')))
    await contar(false)
    expect((await dia()).actual.consumoKwh).toMatchObject({ valor: 12, tipo: 'medido' })
    expect((await totales()).cargaCalculada).toBe(false)
    expect((await pedir<Api.Ahorro>('ahorro')).actual.consumoKwh).toMatchObject({ valor: 120, tipo: 'calculado' })
    await contar(true)
  })

  it('compara con el día anterior hasta la misma hora', async () => {
    const a = await pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-25')
    expect(a.cambio.generacion).toEqual({ valor: 0, tipo: 'calculado' })
    expect(a.anterior.hastaHora).toBeNull()
  })

  it('al técnico no le llega ningún importe y sin tarifa se dice', async () => {
    const a = await pedir<Api.Ahorro>('ahorro', tecnico)
    expect([a.dinero, a.actual.ahorro, a.anterior.ahorro]).toEqual([null, null, null])
    expect(a.actual.generacionKwh.valor).toBe(160)
    await e.ctx.bd.update(t.sistemas).set({ tarifaKwh: null, costoInstalacion: null }).where(eq(t.sistemas.id, casa))
    const b = await pedir<Api.Ahorro>('ahorro')
    expect(b.actual.ahorro).toEqual({ valor: null, motivo: 'sin_tarifa' })
    expect(b.dinero).toMatchObject({ tarifaKwh: { motivo: 'sin_tarifa' }, ahorroAcumulado: { motivo: 'sin_tarifa' }, costo: { motivo: 'sin_costo' }, retorno: { motivo: 'sin_costo' } })
    await e.ctx.bd.update(t.sistemas).set({ tarifaKwh: 11.5, costoInstalacion: 1_180_000 }).where(eq(t.sistemas.id, casa))
  })
})

describe('el ahorro con los tramos de la distribuidora', () => {
  // Un segundo entre una y otra: lo último que se anota es lo que vale.
  const pon = (cuerpo: unknown, token = cliente) => { e.reloj.t += 1000; return e.ok<Api.Dinero>('PUT', `/sistemas/${casa}/dinero`, { token, cuerpo }) }
  it('quien tiene un precio lo conserva, y ve lo que daría con cada distribuidora', async () => {
    const f = (await pedir<Api.Ahorro>('ahorro')).dinero!.factura!
    expect(f).toMatchObject({ tarifa: null, medicionNeta: true, propuesta: 'EDESUR', meses: [], credito: null, cargo: null, prueba: { mes: '2026-12', entero: false, mandaKwh: 140 } })
    expect(f.prueba!.opciones).toHaveLength(23)
    const sur = f.prueba!.opciones.find((o) => o.distribuidora === 'EDESUR' && o.codigo === 'BTS1')!
    expect(sur.con).toBeGreaterThan(sur.sin)
    expect(f.prueba!.precio).toBeGreaterThan(0)
  })
  it('sin saber cuánto mandó a la red, la medición neta no sale como un ahorro de cero', () => {
    const dias = Array.from({ length: 10 }, (_, i) => ({ dia: `2026-12-${String(i + 1).padStart(2, '0')}`, carga: 12, importada: 4, exportada: null as number | null, origenSolar: 6, origenBateria: 2, origenRed: 4, origenGenerador: 0, generador: 0, bateriaAjena: 0, bateriaSinSaber: 0 })) as unknown as DiaGuardado[]
    const s = { tipo: 'hibrido', provincia: 'Distrito Nacional', sector: 'Naco', longitud: -69.93, instalado: '2024-01-01', zonaHoraria: 'America/Santo_Domingo', tarifaKwh: null, tarifaFuente: null, facturaLuz: null } as unknown as Sistema
    const v = { modo: null, precio: null, neta: true, meses: [], comoHoy: [], cargo: null, de: () => ({ ahorro: null, pagado: null }) }
    const p = (h: DiaGuardado[]) => facturaLuzDe(e.ctx, s, v, h).prueba!, sur = (x: ReturnType<typeof p>) => x.opciones.find((o) => o.distribuidora === 'EDESUR' && o.codigo === 'BTS1')!
    expect(p(dias).mandaKwh).toBeNull(); expect(sur(p(dias)).con).toBeNull(); expect(sur(p(dias)).sin).toBeGreaterThan(0)
    // Leído de un par de días tampoco alcanza; leído de verdad y en cero, sí.
    expect(sur(p(dias.map((d, i) => ({ ...d, exportada: i < 2 ? 1 : null })))).con).toBeNull()
    const cero = p(dias.map((d) => ({ ...d, exportada: 0 }))); expect([cero.mandaKwh, sur(cero).con]).toEqual([0, sur(cero).sin])
  })
  it('al elegirla, el ahorro es la diferencia entre las dos facturas, y todos los sitios dicen lo mismo', async () => {
    const d = await pon({ factura: { distribuidora: 'EDESUR', codigo: 'BTS1' } }), a = await pedir<Api.Ahorro>('ahorro'), [m] = d.factura!.meses
    expect(d.factura!.tarifa).toEqual({ distribuidora: 'EDESUR', codigo: 'BTS1', potencia: false })
    // Diez días de doce kWh: al paso del mes, 372. Lo mandado pasa de lo comprado, así que solo queda el cargo fijo.
    expect(m).toMatchObject({ mes: '2026-12', leidos: 10, de: 31, netoKwh: 0, cuadro: { resolucion: 'SIE-121-2026-TF', estado: 'vigente' }, con: { energia: [], fijo: 128.59 } })
    expect(m!.sin.total).toBeCloseTo(m!.sin.energia.reduce((x, l) => x + l.rd, 0) + 128.59, 2)
    expect(m!.ahorro).toBeCloseTo(m!.sin.total - m!.con.total, 2)
    expect(a.actual.ahorro!.valor).toBeCloseTo((m!.ahorro * 10) / 31, -1)
    // El día del corte largo no se dice solo, porque de una parte no se sabe de dónde salió; en la suma sí está lo que se sabe.
    const dias = a.puntos.flatMap((p) => p.ahorro!.valor ?? [])
    expect(dias).toHaveLength(9)
    expect(a.actual.ahorro!.valor! / dias.reduce((x, y) => x + y, 0)).toBeCloseTo(10 / 9, 1)
    expect(a.dinero!.ahorroAcumulado.valor).toBeCloseTo(a.actual.ahorro!.valor!, 1)
    expect(a.dinero!.porMes).toHaveLength(1)
    // Lo que lee una app anterior: un precio medio y quién lo puso.
    expect(a.dinero!.tarifaKwh).toMatchObject({ tipo: 'estimado' })
    expect(a.dinero!.fuenteTarifa).toMatchObject({ quien: 'cliente', nota: 'Tramos de EDESUR, BTS1' })
    const uno = await pedir<Api.Ahorro>('ahorro?periodo=dia&fecha=2026-12-25')
    expect(uno.actual.ahorro!.valor).toBeCloseTo(a.puntos.find((p) => p.fecha === '2026-12-25')!.ahorro!.valor!, 1)
  })
  it('ayer hasta esta hora lleva lo fijo de esas horas, no el del día entero', async () => {
    // Una casa cerrada: no gasta nada, así que todo lo que paga es el cargo fijo.
    const ahora = e.reloj.t, nada = { 'pv.potencia': 0, 'carga.potencia': 0, 'red.potencia': 0, 'red.tension': 121, 'red.frecuencia': 60 }
    await vaciar(e, inyeccion)
    await importarHistoria(e.ctx, inyeccion, ['2026-12-23', '2026-12-24', '2026-12-25'].flatMap((d) => Array.from({ length: 288 }, (_, i) => ({ ts: new Date(local(d, '00:00').getTime() + i * 300_000).toISOString(), valores: nada }))))
    e.reloj.t = local('2026-12-25', '12:00').getTime()
    try {
      const token = await e.entrar('administrador'), dia = (q: string) => e.ok<Api.Ahorro>('GET', `/sistemas/${inyeccion}/ahorro?periodo=dia${q}`, { token })
      await e.ok('PUT', `/sistemas/${inyeccion}/dinero`, { token, cuerpo: { factura: { distribuidora: 'EDESUR', codigo: 'BTS1' }, medicionNeta: true } })
      const { anterior } = await dia(''), { actual: entero } = await dia('&fecha=2026-12-24')
      expect(anterior.hastaHora).toBe(local('2026-12-24', '12:00').toISOString())
      expect(entero.costoCalle!.valor).toBeCloseTo(42.1 / 31, 1)
      expect(anterior.costoCalle!.valor).toBeCloseTo(entero.costoCalle!.valor! / 2, 2)
    } finally { e.reloj.t = ahora }
  })
  it('sin medición neta baja; sin saberlo se pregunta, y se guarda en la instalación', async () => {
    const con = (await pedir<Api.Ahorro>('ahorro')).dinero!.ahorroAcumulado.valor!, no = await pon({ medicionNeta: false })
    expect(no.factura).toMatchObject({ medicionNeta: false, credito: null, cargo: null })
    expect(no.ahorroAcumulado.valor!).toBeLessThan(con)
    expect(no.factura!.meses[0]).toMatchObject({ mandaKwh: 0, con: { usoDeRed: null } })
    expect((await e.ok<Api.InstalacionSistema>('GET', `/sistemas/${casa}/instalacion`, { token: admin })).servicio!.medicionNeta).toBe(false)
    expect((await pon({ medicionNeta: null })).factura!.medicionNeta).toBeNull()
    expect((await pon({ medicionNeta: true })).ahorroAcumulado.valor).toBeCloseTo(con, 1)
  })
  it('en CEPM, el cuadro caducado se usa y se dice, y el cargo fijo falta', async () => {
    const d = await pon({ factura: { distribuidora: 'CEPM', codigo: 'RBT-1' } })
    expect(d.factura!.meses[0]).toMatchObject({ cuadro: { estado: 'caducado', resolucion: 'SIE-147-2026-TF' }, sin: { fijo: null } })
  })
  it('una que no se conoce o en dólares no entra, ni las dos cosas a la vez', async () => {
    for (const cuerpo of [{ factura: { distribuidora: 'EDESUR', codigo: 'XX' } }, { factura: { distribuidora: 'CEPM', codigo: 'RMT-1' } }]) expect((await e.pedir('PUT', `/sistemas/${casa}/dinero`, { token: cliente, cuerpo })).estado).toBe(422)
    expect((await e.pedir('PUT', `/sistemas/${casa}/dinero`, { token: cliente, cuerpo: { factura: { distribuidora: 'EDESUR', codigo: 'BTS1' }, tarifaKwh: 10 } })).estado).toBe(400)
    expect((await e.pedir('PUT', `/sistemas/${casa}/dinero`, { token: tecnico, cuerpo: { medicionNeta: true } })).estado).toBe(403)
  })
  it('al técnico no le llega nada de esto', async () => {
    const a = await pedir<Api.Ahorro>('ahorro', tecnico)
    expect([a.dinero, a.actual.ahorro, a.actual.costoCalle, ...a.puntos.map((p) => p.ahorro)].every((x) => x === null)).toBe(true)
    expect(JSON.stringify(await e.ok('GET', `/sistemas/${casa}`, { token: tecnico }))).not.toMatch(/RBT-1|facturaLuz/)
  })
  it('volver al precio lo deja como estaba, también desde una app anterior', async () => {
    expect(await pon({ factura: null })).toMatchObject({ tarifaKwh: { valor: 11.5, tipo: 'medido' }, factura: { tarifa: null } })
    await pon({ factura: { distribuidora: 'EDESUR', codigo: 'BTS1' } })
    expect(await pon({ tarifaKwh: 11.5 })).toMatchObject({ tarifaKwh: { valor: 11.5, tipo: 'medido' }, factura: { tarifa: null } })
  })
  it('la oficina sabe qué cuadros se acaban, y nadie más', async () => {
    expect((await e.ok<Api.Flota>('GET', '/flota', { token: admin })).vencimientos.tarifas).toEqual(expect.arrayContaining([{ distribuidora: 'EDESUR', hasta: '2026-12-31' }]))
    for (const token of [cliente, tecnico]) expect((await e.ok<Api.Flota>('GET', '/flota', { token })).vencimientos.tarifas).toBeUndefined()
  })
})

describe('la calle', () => {
  it('lista los cortes y no cuenta como «sin apagones» los días sin datos', async () => {
    const c = await pedir<Api.Calle>('calle')
    expect(c.apagones.valor).toBe(2)
    expect(c.horasSinLuz.valor).toBeCloseTo(125 / 60, 1)
    expect(c.masLargoMin.valor).toBe(95)
    expect(c.cortes.map((x) => x.minutos)).toEqual([30, 95])
    expect([c.tensionMinV.valor, c.tensionMaxV.valor, c.frecuenciaMaxHz.valor]).toEqual([121, 121, 60])
    expect(c.puntos.find((p) => p.fecha === '2026-12-20')).toMatchObject({ cortes: 1, minutosSinLuz: 95 })
    expect(c.puntos.find((p) => p.fecha === '2026-12-21')).toMatchObject({ cortes: 0, minutosSinLuz: 0 })
    expect(c.puntos.find((p) => p.fecha === '2026-12-02')).toMatchObject({ cortes: null, minutosSinLuz: null })
  })

  it('dice qué ratos se leyeron: un día callado seis horas no parece entero con luz', async () => {
    const de = async (dia: string, ruta = 'calle') => (await pedir<Api.Calle>(ruta)).puntos.find((p) => p.fecha === dia)!
    const entero = { horasLeidas: 24, leido: [{ desde: local('2026-12-23', '00:00').toISOString(), hasta: local('2026-12-24', '00:00').toISOString() }] }
    expect(await de('2026-12-23')).toMatchObject(entero)
    // Seguidos, dos días leídos enteros no se funden en uno.
    expect((await de('2026-12-24')).leido).toHaveLength(1)
    const antes = (await pedir<Api.Calle>('calle')).leidas!
    const callado = and(eq(t.cubos.sistemaId, casa), gte(t.cubos.ts, local('2026-12-23', '09:00')), lt(t.cubos.ts, local('2026-12-23', '15:00')))
    const quitados = await e.ctx.bd.delete(t.cubos).where(callado).returning()
    const roto = {
      cortes: 0, minutosSinLuz: 0, horasLeidas: 18,
      leido: [{ desde: local('2026-12-23', '00:00').toISOString(), hasta: local('2026-12-23', '09:00').toISOString() }, { desde: local('2026-12-23', '15:00').toISOString(), hasta: local('2026-12-24', '00:00').toISOString() }],
    }
    expect(await de('2026-12-23')).toEqual({ fecha: '2026-12-23', ...roto })
    expect(await de('2026-12-23', 'calle?periodo=dia&fecha=2026-12-23')).toEqual({ fecha: '2026-12-23', ...roto })
    expect((await pedir<Api.Calle>('calle')).leidas).toEqual({ ...antes, horas: antes.horas - 6 })
    await e.ctx.bd.insert(t.cubos).values(quitados)

    // Sin una lectura, la lista va vacía; hasta ahora, y no hasta la medianoche que viene.
    expect(await de('2026-12-02')).toMatchObject({ cortes: null, horasLeidas: 0, leido: [] })
    const transcurridas = (e.reloj.t - local('2026-12-01', '00:00').getTime()) / 3_600_000
    expect(antes).toEqual({ horas: expect.any(Number), de: expect.closeTo(transcurridas, 1), diasSinTramos: 0 })
    expect(antes.horas).toBeCloseTo((await pedir<Api.Calle>('calle')).puntos.reduce((a, p) => a + p.horasLeidas!, 0), 6)
  })

  it('de un día con totales y sin tramos no se dice a qué horas se leyó, y en el año van solo las horas', async () => {
    const suyo = and(eq(t.cubos.sistemaId, casa), gte(t.cubos.ts, local('2026-12-18', '00:00')), lt(t.cubos.ts, local('2026-12-19', '00:00')))
    const antes = (await pedir<Api.Calle>('calle')).leidas!
    const anio = await pedir<Api.Calle>('calle?periodo=anio')
    expect(anio.leidas).toEqual({ ...antes, de: anio.leidas!.de })
    expect(anio.puntos[11]).toMatchObject({ horasLeidas: antes.horas })
    expect(anio.puntos.some((p) => 'leido' in p)).toBe(false)
    const quitados = await e.ctx.bd.delete(t.cubos).where(suyo).returning()
    const c = await pedir<Api.Calle>('calle'), p = c.puntos.find((x) => x.fecha === '2026-12-18')!
    expect(p).toEqual({ fecha: '2026-12-18', minutosSinLuz: 0, cortes: 0 })
    expect(c.leidas).toEqual({ ...antes, horas: antes.horas - 24, diasSinTramos: 1 })
    expect((await pedir<Api.Calle>('calle?periodo=anio')).puntos[11]).not.toHaveProperty('horasLeidas')
    await e.ctx.bd.insert(t.cubos).values(quitados)
  })

  it('a un aislado no se le habla de la calle', async () => {
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'aislado' }).where(eq(t.sistemas.id, casa))
    const c = await pedir<Api.Calle>('calle')
    expect([c.motivo, c.apagones, c.cortes]).toEqual(['sin_calle', { valor: null, motivo: 'sin_calle' }, []])
    await e.ctx.bd.update(t.sistemas).set({ tipo: 'hibrido' }).where(eq(t.sistemas.id, casa))
  })
})

describe('batería', () => {
  it('la reserva es de cada batería: la que se anota manda, y sin anotar se dice que es supuesta', async () => {
    const editar = (reservaPct: number | null) => e.ok<{ sistema: Api.Sistema }>('PUT', `/sistemas/${casa}`, { token: tecnico, cuerpo: { reservaPct } })
    // Lo que diga el inversor de cuándo se apaga no es la reserva.
    await fijarUltimo(e.ctx, casa, new Date(e.reloj.t), { 'bateria.soc': 60, 'bateria.soh': 100, 'bateria.potencia': 1000, 'carga.potencia': 1000, 'pv.potencia': 0, 'red.potencia': 0, 'red.tension': 0, 'config.bateria.socApagado': 45 })
    expect((await editar(30)).sistema.reservaPct).toBe(30)
    const con = (await pedir<Api.Bateria>('bateria')).ahora
    expect(con.reserva).toEqual({ pct: 30, supuesta: false })
    expect((await editar(null)).sistema.reservaPct).toBeNull()
    const sin = (await pedir<Api.Bateria>('bateria')).ahora
    expect(sin.reserva).toEqual({ pct: 10, supuesta: true })
    expect(sin.autonomiaMin).toMatchObject({ tipo: 'estimado' })
    expect(con.autonomiaMin.valor! / sin.autonomiaMin.valor!).toBeCloseTo(30 / 50, 2)
    expect((await e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token: tecnico })).sistema.situacion.reservaSupuesta).toBe(true)
  })

  it('dice autonomía, hora estimada y celdas con lo que hay ahora', async () => {
    await fijarUltimo(e.ctx, casa, new Date(e.reloj.t), {
      'bateria.soc': 60, 'bateria.soh': 100, 'bateria.potencia': 1000, 'carga.potencia': 1000, 'pv.potencia': 0, 'red.potencia': 0, 'red.tension': 121,
      'bateria.celda.max': 3.34, 'bateria.celda.min': 3.31, 'bateria.ciclos': 120,
    })
    const b = await pedir<Api.Bateria>('bateria')
    expect(b.capacidadKwh.valor).toBeCloseTo(16.08, 1)
    expect(b.ahora.socPct).toEqual({ valor: 60, tipo: 'medido' })
    expect(b.ahora.diferenciaCeldasMv).toEqual({ valor: 30, tipo: 'calculado' })
    expect(b.ahora.temperaturaC).toEqual({ valor: null, motivo: 'sin_medida' })
    expect(b.ahora.autonomiaMin).toMatchObject({ tipo: 'estimado' })
    expect(b.ahora.estimacion).toMatchObject({ tipo: 'vacia' })
    const horas = (Date.parse((b.ahora.estimacion as { ts: string }).ts) - e.reloj.t) / 3_600_000
    expect(horas).toBeGreaterThan(3)
    expect(horas).toBeLessThan(9)
  })

  it('una lectura vieja no se enseña como de ahora', async () => {
    e.reloj.t += 20 * 60_000
    const b = await pedir<Api.Bateria>('bateria')
    expect(b.ahora.socPct).toEqual({ valor: null, motivo: 'sin_datos' })
    expect(b.ahora.estimacion).toEqual({ tipo: null, motivo: 'sin_datos' })
    e.reloj.t -= 20 * 60_000
  })

  it('eficiencia y ciclos salen del periodo', async () => {
    const b = await pedir<Api.Bateria>('bateria?periodo=mes')
    expect(b.resumen.usadoKwh.valor).toBeCloseTo(125 / 120, 1)
    expect(b.resumen.ciclos.valor).toBeCloseTo(125 / 120 / 16.08, 2)
    expect(b.resumen.eficiencia).toEqual({ valor: null, motivo: 'sin_historia' })
    expect(b.puntos).toHaveLength(31)
  })

  it('sin batería, todo dice sin_bateria', async () => {
    const b = await e.ok<Api.Bateria>('GET', `/sistemas/${inyeccion}/bateria`, { token: admin })
    expect(b.motivo).toBe('sin_bateria')
    expect(b.puntos).toEqual([])
    for (const d of [b.capacidadKwh, b.ahora.socPct, b.ahora.autonomiaMin, b.resumen.usadoKwh, b.resumen.eficiencia]) expect(d).toEqual({ valor: null, motivo: 'sin_bateria' })
  })
})

describe('series y mapa de calor', () => {
  it('el servidor elige el intervalo y nunca pasa de 800 puntos', async () => {
    const casos = [['', 5], ['&desde=2026-12-16&hasta=2026-12-25', 30], ['&desde=2026-09-20&hasta=2026-12-26', 180], ['&desde=2025-12-01&hasta=2026-12-26', 1440]] as const
    for (const [rango, intervalo] of casos) {
      const s = await pedir<Api.Series>(`series?claves=pv.potencia,energia.hoy.pv${rango}`)
      expect(s.intervaloMin, rango).toBe(intervalo)
      expect(s.ts.length).toBeLessThanOrEqual(800)
      for (const x of s.series) expect(x.valores).toHaveLength(s.ts.length)
    }
    const s = await pedir<Api.Series>('series?claves=pv.potencia,red.tension&desde=2026-12-18&hasta=2026-12-18')
    expect(s.ts).toHaveLength(288)
    expect(s.series[0]).toMatchObject({ clave: 'pv.potencia', unidad: 'W', motivo: null, max: 4000, min: 0 })
    expect(s.series[0]!.valores[144]).toBe(4000)
    expect(s.series[1]!.media).toBe(121)
    const dias = await pedir<Api.Series>('series?claves=energia.hoy.pv,red.tension&desde=2025-12-01&hasta=2026-12-25')
    expect(dias.series[0]!.valores.slice(-10)).toEqual(Array(10).fill(16))
    expect(dias.series[0]!.valores[0]).toBeNull()
  })

  it('cada cuenta ve sus parámetros y lo que no hay se dice', async () => {
    const de = (token: string) => pedir<Api.Series>('series?claves=inversor.bus.tension,pv.3.tension,algo.raro', token)
    expect((await de(cliente)).series.map((s) => s.motivo)).toEqual(['sin_permiso', 'sin_medida', 'sin_medida'])
    expect((await de(admin)).series[0]!.motivo).toBe('sin_medida')
    expect((await de(cliente)).disponibles.map((d) => d.clave)).toContain('bateria.celda.max')
  })

  it('rechaza rangos imposibles y peticiones desmedidas', async () => {
    for (const q of ['claves=a,b,c,d,e,f,g,h,i', 'desde=2026-12-20&hasta=2026-12-10', 'desde=2024-01-01&hasta=2026-12-26', 'desde=ayer']) {
      expect(await estado(`series?${q}`), q).toBe(400)
    }
    expect(await estado('calor?desde=2026-01-01&hasta=2026-12-26')).toBe(400)
    expect(await estado('calor?dato=otra')).toBe(400)
  })

  it('el mapa de calor deja huecos donde no hubo datos', async () => {
    const c = await pedir<Api.Calor>('calor?desde=2026-12-14&hasta=2026-12-18')
    expect(c.dias.map((d) => d.horas.length)).toEqual(Array(5).fill(24))
    expect(c.dias[0]!.horas.every((h) => h === null)).toBe(true)
    expect(c.dias[2]!.horas.slice(9, 15)).toEqual([0, 4, 4, 4, 4, 0])
    expect(c.maximo).toBe(4)
    const importada = await pedir<Api.Calor>('calor?dato=importada&desde=2026-12-16&hasta=2026-12-16')
    expect(importada.dias[0]!.horas[0]).toBe(0.5)
    expect(importada.dias[0]!.horas[11]).toBe(0)
  })
})

describe('pronóstico', () => {
  const pedirlo = (token = cliente) => pedir<Api.Pronostico>('pronostico', token)

  it('se ajusta a lo que este sistema da y, sin días pasados con que medirse, no pone margen', async () => {
    const p = await pedirlo()
    expect(p).toMatchObject({ fuente: 'emulador', motivo: null, base: { kwp: 11.8, diasDeError: 0 } })
    expect(p.base.diasDeHistoria).toBeGreaterThanOrEqual(5)
    // Esta casa da mucho menos que el modelo: 16 kWh con 11,8 kWp.
    expect(p.base.rendimiento.valor).toBeLessThan(0.6)
    expect(p.margen).toEqual({ valor: null, motivo: 'sin_historia' })
    expect(p.dias).toHaveLength(7)
    expect(p.dias[1]!.kwh).toMatchObject({ tipo: 'estimado' })
    expect(p.dias[1]!.bajo).toBeNull()
    expect(p.horas).toHaveLength(48)
    expect(p.hoy.esperadoHastaAhoraKwh.valor).toBeGreaterThan(0)
    expect(p.hoy.esperadoHastaAhoraKwh.valor).toBeLessThan(p.hoy.esperadoKwh.valor!)
    expect(p.hoy.producidoKwh.valor === null || p.hoy.producidoKwh.tipo === 'medido').toBe(true)
  })

  it('anota lo de mañana y saca el margen de lo que falló', async () => {
    const anotados = await e.ctx.bd.select().from(t.pronosticos).where(eq(t.pronosticos.sistemaId, casa))
    // Mañana sí; hoy, a mediodía, ya no vale como pronóstico.
    expect(anotados.map((x) => x.dia)).toEqual(['2026-12-27'])
    for (const dia of DIAS.slice(0, 8)) await e.ctx.bd.insert(t.pronosticos).values({ sistemaId: casa, dia, kwh: 20, creado: local(dia, '00:00') })
    const p = await pedirlo()
    expect(p.base.diasDeError).toBe(8)
    expect(p.margen.valor).toBeCloseTo(0.2, 2)
    const d = p.dias[1]!
    expect(d.bajo).toBeCloseTo(d.kwh.valor! * 0.8, 1)
    expect(d.alto).toBeCloseTo(d.kwh.valor!, 1)
  })

  it('sin paneles en la ficha no hay pronóstico', async () => {
    const nuevo = {
      cliente: { nombre: 'Cliente Ficticio', correo: 'sinpaneles@demo.electsun.test', telefono: null }, nombre: 'Sin paneles', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92,
      equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
    }
    const { sistema } = await e.ok('POST', '/sistemas', { token: admin, cuerpo: nuevo })
    const p = await e.ok<Api.Pronostico>('GET', `/sistemas/${sistema.id}/pronostico`, { token: admin })
    expect([p.motivo, p.hoy.esperadoKwh]).toEqual(['sin_potencia', { valor: null, motivo: 'sin_potencia' }])
    const r = await e.ok<Api.Rendimiento>('GET', `/sistemas/${sistema.id}/rendimiento`, { token: admin })
    expect(r.kwhPorKwp).toEqual({ valor: null, motivo: 'sin_potencia' })
  })
})

/** La del juego de imágenes para ese equipo del catálogo; si no está el juego, la genérica de su tipo. */
function imagenEsperada(catalogoId: string | null, generica: string): string {
  const juego = new URL('../../../packages/escenas/salida/equipos/equipos.json', import.meta.url)
  return (existsSync(juego) && JSON.parse(readFileSync(juego, 'utf8')).porCatalogo?.[catalogoId!]?.pieza) || generica
}

describe('ficha de un equipo', () => {
  const equipos = async () => (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })).equipos
  const ficha = (id: string, token = admin) => e.ok<Api.EquipoDetalle>('GET', `/equipos/${id}`, { token })

  it('pone cada lectura junto a su límite', async () => {
    await fijarUltimo(e.ctx, casa, new Date(e.reloj.t), { 'pv.potencia': 4500, 'pv.1.tension': 330, 'pv.1.potencia': 1800, 'inversor.temperatura': 46, 'inversor.bus.tension': 390, 'bateria.soc': 60, 'bateria.corriente': -20 })
    const lista = await equipos()
    const inversor = await ficha(lista.find((x) => x.tipo === 'inversor')!.id)
    const de = (clave: string) => inversor.lecturas.find((l) => l.clave === clave)!
    expect(inversor).toMatchObject({ sistemaId: casa, antigua: false, ts: new Date(e.reloj.t).toISOString() })
    expect(inversor.imagen).toBe(imagenEsperada(inversor.equipo.catalogoId, 'inversor-hibrido'))
    expect(de('pv.potencia')).toMatchObject({ valor: { valor: 4500, tipo: 'medido' }, limite: { max: 18000, de: 'ficha' }, uso: 0.25 })
    expect(de('inversor.temperatura').limite).toEqual({ min: null, max: 75, de: 'seguridad' })
    expect(de('pv.1.tension').grupo).toContain('String')
    expect(de('red.tension').valor).toEqual({ valor: null, motivo: 'sin_medida' })
    expect(inversor.lecturas.map((l) => l.clave)).toContain('inversor.bus.tension')
    expect(inversor.historial.at(-1)!.tipo).toBe('instalacion')

    const suyo = await ficha(inversor.equipo.id, cliente)
    expect(suyo.lecturas.map((l) => l.clave)).not.toContain('inversor.bus.tension')

    const bateria = await ficha(lista.find((x) => x.tipo === 'bateria')!.id)
    expect(bateria.imagen).toBe(imagenEsperada(bateria.equipo.catalogoId, 'bateria-pared'))
    expect(bateria.lecturas.find((l) => l.clave === 'bateria.soc')).toMatchObject({ limite: { min: 0, max: 100 }, uso: 0.6 })
    const panel = await ficha(lista.find((x) => x.tipo === 'panel')!.id)
    expect(panel.imagen).toMatch(/^panel-/)
    expect(panel.lecturas.length).toBeGreaterThan(0)
    expect((await ficha(lista.find((x) => x.tipo === 'monitoreo')!.id)).imagen).toBe('electsun-link')
  })
})
