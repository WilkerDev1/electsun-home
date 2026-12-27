import { describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { abre, decidir, horaDe, paraSystemd, quedan, type Estado, type Salud } from './relevo.ts'

const MIN = 60_000, T0 = Date.parse('2026-12-27T12:00:00Z')
/** Mira cada medio minuto lo que se le diga. */
function pasar(e: Estado, minutos: number, salud: Salud | ((m: number) => Salud)): Estado[] {
  const todo: Estado[] = []
  for (let i = 1; i <= minutos * 2; i++) { e = decidir(e, typeof salud === 'string' ? salud : salud(i / 2), e.visto + MIN / 2); todo.push(e) }
  return todo
}
const nuevo = (): Estado => ({ fase: 'normal', caidoMs: 0, visto: T0 })

describe('cuándo toma el relevo', () => {
  it('a los dos minutos, la página; a la media hora, y no antes, atiende', () => {
    const f = pasar(nuevo(), 31, 'mal').map((x) => x.fase)
    expect([f.indexOf('espera') / 2 + 0.5, f.indexOf('relevo') / 2 + 0.5]).toEqual([2, 30])
  })
  it('si vuelve antes, no ha pasado nada, y la cuenta empieza de cero', () => {
    const e = pasar(nuevo(), 29, 'mal').at(-1)!
    expect(e.fase).toBe('espera')
    const vuelto = decidir(e, 'bien', e.visto + MIN / 2)
    expect(vuelto).toMatchObject({ fase: 'normal', caidoMs: 0 })
    expect(pasar(vuelto, 29, 'mal').some((x) => x.fase === 'relevo')).toBe(false)
  })
  it('un reinicio o una actualización de un minuto no se nota', () => {
    expect(pasar(nuevo(), 20, (m) => (m % 5 < 1.5 ? 'mal' : 'bien')).every((x) => x.fase === 'normal')).toBe(true)
  })
  it('sin internet aquí no se culpa al otro: ese rato no cuenta', () => {
    expect(pasar(nuevo(), 120, 'aislado').every((x) => x.fase === 'normal' && x.caidoMs === 0)).toBe(true)
    const e = pasar(nuevo(), 20, 'mal').at(-1)!, tras = pasar(e, 60, 'aislado').at(-1)!
    expect(tras).toMatchObject({ fase: 'espera', caidoMs: 20 * MIN })
    expect(pasar(tras, 10, 'mal').at(-1)!.fase).toBe('relevo')
  })
  it('si este equipo estuvo apagado, ese rato tampoco', () => {
    expect(decidir({ fase: 'normal', caidoMs: MIN, visto: T0 }, 'mal', T0 + 8 * 60 * MIN)).toMatchObject({ fase: 'normal', caidoMs: MIN })
  })
  it('una vez que atiende no se va solo, aunque el otro vuelva: aquí hay cosas nuevas', () => {
    const e = { ...pasar(nuevo(), 30, 'mal').at(-1)!, desde: 'x', copia: 'y' }
    expect(pasar(e, 60, 'bien').at(-1)).toMatchObject({ fase: 'relevo', desde: 'x', copia: 'y' })
  })
})

describe('qué copias se guardan', () => {
  const nombre = (t: number) => `electsun-${new Date(t).toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '')}.tar.gz`
  it('todas las de un día, una por día de dos semanas y una por semana de dos meses', () => {
    const DIA = 86_400_000, todas = Array.from({ length: 100 * 6 }, (_, i) => nombre(T0 - i * 4 * 3_600_000)), si = [...quedan(todas, new Date(T0))].map((n) => (T0 - Date.parse(horaDe(n)!)) / DIA)
    expect(si.filter((d) => d < 1).length).toBe(6)
    expect(new Set(si.filter((d) => d < 14).map((d) => Math.floor(d))).size).toBe(14)
    expect(si.filter((d) => d >= 14).length).toBeGreaterThanOrEqual(6)
    expect(Math.max(...si)).toBeLessThan(60)
    expect(si.length).toBeLessThan(35)
  })
  it('lo que no es una copia ni se cuenta, y las tres últimas se quedan por viejas que sean', () => {
    const viejas = [400, 300, 200, 100].map((d) => nombre(T0 - d * 86_400_000))
    expect([...quedan([...viejas, 'notas.txt', '.llegando'], new Date(T0))].sort()).toEqual(viejas.slice(1).sort())
  })
})

describe('si el principal responde', () => {
  it('con la base caída no vale, aunque a quien no trae llave le conteste', async () => {
    let base = true
    const s = createServer((q, r) => { const c = q.headers.authorization && !base ? 500 : 401; r.writeHead(c, { 'content-type': 'application/json' }); r.end('{}') })
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok))
    const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}`
    expect(await abre(url)).toBe(true)
    base = false
    expect(await abre(url)).toBe(false)
    s.close(); s.closeAllConnections()
    expect(await abre(url)).toBe(false)
  })
})

it('un ajuste llega a la app tal cual, lleve lo que lleve', () => {
  expect(paraSystemd(`a'b c%d#e`)).toBe(`"a'b c%d#e"`)
  expect(paraSystemd('a"b\\c$d`e')).toBe('"a\\"b\\\\c\\$d\\`e"')
})
