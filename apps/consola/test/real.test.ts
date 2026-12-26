import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import type { Vista } from '../src/datos'
import { dicho, entradas, leer, nombreDe, probadas } from '../src/real/leido'

const AHORA = Date.parse('2026-01-01T12:00:00Z'), hace = (s: number) => new Date(AHORA - s * 1000).toISOString()
const perfil = cargarPerfiles().find((p) => p.id === 'luxpower-lxp')!
const vista = (valores: Vista['valores']) => ({ ritmoS: 5, valores }) as unknown as Vista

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
    // De noche siguen siendo las que dieron de día.
    expect(entradas(l, new Set([1, 2])).map((e) => [e.k, e.w])).toEqual([[1, 1600], [2, 0]])
  })

  it('se dice como se lee', () => {
    const l = leer(vista({ 'bateria.potencia': { valor: -1060, ts: hace(1) }, 'red.potencia': { valor: 340, ts: hace(1) }, 'bateria.soc': { valor: 64, ts: hace(1) }, 'inversor.estado': { valor: 'descargando', ts: hace(1) }, 'pv.2.tension': { valor: 241, ts: hace(1) } }), perfil, AHORA), d = (k: string, largo = false) => dicho(l.de(k)!, largo)
    expect([d('bateria.potencia'), d('bateria.potencia', true), d('red.potencia', true), d('bateria.soc'), d('pv.2.tension')]).toEqual(['1.1 kW', '1.1 kW cargando', '340 W comprando', '64%', '241.0 V'])
    expect([nombreDe('pv.2.tension'), nombreDe('red.1.tension'), nombreDe('bateria.soc')]).toEqual(['Tensión 2', 'Tensión de red 1', 'Carga de la batería'])
  })

  it('las velocidades probadas salen de lo que pasa por el cable desde que busca', () => {
    const i = (s: number, baudios: number, responde: unknown = null) => ({ t: AHORA - s * 1000, pide: { baudios }, responde })
    expect(probadas([i(1, 19200, {}), i(3, 9600), i(5, 9600), i(90, 115200)], AHORA - 20_000)).toEqual([{ baudios: 9600, veces: 2, contesto: false, ahora: false }, { baudios: 19200, veces: 1, contesto: true, ahora: true }])
  })
})
