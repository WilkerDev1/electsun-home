import { ESTADOS_INVERSOR, metricaDe } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { cargarPerfiles } from '../src/index.ts'

const perfiles = cargarPerfiles()
it('están las marcas que pide el proyecto', () => {
  expect(perfiles.map((p) => p.id)).toEqual(expect.arrayContaining(['deye', 'huawei-sun2000', 'luxpower-lxp', 'luxpower-sna', 'solis-s6-gr1p', 'weco-xt']))
})

describe.each(perfiles.map((p) => [p.id, p] as const))('%s', (_, p) => {
  it('no presume de haberse probado con un equipo real', () => {
    expect(p.estado).toBe('documentado')
    expect(p.registros.filter((r) => r.confianza === 'equipo_real')).toEqual([])
  })
  it('«byte» solo acompaña a los tipos que lo usan', () => {
    for (const r of p.registros) {
      if (r.byte === 'alto' || r.byte === 'bajo') expect([r.clave, r.tipo]).toEqual([r.clave, expect.stringMatching(/^[us]8$/)])
      if (r.byte === 'intercambiado') expect([r.clave, r.tipo]).toEqual([r.clave, 'ascii'])
      if (/^[us]8$/.test(r.tipo)) expect([r.clave, r.byte]).toEqual([r.clave, expect.stringMatching(/alto|bajo/)])
    }
  })
  it('nunca pregunta al ID 0', () => expect(p.comunicacion.ids).not.toContain(0))
  it('el estado solo usa palabras del diccionario', () => {
    const e = p.registros.find((r) => r.clave === 'inversor.estado')!
    expect(Object.values(e.enums!).filter((x) => !(ESTADOS_INVERSOR as readonly string[]).includes(x))).toEqual([])
  })
  it('las unidades son las del diccionario', () => {
    for (const r of p.registros) { const m = metricaDe(r.clave); if (m) expect([r.clave, r.unidad]).toEqual([r.clave, m.unidad]) }
  })
  it('los términos de un derivado se leen en la misma vuelta', () => {
    for (const d of p.derivados) expect([d.clave, new Set(d.terminos.map((t) => p.registros.find((r) => r.clave === t.clave)!.ritmo)).size]).toEqual([d.clave, 1])
  })
  it('las pruebas positivas pueden alcanzar el umbral y los patrones compilan', () => {
    const { umbral, pruebas } = p.identificacion
    expect(pruebas.reduce((a, x) => a + Math.max(0, x.puntos), 0)).toBeGreaterThanOrEqual(umbral)
    for (const x of pruebas) if (x.regla.tipo === 'ascii') expect(() => new RegExp((x.regla as { patron: string }).patron)).not.toThrow()
    for (const x of pruebas) expect(x.cantidad).toBeLessThanOrEqual(p.comunicacion.maxRegistros)
  })
  it('trae lo que la app necesita', () => {
    const claves = new Set([...p.registros, ...p.derivados].map((r) => r.clave))
    const pide = ['inversor.estado', 'pv.potencia', 'red.tension', 'energia.hoy.pv', ...(p.tipoSistema === 'hibrido' ? ['bateria.soc', 'bateria.potencia', 'bateria.tension', 'red.potencia', 'carga.potencia'] : ['inversor.potencia'])]
    expect(pide.filter((c) => !claves.has(c))).toEqual([])
  })
})
