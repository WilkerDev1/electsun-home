/** La factura de la luz contra cuentas hechas a mano. Las dos primeras son de recibos de verdad, sin nada de nadie. */
import { describe, expect, it } from 'vitest'
import { cargoPorVenir, energiaDe, facturaDe, facturar, tardaEn, type DiaFactura, type Reglas } from '../src/dominio/factura.ts'
import { cargoDesde, cuadroDe, elegibles, porRenovar, proponer, Tarifas, TARIFAS, vigente } from '../src/dominio/tarifas.ts'
import { rangoDias } from '../src/dominio/tiempo.ts'

const T = TARIFAS, de = (d: 'EDESUR' | 'EDENORTE' | 'EDEESTE' | 'CEPM', c = 'BTS1', dia = '2026-11-01') => cuadroDe(T, d, c, dia)!.fila, SUR = de('EDESUR')
const reglas = (x: Partial<Reglas> & { distribuidora?: 'EDESUR'; codigo?: string } = {}): Reglas => ({ neta: true, cargo: () => 0, cuadro: (dia) => cuadroDe(T, x.distribuidora ?? 'EDESUR', x.codigo ?? 'BTS1', dia)!, ...x })
/** Un mes entero, repartido por igual en sus días. */
const mes = (m: string, gasto: number, compra: number, manda: number, hasta = 31): DiaFactura[] => {
  const dias = rangoDias(`${m}-01`, `${m}-31`).filter((d) => d.startsWith(m)), n = dias.length
  return dias.slice(0, hasta).map((dia) => ({ dia, gasto: gasto / n, compra: compra / n, manda: manda / n, parte: 1 }))
}

describe('una factura', () => {
  it('373 kWh en Edesur', () => expect(facturaDe(SUR, { compra: 373 })).toMatchObject({ total: 3138.56, fijo: 128.59, energia: [{ kwh: 200, precio: 6.05 }, { kwh: 100, precio: 8.59 }, { kwh: 73, precio: 12.89 }] }))
  it('1,150 kWh en Edenorte van todos a 14.04', () => expect(facturaDe(de('EDENORTE'), { compra: 1150 })).toMatchObject({ total: 16272.81, energia: [{ kwh: 1150, precio: 14.04 }] }))
  it('1,089 comprados y 692 mandados en Edesur: los tramos van sobre el neto y el cargo sobre todo lo mandado', () => expect(facturaDe(SUR, { compra: 1089, manda: 692, usoDeRed: 3.78 })).toMatchObject({ neto: 397, usoDeRed: 2615.76, total: 6063.68 }))
  it('de 700 a 701 cambia toda la factura', () => { expect(facturaDe(SUR, { compra: 700 }).total).toBe(7353.59); expect(facturaDe(SUR, { compra: 701 }).total).toBe(9304.68); expect(facturaDe(SUR, { compra: 700.4 }).energia).toHaveLength(3) })
  it('de 100 a 101 cambia el cargo fijo', () => { expect(facturaDe(SUR, { compra: 100 })).toMatchObject({ fijo: 42.1, total: 647.1 }); expect(facturaDe(SUR, { compra: 101 })).toMatchObject({ fijo: 128.59, total: 739.64 }) })
  it('sin gastar nada se paga el cargo fijo', () => expect(facturaDe(SUR, { compra: 0 })).toMatchObject({ energia: [], total: 42.1, neto: 0, sobra: 0 }))
  it('en las de potencia, un solo precio; en CEPM el cargo fijo no se sabe y no suma', () => { expect(energiaDe(de('EDESUR', 'BTD'), 1000)).toEqual([{ kwh: 1000, precio: 9.02, rd: 9020 }]); expect(facturaDe(de('CEPM', 'RBT-1'), { compra: 100 })).toMatchObject({ fijo: null, total: 2290 }) })
})

describe('el ahorro es la diferencia entre las dos', () => {
  const [m] = facturar(mes('2026-11', 800, 450, 250), reglas({ cargo: () => 3.78 }))
  it('el caso de referencia', () => {
    expect([m!.sin.total, m!.con.total]).toEqual([10600.59, 2283.59]); expect(m!.ahorro).toBeCloseTo(8317, 1); expect(m!.pagado).toBeCloseTo(2283.59, 1)
    // Entre usar un kWh en casa y mandarlo a la red solo está el cargo.
    expect(m!.casa! - m!.red!).toBeCloseTo(3.78, 6); expect(m!.casa! * 350 + m!.red! * 250).toBeCloseTo(8317, 6)
  })
  it('sin medición neta, lo que se manda ni descuenta ni cuesta', () => { const [x] = facturar(mes('2026-11', 800, 450, 250), reglas({ neta: false, cargo: () => 3.78 })); expect(x!.ahorro).toBeCloseTo(10600.59 - 4131.09, 1); expect(x).toMatchObject({ manda: 0, creditoDespues: 0 }) })
  it('octubre y noviembre en Edesur, cada uno con sus reglas', () => {
    const r = reglas({ cargo: (d) => (d >= cargoDesde(T, 'EDESUR', '2020-05-01')! ? 3.78 : 0) }), [oct, nov] = facturar([...mes('2026-10', 800, 450, 250), ...mes('2026-11', 800, 450, 250)], r)
    expect(oct!.con.total).toBe(1338.59); expect(nov!.con.total).toBe(2283.59); expect(oct!.ahorro - nov!.ahorro).toBeCloseTo(945, 1)
  })
  it('el crédito de un mes lo gasta el siguiente', () => {
    const [a, b, c] = facturar([...mes('2026-08', 500, 200, 350), ...mes('2026-09', 500, 300, 50), ...mes('2026-10', 500, 300, 50)], reglas())
    expect(a).toMatchObject({ creditoAntes: 0, creditoDespues: 150, con: { neto: 0, total: 128.59 } }); expect(b).toMatchObject({ creditoAntes: 150, creditoDespues: 0, con: { neto: 100, total: 733.59 } }); expect(c!.con.neto).toBe(250)
    for (const x of [a, b, c]) expect(x!.ahorro).toBeCloseTo(x!.sin.total - x!.con.total, 1)
  })
  it('a principios de mes, el crédito de hoy sale de lo leído y no del paso del mes anterior', () => {
    const [, dic] = facturar([...mes('2026-11', 0, 0, 0), ...mes('2026-12', 0, 0, 930, 2)], reglas()); expect(dic).toMatchObject({ leidos: 2, creditoAntes: 0 }); expect(dic!.saldo).toBeCloseTo(60)
    expect(facturar(mes('2026-12', 500, 310, 620, 10), reglas())[0]!.saldo).toBeCloseTo(100); expect(facturar(mes('2026-12', 500, 310, 620, 10), reglas({ neta: false }))[0]!.saldo).toBe(0)
  })
  it('en enero se empieza sin crédito', () => { const [dic, ene] = facturar([...mes('2026-12', 500, 100, 400), ...mes('2027-01', 500, 300, 0)], reglas()); expect(dic!.creditoDespues).toBe(300); expect(ene).toMatchObject({ creditoAntes: 0, con: { neto: 300 }, estado: 'caducado' }) })
  it('con medio mes leído, el rango es el del mes entero y se cuenta solo lo leído', () => {
    const [x] = facturar(mes('2026-11', 800, 450, 250, 15), reglas({ cargo: () => 3.78 })); expect(x).toMatchObject({ leidos: 15, de: 30, gasto: 800, sin: { total: 10600.59 } }); expect(x!.ahorro).toBeCloseTo(8317 / 2, 0)
  })
  it('el primer día del mes no cambia de rango por ser el primero', () => { const [, x] = facturar([...mes('2026-10', 800, 450, 250), ...mes('2026-11', 800, 450, 250, 1)], reglas()); expect(x!.gasto).toBeGreaterThan(701); expect(x!.ahorro).toBeCloseTo(x!.delDia({ gasto: 800 / 30, compra: 15, manda: 250 / 30, parte: 1 }).ahorro, 6) })
  it('lo de antes de encenderse no deja crédito, y un mes sin leer lo borra', () => {
    const dias = mes('2026-09', 300, 100, 400).slice(20), [sep, nov] = facturar([...dias, ...mes('2026-11', 300, 200, 0)], reglas()); expect(sep!.creditoDespues).toBe(100); expect(nov!.creditoAntes).toBe(0)
  })
  it('los días de un mes entero suman lo mismo que su cuenta, aunque la factura redondee los kWh', () => { const [x] = facturar(mes('2026-11', 830.31, 287.62, 610.77), reglas({ cargo: () => 3.78 })); expect(x!.gasto).toBe(830); expect(x!.ahorro).toBeCloseTo(x!.sin.total - x!.con.total, 6); expect(x!.pagado).toBeCloseTo(x!.con.total, 6) })
  it('sin gastar nada no hay ahorro inventado', () => { const [x] = facturar(mes('2026-11', 0, 0, 0), reglas()); expect([x!.ahorro, x!.casa, x!.red]).toEqual([0, null, null]); expect(x!.con.total).toBe(42.1); expect(x!.pagado).toBeCloseTo(42.1, 6) })
  it('mandar mucho y gastar nada puede costar', () => { const [x] = facturar(mes('2026-11', 0, 0, 300), reglas({ cargo: () => 3.78 })); expect(x!.ahorro).toBeCloseTo(-1134, 1); expect(x!.pagado).toBeCloseTo(x!.con.total, 1) })
})

describe('los cuadros', () => {
  it('cada fecha usa el suyo, y se dice si no lo hay', () => {
    expect(cuadroDe(T, 'EDESUR', 'BTS1', '2026-08-10')).toMatchObject({ estado: 'vigente', fila: { resolucion: 'SIE-079-2026-TF' } }); expect(cuadroDe(T, 'EDESUR', 'BTS1', '2026-12-31')).toMatchObject({ estado: 'vigente', fila: { resolucion: 'SIE-121-2026-TF' } })
    expect(cuadroDe(T, 'EDESUR', 'BTS1', '2027-01-01')!.estado).toBe('caducado'); expect(cuadroDe(T, 'EDESUR', 'BTS1', '2025-01-01')!.estado).toBe('supuesto'); expect(vigente([], '2026-01-01')).toBeNull()
  })
  it('las EDE cobran el 25 % de su tarifa sin subsidio', () => { for (const [d, p] of [['EDESUR', 15.12], ['EDENORTE', 16.09], ['EDEESTE', 15.53], ['CEPM', 22.9]] as const) expect(T.usoDeRed.find((x) => x.distribuidora === d)!.rd).toBeCloseTo(p / 4, 1) })
  it('la que va en dólares está, pero no se elige', () => { expect(T.cuadros.some((c) => c.moneda === 'USD')).toBe(true); expect(elegibles(T).every((c) => c.moneda === 'DOP')).toBe(true); expect(elegibles(T)).toHaveLength(23) })
  it('dos que se pisan no pasan', () => expect(Tarifas.safeParse({ ...T, cuadros: [...T.cuadros, { ...SUR, desde: '2026-12-31', hasta: '2027-03-31' }] }).success).toBe(false))
  it('avisa de los que se acaban', () => { expect(porRenovar(T, '2026-11-01').map((x) => x.distribuidora)).toEqual(['CEPM']); expect(porRenovar(T, '2026-12-28')).toHaveLength(4) })
  it('el cargo le llega a cada contrato cuando le toca', () => {
    expect(cargoDesde(T, 'EDESUR', '2020-05-01')).toBe('2026-11-01'); expect(cargoDesde(T, 'EDESUR', '2023-04-10')).toBe('2028-04-10'); expect(cargoDesde(T, 'EDENORTE', '2020-05-01')).toBeNull()
    expect(cargoDesde(T, 'EDENORTE', '2024-02-29')).toBe('2029-02-28'); expect(cargoDesde(T, 'EDENORTE', '2026-08-01')).toBe('2026-08-01'); expect(cargoDesde(T, 'EDESUR', null)).toBe('2026-11-01')
  })
  it('propone la de cada sitio, y donde hay dos y no se ve claro, ninguna', () => {
    const p = (provincia: string | null, sector = '', longitud = -70) => proponer({ provincia, sector, longitud })
    expect([p('Santiago'), p('San Cristóbal'), p('La Romana'), p('La Altagracia', 'Bávaro'), p('La Altagracia', 'Higüey'), p('Distrito Nacional', 'Naco', -69.93), p('Santo Domingo', 'Alma Rosa', -69.86), p('Distrito Nacional', '', -69.912), p(null)]).toEqual(['EDENORTE', 'EDESUR', 'EDEESTE', 'CEPM', 'EDEESTE', 'EDESUR', 'EDEESTE', null, null])
  })
})
it('el cargo que llega este mes ya está en la cuenta: no se vuelve a esperar', () => {
  const c = (desde: string | null) => cargoPorVenir({ rd: 3.78, desde }, '2026-12-28')
  expect([c('2026-12-30'), c('2026-12-05'), c('2026-11-01'), c(null), cargoPorVenir(null, '2026-12-28')]).toEqual([null, null, null, null, null])
  // El del 15 de enero se cobra desde el día 1.
  expect(c('2027-01-15')).toEqual({ enDias: 4, rd: 3.78 })
})
it('lo que tarda, con un cambio por el camino', () => { expect(tardaEn(1000, 365.25)).toBe(1000); expect(tardaEn(1000, 365.25, { enDias: 500, anual: 182.625 })).toBe(1500); expect(tardaEn(10, -5)).toBeNull(); expect(tardaEn(1000, 365.25, { enDias: 500, anual: -1 })).toBeNull() })
