/** Acercar una gráfica: qué se le pide al servidor, qué se hace con lo que contesta y hasta dónde deja llegar. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { fuenteFina } from '../src/datos/finas.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { msDe } from '../src/fuentes/real/adaptar/tiempo.ts'
import { arrancar, hora, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'
import { franja } from '../src/graficas/comun.tsx'
import { afina } from '../src/graficas/detalle.ts'
import { conPuntos, hastaFina, MINIMO, MINIMO_TRAMOS, minimoDe, valorEn, type Fina } from '../src/graficas/ventana.ts'

const lee = (n: string): unknown => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', `${n}.json`), 'utf8'))
const FLOTA0 = Api.Flota.parse(lee('flota')), FICHA = Api.FichaSistema.parse(lee('naco-ficha')), ID = FICHA.sistema.id
type Consulta = { claves: string; desde: string; hasta: string; puntos: number }
type Curva = { t: number[]; valores: (number | null)[]; minimos?: (number | null)[]; maximos?: (number | null)[]; pasoS?: number }
const pedidos: { nombre: string; id?: string; consulta: Consulta; senal?: AbortSignal }[] = []
let contesta: (q: Consulta) => Partial<Api.DetalleSeries> & { curvas: Record<string, Curva> }
const detalle = (q: Consulta): Api.DetalleSeries => { const { curvas, ...mas } = contesta(q), g = { dias: 3, desde: '2026-12-23T00:00:00.000Z' }; return Api.DetalleSeries.parse({ desde: q.desde, hasta: q.hasta, origen: 'emulado', fuente: 'lecturas', guardado: { lecturas: g, tramos: { ...g, dias: 400 } }, ...mas,
  series: Object.entries(curvas).map(([clave, c]) => ({ clave, etiqueta: clave, unidad: 'W', motivo: null, pasoS: c.pasoS ?? 5, agrupada: !!c.minimos, t: c.t, valores: c.valores, ...(c.minimos ? { minimos: c.minimos, maximos: c.maximos } : {}), min: null, max: null })) }) }
const fuente = { pedir: (nombre: string, p: { id?: string; consulta: Consulta; senal?: AbortSignal }) => { if (nombre !== 'detalleSeries') return new Promise(() => {}); pedidos.push({ nombre, ...p }); return Promise.resolve(detalle(p.consulta)) }, escuchar: () => () => {} } as unknown as Fuente
function abre() { pedidos.length = 0; arrancar(fuente, { id: '00000000-0000-4000-8000-000000000001', nombre: 'Persona', correo: 'p@example.com', rol: 'tecnico' }); poner('flota', {}, FLOTA0); poner('fichaSistema', { id: ID }, FICHA); ponerAhora(Date.parse(FICHA.lectura!.ts) + 1000) }
const UNO = Array<number | null>(144).fill(1), pide = (ids: string[], mas: Partial<Parameters<typeof fuenteFina.pide>[0]> = {}) => fuenteFina.pide({ sistema: ID, ids, desde: 9, hasta: 10, paso: 5 / 3600, dia: Object.fromEntries(ids.map((i) => [i, UNO])), ahora: hora.h, ...mas })
afterEach(parar)

it('pide el rato que se ve, a su hora, con las claves del servidor, y pasa los vatios a kW', async () => {
  abre(); contesta = () => ({ curvas: { 'pv.potencia': { t: [0, 5, 10], valores: [2000, 2500, 3000] }, 'bateria.soc': { t: [2], valores: [80] } } })
  const f = await pide(['pv', 'soc'])
  expect(pedidos).toHaveLength(1); expect(pedidos[0]).toMatchObject({ id: ID, consulta: { claves: 'pv.potencia,bateria.soc', desde: new Date(msDe(hora.dia, 9)).toISOString(), hasta: new Date(msDe(hora.dia, 10)).toISOString(), puntos: 720 } })
  expect(f.pv!.v).toEqual([2, 2.5, 3]); expect(f.soc!.v).toEqual([80]); expect(f.pv!.t![1]! - 9).toBeCloseTo(5 / 3600, 9)
  expect(valorEn(UNO, f.pv, 9 + 2.5 / 3600)).toBeCloseTo(2.25, 6)
})
it('nunca pide lo que no ha pasado', async () => { abre(); contesta = () => ({ curvas: {} }); await pide(['pv'], { desde: 12, hasta: 14 }); expect(Date.parse(pedidos[0]!.consulta.hasta)).toBeLessThanOrEqual(hora.ms); pedidos.length = 0; await pide(['pv'], { desde: 20, hasta: 21 }); expect(pedidos).toEqual([]) })
it('un hueco es un hueco: no se une, no se lee y no es un cero', async () => {
  abre(); contesta = () => ({ curvas: { 'pv.potencia': { t: [0, 5, 10, 600], valores: [1000, 1000, null, 0], pasoS: 5 }, 'red.frecuencia': { t: [0, 5], valores: [60, 0] } } })
  const f = await pide(['pv', 'hz']); expect(valorEn(UNO, f.pv, 9 + 300 / 3600)).toBeNull(); expect(valorEn(UNO, f.pv, 9 + 600 / 3600)).toBe(0); expect(f.hz!.v).toEqual([60, null])
})
it('más de ocho curvas van en varias preguntas', async () => { abre(); contesta = () => ({ curvas: {} }); await pide(['pv', 'casa', 'calle', 'bat', 'soc', 'vbat', 'abat', 'tbat', 'vca', 'hz']); expect(pedidos.map((q) => q.consulta.claves.split(',').length)).toEqual([8, 2]) })
it('lo que se calcula de varias, lo que no se midió y lo que no es de un sistema no se piden', async () => {
  abre(); contesta = () => ({ curvas: {} }); const f = await pide(['dif', 'casa'], { dia: { dif: UNO, casa: Array(144).fill(null) } }); expect(pedidos).toEqual([]); expect(conPuntos(f.dif)).toBeUndefined(); expect(valorEn(UNO, f.dif, 9.2)).toBe(1); expect(minimoDe([f.dif])).toBe(MINIMO_TRAMOS)
  await pide(['pv'], { sistema: 'todos' }); expect(pedidos).toEqual([])
})
it('donde solo quedan medias de cinco minutos no se ofrece acercar más', async () => {
  abre(); contesta = () => ({ fuente: 'tramos', guardado: { lecturas: { dias: 3, desde: null }, tramos: { dias: 400, desde: null } }, curvas: { 'pv.potencia': { t: [0, 300, 600], valores: [1000, 1100, 1200], pasoS: 300 } } })
  const f = await pide(['pv']); expect(pedidos).toHaveLength(1); expect(f.pv!.tramos).toBe(true); expect(minimoDe([f.pv])).toBe(MINIMO_TRAMOS); expect(minimoDe([undefined])).toBe(MINIMO); expect(minimoDe([{ ...f.pv!, tramos: false }, f.pv])).toBe(MINIMO)
})
it('si a medio trozo empiezan las lecturas, cada parte sale con lo mejor que queda', async () => {
  abre(); const crudo = new Date(msDe(hora.dia, 9.5)).toISOString(), G = { lecturas: { dias: 3, desde: crudo }, tramos: { dias: 400, desde: null } }
  contesta = (q) => (q.desde === crudo ? { guardado: G, curvas: { 'pv.potencia': { t: [0, 60], valores: [5000, 6000], minimos: [4000, 5000], maximos: [7000, 8000], pasoS: 60 } } } : { fuente: 'tramos', guardado: G, curvas: { 'pv.potencia': { t: [0, 900, 1800, 2100], valores: [1000, 2000, 5100, 6100], pasoS: 300 } } })
  const f = (await pide(['pv'])).pv!; expect(f.v).toEqual([1, 2, 5, 6]); expect(f.t!.map((t) => +t.toFixed(3))).toEqual([9, 9.25, 9.5, 9.517]); expect(f.min).toEqual([null, null, 4, 5]); expect(f.max).toEqual([null, null, 7, 8]); expect(f.tramos).toBe(false)
})
it('lleva la señal con que se cancela, y el día que no es hoy se pide de ese día', async () => {
  abre(); contesta = () => ({ curvas: {} }); const c = new AbortController(); await pide(['pv'], { senal: c.signal, otroDia: hora.dia - 2 }); expect(pedidos[0]!.senal).toBe(c.signal); expect(pedidos[0]!.consulta.desde).toBe(new Date(msDe(hora.dia - 2, 9)).toISOString())
})
it('la franja se corta en los huecos', () => { expect(franja([1, 1, null, 2, 2], [3, 3, null, 4, 4], (i) => i, (v) => v)).toBe('M0.0 3.0L1.0 3.0L1.0 1.0L0.0 1.0ZM3.0 4.0L4.0 4.0L4.0 2.0L3.0 2.0Z') })
it('la hora que se mira dice lo mismo que la línea, y fuera del detalle no cambia nada', () => {
  const f: Fina = { desde: 9, paso: 5 / 3600, hasta: 10, t: [9, 9.5, 10], v: [2, 4, 6] }, m = { hora: 9.5, pv: 1, casa: 1, bateria: null, calle: null, soc: 50, estimado: false, sinLuz: false }, d = { pv: UNO, casa: UNO, bateria: UNO, calle: UNO } as never
  expect(hastaFina(f)).toBe(10); expect(afina(m, d, { pv: f }, 9.5, true)).toEqual({ ...m, pv: 4 }); expect(afina(m, d, { pv: f }, 9.5, false)).toBe(m); expect(afina(m, d, { pv: f }, 11, true).pv).toBe(1); expect(afina({ ...m, estimado: true }, d, { pv: f }, 9.5, true).pv).toBe(1)
})
