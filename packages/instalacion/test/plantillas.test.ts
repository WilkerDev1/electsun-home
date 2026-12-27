/** De «cómo es el sistema» a una instalación entera, y cambiarla después. */
import { describe, expect, it } from 'vitest'
import { faltas, insertar, plantilla, propuestas, quitar, revisar, type Instalacion, type Modelo } from '../src/index.ts'
import { cable, cadena, casa, con, DEYE, equipos, LXP, servicio, SOLIS, XTS } from './ayuda.ts'

/** El camino de una pieza a otra, siguiendo los cables en su sentido. */
const camino = (i: Instalacion, de: string, a: string, visto: string[] = []): string | null => {
  if (de === a) return a
  for (const c of i.cables) if (c.de === de && !visto.includes(c.a)) { const r = camino(i, c.a, a, [...visto, de]); if (r) return `${de} › ${r}` }
  return null
}
const TODAS: Modelo[] = (['hibrido', 'inyeccion', 'aislado'] as const).flatMap((tipo) => (['toda', 'respaldo'] as const).flatMap((c) => ([null, 'inversor', 'red', 'transferencia'] as const).flatMap((generador) =>
  [true, false].flatMap((bypass) => ([null, 'inversor', 'entrada', 'no'] as const).flatMap((pinza) => [1, 2].flatMap((n) => [0, 1, 3].map((b) => (
    { tipo, casa: c, generador, bypass, pinza, monitoreo: n === 1, servicio: servicio(), equipos: equipos(DEYE, b, n), strings: [cadena(1, 1), cadena(2, 1), cadena(3, 2)] } satisfies Modelo))))))))

describe('la plantilla', () => {
  it('lo normal en Electsun: toda la casa por el inversor', () => {
    const i = casa()
    expect(camino(i, 'calle', 'carga')).toBe('calle › medidor › principal › pinza › inversor:inv › salida › tablero-casa › carga')
    expect(camino(i, 'string:s1', 'inversor:inv')).toBe('string:s1 › fusible:s1 › seccionador › inversor:inv')
    expect(camino(i, 'bateria:bat:2', 'inversor:inv')).toBe('bateria:bat:2 › barra › breaker-bateria › inversor:inv')
  })
  it('las demás formas', () => {
    expect(camino(casa({ casa: 'respaldo' }), 'calle', 'casa')).toBe('calle › medidor › principal › tablero › casa')
    expect(camino(casa({ casa: 'respaldo' }), 'tablero', 'carga')).toBe('tablero › breaker-inversor › pinza › inversor:inv › salida › tablero-casa › carga')
    expect(camino(casa({ tipo: 'inyeccion' }), 'inversor:inv', 'casa')).toBe('inversor:inv › breaker-inversor › tablero › casa')
    expect(camino(casa({ bypass: true }), 'entrada', 'carga')).toMatch(/entrada › (bypass|pinza › inversor:inv › salida › bypass) › tablero-casa › carga/)
    expect(camino(casa({ generador: 'transferencia' }), 'generador', 'carga')).toBe('generador › breaker-generador › transferencia › pinza › inversor:inv › salida › tablero-casa › carga')
    expect(casa({ tipo: 'aislado' }).piezas.map((p) => p.clase)).not.toContain('calle')
    // Con una sola batería no hay barra.
    expect(casa({ equipos: equipos(DEYE, 1) }).piezas.some((p) => p.id === 'barra')).toBe(false)
  })
  it('ninguna trae un amperaje ni un calibre, y todas se pueden leer', () => {
    expect(TODAS.length).toBe(3 * 2 * 4 * 2 * 4 * 2 * 3)
    for (const m of TODAS) {
      const i = plantilla(m), donde = JSON.stringify({ ...m, equipos: m.equipos.length, strings: 0 })
      expect(i.piezas.every((p) => p.anotado === null && !p.amperios && !p.cuantos && !p.polos && p.posicion == null && p.puesto == null && p.directo == null), donde).toBe(true)
      expect(i.cables.every((c) => c.anotado === null && !c.calibre && !c.material && !c.largoM && !c.aguantaA), donde).toBe(true)
      expect(revisar(i), donde).toEqual([])
      expect(JSON.parse(JSON.stringify(i))).toEqual(JSON.parse(JSON.stringify(plantilla(m))))
    }
  })
  it('sin equipos todavía, no se cae', () => {
    const i = plantilla({ tipo: 'hibrido', equipos: [], strings: [] })
    expect(i.piezas.map((p) => p.clase)).toContain('tablero')
    expect(() => faltas(i)).not.toThrow()
  })
})

describe('lo que el manual dice que lleva dentro', () => {
  it('sale aparte, con su fuente, y no cambia nada hasta que se anota', () => {
    const i = casa({ equipos: equipos(LXP, 2) }), P = propuestas(i)
    expect(P.map((p) => [p.pieza, p.lleva.clase, p.lleva.amperios, p.lleva.cuantos])).toEqual([['seccionador', 'seccionador', null, 1], ['breaker-bateria', 'breaker', 200, 2], ['salida', 'breaker', 200, 1]])
    expect(P.every((p) => p.fuente.titulo.includes('Luxpower'))).toBe(true)
    expect(i.piezas.find((p) => p.id === 'breaker-bateria')!.amperios).toBeUndefined()
    // Al aceptarla deja de proponerse.
    const ya = con(i, 'breaker-bateria', { amperios: 200, cuantos: 2, dentro: 'inversor:inv', anotado: { quien: 'tec-1', cuando: 0 } })
    expect(propuestas(ya).map((p) => p.pieza)).toEqual(['seccionador', 'salida'])
  })
  it('lo que el manual no sitúa no se le achaca a ninguna pieza', () => {
    const P = propuestas(casa({ equipos: equipos(XTS, 2) }))
    expect(P.find((p) => p.lleva.amperios === 70)).toMatchObject({ pieza: null, lleva: { puerto: null, nota: expect.stringContaining('no dice') } })
    expect(P.find((p) => p.lleva.puerto === 'bateria')).toMatchObject({ pieza: 'breaker-bateria', lleva: { amperios: 300 } })
    expect(propuestas(casa({ tipo: 'inyeccion', equipos: equipos(SOLIS) }))).toEqual([])
  })
})

describe('cambiarla', () => {
  it('meter una pieza en medio: los dos trozos conservan el calibre, y el largo ya no se sabe', () => {
    const i = cable(casa(), 'salida>tablero-casa', { calibre: '3/0 AWG', material: 'cobre', largoM: 12, anotado: { quien: 'tec-1', cuando: 5 } })
    const j = insertar(i, 'salida>tablero-casa', { id: 'nuevo', clase: 'seccionador', nombre: 'Corte' }, 'nuevo>tablero-casa')
    expect(j.cables.filter((c) => c.de === 'nuevo' || c.a === 'nuevo')).toMatchObject([{ de: 'salida', a: 'nuevo', calibre: '3/0 AWG', largoM: null }, { de: 'nuevo', a: 'tablero-casa', calibre: '3/0 AWG', largoM: null }])
    expect(revisar(j)).toEqual([])
    // Al quitarla vuelve a quedar como estaba, menos el largo.
    expect(quitar(j, 'nuevo')!.cables.find((c) => c.de === 'salida')).toMatchObject({ a: 'tablero-casa', calibre: '3/0 AWG', material: 'cobre', largoM: null })
  })
  it('al quitar una pieza de un borne, el cable sigue sabiendo a qué borne va', () => {
    const j = quitar(casa(), 'breaker-bateria')!
    expect(j.cables.find((c) => c.de === 'barra')).toMatchObject({ a: 'inversor:inv', puerto: 'bateria' })
    expect(revisar(j)).toEqual([])
    // Con calibres distintos a cada lado, el del cable unido no se sabe; los largos se suman.
    const k = quitar(cable(cable(casa(), 'barra>breaker-bateria', { calibre: '2/0 AWG', material: 'cobre', largoM: 1 }), 'breaker-bateria>inversor:inv', { calibre: '3/0 AWG', material: 'cobre', largoM: 2 }), 'breaker-bateria')!
    expect(k.cables.find((c) => c.de === 'barra')).toMatchObject({ calibre: null, material: 'cobre', largoM: 3 })
  })
  it('la posición anotada de una transferencia sigue a la pieza que tiene al lado', () => {
    const i = con(casa({ generador: 'transferencia' }), 'transferencia', { posicion: 'breaker-generador' }), toma = (x: Instalacion) => x.piezas.find((p) => p.id === 'transferencia')!.posicion
    const j = insertar(i, 'breaker-generador>transferencia', { id: 'nuevo', clase: 'breaker', nombre: 'Otro' }, 'n')
    expect([toma(j), toma(quitar(j, 'nuevo')!), toma(insertar(i, 'principal>transferencia', { id: 'nuevo', clase: 'breaker', nombre: 'Otro' }, 'n'))]).toEqual(['nuevo', 'breaker-generador', 'breaker-generador'])
  })
  it('un tablero con varias cosas colgando no se quita de golpe', () => {
    expect(quitar(casa({ casa: 'respaldo' }), 'tablero')).toBe(null)
    // Una punta sí: se va con su cable.
    expect(quitar(casa(), 'protector')!.cables.some((c) => c.a === 'protector')).toBe(false)
  })
  it('dice lo que no se puede leer', () => {
    const i = casa(), mal = (x: Partial<Instalacion>) => revisar({ ...i, ...x }).map((y) => y.que)
    expect(mal({ cables: [...i.cables, { id: 'x', de: 'principal', a: 'nadie' }] })).toEqual(['El cable no llega a ninguna pieza'])
    expect(mal({ cables: [...i.cables, { id: 'x', de: 'carga', a: 'principal' }] })).toEqual(['El cable va al revés'])
    expect(mal({ cables: [...i.cables, { id: 'x', de: 'principal', a: 'inversor:inv' }] })).toEqual(['Falta decir a qué borne del inversor va'])
    expect(mal({ piezas: [...i.piezas, i.piezas.find((p) => p.id === 'calle')!] })).toEqual(['Ese identificador ya existe', 'Hay más de una entrada de red'])
    expect(mal({ strings: [cadena(1, 1)] })).toEqual(['Ese string ya no está en la ficha'])
  })
})
