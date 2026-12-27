/** Energía, La calle y Clima con lo que contesta el servidor, y los avisos de hoy en Análisis. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { sucesosDe } from '../src/datos/ficha.ts'
import { itemPor, vivoDe } from '../src/datos/flota.ts'
import { faltaCalle, faltaClima, faltaEnergia, trozosDe, vistaCalle, vistaClima, vistaEnergia, type Periodo } from '../src/datos/secciones.ts'
import { hoyDe, momentoDe as momento, SISTEMAS } from '../src/datos/sistemas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'
import { ahora as calcula, lecturasDe, plantilla, type Equipo, type Pieza, type Valores } from '../src/instalacion/motor.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { pinta, type Aparte } from '../src/instalacion/pintura.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
// Sábado 26 de diciembre, 6:23 pm.
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, TS = FICHA.ts, FL = lee('cliente-flota') as Api.Flota, HOY = '2026-12-26'
const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
const flota = (alertas: object[] = [], mas: object = {}): Api.Flota => ({ ...FL, ts: TS, alertas: alertas.map((alerta) => ({ sistemaId: ID, sistema: 'Villa Naco', alerta })), sistemas: [{ ...FL.sistemas[0]!, id: ID, ultimaLectura: FICHA.lectura!.ts, estado: 'bien', ...mas }] }) as unknown as Api.Flota
const aviso = (q: object) => ({ id: '11111111-1111-4111-8111-111111111111', codigo: 'x', asunto: 'voltaje_calle', gravedad: 'aviso', titulo: 'Tensión de red fuera de rango', detalle: '', accion: 'ninguna', tecnico: null, desde: TS, hasta: null, ...q })
const fecha = (k: number) => new Date(Date.parse(HOY) - k * 864e5).toISOString().slice(0, 10), v = (n: number) => ({ valor: n, tipo: 'medido' }) as const
/** `n` días que acaban hoy; `leidos`, los que tienen algo. */
const historia = (n: number, leidos = n, x: object = {}) => ({ periodo: 'mes', desde: `${fecha(n - 1)}T04:00:00.000Z`, hasta: '2026-12-27T04:00:00.000Z', origen: 'emulado', unidad: 'kWh', cobertura: 1,
  puntos: Array.from({ length: n }, (_, i) => { const hay = n - 1 - i < leidos; return { ts: `${fecha(n - 1 - i)}T04:00:00.000Z`, pv: hay ? 40 : null, carga: hay ? 20 : null, red: hay ? -5 : null, bateria: 0, soc: null, origen: hay ? { solar: 10, bateria: 6, red: 3, sinOrigen: 1 } : null } }),
  totales: { pv: 40 * leidos, carga: 20 * leidos, importada: 3 * leidos, exportada: 18 * leidos, cargaBateria: null, descargaBateria: null, autonomia: null, ahorroEstimado: null }, origenConsumo: { solar: 10 * leidos, bateria: 6 * leidos, red: 3 * leidos }, ...x }) as unknown as Api.Historia
const calor = (leidos: number) => ({ dato: 'carga', unidad: 'kWh', desde: fecha(11), hasta: HOY, origen: 'emulado', maximo: 2, dias: Array.from({ length: 12 }, (_, i) => ({ fecha: fecha(11 - i), horas: Array(24).fill(11 - i < leidos ? 1 : null) })) }) as never
const calle = (x: object = {}) => ({ ...lee('cliente-calle'), ...x }) as Api.Calle
const yo = () => SISTEMAS[0]!, dia = () => hoyDe(yo(), 'normal', hora.h), energia = (p: Periodo, paso = 0) => vistaEnergia(yo(), dia(), hora.h, 'normal', p, paso)!
const sucesos = () => sucesosDe(itemPor(ID)!, hora.h).map((q) => [q.t, q.cuando, q.dura].filter(Boolean).join(', ').replace(/\s/g, ' '))
const SEMANA = { periodo: 'semana', corridos: 'true' } as const, ANIO = { periodo: 'anio', corridos: 'true' } as const

beforeEach(() => {
  arrancar(muda, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(TS))
  poner('flota', {}, flota()); poner('fichaSistema', { id: ID }, FICHA); poner('calle', { id: ID, consulta: SEMANA }, calle())
  poner('clima', { id: ID }, lee('cliente-clima')); poner('pronostico', { id: ID }, lee('cliente-pronostico'))
  poner('historia', { id: ID, consulta: { periodo: 'mes' } }, historia(26)); poner('calor', { id: ID, consulta: { dato: 'carga', desde: fecha(11) } }, calor(12))
  publicar()
})
afterEach(() => parar())

describe('energía', () => {
  it('mientras no llega dice por qué, y no enseña ceros', () => { expect(faltaEnergia(yo(), 'semana', 0)).toBe('cargando'); expect(vistaEnergia(yo(), dia(), hora.h, 'normal', 'semana', 0)).toBeNull(); expect(faltaEnergia(yo(), 'mes', 0)).toBeNull() })
  it('el mes: sus días, lo que suman y de dónde salió, con lo que no se sabe aparte', () => { const d = energia('mes'); expect(d.titulo).toBe('Diciembre'); expect(d.tramos).toHaveLength(26); expect(d.total).toMatchObject({ pv: 1040, casa: 520, comprado: 78, vendido: 468 }); expect(d.tramos[0]!.origen).toEqual({ sol: 10, bateria: 6, calle: 3, planta: 0, sin: 1 }) })
  it('una casa que lleva meses puede ir hacia atrás aunque el servidor no diga cuándo empezó', () => { expect(FICHA.puesta).toBeNull(); poner('historia', { id: ID, consulta: ANIO }, historia(12, 12, { puntos: Array.from({ length: 12 }, (_, i) => ({ ...historia(1).puntos[0]!, ts: `2026-${String(i + 1).padStart(2, '0')}-01T04:00:00.000Z`, ...(i < 1 && { pv: null, carga: null }) })) })); publicar(); expect(energia('mes').hayAntes).toBe(true); expect(energia('mes').calor.casa.filas).toHaveLength(12) })
  it('una que empezó hace tres días, no: ni días vacíos en el mapa, ni lo que se esperaba antes', () => {
    poner('calor', { id: ID, consulta: { dato: 'carga', desde: fecha(11) } }, calor(3)); poner('historia', { id: ID, consulta: { periodo: 'mes' } }, historia(26, 3)); poner('historia', { id: ID, consulta: ANIO }, historia(1, 1, { puntos: [{ ...historia(1).puntos[0]!, ts: '2026-12-01T04:00:00.000Z' }] }))
    poner('rendimiento', { id: ID, consulta: { periodo: 'mes' } }, { ...lee('cliente-rendimiento'), puntos: Array.from({ length: 26 }, (_, i) => ({ fecha: fecha(25 - i), kwh: 40, kwhPorKwp: 3, esperadoKwh: 42, diasLlenos: 0 })) }); publicar()
    const d = energia('mes'); expect(d.hayAntes).toBe(false); expect(d.calor.casa.filas.map((f) => f.t)).toEqual(['24', '25', 'Hoy']); expect(d.tramos.slice(0, 23).every((t) => t.pv === null && t.esperado === null)).toBe(true); expect(d.tramos[24]!.esperado).toBe(42)
  })
  it('el récord espera a tener una semana leída', () => {
    const con = (dia: string) => { poner('fichaSistema', { id: ID }, { ...FICHA, puesta: { ...FICHA.puesta, primeraLectura: `${dia}T14:00:00.000Z` } } as unknown as Api.FichaSistema); poner('rendimiento', { id: ID, consulta: { periodo: 'mes' } }, { ...lee('cliente-rendimiento'), record: { kwh: 51, fecha: '2026-12-25' } }); publicar(); return energia('mes').record }
    expect(con('2026-12-21')).toBeNull(); expect(con('2026-12-20')).toMatchObject({ kwh: 51 })
  })
})
describe('la calle', () => {
  const ve = (estado: 'normal' | 'sinluz' = 'normal') => vistaCalle(yo(), dia(), hora.h, estado, 'semana')!
  it('un corte va con su día, su hora y lo que duró', () => { const c = ve().cortes[0]!; expect([c.cuando.replace(/\s/g, ' '), c.dura.replace(/\s/g, ' '), c.abierto]).toEqual(['Domingo 20, 7:00 a 8:35 pm', '1 h 35', false]) })
  it('hay luz si lo dice el servidor, aunque falte la tensión; sin ninguna de las dos no se sabe', () => {
    const sin = (q: string) => ({ ...FICHA, lectura: { ...FICHA.lectura!, valores: {} }, sistema: { ...FICHA.sistema, situacion: { ...FICHA.sistema.situacion, calle: q } } }) as Api.FichaSistema
    poner('fichaSistema', { id: ID }, sin('con_luz')); publicar(); expect(ve().ahora).toMatchObject({ estado: 'conluz', v: null }); poner('fichaSistema', { id: ID }, sin('sin_dato')); publicar(); expect(ve().ahora.estado).toBe('sindato')
  })
  it('el corte que acaba de empezar sale antes de que se vuelva a pedir el periodo', () => { poner('flota', {}, flota([aviso({ asunto: 'apagon', desde: '2026-12-26T21:23:06.576Z' })])); publicar(); const d = ve('sinluz'); expect(d.cuantos).toBe(2); expect(d.cortes[0]!.cuando.replace(/\s/g, ' ')).toBe('Hoy, 5:23 pm'); expect(d.cortes[0]).toMatchObject({ abierto: true, dura: '1 h', cubrio: null }); expect(d.ahora).toMatchObject({ estado: 'sinluz', dura: '1 h' }); expect(d.ahora.desde!.replace(/\s/g, ' ')).toBe('Hoy, 5:23 pm') })
  it('lo que no se leyó no cuenta como con luz', () => { const P = calle().puntos.map((p, i) => ({ ...p, leido: i ? [{ desde: `${p.fecha}T14:00:00.000Z`, hasta: `${p.fecha}T20:00:00.000Z` }] : [] })); poner('calle', { id: ID, consulta: SEMANA }, calle({ puntos: P })); publicar(); const C = ve().columnas; expect(C[0]!.leido).toEqual([]); expect(C[1]!.leido).toEqual([{ desde: 10, hasta: 16 }]) })
  it('uno que cruza la medianoche se parte en dos días', () => expect(trozosDe({ k: 1, desde: 22, hasta: 26.5 })).toEqual([{ k: 1, desde: 22, hasta: 24 }, { k: 0, desde: 0, hasta: 2.5 }]))
  it('soltarse con luz va aparte, con su hora y lo que duró, y no cuenta como corte', () => {
    const antes = ve(); expect(antes.sueltos).toEqual([]); const a = aviso({ asunto: 'suelto_de_calle', titulo: 'Tu casa va por su cuenta', desde: '2026-12-26T14:10:00.000Z', hasta: '2026-12-26T14:35:00.000Z' })
    poner('alertas', { id: ID }, [a, aviso({ id: '2', asunto: 'apagon', hasta: TS })] as unknown as Api.Alerta[]); publicar(); const d = ve()
    expect(d.sueltos.map((q) => [q.cuando.replace(/\s/g, ' '), q.dura, q.abierto])).toEqual([['Hoy, 10:10 a 10:35 am', '25 min', false]]); expect(d.cuantos).toBe(antes.cuantos); expect(d.cortes).toHaveLength(antes.cortes.length)
  })
  it('una casa recién conectada no enseña los días de antes de leerla', () => {
    poner('fichaSistema', { id: ID }, { ...FICHA, puesta: { ...FICHA.puesta, primeraLectura: '2026-12-26T14:00:00.000Z' } } as unknown as Api.FichaSistema); publicar(); expect(ve().titulo).toBe('Desde hoy'); expect(ve().columnas).toHaveLength(7)
  })
  it('sin pedir aún, se dice que carga', () => expect(faltaCalle(yo(), 'normal', 'anio')).toBe('cargando'))
})
it('el clima trae hoy y mañana, y siete días para cada lado', () => { expect(faltaClima(yo())).toBeNull(); const d = vistaClima(yo(), dia(), hora.h, 'normal', true)!; expect(d.ahora!.temp).not.toBeNull(); expect(d.sector).toBe(yo().sector) })

describe('los avisos de hoy en Análisis', () => {
  it('los que ya acabaron salen con su hora y lo que duraron', () => {
    poner('alertas', { id: ID }, [aviso({ asunto: 'sin_conexion', titulo: 'No podemos leer el inversor', desde: '2026-12-26T20:18:00.000Z', hasta: '2026-12-26T20:20:15.000Z' }), aviso({ desde: '2026-12-26T18:16:46.000Z', hasta: '2026-12-26T18:27:28.000Z' }), aviso({ desde: '2026-12-24T18:16:46.000Z', hasta: '2026-12-24T18:27:28.000Z' }), aviso({ asunto: 'garantia', hasta: TS })] as unknown as Api.Alerta[]); publicar()
    expect(sucesos()).toEqual(['Tensión de red, 2:16 pm, 11 min', 'Sin datos, 4:18 pm, 2 min'])
  })
  it('un apagón sale una sola vez, aunque lo digan el aviso y la calle', () => {
    const c = { desde: '2026-12-26T18:00:30.000Z', hasta: '2026-12-26T18:02:30.000Z', minutos: 2, cubrio: 'si' }; poner('calle', { id: ID, consulta: SEMANA }, calle({ cortes: [c] })); poner('alertas', { id: ID }, [aviso({ asunto: 'apagon', titulo: 'Se fue la luz', desde: c.desde, hasta: c.hasta })] as unknown as Api.Alerta[]); publicar()
    expect(sucesos()).toEqual(['Corte de red, 2:00 pm, 2 min'])
  })
  it('el que junta varias veces no dice que duró de la primera a la última', () => { poner('alertas', { id: ID }, [aviso({ asunto: 'falla_equipo', titulo: 'El inversor reporta una falla 2 veces hoy', desde: '2026-12-26T14:00:00.000Z', hasta: '2026-12-26T18:00:00.000Z' })] as unknown as Api.Alerta[]); publicar(); expect(sucesos()).toEqual(['El inversor reporta una falla, 10:00 am, 2 veces']) })
  it('el que empezó ayer dice que fue ayer', () => { poner('alertas', { id: ID }, [aviso({ desde: '2026-12-26T03:20:00.000Z', hasta: '2026-12-26T05:00:00.000Z' })] as unknown as Api.Alerta[]); publicar(); expect(sucesos()).toEqual(['Tensión de red, Ayer, 11:20 pm, 1 h 40']) })
})

describe('varios inversores y uno callado', () => {
  const N = [1, 2, 3, 4, 5], equipos = [...N.map((k) => ({ id: `i${k}`, catalogoId: null, modelo: 'Inversor de prueba', cantidad: 1, tipo: 'inversor', tecnica: { tipo: 'inversor', potenciaKw: 8, mpptMinV: null, mpptMaxV: null, entradas: 2, tensionMaxV: null, corrientePorEntradaA: null } })), { id: 'pan', catalogoId: null, modelo: 'Panel de prueba', cantidad: 50, tipo: 'panel', tecnica: { tipo: 'panel', potenciaW: 590, vocV: 52, iscA: 14, vmpV: 43, impA: 13 } }] as unknown as Equipo[]
  const inst = plantilla({ tipo: 'inyeccion', monitoreo: true, pinza: null, servicio: { voltaje: '120/240', fases: 1, amperios: null, medicionNeta: true }, equipos, strings: N.map((k) => ({ id: `s${k}`, mppt: 1, nombre: `String ${k}`, panelId: 'pan', enSerie: 10, inversorId: `i${k}` })) })
  const lee5 = (n: number) => { const L = Object.fromEntries(N.slice(0, n).map((k) => [`i${k}`, { 'pv.1.potencia': 3000, 'pv.potencia': 3000, 'inversor.potencia': 2900 } as Valores])), e = esquema(inst), x: Aparte = { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '' }, marca: null, dan: null }; return pinta(inst, e, calcula(inst, lecturasDe(inst, null, {}, L)), x, 'kw', []).t }
  const paneles = (T: ReturnType<typeof lee5>) => inst.piezas.filter((p: Pieza) => p.clase === 'panel').length && Object.values(T).find((t) => t.nombre === '5 strings')?.cifra
  it('va lo que suman los cuatro, siempre con su «4 de 5»', () => expect(paneles(lee5(4))).toMatchObject({ v: 12, van: '4 de 5' }))
  it('con todos, la suma', () => { const c = paneles(lee5(5)); expect(c).toMatchObject({ v: 15 }); expect(c && c.van).toBeUndefined() })

  const VAN = { valor: 12_000, leidos: 4, de: 5 }, ausente = (van?: object) => ({ porque: 'faltan_inversores', ...(van && { van }) })
  const sinUno = () => { const { 'pv.potencia': _p, 'carga.potencia': _c, ...valores } = FICHA.lectura!.valores; poner('fichaSistema', { id: ID }, { ...FICHA, lectura: { ...FICHA.lectura!, valores, inversores: { leidos: 4, de: 5 }, ausentes: { 'pv.potencia': ausente(VAN), 'carga.potencia': ausente() } } } as unknown as Api.FichaSistema); publicar() }
  it('ahora: la potencia es la de los cuatro y dice cuántos son; la casa no se sabe', () => { sinUno(); const m = momento(dia(), hora.h, hora.h, 'normal'); expect(m).toMatchObject({ pv: 12, van: { pv: { v: 12, leidos: 4, de: 5 }, casa: { v: null, leidos: 4, de: 5 } } }); expect(m.casa).toBeNull() })
  it('en la lista, igual que en su ficha', () => {
    const s = { ...flota().sistemas[0]!, produccionW: { valor: null, motivo: 'incompleto', van: VAN }, hoyKwh: { valor: null, motivo: 'incompleto', van: { valor: 70, leidos: 4, de: 5 } } }
    poner('flota', {}, { ...flota(), sistemas: [s], resumen: { ...FL.resumen, incompletos: 1 } } as unknown as Api.Flota); poner('fichaSistema', { id: ID }, undefined as never); publicar()
    expect(vivoDe(itemPor(ID)!, hora.h)).toMatchObject({ pv: 12, van: { leidos: 4, de: 5 }, hoy: 70, vanHoy: { leidos: 4, de: 5 }, kwhKwp: null })
  })
  it('el mes lleva lo que se supo de cada día y dice a cuántos les faltó alguno', () => {
    const h = historia(26) as unknown as { puntos: Record<string, unknown>[]; totales: object }; h.puntos[3] = { ...h.puntos[3], pv: null, van: { pv: { valor: 31, leidos: 4, de: 5 } } }
    poner('historia', { id: ID, consulta: { periodo: 'mes' } }, { ...h, totales: { ...h.totales, diasIncompletos: 1 } } as never); publicar()
    const d = energia('mes'); expect(d.total.faltan).toBe(1); expect(d.tramos[3]).toMatchObject({ pv: 31, van: { v: 31, leidos: 4, de: 5 } }); expect(d.tramos[4]!.van).toBeUndefined()
  })
  it('un día sin el total de todos lleva el de los demás con su aviso, y no promete cuánto dará', () => {
    const h = lee('naco-historia') as { totales: object }; poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: HOY } }, { ...h, totales: { ...h.totales, pv: null, van: { pv: { valor: 30, leidos: 4, de: 5 } } } } as never); publicar()
    const d = energia('dia'); expect(d.total).toMatchObject({ pv: 30, van: { leidos: 4, de: 5 } }); expect(d.previsto).toBeNull()
  })
})
