import { describe, expect, it } from 'vitest'
import { Operacion } from '../../emulador/src/operacion.ts'
import { cargarPerfiles } from '@electsun/perfiles'
import { elegirPerfil } from '../../emulador/src/emulador.ts'
import { Imagen } from '../../emulador/src/imagen.ts'
import { config } from '../../emulador/test/util.ts'
import type { Detalle } from '../src/datos'
import { acercar, corrientesDe, nada } from '../src/sala/corrientes'
import { planoSala } from '../src/sala/plano'
import { riosDe, type Rio } from '../src/sala/rios'
import { verDetalle } from './util'

const haceDias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
const perfilDe = (n: string) => elegirPerfil(config(n), cargarPerfiles())
/** Plantas de verdad, llevadas a momentos distintos por los mismos mandos que usa la consola. */
const MOMENTOS = [
  ['mediodía', 16, {}], ['tarde', 21.5, {}], ['noche', 26, {}], ['apagón de noche', 25, { redPresente: false }], ['apagón de día', 16, { redPresente: false }],
  ['mucho consumo', 17, { nubes: 1, aparatos: { aires: true, bomba: true, calentador: true, plancha: true } }], ['fuga', 16, { fallas: ['aislamiento'] }], ['batería muda', 26, { fallas: ['bms_sin_comunicacion'] }],
] as const
const casos: [string, Detalle][] = ['casa-hibrida', 'casa-inyeccion', 'casa-deye'].flatMap((n) => {
  const o = new Operacion(config(n, { instalada: haceDias(4), apagonesPorDia: 0 }), null), d0 = Math.floor(Date.now() / 86_400_000) * 86400 + 86400
  return MOMENTOS.map(([que, h, x], i): [string, Detalle] => {
    o.ajustar({ hora: d0 + i * 86400 + h * 3600, pausado: true, nubes: 0.1, redPresente: true, fallas: [] })
    o.ajustar(structuredClone(x) as Parameters<Operacion['ajustar']>[0])
    return [`${n}, ${que}`, verDetalle(o, new Imagen(perfilDe(n), o.planta), perfilDe(n))]
  })
})
const suma = (x: readonly number[]) => x.reduce((a, b) => a + b, 0)

describe('corrientes', () => {
  it.each(casos)('%s: lo que entra es lo que sale', (_, d) => {
    const c = corrientesDe(d)
    for (const x of [c.bateria, c.inversor, c.calle, c.casa]) expect(suma(x.mezcla)).toBeCloseTo(1, 6)
    expect(suma(c.aparatos)).toBeCloseTo(c.casa.w, 0)
    // En el nudo de la casa: inversor más calle, igual a la casa.
    expect(Math.abs(c.inversor.w + c.calle.w - c.casa.w)).toBeLessThan(1)
    // En el inversor: sol más batería, menos el calor, igual a lo que sale.
    expect(Math.abs(suma(c.strings.map((s) => s.w)) + c.bateria.w - c.calor - c.inversor.w)).toBeLessThan(2)
    if (!d.red.presente) expect(c.calle.w).toBeCloseTo(0, 6)
  })

  it('acercarse termina justo en la meta', () => {
    const b = corrientesDe(casos[0]![1])
    let a = nada({ strings: b.strings.length, aparatos: b.aparatos.length }), n = 0
    for (let quieto = false; !quieto && n < 500; n++) ({ c: a, quieto } = acercar(a, b, 0.2))
    expect(n).toBeLessThan(100)
    expect(a).toEqual(b)
  })
})

const PANTALLAS = [[1440, 900, false, 1], [1920, 1080, false, 1], [1024, 768, true, 1], [768, 1024, true, 1], [390, 844, true, 1], [320, 568, true, 1], [390, 844, true, 2]] as const
describe('plano y ríos', () => {
  it.each(PANTALLAS)('en %i×%i nada se pisa ni se sale', (ancho, alto, tactil, escala) => {
    for (const [strings, bateria] of [[1, false], [2, true], [4, true]] as const) {
      const p = planoSala({ ancho, alto: alto * 0.37, strings, bateria, aparatos: 11, tactil, escala })
      const cajas = [...p.strings, p.inversor, ...(p.bateria ? [p.bateria] : []), p.calle, p.link, ...(p.casa ? [p.casa] : []), ...p.aparatos]
      for (const [i, a] of cajas.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(0); expect(a.x + a.ancho).toBeLessThanOrEqual(ancho); expect(a.y).toBeGreaterThanOrEqual(0); expect(a.y + a.alto).toBeLessThanOrEqual(p.alto + 0.5)
        if (tactil) expect(a.alto).toBeGreaterThanOrEqual(44)
        for (const b of cajas.slice(i + 1)) expect(a.x + a.ancho > b.x + 0.5 && b.x + b.ancho > a.x + 0.5 && a.y + a.alto > b.y + 0.5 && b.y + b.alto > a.y + 0.5, `${JSON.stringify(a)} ${JSON.stringify(b)}`).toBe(false)
      }
    }
  })

  it.each(casos)('%s: los grosores suman y ningún cauce se rompe', (_, d) => {
    const c = corrientesDe(d)
    for (const [ancho, alto, tactil, escala] of PANTALLAS) {
      const p = planoSala({ ancho, alto: alto * 0.37, strings: d.strings.length, bateria: d.bateria !== null, aparatos: 11, tactil, escala }), r = riosDe(c, p)
      const w = (f: (x: Rio) => boolean) => suma(r.filter(f).map((x) => x.w0))
      for (const x of r) {
        expect(x.puntos.flat().every(Number.isFinite) && Number.isFinite(x.w0) && Number.isFinite(x.w1) && Number.isFinite(x.paso)).toBe(true)
        if (x.clase === 'agua') expect(x.w0, x.id).toBeLessThanOrEqual(p.tope * 1.35)
      }
      expect(new Set(r.map((x) => x.id)).size).toBe(r.length)
      // El nudo: lo que llega a la casa por los dos lados es lo que se reparte. En el teléfono la casa es una sola tarjeta.
      const casa = r.find((x) => x.id === 'casa')
      if (casa && p.forma === 'ancha') expect(Math.abs(casa.w0 - w((x) => x.id.startsWith('aparato')))).toBeLessThan(12)
      if (p.forma === 'alta' && c.casa.w > 50) expect(w((x) => x.id === 'casa' || x.id === 'compra')).toBeGreaterThan(0)
      const venta = r.find((x) => x.id === 'calle')!
      expect(Math.sign(venta.paso)).toBe(c.calle.w < -4 ? -1 : c.inversor.w < -4 ? 1 : 0)
    }
  })
})
