/** Una planta a una hora que ya pasó: lo de cada inversor y de cada string sale de su historia, con los mismos huecos, y se pide lo justo. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { diaFlota, FLOTA, sistemaDe } from '../src/datos/flota.ts'
import { lecturas, leidosDe, mudoDesde, mudosDe, pideCadaUno, sinHoraDe, totalesDe } from '../src/datos/sistemas.ts'
import { esquema } from '../src/instalacion/grupos.ts'
import { ahora, plantilla, type Equipo } from '../src/instalacion/motor.ts'
import { pinta, type Aparte } from '../src/instalacion/pintura.ts'
import { ErrorDatos, type Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id, FECHA = '2026-12-26'
const A = FICHA.sistema.equipos[0]!.id, B = '00000000-0000-4000-8000-0000000000b2'
/** La casa de ejemplo con otro inversor igual: dos entradas en el primero y una en el segundo. */
const planta: Api.FichaSistema = {
  ...FICHA, equipos: [...FICHA.equipos, FICHA.equipos[0]!],
  sistema: { ...FICHA.sistema, equipos: [...FICHA.sistema.equipos, { ...FICHA.sistema.equipos[0]!, id: B }], strings: FICHA.sistema.strings.map((s, i) => ({ ...s, inversorId: i < 2 ? A : B, mppt: i < 2 ? i + 1 : 1 })) },
  lectura: { ...FICHA.lectura!, porInversor: Object.fromEntries([A, B].map((id) => [id, { ts: FICHA.lectura!.ts, valores: { 'pv.potencia': 900, 'pv.1.tension': 300, 'pv.1.corriente': 3 }, fallidas: [], antigua: false }])) },
}
/** Las 0:00 en la casa. */
const INICIO = Date.parse(`${FECHA}T04:00:00Z`), ts = Array.from({ length: 288 }, (_, i) => new Date(INICIO + i * 3e5).toISOString())
/** Un valor de las 6 a las 12; `calla` es un tramo sin nada. */
const dia = (v: number, calla: [number, number] = [0, 0]) => ts.map((_, i) => { const h = i / 12; return h < 6 || h > 12 || (h >= calla[0] && h < calla[1]) ? null : v })
const historia = (strings: boolean): Api.HistoriaInversores => ({
  fecha: FECHA, origen: 'emulado', ts,
  inversores: [A, B].map((id, k) => {
    const calla: [number, number] = k ? [8.5, 9.5] : [0, 0], entrada = (mppt: number, w: number, v: number, a: number) => ({ mppt, stringIds: [], nombre: '', potenciaW: dia(w, calla), tensionV: dia(v, calla), corrienteA: dia(a, calla) })
    // La segunda entrada del primero no da corriente; marca cero, no un hueco.
    return { id, nombre: `Inversor ${k + 1}`, pv: dia(k ? 800 : 2000, calla), ...(strings && { strings: k ? [entrada(1, 800, 320, 2.5)] : [entrada(1, 2000, 400, 5), entrada(2, 0, 410, 0)] }) }
  }),
})
const PIDE = (strings: boolean) => ({ id: ID, consulta: { fecha: FECHA, ...(strings && { strings: 'true' }) } })
let pedidos: string[] = []
const fuente = { pedir: (n: string, p: { consulta?: object }) => { if (n !== 'historiaInversores') return Promise.reject(new ErrorDatos(404, 'no', 'No está.')); pedidos.push(JSON.stringify(p.consulta)); return new Promise(() => {}) }, escuchar: () => () => {} } as unknown as Fuente
const cede = () => new Promise((ok) => setTimeout(ok, 0))
function abre(f: Api.FichaSistema = planta) {
  pedidos = []
  arrancar(fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' })
  poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, f); ponerAhora(Date.parse(f.lectura!.ts) + 20_000)
  const x = () => FLOTA.find((q) => q.id === ID)!; sistemaDe(x()); ponerAhora(hora.ms)
  return () => ({ s: sistemaDe(x()), d: diaFlota(x(), hora.h) })
}
const llega = (strings: boolean) => { poner('historiaInversores', PIDE(strings), historia(strings)); ponerAhora(hora.ms) }
const strings = (de: ReturnType<typeof abre>, h: number) => { const { s, d } = de(); return lecturas(s, d, h, 'normal').strings }
afterEach(parar)

describe('a una hora pasada', () => {
  it('cada string dice lo suyo, con sus voltios y amperios; el cero es cero', () => {
    const de = abre(); llega(true)
    expect(strings(de, 9.75).map((q) => [q.kw, q.v, q.a])).toEqual([[2, 400, 5], [0, 410, 0], [0.8, 320, 2.5]])
    expect([mudosDe(de().s, 9.75).size, leidosDe(de().s, 9.75), sinHoraDe(de().s, 9.75)]).toEqual([0, null, false])
  })
  it('el inversor callado queda él solo sin cifra, y se dice cuántos van', () => {
    const de = abre(); llega(true)
    expect(strings(de, 9).map((q) => q.kw)).toEqual([2, 0, null])
    expect([...mudosDe(de().s, 9)]).toEqual([1]); expect(leidosDe(de().s, 9)).toEqual({ n: 1, de: 2 }); expect(totalesDe(de().s, 9)).toEqual([2, null])
    expect(mudoDesde(de().s, 1, 9)).toEqual({ cuando: 'Hoy, 8:30\u00a0am', lapso: expect.stringContaining('llevaba') })
  })
  it('sin su historia, como antes: no se sabe lo de cada uno y no es que callaran', () => {
    const de = abre()
    expect([sinHoraDe(de().s, 9), mudosDe(de().s, 9).size, totalesDe(de().s, 9)]).toEqual([true, 0, null])
    expect(strings(de, 9).map((q) => q.kw)).toEqual([null, null, null])
  })
  it('el total de cada inversor vale antes de que lleguen sus strings', () => {
    const de = abre(); llega(false)
    expect(totalesDe(de().s, 9.75)).toEqual([2, 0.8]); expect(strings(de, 9.75).map((q) => q.kw)).toEqual([null, null, null])
  })
  it('más allá de lo que se ha pedido no es que callaran', () => {
    const de = abre(); poner('historiaInversores', PIDE(false), { ...historia(false), inversores: historia(false).inversores.map((i) => ({ ...i, pv: i.pv.map((v, k) => (k > 96 ? null : v)) })) }); ponerAhora(hora.ms)
    expect([sinHoraDe(de().s, 11), mudosDe(de().s, 11).size]).toEqual([true, 0])
  })
  it('al volver a ahora manda la lectura en vivo', () => {
    const de = abre(); llega(true)
    expect(strings(de, hora.h).map((q) => q.v)).toEqual([300, null, 300]); expect(totalesDe(de().s, hora.h)).toEqual([0.9, 0.9])
  })
})

describe('lo que se pide', () => {
  it('al abrir, solo los inversores; los strings, al mirar atrás; y mover la barra no pide más', async () => {
    const de = abre(); pideCadaUno(de().s, hora.h); await cede()
    expect(pedidos).toEqual([JSON.stringify(PIDE(false).consulta)])
    pedidos = []; pideCadaUno(de().s, 9); await cede()
    expect(pedidos).toEqual([JSON.stringify(PIDE(true).consulta)])
    llega(true); pedidos = []
    for (const h of [7, 9, 11, hora.h, 8, hora.h - 0.1]) pideCadaUno(de().s, h)
    await cede(); expect(pedidos).toEqual([])
  })
  it('con un solo inversor, nada', async () => {
    const de = abre(FICHA); for (const h of [hora.h, 9]) pideCadaUno(de().s, h); await cede()
    expect(pedidos).toEqual([])
  })
})

describe('dos strings en la misma entrada', () => {
  // No salen uno a uno: sumando los que salen, al total de paneles le faltarían los dos.
  const INV = ['a', 'b'], inst = plantilla({ tipo: 'inyeccion', equipos: INV.map((id) => ({ id, catalogoId: null, tipo: 'inversor', modelo: 'Inversor', cantidad: 1, tecnica: {} }) as unknown as Equipo), strings: INV.flatMap((inversorId) => [1, 1, 2].map((mppt, i) => ({ id: `${inversorId}${i}`, nombre: `${i + 1}`, paneles: 10, mppt, inversorId }))) } as unknown as Parameters<typeof plantilla>[0])
  const base: Aparte = { soc: null, tempInversor: null, tempBateria: null, sinLuz: false, parado: false, caidos: [], link: { enLinea: true, hace: '' }, marca: null, dan: null }
  const v = { 'pv.potencia': 12000, 'pv.1.tension': 500, 'pv.1.corriente': 16, 'pv.2.tension': 500, 'pv.2.corriente': 8 }, [a, b] = inst.piezas.filter((p) => p.clase === 'inversor')
  it('el total es lo que dice cada inversor, y con uno callado se dice cuántos van', () => {
    const t = pinta(inst, esquema(inst), ahora(inst, { [a!.id]: v, [b!.id]: v }), { ...base, totales: { [a!.id]: 12, [b!.id]: 12 } }, 'kw').t
    expect(t['panel']!.cifra).toMatchObject({ v: 24 }); expect(t['inversor']!.partes!.map((q) => q.cifra.v)).toEqual([12, 12])
    const uno = pinta(inst, esquema(inst), ahora(inst, { [a!.id]: v, [b!.id]: {} }), { ...base, totales: { [a!.id]: 12 } }, 'kw').t
    expect(uno['panel']!.cifra).toMatchObject({ v: 12, van: '1 de 2' }); expect(uno['inversor']!.partes!.map((q) => [q.cifra.v, q.sin])).toEqual([[12, false], [null, true]])
  })
})
