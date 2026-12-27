/** Los sitios de la demostración tienen que poder montarse: cada string cabe en la entrada de su inversor, según las fichas del catálogo. */
import { describe, expect, it } from 'vitest'
import { equipo } from '@electsun/catalogo'
import { SITIOS } from '../src/datos/flota-demo.ts'

/** La madrugada más fría que cabe esperar en el país, y una celda a pleno sol en un techo. */
const FRIO = 10, CALOR = 70
type Panel = { voc: number; vmp: number; imp: number; isc: number; tempCoeff?: number }
type Inversor = { voc: number; voltageMPPT: string; mpptCount: number; maxPvCurrentPerMpptA?: number; maxPvShortCircuitCurrentPerMpptA?: number; maxPvCurrentsA?: number[]; maxPvShortCircuitCurrentsA?: number[] }
/** Al coeficiente de la tensión, si la ficha no lo da, se le supone el de la potencia, que es algo mayor. */
const a = (p: Panel, t: number) => 1 + ((p.tempCoeff ?? -0.3) / 100) * (t - 25)

describe('los sitios de la demostración', () => {
  it.each(SITIOS.map((s) => [s.nombre, s] as const))('%s', (_n, s) => {
    const p = equipo(s.panel) as unknown as Panel, i = equipo(s.inversor) as unknown as Inversor, [minimo, maximo] = i.voltageMPPT.match(/\d+/g)!.map(Number) as [number, number], cuantos = s.inversores?.cuantos ?? 1
    expect(s.strings.length % cuantos).toBe(0)
    for (let k = 0; k < cuantos; k++) {
      const suyos = s.strings.slice((k * s.strings.length) / cuantos, ((k + 1) * s.strings.length) / cuantos)
      for (const [mppt, L] of Map.groupBy(suyos, (x) => x[0])) {
        expect(mppt).toBeLessThanOrEqual(i.mpptCount)
        for (const [, n] of L) {
          expect(n * p.voc * a(p, FRIO), 'tensión en frío').toBeLessThanOrEqual(i.voc)
          expect(n * p.vmp * a(p, FRIO), 'trabajo en frío').toBeLessThanOrEqual(maximo)
          expect(n * p.vmp * a(p, CALOR), 'trabajo en calor').toBeGreaterThanOrEqual(minimo)
        }
        // En paralelo, las corrientes se suman, y las tensiones han de ser iguales.
        expect(new Set(L.map((x) => x[1])).size).toBe(1)
        const [trabajo, corto] = [i.maxPvCurrentPerMpptA ?? i.maxPvCurrentsA?.[mppt - 1], i.maxPvShortCircuitCurrentPerMpptA ?? i.maxPvShortCircuitCurrentsA?.[mppt - 1]]
        if (trabajo) expect(L.length * p.imp, 'corriente').toBeLessThanOrEqual(trabajo)
        if (corto) expect(L.length * p.isc, 'cortocircuito').toBeLessThanOrEqual(corto)
      }
    }
  })
  it('la planta grande: 630 paneles, y su inversor trae en la ficha con qué compararse', () => {
    const s = SITIOS.find((x) => x.clave === 'norte')!, i = equipo(s.inversor) as unknown as Inversor
    expect(s.strings.reduce((n, x) => n + x[1], 0)).toBe(630)
    expect([i.voc, i.maxPvCurrentPerMpptA, i.maxPvShortCircuitCurrentPerMpptA].every((x) => x! > 0)).toBe(true)
  })
})
