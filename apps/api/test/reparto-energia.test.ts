/** De dónde vino y adónde fue la energía: que cuadre exacta y diga lo mismo en todas partes. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { CALLE_A_BATERIA, destinoDe, repartoDe, resumirDia, type Cubo, type DiaGuardado } from '../src/dominio/energia.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

const HAY = { bateria: true, calle: true }
const suma = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0)
/** Lo que entró y lo que salió, casilla a casilla, contra los contadores del día. */
function cuadra(r: NonNullable<Api.Historia['repartoEnergia']>, t: Record<'pv' | 'carga' | 'importada' | 'exportada' | 'cargaBateria' | 'descargaBateria', number | null>) {
  expect(suma(r.sol)).toBeCloseTo(t.pv!, 9)
  expect(suma(r.calle)).toBeCloseTo(t.importada!, 9)
  expect(suma(r.bateria)).toBeCloseTo(t.descargaBateria!, 9)
  expect(r.sol.casa + r.calle.casa + r.bateria.casa + r.sinOrigen.casa).toBeCloseTo(t.carga!, 9)
  expect(r.sol.bateria + r.calle.bateria + r.sinOrigen.bateria).toBeCloseTo(t.cargaBateria!, 9)
  expect(r.sol.calle + r.bateria.calle + r.sinOrigen.calle).toBeCloseTo(t.exportada!, 9)
  const perdido = r.sol.resto + r.calle.resto + r.bateria.resto
  expect(t.pv! + t.importada! + t.descargaBateria! + suma(r.sinOrigen)).toBeCloseTo(t.carga! + t.cargaBateria! + t.exportada! + perdido, 9)
}

describe('el reparto de un día', () => {
  const dia: DiaGuardado = {
    dia: '2026-01-01', pv: 10, carga: 8, importada: 6, exportada: 2, cargaBateria: 9, descargaBateria: 4, origenSolar: 3, origenBateria: 4, origenRed: 1, cobertura: 1,
  }
  it('lo que la calle metió en la batería tiene su sitio', () => {
    const r = repartoDe([dia], HAY)!
    expect(r).toEqual({
      sol: { casa: 3, bateria: 5, calle: 2, resto: 0 }, calle: { casa: 1, bateria: 4, resto: 1 }, bateria: { casa: 4, calle: 0, resto: 0 },
      sinOrigen: { casa: 0, bateria: 0, calle: 0 }, diasFuera: 0,
    })
    cuadra(r, dia)
    expect(destinoDe([dia], HAY)).toEqual(r.sol)
  })
  it('si el equipo cuenta la carga desde la calle, manda, sin pasar de lo comprado ni de lo cargado', () => {
    const con = (bateriaDeCalle: number, mas: Partial<DiaGuardado> = {}) => { const d = { ...dia, ...mas, bateriaDeCalle }, r = repartoDe([d], HAY)!; cuadra(r, d); return r }
    expect(con(5)).toMatchObject({ sol: { bateria: 4, resto: 1 }, calle: { bateria: 5, resto: 0 } })
    expect(con(99).calle).toEqual({ casa: 1, bateria: 5, resto: 0 })
    expect(con(99, { cargaBateria: 3 })).toMatchObject({ sol: { bateria: 0 }, calle: { bateria: 3 } })
    // Contó cero: lo que el sol no alcanza a cubrir no se le apunta a la calle.
    expect(con(0)).toMatchObject({ sol: { bateria: 5 }, calle: { bateria: 0, resto: 5 }, sinOrigen: { bateria: 4 } })
  })
  it('lo entregado de noche salió de la batería que el sol llenó', () => {
    const d = { ...dia, pv: 5, carga: 0, importada: 0, exportada: 5, cargaBateria: 5, descargaBateria: 5, origenSolar: 0, origenBateria: 0, origenRed: 0 }
    const r = repartoDe([d], HAY)!
    expect(r).toMatchObject({ sol: { bateria: 5, calle: 0 }, bateria: { calle: 5 }, sinOrigen: { bateria: 0 } })
    cuadra(r, d)
  })
  it('un día con algo sin leer no entra, y se dice', () => {
    const roto = { ...dia, dia: '2026-01-02', descargaBateria: null }, vacio = { ...dia, dia: '2026-01-03', pv: null, carga: null, importada: null, exportada: null, cargaBateria: null, descargaBateria: null, origenSolar: null, origenBateria: null, origenRed: null }
    expect(repartoDe([dia, roto, vacio], HAY)).toEqual({ ...repartoDe([dia], HAY), diasFuera: 1 })
    expect(repartoDe([roto], HAY)).toBeNull()
    expect(repartoDe([{ ...dia, importada: null }], HAY)).toBeNull()
    expect(repartoDe([], HAY)).toBeNull()
  })
  it('lo comprado que se contó hacia la batería no se le apunta a la casa', () => {
    // De noche sin leer: solo quedan los contadores. 6 comprados, 4 a la batería.
    const cubo = (contadores: Record<string, number>): Cubo => ({ ts: new Date('2026-06-01T20:00:00Z'), pv: null, carga: null, red: null, bateria: null, soc: null, contadores })
    const c = { 'energia.hoy.pv': 5, 'energia.hoy.carga': 7, 'energia.hoy.importada': 6, 'energia.hoy.exportada': 0, 'energia.hoy.cargaBateria': 4, 'energia.hoy.descargaBateria': 0 }
    const de = (mas: Record<string, number>) => resumirDia([cubo({ ...c, ...mas })], new Date('2026-06-01T04:00:00Z'), 192)
    expect(de({})).toMatchObject({ bateriaDeCalle: null, origen: { red: 6, solar: 1 } })
    expect(de({ [CALLE_A_BATERIA]: 4 })).toMatchObject({ bateriaDeCalle: 4, origen: { red: 2, bateria: 0, solar: 5 } })
    // Si ni el sol ni la batería dieron para tanto, lo puso la calle diga lo que diga el contador.
    expect(de({ [CALLE_A_BATERIA]: 4, 'energia.hoy.pv': 3 }).origen).toEqual({ red: 4, bateria: 0, solar: 3 })
    // Lo consumido del lado de la calle no es carga de batería.
    expect(de({ 'crudo.energia.hoy.cargaCalle': 4 })).toEqual(de({}))
  })
})

describe('un día que no cuadra por poco', () => {
  let e: Entorno, token: string
  const casa = idDemo('casa-hibrida'), DIA = '2026-12-23'
  const leido = {
    'energia.hoy.pv': 19.148, 'energia.hoy.carga': 17.17, 'energia.hoy.importada': 12.09, 'energia.hoy.exportada': 13.09, 'energia.hoy.cargaBateria': 0.99, 'energia.hoy.descargaBateria': 0,
    'crudo.energia.hoy.autoconsumoKwh': 6.03, 'crudo.energia.hoy.cargaCalle': 0,
  }
  const guardar = async (hora: string, mas: Record<string, number> = {}) => {
    const ts = local(DIA, hora)
    e.reloj.t = ts.getTime() + 1000
    await guardarLectura(e.ctx, casa, ts, 'emulado', { 'pv.potencia': 0, 'carga.potencia': 700, 'red.potencia': 700, 'bateria.potencia': 0, 'red.tension': 122, ...leido, ...mas }, [])
  }
  const historia = (periodo: string) => e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=${periodo}&fecha=${DIA}`, { token })
  beforeAll(async () => {
    e = await crearEntorno()
    token = await e.entrar('administrador')
    await vaciar(e, casa)
    await guardar('21:00')
  })
  afterAll(() => e.cerrar())

  it('lo que entra es lo que sale, y lo que falta se ve', async () => {
    const h = await historia('dia'), r = h.repartoEnergia!
    expect(h.origenConsumo).toEqual({ solar: 5.08, bateria: 0, red: 12.09 })
    expect(r).toEqual({
      sol: { casa: 5.08, bateria: 0.978, calle: 13.09, resto: 0 }, calle: { casa: 12.09, bateria: 0, resto: 0 }, bateria: { casa: 0, calle: 0, resto: 0 },
      sinOrigen: { casa: 0, bateria: 0.012, calle: 0 }, diasFuera: 0,
    })
    cuadra(r, h.totales)
    expect(h.destinoSolar).toEqual(r.sol)
  })
  it('la autonomía es la misma mires donde mires', async () => {
    const { propia } = await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro`, { token })
    const vistas = []
    for (const p of ['dia', 'semana', 'mes', 'anio']) {
      const h = await historia(p), t = h.totales, r = h.repartoEnergia!, o = h.origenConsumo!
      cuadra(r, t)
      vistas.push(t.autonomia!, 1 - r.calle.casa / t.carga!, (o.solar + o.bateria) / t.carga!)
    }
    vistas.push(propia!.hoy.autosuficiencia.valor!, propia!.mes.autosuficiencia.valor!, propia!.siempre.autosuficiencia.valor!)
    for (const v of vistas) expect(v).toBeCloseTo(5.08 / 17.17, 3)
  })
  it('lo que el equipo cuenta de la calle a la batería queda guardado con el día', async () => {
    await guardar('21:06', { [CALLE_A_BATERIA]: 0.9 })
    for (const p of ['dia', 'mes']) {
      const h = await historia(p), r = h.repartoEnergia!
      // Lo que la casa ya no pudo comprar lo puso el sol; los 0,012 que no cuadran siguen a la vista.
      expect(r).toMatchObject({ sol: { casa: 5.98, bateria: 0.078 }, calle: { casa: 11.19, bateria: 0.9 }, sinOrigen: { bateria: 0.012 } })
      cuadra(r, h.totales)
    }
  })
  it('de la calle, el tramo en curso cuenta solo hasta ahora', async () => {
    const c = await e.ok<Api.Calle>('GET', `/sistemas/${casa}/calle?periodo=dia&fecha=${DIA}`, { token })
    expect(c.puntos[0]!.leido).toEqual([{ desde: local(DIA, '21:00').toISOString(), hasta: new Date(e.reloj.t).toISOString() }])
    expect(c.leidas).toEqual({ horas: 0.1, de: 21.1, diasSinTramos: 0 })
  })
})
