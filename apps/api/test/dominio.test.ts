import { describe, expect, it } from 'vitest'
import { propuesta } from '../src/dominio/acometida.ts'
import { revisar } from '../src/dominio/compatibilidad.ts'
import { deContadorDiario, deContadorTotal, origenDe, resumirDia, SOL_A_CASA, sumarTotales, type Cubo } from '../src/dominio/energia.ts'
import * as i from '../src/dominio/indice.ts'
import { saludVisita, type StringMedido } from '../src/dominio/salud-visita.ts'
import { diaLocal, inicioDia, sumarMeses } from '../src/dominio/tiempo.ts'
import { irradianciaMedia } from '../src/dominio/irradiancia.ts'
import { enPanel, irradianciaClara, posicionSol } from '@electsun/sol'
import { esperadoDia, factorPlano, supuestosDe } from '../src/dominio/produccion.ts'
import { esMala, PLANTILLA } from '@electsun/contratos/visita'
import { CATALOGO, equipo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import type { SistemaGuardado } from '../src/bd/esquema.ts'
import { armarPerfil } from '../src/consultas/equipos.ts'
import { tecnicaDe } from '../src/consultas/ficha.ts'
import { enlaceWhatsapp } from '../src/whatsapp.ts'

describe('salud de visita: los cuatro casos obligatorios', () => {
  const cadena = (corriente: number): StringMedido => ({ clave: 'igual', wp: 4000, imp: 13, corriente })
  const caso = (a: number, b: number, pico: number | null) =>
    saludVisita({ strings: [cadena(a), cadena(b)], picoKw: pico, kwp: 10, inversorKw: 12, cielo: 'despejado', irradiancia: null })
  it('10 y 10 A, pico 100 % → 100', () => expect(caso(10, 10, 8)).toMatchObject({ puntaje: 100, parcial: false }))
  it('10 y 6 A, pico 100 % → 88', () => expect(caso(10, 6, 8).puntaje).toBe(88))
  it('10 y 6 A, pico 70 % → 76', () => expect(caso(10, 6, 5.6).puntaje).toBe(76))
  it('10 y 6 A, sin pico → 80 parcial', () => expect(caso(10, 6, null)).toMatchObject({ puntaje: 80, parcial: true }))
  it('solo compara strings equivalentes', () => {
    const r = saludVisita({
      strings: [{ clave: 'sur', wp: 4000, imp: 13, corriente: 10 }, { clave: 'oeste', wp: 3000, imp: 13, corriente: 6 }],
      picoKw: 8, kwp: 10, inversorKw: 12, cielo: 'despejado', irradiancia: null,
    })
    expect(r).toMatchObject({ puntaje: 100, parcial: true, corriente: null })
  })
  it('nublado no es concluyente', () => {
    expect(saludVisita({ strings: [cadena(10), cadena(10)], picoKw: 3, kwp: 10, inversorKw: 12, cielo: 'nublado', irradiancia: null }).concluyente).toBe(false)
  })
})

describe('índice de salud', () => {
  const dias = (n: number, razon: number) => Array.from({ length: n }, () => ({ real: 40 * razon, esperado: 40 }))
  it('producción: 90 % o más es 100, 50 % o menos es 0, y con menos de 20 días no hay dato', () => {
    expect(i.produccion(dias(30, 0.95)).puntaje).toBe(100)
    expect(i.produccion(dias(30, 0.7)).puntaje).toBe(50)
    expect(i.produccion(dias(30, 0.4)).puntaje).toBe(0)
    expect(i.produccion(dias(19, 1)).puntaje).toBeNull()
    expect(i.produccion(dias(19, 1)).explicacion).toContain('19 de 20')
  })
  it('producción: con la batería llena casi a diario no hay puntaje, y dice por qué', () => {
    expect(i.produccion(dias(6, 0.6), 24)).toMatchObject({ puntaje: null, explicacion: expect.stringContaining('batería se llena') })
    expect(i.produccion(dias(22, 0.95), 8).puntaje).toBe(100)
  })
  it('equipos, batería y mantenimiento', () => {
    expect([i.equipos(true, null), i.equipos(true, 'aviso'), i.equipos(true, 'critica'), i.equipos(false, null)].map((c) => c.puntaje)).toEqual([100, 60, 0, null])
    expect([95, 80, 75, 70, 40].map((soh) => i.bateria(soh, false).puntaje)).toEqual([100, 70, 55, 40, 40])
    expect(i.bateria(99, true).puntaje).toBe(60)
    expect(i.mantenimiento('2027-01-01', '2026-12-26').puntaje).toBe(100)
    expect(i.mantenimiento('2026-12-01', '2026-12-26').puntaje).toBe(70)
    expect(i.mantenimiento('2026-07-01', '2026-12-26').puntaje).toBe(40)
    expect(i.mantenimiento(null, '2026-12-26').puntaje).toBeNull()
  })
  it('sin el 60 % de los pesos no hay número', () => {
    expect(i.indice([i.produccion([]), i.equipos(true, null), i.mantenimiento(null, 'x')], false)).toMatchObject({ puntaje: null, estado: 'desconocida' })
  })
  it('pondera, avisa de cuántos datos hay y aplica el tope', () => {
    const c = [i.produccion(dias(30, 1)), i.equipos(true, 'aviso'), i.bateria(null, false), i.mantenimiento('2027-01-01', '2026-12-26')]
    const r = i.indice(c, false)
    expect(r).toMatchObject({ puntaje: 88, estado: 'atencion' })
    expect(r.resumen).toContain('con 3 de 4 datos')
    expect(i.indice(c, true)).toMatchObject({ puntaje: 74, estado: 'revisar' })
  })
})

const cubo = (min: number, x: Partial<Cubo>): Cubo =>
  ({ ts: new Date(Date.parse('2026-06-01T04:00:00Z') + min * 60_000), pv: null, carga: null, red: null, bateria: null, soc: null, contadores: {}, ...x })

describe('balance del día', () => {
  const inicio = new Date('2026-06-01T04:00:00Z')
  const cubos = [
    cubo(0, { carga: 1200, pv: 0, red: 1200, bateria: 0 }),
    cubo(5, { carga: 1200, pv: 0, red: 0, bateria: 1200 }),
    cubo(10, { carga: 1200, pv: 6000, red: -2400, bateria: -2400 }),
  ]
  it('solar + batería + red = consumo, integrando potencia', () => {
    const d = resumirDia(cubos, inicio, 3)
    expect(d).toMatchObject({ carga: 0.3, pv: 0.5, importada: 0.1, exportada: 0.2, cargaBateria: 0.2, descargaBateria: 0.1, cobertura: 1 })
    expect(d.origen).toEqual({ red: 0.1, bateria: 0.1, solar: 0.1 })
  })
  it('cuadra también con contadores que no coinciden del todo con la potencia', () => {
    const d = resumirDia(cubos.map((c) => ({ ...c, contadores: { 'energia.hoy.carga': 1.001, 'energia.hoy.importada': 0.333 } })), inicio, 3)
    const o = d.origen!
    expect(o.solar + o.bateria + o.red + o.sinOrigen!).toBeCloseTo(d.carga!, 9)
    expect(o.red).toBeLessThanOrEqual(d.importada!)
    expect(o.solar).toBeLessThanOrEqual(d.pv!)
  })
  it('el consumo solo es medido si lo contó el equipo, y un día calculado basta para que la suma no lo sea', () => {
    const con = (contadores: Record<string, number>) => resumirDia(cubos.map((c) => ({ ...c, contadores })), inicio, 3)
    const contado = con({ 'energia.hoy.carga': 1.001 }), calculado = con({})
    expect([contado.cargaCalculada, calculado.cargaCalculada]).toEqual([false, true])
    // Así sale de los demás totales: restarlo de ellos da cero, no las pérdidas.
    expect(calculado.pv! + calculado.importada! + calculado.descargaBateria! - calculado.exportada! - calculado.cargaBateria! - calculado.carga!).toBeCloseTo(0, 9)
    expect(resumirDia([cubo(0, { pv: 1000 })], inicio, 1).cargaCalculada).toBeNull()
    const dia = (d: ReturnType<typeof con>, cargaCalculada = d.cargaCalculada) =>
      ({ ...d, cargaCalculada, dia: '2026-06-01', origenSolar: d.origen!.solar, origenBateria: d.origen!.bateria, origenRed: d.origen!.red })
    const suma = (...x: ReturnType<typeof dia>[]) => sumarTotales(x, null).totales.cargaCalculada
    expect([suma(dia(contado)), suma(dia(contado), dia(calculado)), suma(dia(contado, null)), suma()]).toEqual([false, true, true, null])
  })
  it('lo que el equipo cuenta de los paneles a la casa no cambia el reparto', () => {
    const con = resumirDia(cubos.map((c) => ({ ...c, contadores: { [SOL_A_CASA]: 0.15, 'crudo.energia.total.autoconsumoKwh': 900 } })), inicio, 3)
    expect(con).toEqual(resumirDia(cubos, inicio, 3))
  })
  it('sin consumo medido no hay balance ni ceros inventados', () => {
    const d = resumirDia([cubo(0, { pv: 1000 })], inicio, 1)
    expect(d).toMatchObject({ carga: null, importada: null, descargaBateria: null, origen: null })
    expect(origenDe([], d)).toBeNull()
    const t = sumarTotales([], 10)
    expect(t.totales).toMatchObject({ pv: null, carga: null, autonomia: null, ahorroEstimado: null })
    expect(t.origenConsumo).toBeNull()
  })
})

describe('contadores del inversor', () => {
  const h = 3_600_000
  const serie = (...v: number[]) => v.map((x, n) => ({ t: n * 2 * h, v: x }))
  it('suma los tramos cuando el contador del día se reinicia', () => expect(deContadorDiario(serie(1, 5, 0.3, 4), 0)).toBe(9))
  it('ignora el valor de ayer si el reloj del inversor va atrasado', () => {
    expect(deContadorDiario([{ t: 0, v: 30 }, { t: h / 2, v: 0.1 }, { t: 5 * h, v: 12 }], 0)).toBe(12)
  })
  it('una bajada pequeña no es un reinicio', () => expect(deContadorDiario(serie(10, 10.2, 10.1, 11), 0)).toBe(11))
  it('el acumulado tolera reinicios y bajadas', () => {
    expect(deContadorTotal([100, 105, 104.9, 108])).toBe(8)
    expect(deContadorTotal([100, 105, 2, 4])).toBe(9)
    expect(deContadorTotal([100])).toBeNull()
  })
})

describe('días en la zona del sistema', () => {
  it('el día cambia a medianoche de Santo Domingo, no de UTC', () => {
    expect(diaLocal(new Date('2026-12-27T03:59:00Z'), 'America/Santo_Domingo')).toBe('2026-12-26')
    expect(diaLocal(new Date('2026-12-27T04:00:00Z'), 'America/Santo_Domingo')).toBe('2026-12-27')
    expect(inicioDia('2026-12-27', 'America/Santo_Domingo').toISOString()).toBe('2026-12-27T04:00:00.000Z')
  })
  it('respeta zonas con cambio de hora', () => expect(inicioDia('2026-07-01', 'Europe/Madrid').toISOString()).toBe('2026-06-30T22:00:00.000Z'))
  it('sumar meses no se sale del mes', () => expect(sumarMeses('2026-08-31', 6)).toBe('2027-02-28'))
})

describe('producción esperada y compatibilidad', () => {
  /*
   * Referencias públicas, consultadas el 26-12-2026 para un punto genérico de Santo Domingo (18,47 N; 69,93 O). kWh/m²·día, de
   * enero a diciembre. PVGIS estaba fuera de servicio.
   *  · PVWatts v8.5 (NREL, NSRDB PSM V3 TMY 2020), `solrad_monthly` con cada inclinación y azimut. Es otro modelo (Perez) y
   *    otro clima: se compara cuánto cambia al inclinar, no el valor.
   *  · NASA POWER, climatología 2001–2025: SI_TILTED_AVG_LATITUDE entre SI_TILTED_AVG_HORIZONTAL.
   */
  const SUELO = [4.676, 5.296, 6.366, 6.574, 6.273, 6.114, 6.086, 5.638, 5.586, 5.084, 4.572, 4.396]
  const PVWATTS: [number, number, number[]][] = [
    [15, 180, [5.588, 5.993, 6.747, 6.523, 5.968, 5.701, 5.754, 5.530, 5.749, 5.588, 5.344, 5.352]],
    [15, 90, [4.654, 5.256, 6.158, 6.522, 6.055, 6.004, 6.056, 5.702, 5.537, 5.043, 4.619, 4.443]],
    [15, 270, [4.559, 5.170, 6.367, 6.371, 6.250, 5.998, 5.882, 5.347, 5.415, 4.947, 4.402, 4.246]],
    [15, 0, [3.578, 4.372, 5.706, 6.337, 6.306, 6.260, 6.168, 5.504, 5.196, 4.367, 3.615, 3.268]],
    [30, 180, [6.167, 6.341, 6.734, 6.097, 5.349, 5.002, 5.111, 5.119, 5.595, 5.770, 5.805, 5.990]],
  ]
  it.each(PVWATTS)('a %i° mirando a %i°, lo que cambia frente al suelo es lo de PVWatts', (inclinacion, azimut, poa) => {
    const mio = poa.map((_, m) => factorPlano(m + 1, 18.47, azimut, inclinacion)), suyo = poa.map((x, m) => x / SUELO[m]!)
    for (const [m, f] of mio.entries()) expect(Math.abs(f / suyo[m]! - 1), `mes ${m + 1}: ${f.toFixed(3)} y ${suyo[m]!.toFixed(3)}`).toBeLessThan(0.07)
    expect(Math.abs(mio.reduce((a, b) => a + b) / suyo.reduce((a, b) => a + b) - 1)).toBeLessThan(0.04)
  })
  it('y con la inclinación de la latitud, lo de NASA POWER', () => {
    const suelo = [4.4923, 5.2322, 5.7262, 5.8658, 5.5769, 5.4725, 5.5582, 5.3969, 5.2853, 4.7825, 4.4537, 4.3054]
    const inclinado = [5.2392, 5.802, 5.9482, 5.7358, 5.2438, 5.069, 5.1926, 5.2066, 5.3522, 5.1346, 5.1038, 5.1096]
    for (const [m, x] of inclinado.entries()) expect(Math.abs(factorPlano(m + 1, 18.47, 180, 18.47) / (x / suelo[m]!) - 1)).toBeLessThan(0.02)
  })
  it('con cualquier cielo, los dos extremos dan lo mismo que sumar el día entero', () => {
    for (const [mes, azimut, inclinacion] of [[12, 180, 18], [6, 90, 25], [3, null, 10]] as const) {
      const soles = Array.from({ length: 144 }, (_, i) => posicionSol(Date.UTC(2026, mes - 1, 15) + (i + 0.5) * 600_000, 18.5, 0)).filter((x) => x.altura > 0)
      const claro = soles.map((x) => irradianciaClara(x)), dia = claro.reduce((a, b) => a + b, 0) / 6000
      for (const llega of [0.4, 1.3, 2.5, 4, 5.7, 8]) {
        const entero = soles.reduce((a, x, i) => a + enPanel(x, claro[i]! * (llega / dia), azimut, inclinacion), 0) / 6000 / llega
        expect(factorPlano(mes, 18.47, azimut, inclinacion, llega)).toBeCloseTo(entero, 8)
      }
    }
  })
  it('cada grupo pone lo suyo; sin inclinación se supone horizontal y se dice', () => {
    const zona = { latitud: 18.47, longitud: -69.93 }
    const sur = { kwp: 3.3, azimut: 180, inclinacion: 10 }, este = { kwp: 3.57, azimut: 90, inclinacion: 20 }, llano = { kwp: 2, azimut: null, inclinacion: null }
    const de = (...grupos: { kwp: number; azimut: number | null; inclinacion: number | null }[]) => esperadoDia('2026-12-15', { grupos, zona })
    expect(de(sur, este)).toBeCloseTo(de(sur) + de(este), 8)
    expect(de(sur) / 3.3).toBeGreaterThan(de(este) / 3.57)
    expect(de(llano)).toBeCloseTo(2 * irradianciaMedia(12, 18.47, -69.93) * 0.77, 8)
    expect(supuestosDe([sur, este])).toEqual([])
    expect(supuestosDe([sur, llano])).toEqual(['inclinacion'])
    expect(supuestosDe([{ ...sur, azimut: null }])).toEqual(['orientacion'])
  })
  const inversor = equipo('eq-inv-luxpower-sna-us-6k')!, panel = equipo('eq-mod-cs-590')!
  it('avisa de Voc en frío, rango MPPT, DC/AC y strings por MPPT', () => {
    const s = (enSerie: number, mppt = 1) => ({ nombre: `S${enSerie}`, mppt, enSerie, panel })
    const codigos = (paneles: number, strings: ReturnType<typeof s>[]) =>
      revisar({ inversores: [{ equipo: inversor, cantidad: 1 }], paneles: [{ equipo: panel, cantidad: paneles }], strings }).map((a) => a.codigo)
    expect(codigos(20, [s(12), s(2), s(5), s(5, 3)])).toEqual(expect.arrayContaining(['dc_ac_alta', 'voc_frio', 'mppt_rango', 'mppt_inexistente']))
    expect(codigos(6, [s(4), s(4), s(4)])).toEqual(expect.arrayContaining(['dc_ac_baja', 'mppt_strings']))
    expect(codigos(12, [s(6), s(6, 2)])).toEqual([])
  })
})

describe('plantilla', () => {
  it('se valida contra el contrato y sabe qué es una respuesta mala', () => {
    const campo = (id: string) => PLANTILLA.pasos.flatMap((p) => p.campos).find((c) => c.id === id)!
    expect(esMala(campo('sin_danos'), false)).toBe(true)
    expect(esMala(campo('sin_danos'), true)).toBe(false)
    expect(esMala(campo('suciedad'), 'polvo')).toBe(true)
    expect(esMala(campo('v_l1_l2'), 190)).toBe(true)
    expect(esMala(campo('v_l1_l2'), { noMedido: 'sin luz' })).toBe(false)
  })
})

describe('WhatsApp', () => {
  const o = { servicio: 'Quiero una revisión', sistema: 'Casa', equipo: null, alerta: null, detalle: '' }
  it('sin número configurado no hay enlace', () => expect(enlaceWhatsapp(undefined, o)).toBeNull())
  it('escribe solo lo que hay', () => {
    expect(new URL(enlaceWhatsapp('18090000000', o)!).searchParams.get('text')).toBe('Hola, Electsun. Quiero una revisión.\nSistema: Casa.')
  })
})

describe('propuesta del servicio de la calle', () => {
  const de = (v: number, x: Parameters<typeof propuesta>[2] = {}) => {
    const p = propuesta(v, 60, x)
    return p && [p.tensionFasesV, p.tensionNeutroV, p.fases, p.duda ?? null]
  }
  it('propone con un diez por ciento, y con dos fases de 120 dice fase partida', () => {
    // Lo que da el inversor de la casa: de 129,0 a 130,6 V en cada fase.
    expect(de(129.8, { segundaV: 130.6 })).toEqual([240, 120, 1, 'Mide entre L1 y L2: también podría ser 120/208 o 127/220.'])
    expect(de(121, { segundaV: 120 })).toEqual([240, 120, 1, 'Mide entre L1 y L2: también podría ser 120/208.'])
    expect(de(120)).toEqual([null, 120, 1, null])
    expect(de(240)).toEqual([240, 120, 1, null])
    expect(de(121, { trifasico: true, segundaV: 121 })).toEqual([null, 120, 3, null])
  })
  it('cuando hay dos lecturas posibles lo dice, y fuera de todas no propone', () => {
    expect(de(130)).toEqual([null, 120, 1, 'Podría ser 127 V: compruébalo en la casa.'])
    expect(de(220)).toEqual([208, 120, 1, 'Podría ser 208 V o 240 V: compruébalo en la casa.'])
    expect(de(100)).toBeNull()
    expect(de(150)).toBeNull()
    expect(propuesta(null, 60)).toBeNull()
  })
})

describe('lo que admite cada entrada de un inversor', () => {
  const tecnica = (id: string) => {
    const [e] = armarPerfil({ equipos: [{ id: 'x', catalogoId: id, tipo: 'inversor', cantidad: 1 } as SistemaGuardado['equipos'][number]], strings: [] }).equipos
    return tecnicaDe(e!) as Extract<Api.Tecnica, { tipo: 'inversor' }>
  }
  it('sale de la hoja del fabricante, entrada por entrada si no son iguales, y sin hoja va ausente', () => {
    expect(tecnica('eq-inv-deye-sun-8k-sg05lp1-eu-sm2')).toMatchObject({ tensionMaxV: 500, corrientePorEntradaA: 26, corrientesPorEntradaA: [26, 26] })
    expect(tecnica('eq-inv-luxpowertek-lxp-lb-us-12k')).toMatchObject({ tensionMaxV: 600, corrientePorEntradaA: null, corrientesPorEntradaA: [25, 15, 15] })
    expect(tecnica('eq-inv-huawei-sun2000-80k-mgl0')).toMatchObject({ tensionMaxV: 750, corrientePorEntradaA: 48 })
    expect(tecnica('eq-inv-fronius-primo-3-0-1')).toMatchObject({ tensionMaxV: null, corrientePorEntradaA: null, corrientesPorEntradaA: null })
  })
  it('ninguna cifra nueva va sin decir de dónde salió, y cada entrada tiene la suya', () => {
    for (const x of CATALOGO.filter((c) => c.type === 'inverter' && c.brand !== 'WeCo' && c.voc !== undefined)) {
      expect(x.datasheetUrl, x.id).toMatch(/^https:/)
      if (x.maxPvCurrentsA) expect(x.maxPvCurrentsA, x.id).toHaveLength(x.mpptCount!)
    }
  })
})
