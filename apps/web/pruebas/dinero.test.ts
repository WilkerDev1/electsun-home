/** Ahorro con lo que contesta el servidor: sin tarifa con fuente no hay pesos, y lo que no se sabe no sale. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { anota, caminoDe, fechaEn, leePesos, origenDe, verDinero, type VistaDinero } from '../src/datos/dinero.ts'
import { SISTEMAS } from '../src/datos/sistemas.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, FL = lee('cliente-flota') as Api.Flota, AH = lee('cliente-ahorro') as Api.Ahorro
const no = (motivo: string) => ({ valor: null, motivo }) as Api.Dato, si = (valor: number) => ({ valor, tipo: 'estimado' }) as Api.Dato
let mandado: unknown[] = [], mal: Error | null = null, contesta: Api.Dinero = AH.dinero!
const fuente = { pedir: (n: string, p: { entrada?: unknown }) => { if (n !== 'editarDinero') return new Promise(() => {}); mandado.push(p.entrada); return mal ? Promise.reject(mal) : Promise.resolve(contesta) }, escuchar: () => () => {} } as never
/** Catorce meses de casa: los doce de la API y dos de antes. */
const DIN: Api.Dinero = { ...AH.dinero!, tarifaKwh: si(11.5), fuenteTarifa: { quien: 'cliente', nota: null, anotada: '2026-12-20' }, desde: '2025-11-10', ahorroAcumulado: si(115_000), ahorroAnual: si(100_000), costo: si(500_000), retorno: si(0.23), recuperacion: { fecha: '2030-10-26', yaRecuperado: false }, porMes: Array.from({ length: 14 }, (_, i) => { const f = new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 7); return { mes: f, ahorro: 8214, acumulado: 8214 * (i + 1) } }) }
const PUNTOS = Array.from({ length: 12 }, (_, i) => ({ ...AH.puntos[0]!, fecha: `2026-${String(i + 1).padStart(2, '0')}-01`, propioKwh: si(700), compradoKwh: si(200), ahorro: si(8050) }))
const monta = (dinero: Partial<Api.Dinero> = {}, puntos = PUNTOS) => { const d = { ...DIN, ...dinero }; poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...AH, dinero: d }); poner('ahorro', { id: ID, consulta: { periodo: 'anio', corridos: 'true' } }, { ...AH, periodo: 'anio', puntos, dinero: d }); publicar() }
const ve = () => verDinero(SISTEMAS[0]!, {} as never, hora.h), d = () => ve().d as VistaDinero
beforeEach(() => { mandado = []; mal = null; contesta = AH.dinero!; arrancar(fuente, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, { ...FL, ts: FICHA.ts, alertas: [], sistemas: [{ ...FL.sistemas[0]!, id: ID, ultimaLectura: FICHA.lectura!.ts }] }); poner('fichaSistema', { id: ID }, FICHA); publicar() })
afterEach(parar)

describe('lo que se escribe', () => {
  it('lee pesos como los escribe la gente', () => { for (const [t, v] of [['11.50', 11.5], ['11,50', 11.5], ['RD$ 11.5', 11.5], ['1,250,000', 1250000], ['792,000', 792000], ['', null], ['0', null], ['1.2.3', null]] as const) expect(leePesos(t), t).toBe(v) })
})
describe('lo que se enseña', () => {
  it('mientras no llega se dice que viene', () => expect(ve()).toEqual({ d: null, falta: 'cargando' }))
  it('sin tarifa con fuente no hay dinero en ningún sitio, pero sí energía, y la de antes se ofrece', () => {
    monta({ tarifaKwh: no('sin_tarifa'), fuenteTarifa: null, ahorroAcumulado: no('sin_tarifa'), ahorroAnual: no('sin_tarifa'), retorno: no('sin_tarifa'), porMes: [], recuperacion: { fecha: null, motivo: 'sin_tarifa' } })
    const q = d(); expect([q.tarifa, q.mes.ahorro, q.mes.calle, q.total.v, q.anual, q.recupera]).toEqual([null, null, null, null, null, null]); expect(q.meses.every((m) => m.ahorro === null && m.acumulado === null)).toBe(true); expect(q.total.kwh).toBe(8400); expect(q.total.t).toBe('En 12 meses'); expect(q.antigua).toBe(FICHA.sistema.tarifaKwh); expect(caminoDe(q)).toBeNull()
  })
  it('con todo, los kWh de siempre salen de los pesos y el camino no va para atrás', () => {
    monta(); const q = d(), c = caminoDe(q)!; expect(q.total.t).toBe('Desde el 10 nov 2025'); expect(q.total.kwh).toBeCloseTo(10_000); expect(q.meses).toHaveLength(12); expect(q.meses.at(-1)).toMatchObject({ t: 'dic', k: 0, propio: 700, ahorro: 8214 })
    for (let i = 1; i < c.medido.length; i++) { expect(c.medido[i]!.a).toBeGreaterThan(c.medido[i - 1]!.a); expect(c.medido[i]!.v).toBeGreaterThanOrEqual(c.medido[i - 1]!.v) }
    expect(c.fin).toBeGreaterThan(c.hoy); expect(fechaEn(q, c.fin)).toBe('oct 2030'); expect(q.recupera).toMatchObject({ fecha: 'oct 2030', ya: false, parte: 0.23 })
  })
  it('sin costo se pide el costo; con poca historia no se dice cuándo', () => { monta({ costo: no('sin_costo'), retorno: no('sin_costo') }); expect(d().recupera).toEqual({ parte: null, falta: 'costo' }); monta({ ahorroAnual: no('sin_historia'), recuperacion: { fecha: null, motivo: 'sin_historia' } }); expect(d().recupera).toEqual({ parte: 0.23, falta: 'historia' }); expect(caminoDe(d())).toBeNull() })
  it('un mes que no se sabe se queda sin cifra, no en cero', () => { monta({}, PUNTOS.map((p, i) => (i === 5 ? { ...p, propioKwh: no('sin_datos') } : p))); expect(d().meses[5]!.propio).toBeNull() })
  it('los kWh de siempre los dice el servidor, y lo del mes que no salió de los paneles va aparte', () => {
    const una = { desde: '2026-12-01', dias: 10, autosuficiencia: si(0.5), autoconsumo: si(0.5), propioKwh: si(100), sinSaberKwh: si(0) }, propia = { hoy: una, mes: una, anio: una, siempre: { ...una, propioKwh: si(23_456) } }
    monta(); poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...AH, dinero: DIN, propia, actual: { ...AH.actual, propioKwh: si(320), calleEnBateriaKwh: si(40), sinSaberKwh: no('sin_datos') } }); publicar()
    expect(d().total.kwh).toBe(23_456); expect(d().mes).toMatchObject({ propio: 320, enBateria: 40, sinSaber: null }); expect(origenDe(SISTEMAS[0]!)).toEqual({ propio: 320, enBateria: 40, sinSaber: null })
  })
  it('si el servidor no sabe los de siempre, no se sacan de los pesos', () => {
    const una = { desde: '2026-12-01', dias: 10, autosuficiencia: no('sin_origen'), autoconsumo: no('sin_origen'), propioKwh: no('sin_origen'), sinSaberKwh: si(90) }
    monta(); poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...AH, dinero: DIN, propia: { hoy: una, mes: una, anio: una, siempre: una } }); publicar(); expect(d().total.kwh).toBeNull()
  })
  it('en el primer mes van los días, desde el que se encendió', () => { const P = PUNTOS.map((p, i) => (i < 11 ? { ...p, propioKwh: no('sin_datos'), compradoKwh: no('sin_datos') } : p)); monta({ desde: '2026-12-20', porMes: [{ mes: '2026-12', ahorro: 900, acumulado: 900 }] }, P); const q = d(); expect(q.meses).toHaveLength(1); expect(q.porDia!.length).toBeGreaterThan(0); expect(q.porDia!.at(-1)!.largo).toBe('Hoy') })
})
describe('con los tramos de su distribuidora', () => {
  const linea = { kwh: 800, precio: 13.09, rd: 10_472 }, cuenta = (mes: string, leidos = 30): Api.CuentaMes => ({ mes, leidos, de: 30, gastoKwh: 800, compraKwh: 450, mandaKwh: 250, creditoAntesKwh: 0, netoKwh: 200, creditoDespuesKwh: 0, sin: { energia: [linea], fijo: 128.59, total: 10_600.59 }, con: { energia: [{ kwh: 200, precio: 6.05, rd: 1210 }], fijo: 128.59, total: 2283.59, usoDeRed: { precio: 3.78, rd: 945 } }, ahorro: 8317, casaKwh: 15.44, redKwh: 11.66, cuadro: { desde: '2026-10-01', hasta: '2026-12-31', resolucion: 'SIE-121-2026-TF', estado: 'vigente' } })
  const F: Api.FacturaLuz = { tarifa: { distribuidora: 'EDESUR', codigo: 'BTS1', potencia: false }, medicionNeta: true, propuesta: 'EDESUR', prueba: null, meses: [cuenta('2026-10', 12), cuenta('2026-11'), cuenta('2026-12', 26)], credito: { ahoraKwh: 0, alCierreKwh: si(0), pago: si(0) }, cargo: { precio: 3.78, desde: '2026-11-01', yaLoPaga: true } }
  it('los pesos son los del servidor: no se vuelve a multiplicar', () => {
    monta({ factura: F, tarifaKwh: si(13.09) }); const q = d(); expect(q.luz).toMatchObject({ neta: true, tarifa: { distribuidora: 'EDESUR' }, cargo: { ya: true } })
    expect(q.meses.at(-2)).toMatchObject({ ahorro: 8214, pago: 2283.59, cuenta: '2026-11' }); expect(q.meses.at(-3)).toMatchObject({ pago: null, cuenta: '2026-10' }); expect(q.meses[0]!.cuenta).toBeNull(); expect(q.mes.calle).toBe(AH.actual.costoCalle?.valor ?? null)
  })
  it('un mes sin gastar no tiene precio medio, pero la tarifa sigue puesta', () => {
    monta({ factura: F, tarifaKwh: no('sin_datos') }); const q = d(); expect(q.tarifa).toMatchObject({ v: null, quien: 'cliente' }); expect(q.total.v).toBe(115_000); expect(q.meses.at(-2)).toMatchObject({ ahorro: 8214, cuenta: '2026-11' }); expect(q.recupera).toMatchObject({ parte: 0.23 })
    // Un precio escrito que no llega no es una tarifa.
    monta({ tarifaKwh: no('sin_datos') }); expect(d().tarifa).toBeNull()
  })
  it('con poca historia, la fecha va entre dos', () => { monta({ factura: F, recuperacionEntre: { desde: '2029-08-01', hasta: '2030-06-01' } }); expect(d().recupera).toMatchObject({ entre: 'entre 2029 y 2030' }); monta({ factura: F, recuperacionEntre: { desde: '2029-03-01', hasta: '2029-10-01' } }); expect(d().recupera).toMatchObject({ entre: 'entre mar y oct 2029' }) })
  it('elegir distribuidora se manda junto con la medición neta, y se deshace', async () => {
    monta({ factura: { ...F, tarifa: null, medicionNeta: null, meses: [] } }); const r = await anota(SISTEMAS[0]!, { luz: { distribuidora: 'EDESUR', codigo: 'BTS1' }, neta: true }); if ('deshace' in r) await r.deshace!()
    expect(mandado).toEqual([{ factura: { distribuidora: 'EDESUR', codigo: 'BTS1' }, medicionNeta: true }, { factura: null, medicionNeta: null }])
  })
  it('un precio escrito quita los tramos y deshacer los devuelve; si los puso la oficina, no', async () => {
    monta({ factura: F }); const r = await anota(SISTEMAS[0]!, { tarifa: { v: 12, nota: null } }); if ('deshace' in r) await r.deshace!(); expect(mandado).toEqual([{ tarifaKwh: 12 }, { factura: { distribuidora: 'EDESUR', codigo: 'BTS1' } }])
    monta({ factura: F, fuenteTarifa: { quien: 'oficina', nota: null, anotada: '2026-12-01' } }); expect(await anota(SISTEMAS[0]!, { tarifa: { v: 12, nota: null } })).toEqual({ deshace: null }); expect(await anota(SISTEMAS[0]!, { luz: { distribuidora: 'CEPM', codigo: 'RBT-1' } })).toEqual({ deshace: null })
  })
})
describe('anotar', () => {
  const s = () => SISTEMAS[0]!
  it('el costo se guarda y se deja como estaba', async () => { monta(); const r = await anota(s(), { costo: 792_000 }); expect('deshace' in r && r.deshace).toBeTruthy(); if ('deshace' in r) await r.deshace!(); expect(mandado).toEqual([{ costoInstalacion: 792_000 }, { costoInstalacion: 500_000 }]) })
  it('un precio que puso la oficina no se deshace: volvería firmado por el cliente', async () => { monta({ fuenteTarifa: { quien: 'oficina', nota: 'Factura', anotada: '2026-12-01' } }); expect(await anota(s(), { tarifa: { v: 12, nota: null } })).toEqual({ deshace: null }); monta(); const r = await anota(s(), { tarifa: { v: 12, nota: 'De la factura' } }); expect('deshace' in r && r.deshace).toBeTruthy(); expect(mandado.at(-1)).toEqual({ tarifaKwh: 12, notaTarifa: 'De la factura' }) })
  it('si no entra, se dice por qué', async () => { monta(); mal = new Error('No llega'); expect(await anota(s(), { costo: 1 })).toEqual({ mal: 'No llega' }) })
})
