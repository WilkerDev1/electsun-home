/** El inicio del cliente con lo que contesta el servidor: que cada tarjeta diga lo suyo y calle lo que no sabe. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { cuentasMenu } from '../src/datos/app.ts'
import { propiaDe } from '../src/datos/equipo.ts'
import { FLOTA } from '../src/datos/flota.ts'
import { avisoDe, avisosAbiertos, calleSemana, calorDe, citaDe, co2De, estadoPropio, faltaTarifa, haLeido, inversionDe, malo, papelesDe, produccionDe, rangoRed } from '../src/datos/hogar.ts'
import { balance, N } from '../src/datos/modelo.ts'
import { autonomia, calleDe, climaDe, hoyDe, linkDe, mesesDe, SISTEMAS } from '../src/datos/sistemas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const lee = (n: string): any => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FICHA = Api.FichaSistema.parse(lee('cliente-ficha')), ID = FICHA.sistema.id, TS = FICHA.ts, FL = lee('cliente-flota') as Api.Flota
const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
const flota = (mas: object = {}, alertas: object[] = []): Api.Flota => ({ ...FL, ts: TS, alertas: alertas.map((alerta) => ({ sistemaId: ID, sistema: 'Villa Naco', alerta })), sistemas: [{ ...FL.sistemas[0]!, id: ID, ultimaLectura: FICHA.lectura!.ts, estado: 'bien', situacion: FICHA.sistema.situacion, puesta: undefined, ...mas }] }) as unknown as Api.Flota
const alerta = (q: object) => ({ id: '11111111-1111-4111-8111-111111111111', codigo: 'x', asunto: 'falla_equipo', gravedad: 'critica', titulo: 'El inversor reporta una falla', detalle: 'No lo toques.', accion: 'contactar', tecnico: null, desde: TS, hasta: null, ...q })
const yo = () => SISTEMAS[0]!
beforeEach(() => {
  arrancar(muda, { id: 'c', nombre: 'Persona', correo: 'p@example.com', rol: 'cliente' }); ponerAhora(Date.parse(TS))
  poner('flota', {}, flota()); poner('fichaSistema', { id: ID }, FICHA); poner('solicitudes', { id: ID }, [])
  poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, lee('cliente-ahorro')); poner('rendimiento', { id: ID, consulta: { periodo: 'anio', corridos: 'true' } }, lee('cliente-rendimiento')); poner('calor', { id: ID, consulta: { dato: 'pv' } }, lee('cliente-calor'))
  poner('clima', { id: ID }, lee('cliente-clima')); poner('pronostico', { id: ID }, lee('cliente-pronostico')); poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, lee('cliente-calle'))
  publicar()
})
afterEach(() => parar())

describe('quitar un aviso leve de la portada', () => {
  const pon = (q: object) => { poner('fichaSistema', { id: ID }, { ...FICHA, alertas: [alerta(q)] } as never); poner('flota', {}, flota({}, [alerta(q)])); publicar(); return avisoDe(yo(), 'normal', hora.h) }
  it('el leve lleva su X y oculto ya no sale; el grave no se puede quitar aunque lo esté', () => {
    expect(pon({ gravedad: 'aviso', asunto: 'inversor_caliente', titulo: 'Temperatura alta en el inversor' })).toMatchObject({ alerta: '11111111-1111-4111-8111-111111111111', cierra: true })
    expect(pon({ gravedad: 'aviso', asunto: 'inversor_caliente', titulo: 'Temperatura alta en el inversor', oculta: true })).toBeNull()
    const g = pon({ gravedad: 'critica', asunto: 'inversor_caliente', oculta: true }); expect(g).not.toBeNull(); expect(g).not.toHaveProperty('cierra')
  })
})
describe('quién ve qué', () => {
  it('el cliente mira los suyos con su ficha; quien los atiende, la lista', () => { expect(SISTEMAS.map((s) => s.id)).toEqual([ID]); expect(yo().equipos.map((e) => e.id)).toContain('link'); arrancar(muda, { id: 't', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, flota()); publicar(); expect(FLOTA).toHaveLength(1); expect(SISTEMAS[0]!.id).toBe('') })
  it('el Link no enseña de qué cable cuelga si el servidor no se lo dice', () => { const l = yo().equipos.find((e) => e.id === 'link')!; expect(l.modelo).toBe('Electsun Link'); expect(linkDe(yo(), 'normal')).toMatchObject({ enLinea: true, via: 'Wi-Fi', barras: 4, llegan: null }) })
})
describe('el dinero', () => {
  it('con tarifa y costo: doce meses, lo recuperado y sin nada que pedir', () => { const M = mesesDe(yo()); expect(M).toHaveLength(12); expect(M.at(-1)!.mes).toBe('dic'); expect(M[0]).toMatchObject({ mes: 'ene', kwh: null, ahorro: null, esperado: null }); expect(M.at(-1)!.ahorro).toBeGreaterThan(1000); expect(faltaTarifa(yo())).toBeNull(); expect(inversionDe(yo())).toMatchObject({ falta: null, parte: 0.0755 }) })
  it('sin tarifa con fuente no hay pesos: se ofrece anotarla, con la vieja si la había', () => {
    const a = lee('cliente-ahorro') as Api.Ahorro, no = { valor: null, motivo: 'sin_tarifa' } as const
    poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...a, dinero: { ...a.dinero!, tarifaKwh: no, fuenteTarifa: null, ahorroAcumulado: no, ahorroAnual: no, retorno: no, recuperacionAnios: no, porMes: [] } }); publicar()
    expect(faltaTarifa(yo())).not.toBeNull(); expect(mesesDe(yo()).every((m) => m.ahorro === null)).toBe(true); expect(inversionDe(yo())).toEqual({ parte: null, anios: null, falta: 'tarifa' })
  })
  it('sin lo que costó, se pide eso y no la tarifa', () => { const a = lee('cliente-ahorro') as Api.Ahorro, no = { valor: null, motivo: 'sin_costo' } as const; poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...a, dinero: { ...a.dinero!, costo: no, retorno: no, recuperacionAnios: no } }); publicar(); expect(inversionDe(yo()).falta).toBe('costo') })
  it('mientras no llega, ni pide ni inventa', () => { parar(); arrancar(muda, { id: 'c', nombre: 'P', correo: 'p@example.com', rol: 'cliente' }); poner('flota', {}, flota()); poner('fichaSistema', { id: ID }, FICHA); publicar(); expect(faltaTarifa(yo())).toBeNull(); expect(inversionDe(yo())).toEqual({ parte: null, anios: null, falta: null }); expect(co2De(yo())).toBeNull() })
})
describe('la energía', () => {
  it('propia: hoy de lo medido y el resto del servidor', () => { const P = propiaDe(yo(), balance(hoyDe(yo(), 'normal', hora.h), N)); expect(P.map((p) => p.t)).toEqual(['Hoy', 'Mes', 'Año']); expect(P[1]).toMatchObject({ casa: 0.703, sol: 0.517 }) })
  it('antes de la primera lectura no se esperaba nada', () => { const q = produccionDe(yo(), 'anio', { v: null, e: null }); expect(q.d[0]).toMatchObject({ v: null, e: null }); expect(q.parte).toBe(1.02); const nada = produccionDe(yo(), 'sem', { v: null, e: 20 }); expect(nada.total).toBeNull(); expect(nada.parte).toBeNull(); expect(nada.d.every((x) => x.e === null)).toBe(true); expect(produccionDe(yo(), 'sem', { v: 10, e: 20 })).toMatchObject({ total: 10, parte: null }) })
  it('la rejilla acaba hoy, y un día sin servidor queda en blanco, no en cero', () => { const F = calorDe(yo(), 14); expect(F).toHaveLength(14); expect(F.at(-1)!.t).toBe('26'); expect(F.at(-1)!.horas).toHaveLength(24); poner('calor', { id: ID, consulta: { dato: 'pv' } }, { ...(lee('cliente-calor') as Api.Calor), dias: [] }); expect(calorDe(yo(), 14)[0]!.horas.every((v) => v === null)).toBe(true) })
  it('el respaldo sale de la situación o, si no lo dice, de la batería', () => { const s = yo(); expect(autonomia(s, hoyDe(s, 'normal', hora.h), hora.h)).toBeNull(); poner('bateria', { id: ID, consulta: { periodo: 'dia' } }, { ahora: { autonomiaMin: { valor: 960, tipo: 'estimado' } } } as never); expect(autonomia(s, hoyDe(s, 'normal', hora.h), hora.h)).toBe(16) })
})
/** Una casa inventada que se conectó hoy a media tarde: un solo día, y a medias. */
describe('una casa con un solo día leído', () => {
  const HOY = '2026-12-26', falta = { valor: null, motivo: 'sin_historia' } as const, dia = (k: number) => `2026-12-${26 - k}`
  beforeEach(() => {
    const c = lee('cliente-calle') as Api.Calle, r = lee('cliente-rendimiento') as Api.Rendimiento, a = lee('cliente-ahorro') as Api.Ahorro, uno = { ...a.propia!.hoy, desde: HOY, dias: 1 }
    poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, { ...c, cortes: [], cubrio: { si: 0, no: 0, noSeSabe: 0 }, puntos: c.puntos.map((p) => (p.fecha === HOY ? { ...p, minutosSinLuz: 0, cortes: 0 } : { ...p, minutosSinLuz: null, cortes: null })) })
    for (const periodo of ['semana', 'mes', 'anio'] as const) poner('rendimiento', { id: ID, consulta: { periodo, corridos: 'true' } }, { ...r, periodo, frenteALoEsperado: falta, puntos: r.puntos.map((p, i) => ({ ...p, kwh: i === r.puntos.length - 1 ? 18.2 : null })) })
    poner('rendimientoFlota', { consulta: { dias: 30 } }, { dias: [dia(2), dia(1)], sistemas: [{ sistemaId: ID, desde: '2026-12-01', kwh: [null, null], esperadoKwh: [40, 40], rinde: [null, null], sinMedir: ['sin_datos', 'sin_datos'], supuesto: [] }] })
    poner('ahorro', { id: ID, consulta: { periodo: 'mes' } }, { ...a, propia: { hoy: uno, mes: uno, anio: uno, siempre: uno } }); publicar()
  })
  it('la calle: los seis días sin leer van vacíos, y la cifra dice de cuántos sale', () => { const q = calleSemana(yo(), 'normal', hora.h); expect(q.dias.map((d) => d.leido)).toEqual([false, false, false, false, false, false, true]); expect(q).toMatchObject({ leidos: 1, veces: 0, horas: 0 }) })
  it('la calle: hoy, antes de la primera lectura no se dice que hubo luz', () => {
    const p = [{ ts: '2026-12-26T18:35:00.000Z' }, { ts: '2026-12-26T18:40:00.000Z' }, { ts: '2026-12-26T18:45:00.000Z' }].map((x) => ({ ...x, pv: 900, carga: 400, red: 200, bateria: 0, soc: 50, sinLuzMin: 0 }))
    ponerAhora(Date.parse('2026-12-26T18:50:00.000Z')); poner('historia', { id: ID, consulta: { periodo: 'dia', fecha: HOY } }, { ...(lee('naco-historia') as Api.Historia), puntos: p } as never); publicar()
    const hoy = calleSemana(yo(), 'normal', hora.h).dias.at(-1)!; expect(hoy.tramos).toHaveLength(1); expect(hoy.tramos[0]![0]).toBeGreaterThan(14.4); expect(hoy.tramos[0]![1]).toBe(24)
    poner('fichaSistema', { id: ID }, { ...FICHA, puesta: { instalado: HOY, primeraLectura: '2026-12-25T18:35:00.000Z', saludDesde: null, pasos: [] } }); publicar(); const ayer = calleSemana(yo(), 'normal', hora.h).dias.at(-2)!; expect(ayer.tramos[0]![0]).toBeCloseTo(14.58)
  })
  it('sin leer nada, ni cero apagones ni cero minutos; un apagón de ahora mismo sí cuenta', () => {
    const c = lee('cliente-calle') as Api.Calle; poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, { ...c, cortes: [], puntos: c.puntos.map((p) => ({ ...p, minutosSinLuz: null, cortes: null })) }); expect(calleSemana(yo(), 'normal', hora.h)).toMatchObject({ leidos: 0, veces: null, horas: null })
    poner('flota', {}, flota({}, [alerta({ asunto: 'apagon', desde: new Date(Date.parse(TS) - 30 * 60_000).toISOString() })])); publicar(); expect(calleSemana(yo(), 'sinluz', hora.h)).toMatchObject({ leidos: 1, veces: 1 })
  })
  it('hoy a medias no se compara: sin la cuenta del servidor no hay porcentaje, en ningún periodo', () => { for (const p of ['sem', 'mes', 'anio'] as const) { const q = produccionDe(yo(), p, { v: 18.2, e: 12 }); expect(q.total).not.toBeNull(); expect(q.parte).toBeNull(); expect(q.d.every((x) => x.rinde === null)).toBe(true) } })
  it('lo de hoy es la misma cifra que el arco: la del servidor', () => { const b = balance({ ...hoyDe(yo(), 'normal', hora.h), hasta: 0, contador: { sol: 20, casa: 15, entregada: 10, comprada: 10, carga: 5, descarga: 0, independencia: 0.35, origen: { solar: 5, bateria: 0, red: 8 } } }); expect(b.independencia).toBe(0.35); expect(propiaDe(yo(), b)[0]!.casa).toBe(0.35) })
  it('energía propia: solo hoy, sin repetirlo en el mes, el año y el total', () => { const b = balance(hoyDe(yo(), 'normal', hora.h), N); expect(propiaDe(yo(), b).map((p) => p.t)).toEqual(['Hoy']); expect(propiaDe(yo(), b, true).map((p) => p.t)).toEqual(['Hoy', 'Mes']) })
})
describe('la producción', () => {
  it('la parte de lo esperado es la del servidor, y la de cada día también', () => {
    const r = lee('cliente-rendimiento') as Api.Rendimiento; poner('rendimiento', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, { ...r, periodo: 'semana', frenteALoEsperado: { valor: 0.97, tipo: 'estimado' } })
    poner('rendimientoFlota', { consulta: { dias: 30 } }, { dias: ['2026-12-24', '2026-12-25'], sistemas: [{ sistemaId: ID, desde: '2026-12-01', kwh: [41, 9], esperadoKwh: [42, 42], rinde: [0.976, null], sinMedir: [null, 'sin_datos'], supuesto: [] }] })
    const q = produccionDe(yo(), 'sem', { v: 10, e: 40 }); expect(q.parte).toBe(0.97); expect(q.d.map((x) => x.rinde)).toEqual([null, null, null, null, 0.976, null, null])
  })
})
describe('los equipos', () => {
  const panel = FICHA.sistema.equipos.find((e) => e.tipo === 'panel')!, con = (P: object[]) => { poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, equipos: [...FICHA.sistema.equipos.filter((e) => e.tipo !== 'panel'), ...P.map((x, i) => ({ ...panel, id: `00000000-0000-4000-8000-00000000000${i}`, ...x }))] } } as never); publicar(); return yo().equipos.find((e) => e.id === 'paneles')! }
  it('dos modelos de panel, cada uno con los suyos', () => expect(con([{ modelo: 'PA-550', cantidad: 6 }, { modelo: 'PB-595', cantidad: 6 }, { modelo: 'PA-550', cantidad: 2 }])).toMatchObject({ cantidad: 14, modelos: [{ modelo: 'PA-550', n: 8 }, { modelo: 'PB-595', n: 6 }] }))
  it('con uno solo no hace falta', () => expect(con([{ modelo: 'PA-550', cantidad: 6 }]).modelos).toBeUndefined())
})
describe('la tensión de la calle', () => {
  const red = (o: object = {}) => ({ tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'anotada', fecha: null, anotadaPor: null, ...o }), lee1 = (v: number, o: object = {}) => { poner('fichaSistema', { id: ID }, { ...FICHA, red: red(o), lectura: { ...FICHA.lectura!, valores: { ...FICHA.lectura!.valores, 'red.tension': v } } } as never); publicar(); return { v: calleDe(yo(), hora.h, false).tension, r: rangoRed(yo()) } }
  const bien = (q: ReturnType<typeof lee1>) => q.v! >= q.r.bueno![0] && q.v! <= q.r.bueno![1]
  it('se juzga contra el nominal que le queda más cerca: fases o neutro', () => { expect(bien(lee1(241))).toBe(true); expect(bien(lee1(127))).toBe(true); expect(lee1(127).r.bueno).toEqual([108, 132]) })
  it('lejos de los dos sigue saliendo mal', () => { for (const v of [95, 145, 170, 190, 262]) expect(bien(lee1(v))).toBe(false) })
  it('sin confirmar la red no se juzga nada', () => expect(lee1(127, { origen: 'propuesta' }).r.bueno).toBeUndefined())
})
describe('la calle', () => {
  it('una noche sin luz que cruza la medianoche va en dos filas y es un solo apagón', () => {
    const c = lee('cliente-calle') as Api.Calle; poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, { ...c, cortes: [{ desde: '2026-12-24T02:00:00.000Z', hasta: '2026-12-24T06:00:00.000Z', minutos: 240 }] as never })
    const q = calleSemana(yo(), 'normal', hora.h); expect(q.cortes).toHaveLength(2); expect(q.veces).toBe(1); expect(q.horas).toBeCloseTo(4); expect(q.cubrio).toBe('Lo cubrió')
  })
  it('no dice que los cubrió todos si uno no se sabe', () => { const c = lee('cliente-calle') as Api.Calle; poner('calle', { id: ID, consulta: { periodo: 'semana', corridos: 'true' } }, { ...c, cubrio: { si: 2, no: 0, noSeSabe: 1 } }); expect(calleSemana(yo(), 'normal', hora.h)).toMatchObject({ todos: false, cubrio: 'Cubrió 2 de 3' }) })
  it('el que sigue cuenta desde que empezó', () => { poner('flota', {}, flota({ estado: 'aviso', situacion: { ...FICHA.sistema.situacion, calle: 'sin_luz' } }, [alerta({ asunto: 'apagon', titulo: 'Sin red eléctrica', desde: new Date(Date.parse(TS) - 30 * 60_000).toISOString() })])); publicar(); expect(estadoPropio(yo(), 'normal')).toBe('sinluz'); expect(avisoDe(yo(), 'sinluz', hora.h)).toMatchObject({ titulo: 'Sin red eléctrica', lado: 'dura' }); expect(avisoDe(yo(), 'sinluz', hora.h)!.detalle).toMatch(/^Hoy, .*, lleva 30 min$/); expect(calleSemana(yo(), 'sinluz', hora.h).cortes.at(-1)).toMatchObject({ dia: hora.dia, hasta: 24 }) })
})
describe('qué pasa', () => {
  it('una falla que no es de un string ni para el inversor no culpa a los paneles', () => { poner('flota', {}, flota({ estado: 'falla' }, [alerta({})])); publicar(); expect(estadoPropio(yo(), 'normal')).toBe('falla'); expect(malo(yo(), 'falla')).toBeNull(); expect(avisoDe(yo(), 'falla', hora.h)).toMatchObject({ tono: 'mal', titulo: 'El inversor reporta una falla', lado: { hace: 'pedir' } }) })
  it('si ya se pidió la revisión, no se ofrece otra vez', () => { poner('flota', {}, flota({ estado: 'falla' }, [alerta({})])); poner('solicitudes', { id: ID }, [{ tipo: 'problema', estado: 'enviada' }] as never); publicar(); expect(avisoDe(yo(), 'falla', hora.h)!.lado).toBeNull() })
  it('con el Link en línea no se manda a mirar el wifi', () => { const a = alerta({ asunto: 'sin_conexion', gravedad: 'aviso', titulo: 'No podemos leer el inversor', accion: 'esperar' }); poner('flota', {}, flota({ estado: 'sin_conexion' }, [a])); publicar(); expect(avisoDe(yo(), 'sindatos', hora.h)).toMatchObject({ titulo: 'No podemos leer el inversor', lado: null }) })
  it('a mirar el wifi solo se manda cuando el Link tuvo tiempo de volver', () => {
    const con = (monitoreo: object) => { poner('fichaSistema', { id: ID }, { ...FICHA, sistema: { ...FICHA.sistema, monitoreo: { ...FICHA.sistema.monitoreo!, ...monitoreo } } }); poner('flota', {}, flota({ estado: 'sin_conexion' })); publicar(); return avisoDe(yo(), 'sindatos', hora.h) }
    expect(con({ enLinea: false, volviendo: true })).toMatchObject({ titulo: 'Volviendo a conectar', lado: null })
    expect(con({ enLinea: true })).toMatchObject({ titulo: 'Esperando lecturas', lado: null })
    expect(con({ enLinea: false })).toMatchObject({ titulo: 'Tu Link no responde', lado: { hace: 'mirar' } })
  })
  it('en la lista, una garantía por vencer no pide revisión', () => { poner('flota', {}, flota({}, [alerta({}), alerta({ id: '22222222-2222-4222-8222-222222222222', asunto: 'garantia', gravedad: 'info', titulo: 'Garantía por vencer' })])); publicar(); expect(avisosAbiertos().map((a) => [a.titulo, a.pedir])).toEqual([['El inversor reporta una falla', true], ['Garantía por vencer', false]]) })
  it('sin nada abierto no hay aviso; un contrato por vencer tampoco lo es', () => { expect(avisoDe(yo(), 'normal', hora.h)).toBeNull(); poner('flota', {}, flota({}, [alerta({ asunto: 'contrato', gravedad: 'aviso' })])); publicar(); expect(avisoDe(yo(), 'normal', hora.h)).toBeNull() })
  it('una casa que nunca ha leído lo dice y esconde lo que no tendría cifra', () => { expect(haLeido(yo())).toBe(true); poner('fichaSistema', { id: ID }, { ...FICHA, lectura: null, sistema: { ...FICHA.sistema, monitoreo: null } }); poner('flota', {}, flota({ estado: 'sin_datos', ultimaLectura: null, monitoreo: null })); publicar(); expect(haLeido(yo())).toBe(false); expect(avisoDe(yo(), 'sindatos', hora.h)).toMatchObject({ titulo: 'Aún sin Electsun Link', lado: null }) })
})
describe('el clima', () => {
  it('sale del sector, con lo que se espera del techo y su margen', () => { const c = climaDe(yo(), hora.h); expect(c).toMatchObject({ temp: 27, humedad: 75, nubes: 15, rumbo: 105 }); expect(c.cielo).toBe('noche'); expect(c.dias).toHaveLength(7); expect(c.dias[0]).toMatchObject({ nombre: 'Hoy' }); expect(c.dias[1]!.kwh! + c.dias[1]!.mas).toBeGreaterThan(c.dias[1]!.kwh!); expect(c.horas[0]!.h).toBe(Math.floor(hora.h) + 1) })
  it('sin pronóstico, todo ausente', () => { poner('clima', { id: ID }, { ...(lee('cliente-clima') as Api.Clima), motivo: 'sin_clima', ahora: null, horas: [], dias: [] } as never); expect(climaDe(yo(), hora.h)).toMatchObject({ temp: null, nubes: null, horas: [], dias: [] }) })
})
describe('servicio y papeles', () => {
  it('primero lo que espera respuesta, y el menú lo cuenta', () => { for (const [r, f] of [['cotizaciones', 'cotizaciones'], ['facturas', 'facturas'], ['documentos', 'documentos'], ['visitas', 'visitas']] as const) poner(r, { id: ID }, lee(`cliente-${f}`)); const P = papelesDe(yo())!; expect(P[0]).toMatchObject({ t: 'Cotización', e: 'Espera tu respuesta', i: 'RD$ 10,620' }); expect(P.find((p) => p.t === 'Factura')).toMatchObject({ e: 'Pagada' }); expect(P.some((p) => p.t === 'Informe')).toBe(true); expect(cuentasMenu('cliente', hora.h)).toMatchObject({ cotizaciones: 1 }) })
  it('la visita dice día y tramo; sin ella, cuándo toca; sin nada, nada', () => {
    expect(citaDe(yo())).toBeNull(); poner('proximaVisita', { id: ID }, { visita: null, toca: '2027-02-12' }); expect(citaDe(yo())).toMatchObject({ mes: 'feb', dia: '12', titulo: 'Toca mantenimiento' })
    const v = { id: ID, dia: '2026-12-28', dicho: { desde: 720, hasta: 1440 }, estado: 'puesta', tecnico: 'Persona', con: [], motivos: ['Mantenimiento'], confirmada: false, llega: null } as never
    poner('proximaVisita', { id: ID }, { visita: v, toca: null }); expect(citaDe(yo())).toEqual({ mes: 'dic', dia: '28', titulo: 'Lunes, por la tarde', detalle: 'Mantenimiento, con Persona', confirma: true })
  })
})
