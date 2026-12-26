import { describe, expect, it } from 'vitest'
import { cieloDe, contraste, faseDe, FASES, rgb, sobre, temaDe, tokens, type ColorTema, type RGB } from '../src/index.ts'

const alturas = Array.from({ length: 1801 }, (_, i) => i / 10 - 90).flatMap((a) => (Math.abs(a) < 10 ? [a, a + 0.03, a + 0.06] : [a]))

/** El peor contraste de un color en toda la vida del cielo, y dónde ocurre. */
function peor(color: ColorTema, fondos: (altura: number) => RGB[]) {
  let min = { c: 99, altura: 0 }
  for (const altura of alturas) {
    const tinta = rgb(temaDe(faseDe(altura))[color])
    for (const f of fondos(altura)) { const c = contraste(tinta, f); if (c < min.c) min = { c, altura } }
  }
  return min
}
const cielo = (a: number) => { const c = cieloDe(a); return [c.cenit, c.medio, c.suelo, c.horizonte] }
const superficies = (a: number) => {
  const t = temaDe(faseDe(a))
  return cielo(a).flatMap((f) => { const s = sobre(t.superficie, f); return [s, sobre(t.hundido, s)] }).concat([rgb(t.superficieAlta), sobre(t.hundido, rgb(t.superficieAlta))])
}

const elegidos = (a: number) => { const t = temaDe(faseDe(a)); return cielo(a).map((f) => sobre(t.elegido, sobre(t.hundido, sobre(t.superficie, f)))) }

describe('contraste AA a cualquier hora', () => {
  it.each(['tinta', 'tinta2'] as const)('%s se lee sobre el cielo y sobre las superficies', (c) => {
    expect(peor(c, cielo)).toSatisfy((x: { c: number }) => x.c >= 4.5)
    expect(peor(c, superficies)).toSatisfy((x: { c: number }) => x.c >= 4.5)
    expect(peor(c, elegidos)).toSatisfy((x: { c: number }) => x.c >= 4.5)
  })
  it('la pastilla puesta directamente sobre el cielo se lee', () => {
    expect(peor('tinta2', (a) => cielo(a).map((f) => sobre(temaDe(faseDe(a)).pastilla, f)))).toSatisfy((x: { c: number }) => x.c >= 4.5)
  })
  it.each(['bien', 'atencion', 'critico'] as const)('%s se lee sobre las superficies', (c) => {
    expect(peor(c, superficies)).toSatisfy((x: { c: number }) => x.c >= 4.5)
  })
  it('el foco se distingue en todo el cielo (3:1)', () => {
    expect(peor('foco', cielo)).toSatisfy((x: { c: number }) => x.c >= 3)
  })
  it.each(['produccion', 'bateria'] as const)('la curva (%s) se distingue donde se dibuja, de medio cielo al horizonte (3:1)', (c) => {
    expect(peor(c, (a) => { const x = cieloDe(a); return [x.medio, x.horizonte] })).toSatisfy((x: { c: number }) => x.c >= 3)
  })
  it.each(['produccion', 'bateria', 'calle'] as const)('%s se distingue sobre las superficies (3:1)', (c) => {
    expect(peor(c, superficies)).toSatisfy((x: { c: number }) => x.c >= 3)
  })
  it('el texto del botón se lee sobre el botón', () => {
    for (const f of FASES) expect(contraste(rgb(temaDe(f).accion), rgb(temaDe(f).sobreAccion))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('cielo', () => {
  it('cambia sin saltos dentro de cada fase', () => {
    for (let a = -89; a < 89; a += 0.25) {
      if (faseDe(a) !== faseDe(a + 0.25)) continue
      const x = cieloDe(a), y = cieloDe(a + 0.25)
      for (const k of ['cenit', 'medio', 'horizonte', 'suelo'] as const) for (const i of [0, 1, 2] as const) expect(Math.abs(x[k][i] - y[k][i])).toBeLessThan(9)
    }
  })
  it('las cuatro fases cubren todas las alturas', () => {
    expect([90, 7, 0, -1.1, -5, -10, -50].map(faseDe)).toEqual(['dia', 'dia', 'dorada', 'dorada', 'crepusculo', 'crepusculo', 'noche'])
    expect(tokens.cielos[0]!.altura).toBe(-90)
  })
})
