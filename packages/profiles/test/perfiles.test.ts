import { readFileSync } from 'node:fs'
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

/** Cada aviso documentado, venga de un bit o de un código, con su texto y lo que el perfil declara de él. */
const avisos = (p: (typeof perfiles)[number]) => p.registros.filter((r) => /^(alarma|falla)\./.test(r.clave)).flatMap((r) => [
  ...Object.values(r.bits ?? {}),
  ...Object.entries(r.porCodigo ?? {}).map(([codigo, s]) => ({ codigo, texto: r.enums![codigo]!, ...s })),
])

describe.each(perfiles.map((p) => [p.id, p] as const))('%s: avisos y ritmos', (id, p) => {
  const de = (patron: RegExp) => avisos(p).filter((a) => patron.test(a.texto))
  const son = (patron: RegExp, clase: string, asunto: string) => expect(de(patron).map((a) => [a.texto, a.clase, a.asunto])).toEqual(de(patron).map((a) => [a.texto, clase, asunto]))

  it('un apagón y el voltaje de la calle son de la calle, no una avería', () => {
    son(/sin red/i, 'red', 'apagon')
    son(/tensión de (la )?(red|línea)|sobretensión transitoria/i, 'red', 'voltaje_calle')
    for (const a of avisos(p).filter((x) => x.asunto === 'apagon' || x.asunto === 'voltaje_calle')) expect([a.texto, a.clase]).toEqual([a.texto, 'red'])
    for (const a of de(/frecuencia.*(de red|AC)|(sobre|sub)frecuencia|red desequilibrada|anti-isla/i)) expect([a.texto, a.clase]).toEqual([a.texto, 'red'])
    if (id !== 'weco-xt') expect(de(/sin red/i).length).toBeGreaterThan(0)
  })
  it('lo de la batería es de la batería, y se sabe cuándo el inversor no la lee', () => {
    son(/comunicaci[oó]n con (el )?(bms|la batería)|batería (perdida|no conectada|en circuito abierto)/i, 'bateria', 'bateria_sin_lectura')
    // «AFCI alto o batería fría» y «MOS inverso de batería» son piezas del inversor, por eso se mira cómo empieza.
    for (const a of de(/^(sin comunicación con (la batería|el BMS)|(la )?batería|celdas|capacidad de (descarga de )?bater|(sobretensión|baja tensión|sobrecorriente|retención activa) de bater|comunicación con BMS|error del sistema BMS)/i)) expect([a.texto, a.clase]).toEqual([a.texto, 'bateria'])
  })
  it('lo que cambia al instante se lee en cada vuelta: nada de corrientes que aparecen y desaparecen', () => {
    const lentas = p.registros.filter((r) => r.ritmo === 'lenta' && metricaDe(r.clave)).map((r) => r.clave)
    expect(lentas.filter((k) => !/^energia\.|temperatura$|^bateria\.(soh|ciclos|celda)/.test(k))).toEqual([])
  })
  it('el de inyección declara que sin sol se apaga', () => expect(p.comunicacion.duermeSinSol).toBe(p.tipoSistema === 'inyeccion'))
  it('lo que es de la calle no pone el estado en falla', () => {
    const estado = p.registros.find((r) => r.clave === 'inversor.estado')!
    for (const r of p.registros) for (const [codigo, s] of Object.entries(r.porCodigo ?? {})) if (s.clase === 'red' && r.direccion === estado.direccion) expect([codigo, estado.enums![codigo]]).not.toEqual([codigo, 'falla'])
  })
})

// I13: cada perfil enlaza con el catálogo; el escaneo no tiene que adivinar por el nombre.
describe('catálogo', () => {
  const catalogo = JSON.parse(readFileSync(new URL('../../catalog/data/equipment.json', import.meta.url), 'utf8')) as { id: string; type: string; brand: string }[]
  const perfiles = cargarPerfiles()
  const enlazados = perfiles.flatMap((p) => p.catalogo.map((e) => ({ perfil: p, ...e })))

  it('todo enlace existe y es un inversor', () => {
    for (const e of enlazados) expect(catalogo.find((c) => c.id === e.id)?.type, e.id).toBe('inverter')
    expect(perfiles.filter((p) => !p.catalogo.length).map((p) => p.id)).toEqual([])
  })
  it('todo inversor del catálogo con perfil está enlazado', () => {
    const marcas = ['Deye', 'Huawei', 'LuxpowerTek', 'Ion Energy', 'Solis', 'WeCo']
    // Los trifásicos grandes de Huawei no tienen perfil comprobado.
    const sueltos = catalogo.filter((c) => c.type === 'inverter' && marcas.includes(c.brand) && !enlazados.some((e) => e.id === c.id)).map((c) => c.id)
    expect(sueltos).toEqual(['eq-inv-huawei-sun2000-80k-mgl0'])
  })
  it('los tipos citados son de los que el perfil sabe leer', () => {
    for (const e of enlazados) if (e.tipo) expect(Object.values(e.perfil.registros.find((r) => r.clave === 'identidad.tipoEquipo')?.enums ?? {}), e.id).toContain(e.tipo)
  })
})
