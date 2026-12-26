/** Lo del diseño 8 que se calcula: la red de la casa, el escaneo por secciones, el inversor parado y la regla del día. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { escaneoDe } from '../src/datos/app.ts'
import { enRegla } from '../src/datos/jornada.ts'
import { rangoCalle, reconoce, redDe, SERVICIOS, type Red } from '../src/datos/red.ts'
import { itemDe } from '../src/datos/negocio.ts'
import { parado } from '../src/fuentes/real/adaptar/caso.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora, publicar } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA = Api.Flota.parse(lee('admin-flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id
const muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
beforeEach(() => { arrancar(muda, { id: 'a', nombre: 'Persona', correo: 'p@example.com', rol: 'administrador' }); ponerAhora(Date.parse(FICHA.ts)); poner('flota', {}, FLOTA) })
afterEach(() => parar())

describe('la red de la casa', () => {
  const de = (id: string): Red => ({ ...SERVICIOS.find((q) => q.id === id)!.s, origen: 'anotada', anotadaPor: null, hace: 0, medida: null })
  it('se reconoce por lo que da el multímetro, y si hay duda no escoge', () => { expect(reconoce({ ll: 241, ln: 121 })).toBe('120/240'); expect(reconoce({ ll: 207, ln: 119 })).toBe('120/208'); expect(reconoce({ ll: 480 })).toBe('277/480'); expect(reconoce({ ll: 223 })).toBeNull(); expect(reconoce({ ll: 20 })).toBeNull(); expect(reconoce({})).toBeNull() })
  it('sin anotar, o solo propuesta, no hay tramo con que juzgar', () => { expect(rangoCalle(null)).toBeNull(); expect(rangoCalle({ ...de('120/240'), origen: 'propuesta' })).toBeNull(); const q = rangoCalle(de('120/240'))!; expect(q.bueno[0]).toBeLessThan(240); expect(q.bueno[1]).toBeGreaterThan(240) })
  it('sale de la ficha; sin ella, ausente', () => { expect(redDe(itemDe(ID))).toBeNull(); poner('fichaSistema', { id: ID }, { ...FICHA, red: { ...SERVICIOS[0]!.s, origen: 'anotada', anotadaPor: 'Persona', fecha: FICHA.ts.slice(0, 10) } }); publicar(); expect(redDe(itemDe(ID))).toMatchObject({ tensionFasesV: 240, origen: 'anotada', hace: 0 }) })
})
describe('el escaneo', () => {
  const f = (clave: string, valor: string, antes?: string | null) => ({ clave, etiqueta: clave, valor, nivel: 'normal', ...(antes === undefined ? {} : { antes }) })
  it('pone delante lo que cambió y lo que no cuadra; lo que se mueve solo no es un cambio', () => {
    const e0 = { id: 'b', sistemaId: ID, estado: 'listo', pedido: '2026-12-26T12:00:00Z', duracionMs: 1, error: null, secciones: [{ titulo: 'Ajustes', filas: [f('config.modo', 'SBU', 'UTI'), f('config.bateria.limiteCargaBms', '39.8', '37.8'), f('config.nueva', '1', null), f('config.igual', '1', '1'), f('pv.potencia', '900', '100')] }, { titulo: 'Vacía', filas: [] }], deducido: [{ campo: 'Batería', valor: 'Litio', coincide: false, ficha: 'Plomo', aplicable: true }, { campo: 'Modelo', valor: 'X', coincide: null, aplicable: false }] }
    poner('escaneos', { id: ID }, [e0] as never); const e = escaneoDe(itemDe(ID)); expect(e.secciones.map((s) => s.titulo)).toEqual(['Cambió', 'No es lo de la ficha', 'Ajustes']); expect(e.secciones[0]!.filas).toMatchObject([{ clave: 'config.modo', antes: 'UTI', valor: 'SBU' }]); expect(e.secciones[1]!.filas).toMatchObject([{ antes: 'Plomo', valor: 'Litio' }])
    // En su sección cada dato va solo con lo leído.
    expect(e.secciones[2]!.filas.every((q) => q.antes === undefined)).toBe(true); expect(e.total).toBe(5)
  })
  it('sin ninguno, vacío y sin fecha', () => { poner('escaneos', { id: ID }, []); expect(escaneoDe(itemDe(ID))).toMatchObject({ secciones: [], cuando: null, va: false }) })
})
describe('el inversor parado', () => {
  const ts = '2026-12-26T16:00:00Z', con = (caso: object, valores: Record<string, number | null>, mas: object = {}) => ({ ...FICHA, casos: [{ clave: 'falla_equipo', gravedad: 'critica', pruebas: [{}], ...caso }], lectura: { ...FICHA.lectura!, ts, antigua: false, valores, ...mas } }) as unknown as Api.FichaSistema, ms = Date.parse(ts) + 60_000
  it('solo con falla del equipo, leído ahora, con sol y sin nada en los paneles', () => {
    expect(parado(con({}, { 'pv.potencia': 0 }), ms)).toBe(true); expect(parado(con({}, { 'pv.potencia': 900 }), ms)).toBe(false); expect(parado(con({}, {}), ms)).toBe(false); expect(parado(con({ string: 'x' }, { 'pv.potencia': 0 }), ms)).toBe(false)
    expect(parado(con({}, { 'pv.potencia': 0 }, { antigua: true }), ms)).toBe(false); expect(parado(con({}, { 'pv.potencia': 0 }), ms + 36e5)).toBe(false); expect(parado(con({}, { 'pv.potencia': 0 }, { ts: '2026-12-27T03:00:00Z' }), Date.parse('2026-12-27T03:01:00Z'))).toBe(false)
  })
})
describe('la regla del día', () => {
  it('dos cortas y seguidas bajan; las que coinciden van en columnas', () => { expect(enRegla([{ h: 8, fin: 8.5 }, { h: 8.5, fin: 9 }], 1)).toEqual([{ h: 8, col: 0, de: 1 }, { h: 9, col: 0, de: 1 }]); expect(enRegla([{ h: 8, fin: 10 }, { h: 9, fin: 11 }], 1)).toEqual([{ h: 8, col: 0, de: 2 }, { h: 9, col: 1, de: 2 }]) })
})
