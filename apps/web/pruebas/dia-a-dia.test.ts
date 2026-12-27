/** Lo que pide hacer algo hoy, lo que se le dijo al cliente y el corte: qué se cuenta, cómo se dice y qué no se da por hecho. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Api, RUTAS } from '@electsun/contratos'
import { cuentasMenu } from '../src/datos/app.ts'
import { enCero, marca, minutosDe, planDe, REVISADO, voltios, type Hecho, type PlanCorte } from '../src/datos/corte.ts'
import { alrededor, enPalabras, enPunto, MANANA, TARDE } from '../src/datos/dicho.ts'
import { FLOTA } from '../src/datos/flota.ts'
import { mediaRinde, pideHoy, type Contrato, type Cotizacion, type Factura } from '../src/datos/negocio.ts'
import { entiende } from '../src/fuentes/real/api.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const F0 = Api.Flota.parse(lee('tecnico-flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), YO = F0.agenda.find((v) => v.tecnicoId)!.tecnicoId!
function entra() { arrancar({ pedir: () => new Promise(() => {}) } as never, { id: YO, nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, F0); ponerAhora(Date.parse(FICHA.lectura!.ts) + 1000) }
afterEach(parar)

describe('lo que se le dijo al cliente', () => {
  it('se dice como lo diría una persona', () => expect([MANANA, TARDE, alrededor(10.1), enPunto(13), { desde: 8, hasta: 11 }].map((t) => enPalabras(t).replace(/\s/g, ' '))).toEqual(['por la mañana', 'por la tarde', '≈ 10 am', 'a la 1 pm', 'de 8 am a 11 am']))
})
describe('lo de hoy', () => {
  it('cotizaciones: lo que falta enviar y lo que vence en cinco días', () => { const c = (estado: string, vence: number) => pideHoy.cotizacion({ estado, vence } as Cotizacion); expect([c('borrador', 20), c('enviada', 5), c('enviada', 6), c('aceptada', 1)]).toEqual([true, true, false, false]) })
  it('facturas: más de 30 días sin pagar', () => { const f = (emitida: number, pagada: number | null) => pideHoy.factura({ emitida, pagada } as Factura); expect([f(-31, null), f(-30, null), f(-90, -2)]).toEqual([true, false, false]) })
  it('contratos: a 30 días de vencer', () => expect([30, 31].map((vence) => pideHoy.contrato({ vence } as Contrato))).toEqual([true, false]))
  it('el menú cuenta lo que está mal ahora (sin Electsun Link no hay de qué avisar), y nada antes de que llegue la flota', () => { expect(cuentasMenu('tecnico', 12)).toEqual({ visitas: 0, cotizaciones: 0 }); entra(); expect(cuentasMenu('tecnico', hora.h).alertas).toBe(FLOTA.filter((x) => x.estado !== 'bien' && !x.sinLink).length) })
})
describe('la media de una semana', () => {
  it('solo con los días leídos', () => expect(mediaRinde([9, 0.8, null, 1, NaN, 0.9, null, null])).toBeCloseTo(0.9))
  it('con dos días no hay media', () => expect(mediaRinde([1, null, null, null, null, null, 1])).toBeNull())
})
describe('el corte', () => {
  const T0 = 1_000_000, plan = (): PlanCorte => { entra(); return planDe(['fusible_3', 'bornes_ok'], FLOTA.find((q) => q.id === FICHA.sistema.id)!)! }
  it('sigue siendo una propuesta: nadie lo ha revisado', () => expect(REVISADO).toBeNull())
  it('la tensión que no se sabe no se supone', () => { entra(); const x = FLOTA.find((q) => q.id === FICHA.sistema.id)!, v = voltios(x); expect([v.calle, v.bat]).toEqual([null, null]) })
  const todo = (k: PlanCorte, min: number, extra: Partial<Hecho> = {}): Hecho => ({ previo: Object.fromEntries(k.previos.map((q) => [q.id, 1])), abierto: Object.fromEntries(k.abre.map((a) => [a.id, 1])), cerrado: {}, abiertoMs: T0, esperaMin: min, pruebas: [], ...extra })
  const V = (ms: number, ok = true) => ({ q: 'vivo' as const, ok, h: 1, ms }), M = (en: string, v: number, ms: number) => ({ q: 'mide' as const, en: en as 'dc', v, h: 1, ms })
  it('solo está en cero con todo abierto, la espera cumplida y el multímetro probado antes y después', () => {
    const k = plan(), d = k.sitios[0]!, min = minutosDe(k, todo(k, 5))!, ya = T0 + min * 60e3 + 1, bien = [V(ya), M(d, 0, ya + 1), V(ya + 2)]
    expect(enCero(k, todo(k, 5, { pruebas: bien }), d)).toBe(true)
    expect(enCero(k, todo(k, 5, { pruebas: bien.slice(0, 2) }), d)).toBe(false)
    expect(enCero(k, todo(k, 5, { pruebas: [V(T0), M(d, 0, T0 + 1), V(T0 + 2)] }), d)).toBe(false)
    expect(enCero(k, todo(k, 5, { pruebas: bien, abierto: {} }), d)).toBe(false)
    expect(enCero(k, todo(k, 5, { pruebas: bien, cerrado: { [k.abre[0]!.id]: 2 } }), d)).toBe(false)
  })
  it('con tensión en un sitio no se toca ninguno, y si el multímetro falla no vale lo de antes', () => {
    const k = plan(), [a, b] = k.sitios as ['dc', 'bat'], ya = T0 + 60 * 60e3, t = todo(k, 5, { pruebas: [V(ya), M(a, 0, ya + 1), M(b, 51, ya + 2), V(ya + 3)] })
    expect(enCero(k, t, a)).toBe(false); expect(marca({ ...t, pruebas: [...t.pruebas, V(ya + 4, false)] }, a)).toBeNull()
  })
})
describe('un servidor más nuevo que la app', () => {
  const f = lee('tecnico-flota') as { sistemas: object[] }, mas = { ...f, nuevo: 1, sistemas: f.sistemas.map((s) => ({ ...s, otro: 'x' })) }
  it('quita lo que no conoce y lo dice, sin dejar la app fuera', () => { const di = vi.spyOn(console, 'error').mockImplementation(() => {}); expect(entiende(RUTAS.flota.salida, mas, 'flota')).toEqual(entiende(RUTAS.flota.salida, f, 'flota')); expect(di).toHaveBeenCalledOnce(); expect(di.mock.calls[0]![0]).toContain('sistemas.otro'); di.mockRestore() })
  it('lo que falta sí es un error', () => { const di = vi.spyOn(console, 'error').mockImplementation(() => {}), { sistemas: _s, ...sin } = mas; expect(() => entiende(RUTAS.flota.salida, sin, 'flota')).toThrow(); di.mockRestore() })
})
