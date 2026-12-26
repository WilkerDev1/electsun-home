import { CATALOGO, equipo } from '@electsun/catalogo'
import { describe, expect, it } from 'vitest'
import { bateriaNueva, energiaGuardada, fichaBateria, limites, mover, ocvCelda } from '../src/bateria.ts'
import { corriente, curva, mejorPunto, panelDe, puntoRecortado } from '../src/panel.ts'
import { apagones, red } from '../src/red.ts'
import { clima } from '../src/clima.ts'
import { deFecha } from '../src/tiempo.ts'

describe('panel', () => {
  const p = panelDe(equipo('eq-mod-cs-590')!)
  // Un diodo ajustado a la ficha y comprobado con pvlib: G, T, Pmp, Vmp, Voc, Isc.
  it.each([[1000, 25, 591.7, 43.0, 51.4, 14.42], [800, 45, 444.9, 40.28, 48.37, 11.64], [200, 30, 113.1, 41.04, 47.58, 2.89], [1000, 65, 519.7, 37.61, 46.26, 14.69]])(
    'a %d W/m² y %d °C se parece al modelo de un diodo', (g, t, pmp, vmp, voc, isc) => {
      const c = curva(p, g, t, 1, 1)
      expect(Math.abs(c.vmp * c.imp / pmp - 1)).toBeLessThan(0.03)
      expect(Math.abs(c.vmp / vmp - 1)).toBeLessThan(0.04)
      expect(Math.abs(c.voc / voc - 1)).toBeLessThan(0.02)
      expect(Math.abs(c.isc / isc - 1)).toBeLessThan(0.02)
    })

  it('todos los paneles del catálogo dan su potencia nominal', () => {
    for (const e of CATALOGO.filter((x) => x.type === 'panel')) {
      const c = curva(panelDe(e), 1000, 25, 1, 1)
      expect(Math.abs(c.vmp * c.imp / e.powerW! - 1), e.id).toBeLessThan(0.01)
      expect(corriente(c, c.vmp), e.id).toBeCloseTo(c.imp, 3)
    }
  })

  it('el seguidor respeta su corriente y, al recortar, sube la tensión', () => {
    const c = curva(p, 1000, 45, 8, 1)
    const libre = mejorPunto(c, { vMin: 120, vMax: 500, iMax: 25 })
    const corto = mejorPunto(c, { vMin: 120, vMax: 500, iMax: 10 })
    expect(corto.i).toBeLessThanOrEqual(10.001)
    expect(corto.v).toBeGreaterThan(libre.v)
    const r = puntoRecortado(c, libre, 1500)
    expect(r.v * r.i).toBeCloseTo(1500, 6)
    expect(r.v).toBeGreaterThan(libre.v)
    expect(r.v).toBeLessThan(c.voc)
    expect(Math.abs(corriente(c, r.v) - r.i)).toBeLessThan(0.02)
  })
})

describe('batería', () => {
  const f = fichaBateria(equipo('eq-bat-hinaess-16k')!, 1)
  it('tiene meseta LFP y siempre crece con la carga', () => {
    expect(ocvCelda(0.8) - ocvCelda(0.3)).toBeLessThan(0.07)
    for (let s = 0; s < 1; s += 0.01) expect(ocvCelda(s + 0.01)).toBeGreaterThan(ocvCelda(s))
  })
  it('guarda lo que dice su ficha', () => {
    expect(energiaGuardada(f, bateriaNueva(1, 25))).toBeGreaterThan(16.08 * 0.98)
    expect(energiaGuardada(f, bateriaNueva(1, 25))).toBeLessThan(16.08 * 1.05)
  })
  it('un ciclo completo devuelve lo que entró menos sus pérdidas', () => {
    const b = bateriaNueva(0.5, 28)
    const antes = energiaGuardada(f, b)
    let bornes = 0
    let perdida = 0
    for (let i = 0; i < 1200; i++) {
      const l = limites(f, b, 0.1, 60)
      const x = mover(f, b, i < 400 ? -Math.min(5000, l.carga) : i < 1000 ? Math.min(5000, l.descarga) : -Math.min(2000, l.carga), 60, 28)
      bornes += x.p / 60000
      perdida += x.perdida / 60000
      expect(b.soc).toBeGreaterThanOrEqual(0.1 - 1e-9)
      expect(b.soc).toBeLessThanOrEqual(1)
      expect(x.v / f.celdas).toBeGreaterThan(2.8)
      expect(x.v / f.celdas).toBeLessThan(3.55)
      expect(x.celdaMax).toBeGreaterThan(x.celdaMin)
      expect(Math.abs(x.i)).toBeLessThanOrEqual(f.iCarga * 1.001)
    }
    expect(perdida).toBeGreaterThan(0)
    expect(energiaGuardada(f, b) - antes + bornes + perdida).toBeCloseTo(0, 1)
  })
})

describe('red y clima', () => {
  it('los apagones siguen su frecuencia media y duran entre un minuto y siete horas', () => {
    const lista = Array.from({ length: 2000 }, (_, d) => apagones(7, 1.3, 20000 + d)).flat()
    expect(lista.length / 2000).toBeGreaterThan(1.15)
    expect(lista.length / 2000).toBeLessThan(1.45)
    for (const a of lista) { expect(a.fin - a.ini).toBeGreaterThanOrEqual(60); expect(a.fin - a.ini).toBeLessThanOrEqual(420 * 60) }
  })
  it('la tensión cae en la hora pico y nunca sale de lo normal', () => {
    const media = (h: number) => Array.from({ length: 60 }, (_, d) => red(3, deFecha('2026-05-01') + d * 86400 + h * 3600, true).tension).reduce((s, x) => s + x, 0) / 60
    expect(media(20.5)).toBeLessThan(media(4) - 6)
    for (let i = 0; i < 5000; i++) { const r = red(3, 1.78e9 + i * 977, true); expect(r.tension).toBeGreaterThan(212); expect(r.tension).toBeLessThan(255); expect(Math.abs(r.frecuencia - 60)).toBeLessThan(0.2); expect(r.l1 + r.l2).toBeCloseTo(r.tension) }
  })
  it('las nubes forzadas mandan: despejado deja pasar la directa y cubierto la quita', () => {
    const t = deFecha('2026-05-01') + 43200
    expect(clima(1, t, 0)).toMatchObject({ directa: 1 })
    expect(clima(1, t, 1).directa).toBe(0)
    expect(clima(1, t, 1)).toEqual(clima(1, t, 1))
  })
})
