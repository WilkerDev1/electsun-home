/** Lo que suman varios inversores, y lo que no se puede decir. Puro. */
import { describe, expect, it } from 'vitest'
import { juntar, juntarDia, pvPropio, type DiaDeUno, type Parte, type Valores } from '../src/dominio/planta.ts'

/** Un inversor de conexión a la red con dos entradas, a 600 V y 10 A cada una. */
const UNO: Valores = { 'pv.potencia': 12_000, 'pv.1.tension': 600, 'pv.1.corriente': 10, 'pv.2.tension': 600, 'pv.2.corriente': 10, 'inversor.potencia': 11_700, 'red.potencia': 500, 'red.tension': 480, 'inversor.temperatura': 50 }
const parte = (valores: Valores | null, mas: Partial<Parte> = {}): Parte => ({ valores, pinza: false, suele: new Set(Object.keys(valores ?? UNO)), entradas: ['pv.1', 'pv.2'], conPaneles: true, ...mas })
const CON = { hayPinza: true, conCalle: true }
const con = (v: object, sin: string[] = []) => Object.fromEntries(Object.entries({ ...UNO, ...v }).filter(([k]) => !sin.includes(k))) as Valores

describe('los vatios de paneles de cada uno', () => {
  it('declara lo suyo: vale, aunque sus entradas no cuadren al vatio', () => {
    expect(pvPropio(UNO)).toEqual({ w: 12_000, de: 'declarado' })
    expect(pvPropio(con({ 'pv.potencia': 13_500 }))).toEqual({ w: 13_500, de: 'declarado' })
    // De madrugada, unos vatios de más no dicen nada.
    expect(pvPropio({ 'pv.potencia': 140, 'pv.1.tension': 200, 'pv.1.corriente': 0 })).toEqual({ w: 140, de: 'declarado' })
  })
  it('declara los del grupo: vale lo de sus entradas', () => {
    expect(pvPropio(con({ 'pv.potencia': 24_000 }))).toEqual({ w: 12_000, de: 'entradas' })
  })
  it('no da sus entradas, o le falta una: lo declarado, sin comprobar', () => {
    expect(pvPropio({ 'pv.potencia': 24_000 })).toEqual({ w: 24_000, de: 'sin_comprobar' })
    expect(pvPropio(con({}, ['pv.2.corriente']))).toEqual({ w: 12_000, de: 'sin_comprobar' })
  })
  it('sin total, la suma de sus entradas, si están todas las que tiene anotadas', () => {
    const v = con({}, ['pv.potencia'])
    expect(pvPropio(v, ['pv.1', 'pv.2'])).toEqual({ w: 12_000, de: 'sumado' })
    expect(pvPropio(v, ['pv.1', 'pv.3'])).toEqual({ w: null, de: 'sumado' })
  })
})

describe('el total', () => {
  it('suma paneles; la calle es la de la pinza, y la casa, lo que sacan los inversores más la calle', () => {
    const t = juntar([parte(con({ 'red.potencia': 9999 })), parte(UNO, { pinza: true }), parte(con({ 'pv.potencia': 11_000, 'inversor.temperatura': 71 }))], CON)
    expect(t).toMatchObject({ leidos: 3, de: 3, ausentes: {}, pvEstimado: false, cargaCalculada: false })
    expect(t.valores).toMatchObject({ 'pv.potencia': 35_000, 'inversor.potencia': 35_100, 'red.potencia': 500, 'carga.potencia': 35_600, 'inversor.temperatura': 71, 'red.tension': 480 })
  })
  it('con uno que no se lee no hay total ni casa: lo que suman los demás va aparte', () => {
    const t = juntar([parte(UNO, { pinza: true }), ...Array.from({ length: 3 }, () => parte(UNO)), parte(null)], CON)
    expect([t.leidos, t.de]).toEqual([4, 5])
    for (const k of ['pv.potencia', 'inversor.potencia', 'carga.potencia']) expect(t.valores).not.toHaveProperty([k])
    expect(t.ausentes['pv.potencia']).toEqual({ porque: 'faltan_inversores', van: { valor: 48_000, leidos: 4, de: 5 } })
    expect(t.ausentes['carga.potencia']).toEqual({ porque: 'faltan_inversores' })
    // La calle sí: la dice uno, y se le oye.
    expect(t.valores['red.potencia']).toBe(500)
    // Tampoco si nunca se le ha leído.
    expect(juntar([parte(UNO, { pinza: true }), parte(null, { suele: null })], CON).ausentes['pv.potencia']!.van).toEqual({ valor: 12_000, leidos: 1, de: 2 })
  })
  it('un inversor al que le falta una entrada no está leído entero: nunca «2 de 2»', () => {
    const sinTotal = con({}, ['pv.potencia'])
    const t = juntar([parte(UNO, { pinza: true }), parte(sinTotal, { entradas: ['pv.1', 'pv.2', 'pv.3'] })], CON)
    expect([t.leidos, t.de]).toEqual([1, 2])
    expect(t.ausentes['pv.potencia']!.van).toEqual({ valor: 12_000, leidos: 1, de: 2 })
    expect(t.valores).not.toHaveProperty(['carga.potencia'])
  })
  it('del que no tiene paneles no se esperan', () => {
    const t = juntar([parte(UNO, { pinza: true }), parte({ 'inversor.potencia': 0 }, { entradas: [], conPaneles: false })], CON)
    expect([t.leidos, t.de, t.valores['pv.potencia']]).toEqual([2, 2, 12_000])
  })
  it('sin saber quién tiene la pinza no hay calle ni casa; y si es el que calla, tampoco', () => {
    const nadie = juntar([parte(UNO), parte(UNO)], { ...CON, hayPinza: false })
    expect([nadie.ausentes['red.potencia'], nadie.ausentes['carga.potencia']]).toEqual([{ porque: 'falta_pinza_de' }, { porque: 'falta_pinza_de' }])
    expect(nadie.valores['pv.potencia']).toBe(24_000)
    expect(juntar([parte(UNO), parte(null, { pinza: true })], CON).ausentes['red.potencia']).toEqual({ porque: 'faltan_inversores' })
    expect(juntar([parte(UNO), parte(con({}, ['red.potencia']), { pinza: true })], CON).ausentes['red.potencia']).toEqual({ porque: 'falta_lectura' })
    // Aislado, no hay calle que falte.
    expect(juntar([parte(UNO), parte(UNO)], { hayPinza: false, conCalle: false })).toMatchObject({ ausentes: {}, valores: { 'carga.potencia': 23_400 } })
  })
  it('la casa se calcula, y se dice, cuando la salida del inversor no vale', () => {
    const hibrido = (mas: object) => con({ 'bateria.potencia': 1000, ...mas })
    const casa = (...L: Valores[]) => { const t = juntar(L.map((v, i) => parte(v, { pinza: i === 0 })), CON); return [t.valores['carga.potencia'], t.cargaCalculada] }
    expect(casa(hibrido({}), hibrido({}))).toEqual([23_900, false])
    // No la da.
    expect(casa(hibrido({}), con({ 'bateria.potencia': 1000 }, ['inversor.potencia']))).toEqual([26_500, true])
    // La da sin signo: lo que rectifica de la calle para cargar la batería va en otro registro.
    expect(casa(hibrido({}), hibrido({ 'crudo.inversor.rectificada': 0 }))).toEqual([26_500, true])
    // Hay una planta eléctrica dando por su puerto.
    expect(casa(hibrido({}), hibrido({ 'generador.potencia': 2000 }))).toEqual([28_500, true])
    // Da lo del grupo.
    expect(casa(hibrido({ 'pv.potencia': 24_000, 'inversor.potencia': 23_400 }), hibrido({}))).toEqual([26_500, true])
  })
  it('el que cuenta lo del grupo no se suma dos veces, tampoco en los contadores', () => {
    const t = juntar([parte(con({ 'pv.potencia': 24_000, 'energia.hoy.pv': 80 }), { pinza: true }), parte(con({ 'energia.hoy.pv': 40 }))], CON)
    expect(t.valores['pv.potencia']).toBe(24_000)
    expect(t.valores).not.toHaveProperty(['energia.hoy.pv'])
    expect(t.ausentes['energia.hoy.pv']).toEqual({ porque: 'del_grupo' })
    expect(juntar([parte({ 'pv.potencia': 24_000 }, { pinza: true }), parte(UNO)], CON).pvEstimado).toBe(true)
  })
  it('dos baterías con cargas distintas no tienen una media que valga', () => {
    const soc = (...L: (number | null)[]) => { const t = juntar(L.map((x, i) => parte(x === null ? null : con({ 'bateria.soc': x }), { pinza: i === 0, suele: new Set(['bateria.soc']) })), CON); return t.valores['bateria.soc'] ?? t.ausentes['bateria.soc'] }
    expect(soc(60, 64)).toBe(62)
    expect(soc(20, 90)).toEqual({ porque: 'distintas' })
    expect(soc(60, null)).toEqual({ porque: 'faltan_inversores' })
  })
})

describe('el día', () => {
  const dia = (x: Partial<DiaDeUno> = {}): DiaDeUno => ({ pv: 400, importada: null, exportada: null, cargaBateria: null, descargaBateria: null, generador: null, entero: true, cobertura: 1, pvEstimado: false, ...x })
  const sitio = (d: DiaDeUno | null, conPaneles = true) => ({ conPaneles, conBateria: false, dia: d })
  const O = { conCalle: true, conBateria: false, deTodoElDia: false }, pinza = dia({ importada: 100, exportada: 50 })
  it('suma los días de cada uno, y la casa sale de ellos y de la pinza', () => {
    expect(juntarDia([sitio(pinza), sitio(dia({ pv: 380 }))], [], pinza, [], O)).toMatchObject({ pv: 780, importada: 100, exportada: 50, carga: 830, van: null, cobertura: 1 })
  })
  it('si uno no dijo nada, o solo parte, no hay total', () => {
    const calla = juntarDia([sitio(pinza), sitio(null)], [], pinza, [], O)
    expect(calla).toMatchObject({ pv: null, carga: null, importada: 100, van: { pv: { valor: 400, leidos: 1, de: 2 } }, cobertura: 0.5 })
    expect(juntarDia([sitio(pinza), sitio(dia({ pv: 90, entero: false, cobertura: 0.2 }))], [], pinza, [], O)).toMatchObject({ pv: null, carga: null, van: { pv: { valor: 490, leidos: 1, de: 2 } } })
  })
  it('cuenta lo que dio el que se quitó ese día, sin esperar nada más de él', () => {
    expect(juntarDia([sitio(pinza)], [dia({ pv: 200, entero: false })], pinza, [], O)).toMatchObject({ pv: 600, van: null })
  })
  it('del que no tiene paneles no se esperan', () => {
    expect(juntarDia([sitio(pinza), sitio(dia({ pv: null }), false)], [], pinza, [], O)).toMatchObject({ pv: 400, van: null })
  })
})
