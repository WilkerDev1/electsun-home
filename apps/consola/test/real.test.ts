import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import type { DiaReal, Vista } from '../src/datos'
import { calidad } from '../src/equipos/LinkPorDentro'
import { dicho, entradas, hoyDe, leer, lineas, nombreDe, paciencia, probadas, ratos, trozos, type Rato } from '../src/real/leido'

const AHORA = Date.parse('2026-01-01T12:00:00Z'), hace = (s: number) => new Date(AHORA - s * 1000).toISOString()
const PERFILES = cargarPerfiles(), perfil = PERFILES.find((p) => p.id === 'luxpower-lxp')!, ZONA = 'America/Santo_Domingo'
const vista = (valores: Vista['valores']) => ({ ritmoS: 5, valores }) as unknown as Vista
/** Todo leído hace `s` segundos. */
const de = (v: Record<string, number | string>, s = 1) => leer(vista(Object.fromEntries(Object.entries(v).map(([k, valor]) => [k, { valor, ts: hace(s) }]))), perfil, AHORA)

describe('lo que dice el inversor de verdad', () => {
  it('lo que no se ha leído no está: ni cero ni inventado', () => {
    const l = leer(vista({}), perfil, AHORA)
    expect([l.de('pv.potencia'), l.n('bateria.soc'), l.todos, entradas(l, new Set())]).toEqual([null, null, [], []])
    expect(leer(null, null, AHORA).todos).toEqual([])
    expect(leer(undefined, null, AHORA).n('red.potencia')).toBeNull()
  })

  it('lo viejo se sabe viejo, y lo que se lee cada minuto tiene más margen', () => {
    const l = leer(vista({ 'bateria.soc': { valor: 50, ts: hace(6) }, 'pv.1.potencia': { valor: 900, ts: hace(45) }, 'bateria.temperatura': { valor: 30, ts: hace(45) }, 'bateria.ciclos': { valor: 12, ts: hace(400) } }), perfil, AHORA)
    expect(['bateria.soc', 'pv.1.potencia', 'bateria.temperatura', 'bateria.ciclos'].map((k) => l.de(k)!.viejo)).toEqual([false, true, false, true])
  })

  it('lo que se deduce de otras cosas lleva «≈»; sumar las entradas o las fases sigue siendo leerlo', () => {
    const dice = (id: string, clave: string, valor: number) => dicho(leer(vista({ [clave]: { valor, ts: hace(1) } }), PERFILES.find((p) => p.id === id)!, AHORA).de(clave)!)
    expect(['huawei-sun2000', 'solis-s6-gr1p'].map((id) => dice(id, 'carga.potencia', 1500))).toEqual(['≈ 1.5 kW', '≈ 1.5 kW'])
    expect(dice('luxpower-lxp', 'pv.potencia', 1500)).toBe('1.5 kW')
    // En un WeCo la casa es lo que se mide en sus dos salidas; la corriente, en cambio, la saca él de los vatios.
    expect([dice('weco-xts', 'carga.potencia', 1500), dice('weco-xts', 'crudo.red.1.corriente', 4)]).toEqual(['1.5 kW', '≈ 4'])
  })

  it('solo está verificado lo que se comprobó con un equipo, y una suma vale lo que valga lo peor de ella', () => {
    const v = vista({ 'pv.1.potencia': { valor: 900, ts: hace(1) }, 'pv.potencia': { valor: 1800, ts: hace(1) } })
    expect(leer(v, perfil, AHORA).todos.map((d) => d.verificado)).toEqual([false, false])
    const probado = (...claves: string[]) => ({ ...perfil, registros: perfil.registros.map((r) => (claves.includes(r.clave) ? { ...r, confianza: 'equipo_real' as const } : r)) })
    expect(leer(v, probado('pv.1.potencia'), AHORA).todos.map((d) => d.verificado)).toEqual([true, false])
    expect(leer(v, probado('pv.1.potencia', 'pv.2.potencia', 'pv.3.potencia'), AHORA).todos.map((d) => d.verificado)).toEqual([true, true])
    expect(leer(v, null, AHORA).todos.every((d) => !d.verificado)).toBe(true)
  })

  it('una boca vacía del inversor no es un grupo de paneles', () => {
    const l = leer(vista({ 'pv.1.tension': { valor: 320, ts: hace(1) }, 'pv.1.corriente': { valor: 5, ts: hace(1) }, 'pv.2.tension': { valor: 0, ts: hace(1) }, 'pv.2.potencia': { valor: 0, ts: hace(1) } }), perfil, AHORA)
    expect(entradas(l, new Set()).map((e) => [e.k, e.w])).toEqual([[1, 1600]])
    // Ni unos vatios sueltos sin voltaje.
    expect(entradas(de({ 'pv.3.tension': 0, 'pv.3.corriente': 0, 'pv.3.potencia': 150 }), new Set())).toEqual([])
    // De noche siguen siendo las que dieron de día.
    expect(entradas(l, new Set([1, 2])).map((e) => [e.k, e.w])).toEqual([[1, 1600], [2, 0]])
  })

  it('se dice como se lee', () => {
    const l = leer(vista({ 'bateria.potencia': { valor: -1060, ts: hace(1) }, 'red.potencia': { valor: 340, ts: hace(1) }, 'bateria.soc': { valor: 64, ts: hace(1) }, 'inversor.estado': { valor: 'descargando', ts: hace(1) }, 'pv.2.tension': { valor: 241, ts: hace(1) } }), perfil, AHORA), d = (k: string, largo = false) => dicho(l.de(k)!, largo)
    expect([d('bateria.potencia'), d('bateria.potencia', true), d('red.potencia', true), d('bateria.soc'), d('pv.2.tension')]).toEqual(['1.1 kW', '1.1 kW cargando', '340 W importando', '64%', '241.0 V'])
    expect([nombreDe('pv.2.tension'), nombreDe('red.1.tension'), nombreDe('bateria.soc')]).toEqual(['Tensión 2', 'Tensión de red 1', 'Carga de la batería'])
  })

  it('las velocidades probadas salen de lo que pasa por el cable desde que busca', () => {
    const i = (s: number, baudios: number, responde: unknown = null) => ({ t: AHORA - s * 1000, pide: { baudios }, responde })
    expect(probadas([i(1, 19200, {}), i(3, 9600), i(5, 9600), i(90, 115200)], AHORA - 20_000)).toEqual([{ baudios: 9600, veces: 2, contesto: false, ahora: false }, { baudios: 19200, veces: 1, contesto: true, ahora: true }])
  })

  it('lo de hoy: el gasto se deduce de los demás, y si falta uno no hay cuenta', () => {
    const e = { 'energia.hoy.pv': 20, 'energia.hoy.importada': 3, 'energia.hoy.exportada': 8, 'energia.hoy.cargaBateria': 4, 'energia.hoy.descargaBateria': 1 }
    const h = hoyDe(de(e), ZONA, true)
    expect([h.producido?.valor, h.vendido?.valor, h.gastado?.valor, h.deducido]).toEqual([20, 8, 12, true])
    const { 'energia.hoy.exportada': _, ...sinVenta } = e
    expect([hoyDe(de(sinVenta), ZONA, true).gastado, hoyDe(de(sinVenta), ZONA, true).vendido]).toEqual([null, null])
    // Sin batería sus dos contadores no hacen falta, y si el inversor cuenta el gasto, vale el suyo.
    expect(hoyDe(de({ 'energia.hoy.pv': 20, 'energia.hoy.importada': 3, 'energia.hoy.exportada': 8 }), ZONA, false).gastado?.valor).toBe(15)
    expect(hoyDe(de({ ...e, 'energia.hoy.carga': 11.4 }), ZONA, true)).toMatchObject({ gastado: { valor: 11.4 }, deducido: false })
    // Lo que se leyó ayer no es de hoy.
    expect(hoyDe(de(e, 9 * 3600), ZONA, true)).toMatchObject({ producido: null, gastado: null })
  })

  it('las líneas de la calle y de la casa, estén con nombre o en crudo; la casa, por donde cuelgue', () => {
    const weco = PERFILES.find((p) => p.id === 'weco-xts')!, l = de({ 'red.1.tension': 121, 'red.2.tension': 120, 'crudo.red.1.corriente': 4.2, 'crudo.red.2.potencia': -300, 'respaldo.tension': 119, 'crudo.respaldo.1.corriente': 6, 'crudo.respaldo.2.tension': 0, 'crudo.respaldo.2.corriente': 0 })
    const v = (x: ReturnType<typeof lineas>) => x.map((y) => [y.k, y.v?.valor, y.a?.valor, y.w?.valor])
    expect(v(lineas(l, weco, 'calle'))).toEqual([[1, 121, 4.2, undefined], [2, 120, undefined, -300]])
    expect(v(lineas(l, weco, 'casa'))).toEqual([[1, 119, 6, undefined]])
    expect(lineas(de({}), weco, 'calle')).toEqual([])
  })

  it('la curva acaba en lo que se lee ahora, y lo que falta la parte en dos', () => {
    const t0 = AHORA / 1000 - 7200, q = (i: number, pv: number | null) => ({ t: t0 + i * 300, pv, carga: 500, red: 0, bateria: null, soc: 80 }), dia: DiaReal = { fecha: '2026-01-01', tramoSegundos: 300, mayor: 2000, entradas: [1], puntos: [q(0, 1000), q(1, 1100), q(6, 1200), q(7, null), q(8, 1300)] }
    const p = ratos(dia, de({ 'pv.potencia': 1400 }), { dia: '2026-01-01' })
    expect(p.at(-1)).toEqual({ t: AHORA / 1000 - 1, pv: 1400, carga: null, red: null, soc: null, punta: true })
    expect(trozos(p, 'pv').map((x) => x.map((y) => y.w))).toEqual([[1000, 1100], [1200], [1300], [1400]])
    // Ni la de otro día, ni lo viejo como si fuera de ahora.
    expect(ratos(dia, de({ 'pv.potencia': 1400 }, 600), { dia: '2026-01-02' })).toEqual([])
    expect(trozos([] as Rato[], 'pv')).toEqual([])
  })

  it('se espera dos vueltas y media antes de decir que se ha callado', () => {
    expect([2, 5, 10, 60].map(paciencia)).toEqual([20_000, 20_000, 25_000, 150_000])
  })

  it('la señal se dice con palabras, y el Bluetooth aguanta con menos que la Wi-Fi', () => {
    expect([-55, -70, -71, -85, -86, -93, -94].map((x) => calidad('bluetooth', x).dicho)).toEqual(['Buena', 'Buena', 'Regular', 'Regular', 'Justa', 'Justa', 'A punto de cortarse'])
    expect([calidad('bluetooth', -67).barras, calidad('bluetooth', -99).barras, calidad('wifi', -67)]).toEqual([4, 1, { barras: 3, dicho: 'Regular' }])
  })
})
