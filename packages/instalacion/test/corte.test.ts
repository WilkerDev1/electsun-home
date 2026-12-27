/** Qué queda vivo al abrir breakers. Aquí equivocarse hacia «no hay tensión» puede matar a alguien: se cuenta a mano y ante la duda, vivo. */
import { describe, expect, it } from 'vitest'
import { conTension, queAbrir, type Instalacion, type Llaves } from '../src/index.ts'
import { cadena, casa, con, equipos, insertar, XTS } from './ayuda.ts'

/** Lo que hay en esa pieza o cable: `fuente: calle, panel…`, `puede: …`, `guarda` o `nada`. */
const hay = (i: Instalacion, ll: Llaves, id: string): string => {
  const v = conTension(i, ll), x = v.piezas[id] ?? v.cables[id]
  if (!x) throw new Error(`No hay ${id}`)
  expect(x.tension).toBe(x.porque !== null)
  return x.porque === null ? 'nada' : x.fuentes.length ? `${x.porque}: ${[...x.fuentes].sort().join(', ')}` : x.porque
}
const PANELES = 'string:s1, string:s2', BATERIAS = 'bateria:bat:1, bateria:bat:2'
const TODO = ['principal', 'salida', 'breaker-bateria', 'seccionador', 'fusible:s1', 'fusible:s2']

describe('la casa normal', () => {
  const i = casa()
  it('todo cerrado: llega de todas partes', () => {
    expect(hay(i, {}, 'principal')).toBe(`fuente: ${BATERIAS}, calle, ${PANELES}`)
    expect(hay(i, {}, 'tierra')).toBe('nada')
  })
  it('abrir solo la calle no quita la corriente de la casa: la dan los paneles y las baterías', () => {
    expect(hay(i, { abiertos: ['principal'] }, 'carga')).toBe(`fuente: ${BATERIAS}, ${PANELES}`)
    // Por el lado de la calle, entre el breaker y el inversor, no debería haber. No se da por hecho.
    expect(hay(i, { abiertos: ['principal'] }, 'pinza>inversor:inv')).toBe(`puede: ${BATERIAS}, ${PANELES}`)
  })
  it('con todo abierto quedan vivos los paneles, las baterías y la calle hasta su breaker', () => {
    const ll = { abiertos: TODO, esperado: true }
    expect(hay(i, ll, 'carga')).toBe('nada')
    expect(hay(i, ll, 'inversor:inv')).toBe('nada')
    expect(hay(i, ll, 'medidor>principal')).toBe('fuente: calle')
    expect(hay(i, ll, 'string:s1>fusible:s1')).toBe('fuente: string:s1')
    expect(hay(i, ll, 'barra>breaker-bateria')).toBe(`fuente: ${BATERIAS}`)
    // Un breaker abierto tiene un borne vivo: la pieza se marca aunque lo de detrás no lo esté.
    expect(hay(i, ll, 'principal')).toBe('fuente: calle')
    expect(hay(i, ll, 'salida')).toBe('nada')
  })
  it('hasta que pase la espera, el inversor guarda carga, y lo que siga unido a él también', () => {
    expect(hay(i, { abiertos: TODO }, 'inversor:inv')).toBe('guarda')
    expect(hay(i, { abiertos: TODO }, 'breaker-bateria>inversor:inv')).toBe('guarda')
    expect(hay(i, { abiertos: TODO }, 'carga')).toBe('nada')
    expect(hay(i, { abiertos: TODO.filter((x) => x !== 'salida') }, 'carga')).toBe('guarda')
  })
  it('de noche los paneles no dan; sin decirlo, se cuenta con que hay sol', () => {
    expect(hay(i, { abiertos: TODO, noche: true }, 'string:s1')).toBe('nada')
    expect(hay(i, { abiertos: TODO }, 'string:s1')).toBe('fuente: string:s1')
  })
  it('las baterías en paralelo se alimentan entre ellas aunque su breaker esté abierto', () => {
    expect(hay(i, { abiertos: ['breaker-bateria'] }, 'bateria:bat:1')).toBe(`fuente: ${BATERIAS}`)
  })
  it('un string abierto sigue vivo por el otro si comparten entrada, y no cruza de una entrada a otra en el seccionador', () => {
    const j = casa({ strings: [cadena(1, 1), cadena(2, 1), cadena(3, 2)] }), ll = { abiertos: ['fusible:s1', 'principal', 'breaker-bateria', 'salida'], esperado: true }
    expect(hay(j, ll, 'fusible:s1>seccionador:pv.1')).toBe('fuente: string:s2, string:s3')
    // El tercero solo podría llegar por dentro del inversor: con el seccionador abierto, ya no.
    expect(hay(j, { ...ll, abiertos: [...ll.abiertos, 'seccionador'] }, 'fusible:s1>seccionador:pv.1')).toBe('fuente: string:s2')
  })
})

describe('el bypass y la transferencia', () => {
  const i = casa({ bypass: true }), abre = { abiertos: ['breaker-bateria', 'seccionador', 'fusible:s1', 'fusible:s2'], esperado: true }
  it('con el bypass puesto, la calle puede llegar a la salida del inversor', () => {
    const puesto = { ...abre, posiciones: { bypass: true } }
    expect(hay(i, puesto, 'carga')).toBe('fuente: calle')
    // Aunque se corte la entrada del inversor con un breaker propio: el camino es por detrás.
    const j = insertar(i, 'pinza>inversor:inv', { id: 'b-in', clase: 'breaker', nombre: 'Entrada del inversor' }, 'b-in>inversor')
    expect(hay(j, { ...puesto, abiertos: [...abre.abiertos, 'b-in'] }, 'inversor:inv>salida')).toBe('puede: calle')
    expect(hay(j, { ...puesto, abiertos: [...abre.abiertos, 'b-in'] }, 'inversor:inv')).toBe('puede: calle')
    // Con el breaker de salida también abierto, ya no.
    expect(hay(j, { ...puesto, abiertos: [...abre.abiertos, 'b-in', 'salida'] }, 'inversor:inv>salida')).toBe('nada')
  })
  it('sin comprobar cómo está el bypass ahora, lo anotado otro día no vale', () => {
    for (const puesto of [true, false, null]) {
      const j = insertar(con(i, 'bypass', { puesto }), 'pinza>inversor:inv', { id: 'b-in', clase: 'breaker', nombre: 'Entrada del inversor' }, 'b-in>inversor'), ll = { ...abre, abiertos: [...abre.abiertos, 'b-in'] }
      expect(hay(j, ll, 'carga')).toBe('puede: calle')
      expect(hay(j, ll, 'inversor:inv>salida')).toBe('puede: calle')
    }
    const j = insertar(i, 'pinza>inversor:inv', { id: 'b-in', clase: 'breaker', nombre: 'Entrada del inversor' }, 'b-in>inversor')
    expect(hay(j, { ...abre, abiertos: [...abre.abiertos, 'b-in'], posiciones: { bypass: false } }, 'carga')).toBe('nada')
  })
  it('un generador puede arrancar solo: su lado siempre puede tener tensión', () => {
    const j = casa({ generador: 'transferencia' })
    expect(hay(j, { abiertos: TODO, esperado: true }, 'generador')).toBe('puede: generador')
    // Sin mirar la transferencia, por ella puede llegar cualquiera de los dos.
    expect(hay(j, { abiertos: TODO, esperado: true }, 'pinza>inversor:inv')).toBe('puede: generador')
    expect(hay(j, { abiertos: TODO, esperado: true, posiciones: { transferencia: 'principal' } }, 'pinza>inversor:inv')).toBe('nada')
    expect(hay(j, { abiertos: ['breaker-bateria', 'seccionador'], esperado: true, posiciones: { transferencia: 'principal' } }, 'carga')).toBe('fuente: calle')
  })
  it('dos inversores: el que sigue encendido alimenta la salida del otro', () => {
    const j = casa({ equipos: equipos(XTS, 2, 2) })
    expect(hay(j, { abiertos: ['breaker-inversor', 'breaker-inversor 1', 'breaker-inversor 2', 'principal', 'seccionador'].filter((x) => j.piezas.some((p) => p.id === x)), esperado: true, noche: true }, 'inversor:inv:1>salidas')).toBe(`fuente: ${BATERIAS}`)
  })
})

describe('qué hay que abrir', () => {
  it('para trabajar en una pieza: lo mínimo, y dónde no se puede cortar', () => {
    const i = casa()
    // En el tablero de la casa solo llega por el breaker de salida.
    expect(queAbrir(i, 'tablero-casa')).toEqual({ abre: ['salida'], siempre: [] })
    // Dentro del inversor llega de los tres lados.
    expect(new Set(queAbrir(i, 'inversor:inv').abre)).toEqual(new Set(['principal', 'breaker-bateria', 'seccionador']))
    expect(queAbrir(i, 'inversor:inv').siempre).toEqual([])
    // Un breaker tiene bornes a los dos lados: el de salida, por el inversor.
    expect(new Set(queAbrir(i, 'salida').abre)).toEqual(new Set(['principal', 'breaker-bateria', 'seccionador']))
    // Nada corta la calle antes del principal, ni la batería antes de su breaker.
    expect(queAbrir(i, 'principal').siempre).toEqual(['calle'])
    expect(queAbrir(i, 'bateria:bat:1').siempre.sort()).toEqual(['bateria:bat:1', 'bateria:bat:2'])
    expect(queAbrir(i, 'string:s1>fusible:s1').siempre).toEqual(['string:s1'])
  })
  it('con bypass, hay que cortar también por ahí', () => {
    // Sin mirar el bypass, abrir la salida no basta: también llegaría por la entrada, de la calle o del propio inversor.
    const r = queAbrir(casa({ bypass: true }), 'tablero-casa')
    expect(r.siempre).toEqual([])
    expect(new Set(r.abre)).toEqual(new Set(['principal', 'breaker-bateria', 'seccionador']))
    // Comprobado que no está puesto, sí.
    expect(queAbrir(casa({ bypass: true }), 'tablero-casa', { posiciones: { bypass: false } })).toEqual({ abre: ['salida'], siempre: [] })
  })
})
