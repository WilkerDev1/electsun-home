import { describe, expect, it } from 'vitest'
import { propuesta } from '../src/dominio/acometida.ts'
import { revisar } from '../src/dominio/compatibilidad.ts'
import { deContadorDiario, deContadorTotal, origenDe, resumirDia, sumarTotales, type Cubo } from '../src/dominio/energia.ts'
import * as i from '../src/dominio/indice.ts'
import { saludVisita, type StringMedido } from '../src/dominio/salud-visita.ts'
import { diaLocal, inicioDia, sumarMeses } from '../src/dominio/tiempo.ts'
import { esperadoDia, factorOrientacion } from '../src/dominio/produccion.ts'
import { esMala, PLANTILLA } from '@electsun/contratos/visita'
import { equipo } from '@electsun/catalogo'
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
    expect(o.solar + o.bateria + o.red).toBeCloseTo(d.carga!, 9)
    expect(o.red).toBeLessThanOrEqual(d.importada!)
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
  it('usa el mes y castiga la mala orientación', () => {
    const g = [{ kwp: 10, azimut: 180, inclinacion: 18 }]
    expect(esperadoDia('2026-04-15', g)).toBeGreaterThan(esperadoDia('2026-12-15', g))
    expect(factorOrientacion(0, 30)).toBeLessThan(factorOrientacion(180, 18))
    expect(factorOrientacion(null, null)).toBe(1)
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
