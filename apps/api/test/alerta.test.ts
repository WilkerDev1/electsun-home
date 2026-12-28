/** Ocultar una alerta, su ficha por dentro, los eventos de un rato y lo que se conserva al limpiar. Todos los números son inventados. */
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { purgar } from '../src/consultas/historia.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

let e: Entorno, cliente: string, tecnico: string, admin: string
let l: Awaited<ReturnType<typeof linkDePrueba>>
const casa = idDemo('casa-hibrida'), MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA
const CASA = { 'red.tension': 129.3, 'red.2.tension': 129, 'red.frecuencia': 60, 'red.potencia': 300, 'carga.potencia': 900, 'pv.potencia': 800, 'bateria.potencia': -200, 'bateria.soc': 90, 'bateria.temperatura': 30, 'inversor.estado': 'autoconsumo' }
let dia = 0

beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '14:00').toISOString() })
  l = await linkDePrueba(e, 'EL-AAAA-0690')
  await l.vincular(casa)
})
beforeEach(async () => {
  e.reloj.t = local('2026-12-27', '14:00').getTime() + dia++ * 10 * DIA
  await vaciar(e, casa)
  await e.ctx.bd.delete(t.linkCortes).where(eq(t.linkCortes.sistemaId, casa))
  await e.ctx.bd.update(t.sistemas).set({ golpe: null, golpePorVer: null, red: null }).where(eq(t.sistemas.id, casa))
  await entrar()
})
/** Las sesiones caducan al saltar el reloj. */
const entrar = async () => { [cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')] }
afterAll(async () => { await l.cerrar(); await e.cerrar() })

async function lee(...valores: Record<string, number | string>[]) { for (const v of valores) { e.reloj.t += 5000; await l.telemetria(v) } }
const a = (v: number) => ({ ...CASA, 'red.tension': v, 'red.2.tension': Math.round((v - 0.3) * 10) / 10 })
type Fila = typeof t.alertas.$inferInsert
/** Una alerta puesta a mano. */
async function pon(x: Partial<Fila> & { desde: Date }): Promise<string> {
  const id = randomUUID()
  await e.ctx.bd.insert(t.alertas).values({ id, sistemaId: casa, codigo: 'inversor.F12', clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', titulo: 'Aviso del inversor', detalle: 'Lo que diga.', ...x })
  return id
}
const hace = (ms: number) => new Date(e.reloj.t - ms)
const ficha = (id: string, token = tecnico) => e.ok<Api.FichaAlerta>('GET', `/sistemas/${casa}/alertas/${id}`, { token })
const alertas = (token = tecnico) => e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas`, { token })
/** Lo que se escribe a mano en la dirección. */
const rara = (id: string) => e.pedir('GET', `/sistemas/${casa}/alertas/${id}`, { token: tecnico }).then((r) => r.estado)
const oculta = async (id: string, token = tecnico) => (await alertas(token)).find((x) => x.id === id)?.oculta ?? false
const ocultar = (ids: string[], ocultas = true, token = tecnico) => e.pedir('POST', '/yo/avisos/ocultos', { token, cuerpo: { ids, ocultas } })
/** El caso de la captura, con otros números: sube de golpe, vuelve y baja. */
async function golpe(): Promise<string> {
  await lee(...Array.from({ length: 12 }, () => a(129.3)), a(131.9), a(131.9), a(131.9), a(131.9), a(130), a(130), a(130), a(130))
  return (await alertas()).find((x) => x.codigo === 'red.golpe')!.id
}

it('una dirección que no es de ninguna alerta es un 404, no un fallo', async () => { expect([await rara('no-es-un-id'), await rara(randomUUID())]).toEqual([404, 404]) })

describe('quitarla de las vistas previas', () => {
  it('es de cada uno, no la cierra y la da por vista; leerla en la campana no la oculta', async () => {
    const id = await pon({ desde: hace(HORA) })
    expect((await e.pedir('POST', '/yo/avisos/leidos', { token: tecnico, cuerpo: { ids: [id] } })).estado).toBe(200)
    expect(await oculta(id)).toBe(false)
    expect((await ocultar([id])).cuerpo).toEqual({ marcados: 1 })
    expect([await oculta(id), await oculta(id, admin), await oculta(id, cliente)]).toEqual([true, false, false])
    expect((await alertas()).find((x) => x.id === id)!.hasta).toBeNull()
    const enFlota = async (token: string) => (await e.ok<Api.Flota>('GET', '/flota', { token })).alertas.find((x) => x.alerta.id === id)
    expect(await enFlota(admin)).toMatchObject({ leido: false })
    const suya = await enFlota(tecnico)
    if (suya) expect(suya).toMatchObject({ leido: true, alerta: { oculta: true } })
    // Leer después no la devuelve; devolverla no la deja sin leer.
    await e.pedir('POST', '/yo/avisos/leidos', { token: tecnico, cuerpo: { ids: [id] } })
    expect(await oculta(id)).toBe(true)
    await ocultar([id], false)
    expect(await oculta(id)).toBe(false)
    expect((await ficha(id)).alerta.oculta).toBeUndefined()
  })
  it('vuelve si se repite, si empeora o si le pasa a otro', async () => {
    const id = await pon({ desde: hace(HORA), strings: ['S1'] })
    for (const cambio of [{ veces: 2 }, { gravedad: 'critica' as const }, { strings: ['S1', 'S2'] }]) {
      await ocultar([id])
      expect(await oculta(id)).toBe(true)
      await e.ctx.bd.update(t.alertas).set(cambio).where(eq(t.alertas.id, id))
      expect(await oculta(id)).toBe(false)
    }
    // Y si mejora, sigue como la dejó.
    await ocultar([id])
    await e.ctx.bd.update(t.alertas).set({ gravedad: 'aviso', strings: ['S1'] }).where(eq(t.alertas.id, id))
    expect(await oculta(id)).toBe(true)
  })
  it('una ajena, una que no existe o la que es solo de la casa: ni se oculta ni se dice', async () => {
    const id = await pon({ desde: hace(HORA) }), deCampo = await pon({ desde: hace(HORA), hasta: hace(HORA), codigo: 'red.golpe', clase: 'red', gravedad: 'info' })
    expect((await ocultar([id, randomUUID()])).estado).toBe(404)
    expect((await ocultar([id, deCampo], true, cliente)).estado).toBe(404)
    expect(await oculta(id, cliente)).toBe(false)
    expect(await e.ctx.bd.select().from(t.avisosLeidos).where(eq(t.avisosLeidos.alertaId, id))).toEqual([])
  })
})

describe('la ficha', () => {
  it('la inestabilidad de la red, con las dos lecturas del salto', async () => {
    const f = await ficha(await golpe())
    expect(f.significa).toBe('La tensión de la red subió 2.6 V de golpe, de 129.3 a 131.9 V, sin cambios en el consumo: vino de fuera. Fueron 2 saltos en menos de un minuto. Sigue dentro de lo normal, de ≈108 a ≈132 V.')
    expect(f).toMatchObject({ carril: 'red', hacer: { quien: 'nadie' }, prueba: { fuente: 'lecturas', cadaMin: null, inversor: null, banda: { min: 108, max: 132, estimada: true } }, otras: { cuantas: 0, lista: [] } })
    expect(f.prueba!.puntos.map((p) => p.valor)).toEqual([129.3, 131.9])
    expect(Date.parse(f.prueba!.puntos[1]!.ts) - Date.parse(f.prueba!.puntos[0]!.ts)).toBe(5000)
    expect(f.prueba!.series.map((x) => x.clave)).toEqual(['red.tension', 'red.2.tension', 'carga.potencia'])
    expect(f.tecnico).toMatchObject({ codigo: 'red.golpe' })
    expect(f.tecnico!.regla).toContain('0.8 V')
    expect(f.tecnico!.valores.find((x) => x.que === 'El mayor')!.valor).toBe('2.6 V')
  })
  it('con una tensión entre líneas y otra a neutro, cada una se mira con lo suyo', async () => {
    const de = (v1: number, v2: number) => ({ ...CASA, 'red.tension': v1, 'red.2.tension': v2 }), veces = (n: number, x: ReturnType<typeof de>) => Array.from({ length: n }, () => x)
    await lee(...veces(12, de(240, 120.2)), ...veces(4, de(240, 123)), ...veces(4, de(240, 121)))
    const f = await ficha((await alertas()).find((x) => x.codigo === 'red.golpe')!.id)
    expect(f.significa).toContain('subió 2.8 V de golpe, de 120.2 a 123.0 V')
    expect(f.significa).toContain('Sigue dentro de lo normal, de ≈108 a ≈132 V.')
    expect(f.prueba).toMatchObject({ banda: { min: 108, max: 132 }, series: [{ clave: 'red.2.tension' }, { clave: 'carga.potencia' }] })
    expect(f.tecnico!.valores.find((x) => x.que === 'Tensión de la red')!.valor).toBe('121.0 a 123.0 V')
  })
  it('con tres fases, un salto que solo se ve en la tercera se explica y se dibuja con ella', async () => {
    const de = (v3: number) => ({ ...CASA, 'red.tension': 121, 'red.2.tension': 120.5, 'red.3.tension': v3 })
    await lee(...Array.from({ length: 12 }, () => de(120)), ...Array.from({ length: 4 }, () => de(134)), ...Array.from({ length: 4 }, () => de(121)))
    const golpe3 = await ficha((await alertas()).find((x) => x.codigo === 'red.golpe')!.id)
    expect(golpe3.significa).toContain('subió 14.0 V de golpe, de 120.0 a 134.0 V')
    expect(golpe3.significa).toContain('Se salió de lo normal')
    expect([...new Set(golpe3.prueba!.puntos.map((p) => p.clave))]).toEqual(['red.3.tension'])
    expect(golpe3.prueba!.series.map((x) => x.clave)).toEqual(['red.tension', 'red.2.tension', 'red.3.tension', 'carga.potencia'])
    // Y un aviso de tensión no dice que todo estaba bien mirando solo la primera.
    const f = await ficha(await pon({ desde: hace(40_000), hasta: hace(20_000), codigo: 'red.voltaje', clase: 'red', asunto: 'voltaje_calle' }))
    expect(f.significa).toBe('La tensión de la red llegó a 134.0 V. Lo normal es de ≈108 a ≈132 V.')
  })
  it('con la red anotada, lo normal es lo de esa red y no lleva «≈»', async () => {
    await e.ctx.bd.update(t.sistemas).set({ red: { tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'anotada', anotadaPor: 'Prueba', fecha: '2026-12-01' } }).where(eq(t.sistemas.id, casa))
    const f = await ficha(await golpe())
    expect(f.prueba!.banda!.estimada).toBe(false)
    expect(f.significa).not.toContain('≈')
  })
  it('el cliente no recibe la que es de la casa, ni códigos ni reglas de las suyas; el de otro cliente, nada', async () => {
    const id = await golpe(), suya = await pon({ desde: hace(HORA), tecnico: 'F12: Grid relay stuck' })
    expect((await e.pedir('GET', `/sistemas/${casa}/alertas/${id}`, { token: cliente })).estado).toBe(404)
    const f = await ficha(suya, cliente)
    expect(f.tecnico).toBeNull()
    expect(JSON.stringify(f)).not.toContain('Grid relay')
    expect((await ficha(suya)).significa).toContain('Grid relay')
    // De otro sistema: como si no existiera.
    expect((await e.pedir('GET', `/sistemas/${idDemo('casa-tradicional')}/alertas/${suya}`, { token: admin })).estado).toBe(404)
    expect((await e.pedir('GET', `/sistemas/${casa}/alertas/${suya}`)).estado).toBe(401)
  })
  it('sin lecturas de ese rato, lo dice y no inventa ninguna', async () => {
    const f = await ficha(await pon({ desde: hace(40 * DIA), hasta: hace(40 * DIA - 5 * MIN), codigo: 'bateria_caliente', clase: 'bateria', asunto: 'bateria_caliente' }))
    expect(f.significa).toBe('La batería avisó de temperatura alta.')
    expect(f.hacer.quien).toBe('nadie')
    expect(f.prueba === null || (f.prueba.fuente === null && !f.prueba.series.length && !f.prueba.puntos.length)).toBe(true)
  })
  it('con más lecturas de las que caben en la curva, los extremos son los leídos y no la media de su grupo', async () => {
    await lee(CASA)
    const id = await pon({ desde: hace(80 * MIN), hasta: hace(5 * MIN), codigo: 'bateria_baja', clase: 'bateria', asunto: 'bateria_baja' }), corte = await pon({ desde: hace(40 * MIN), hasta: hace(5 * MIN), codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon' }), d = hace(40 * MIN).getTime()
    // Una cada 5 s; una sola al 10 %, y la red cae a mitad de un grupo.
    await e.ctx.bd.insert(t.crudo).values(Array.from({ length: 1190 }, (_, i) => { const ts = hace(100 * MIN - i * 5000); return { sistemaId: casa, ts, origen: 'emulado' as const, valores: { ...CASA, 'bateria.soc': i === 700 ? 10 : 20, 'red.tension': ts.getTime() < d ? 121 : 0 }, fallidas: [] } }))
    const f = await ficha(id)
    expect(f.prueba!.series.find((x) => x.clave === 'bateria.soc')!.agrupada).toBe(true)
    expect(f.significa).toContain('bajó al 10 %')
    expect((await ficha(corte)).significa).toContain('venía dando 121 V')
  })
  it('una que dura tres semanas y sigue abierta', async () => {
    await lee(CASA)
    const f = await ficha(await pon({ desde: hace(21 * DIA) }))
    expect(f.alerta.hasta).toBeNull()
    expect(Date.parse(f.prueba!.desde)).toBeLessThan(e.reloj.t - 21 * DIA)
    expect(['medias', null]).toContain(f.prueba!.fuente)
  })
  it('las otras veces, la última primero, con el total', async () => {
    const ids: string[] = []
    for (let i = 1; i <= 70; i++) ids.push(await pon({ desde: hace(i * DIA), hasta: hace(i * DIA - MIN) }))
    await pon({ desde: hace(500 * DIA), hasta: hace(500 * DIA - MIN) })
    const f = await ficha(ids[0]!)
    expect([f.otras.cuantas, f.otras.lista.length, f.otras.lista[0]!.id]).toEqual([69, 60, ids[1]])
  })
})

describe('los eventos de un rato', () => {
  const eventos = (desde: Date, hasta: Date, token = tecnico, mas = '') => e.ok<Api.EventosSistema>('GET', `/sistemas/${casa}/eventos?desde=${desde.toISOString()}&hasta=${hasta.toISOString()}${mas}`, { token })
  it('cada cosa en su carril, cada corte en su sitio, y lo que empezó antes también entra', async () => {
    const d = (h: number) => hace(h * HORA), iso = (h: number) => d(h).toISOString()
    await pon({ desde: d(100) })
    await pon({ desde: d(8), hasta: d(2), codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', veces: 2, episodios: [[iso(8), iso(7)], [iso(3), null]] })
    await pon({ desde: d(5), hasta: d(5), codigo: 'red.golpe', clase: 'red', gravedad: 'info', titulo: 'Inestabilidad en la red' })
    await pon({ desde: d(4), codigo: 'garantia.x.0', clase: 'garantia', asunto: 'garantia' })
    await e.ctx.bd.insert(t.linkCortes).values([{ linkId: l.linkId, sistemaId: casa, desde: d(6), hasta: d(5.5) }, { linkId: l.linkId, sistemaId: casa, desde: d(5.2), hasta: new Date(d(5.2).getTime() + 5000) }])
    const r = await eventos(d(10), d(0)), suyos = r.eventos.filter((x) => x.carril !== 'visitas' && x.carril !== 'cambios')
    expect(suyos.map((x) => [x.carril, x.titulo, x.abierto])).toEqual([
      ['inversor', expect.any(String), true], ['red', 'Corte de red', false], ['conexion', 'El monitoreo se quedó sin conexión', false],
      ['red', 'Inestabilidad en la red', false], ['red', 'Corte de red', false],
    ])
    expect(suyos.at(-1)!.hasta).toBe(iso(2))
    // El cliente no ve la inestabilidad.
    expect((await eventos(d(10), d(0), cliente)).eventos.some((x) => x.titulo === 'Inestabilidad en la red')).toBe(false)
    expect((await eventos(d(1.5), d(1))).eventos.filter((x) => x.carril === 'red')).toEqual([])
  })
  it('lo que no cabe se cuenta, con cada una de sus veces; y lo que el cliente no ve no le gasta sitio', async () => {
    const m = (n: number) => hace(n * MIN), fila = (n: number, x: Partial<Fila> = {}): Fila => ({ id: randomUUID(), sistemaId: casa, codigo: 'red.golpe', clase: 'red', gravedad: 'info', asunto: 'voltaje_calle', titulo: 'Inestabilidad en la red', detalle: '', desde: m(n), hasta: m(n), ...x })
    await e.ctx.bd.insert(t.alertas).values(Array.from({ length: 2000 }, (_, i) => fila(i + 1)))
    // Empezó antes que todas: un corte que no entra en lo que se pide, otro viejo y el último, de hace nada.
    await pon({ desde: m(5000), hasta: hace(MIN / 4), codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', veces: 3, episodios: [[m(5000), m(4990)], [m(3500), m(3490)], [hace(MIN / 2), null]].map(([a, b]) => [a!.toISOString(), b?.toISOString() ?? null]) })
    const r = await eventos(m(4000), m(0)), suyo = await eventos(m(4000), m(0), cliente), otros = r.eventos.filter((x) => x.carril !== 'red').length
    expect([r.eventos.length, r.eventos.at(-1)!.titulo, r.faltan]).toEqual([2000, 'Corte de red', 2 + otros])
    expect([suyo.eventos.filter((x) => x.carril === 'red').map((x) => x.titulo), suyo.faltan]).toEqual([['Corte de red', 'Corte de red'], 0])
  })
  it('cada una lleva su dato corto, sacado de lo guardado o de sus lecturas; el cliente no recibe lo del fabricante', async () => {
    await lee(CASA)
    const d = (min: number) => hace(min * MIN), lecturas = (desde: number, V: Record<string, number>[]) => e.ctx.bd.insert(t.crudo).values(V.map((v, i) => ({ sistemaId: casa, ts: new Date(d(desde).getTime() + i * MIN), origen: 'emulado' as const, valores: { ...CASA, ...v }, fallidas: [] })))
    await lecturas(300, [{ 'bateria.soc': 14 }, { 'bateria.soc': 10 }, { 'bateria.soc': 12 }]); await lecturas(200, [{ 'red.tension': 104.2 }, { 'red.tension': 108.7 }]); await lecturas(100, [{ 'bateria.temperatura': 51.4 }, { 'bateria.temperatura': 49 }])
    await pon({ desde: d(300), hasta: d(297), codigo: 'bateria_baja', clase: 'bateria', asunto: 'bateria_baja' })
    await pon({ desde: d(200), hasta: d(198), codigo: 'red.voltaje', clase: 'red', asunto: 'voltaje_calle' })
    await pon({ desde: d(150), hasta: d(149), codigo: 'red.golpe', clase: 'red', gravedad: 'info', asunto: 'voltaje_calle', titulo: 'Inestabilidad en la red', golpe: { saltos: 3, mayorV: 6.2 } as Fila['golpe'] })
    await pon({ desde: d(100), hasta: d(98), codigo: 'bateria_caliente', clase: 'bateria', asunto: 'bateria_caliente' })
    await pon({ desde: d(50), hasta: d(40), tecnico: 'F12 Texto del fabricante' })
    // Sin lecturas de ese rato no se dice nada: ni cero ni inventado.
    await pon({ desde: d(30 * 24 * 60), hasta: d(30 * 24 * 60 - 5), codigo: 'bateria_baja', clase: 'bateria', asunto: 'bateria_baja' })
    const de = async (token: string) => (await eventos(hace(40 * DIA), hace(0), token)).eventos.filter((x) => x.alertaId).map((x) => x.dato)
    expect(await de(tecnico)).toEqual([null, 'bajó a 10 %', '104.2 a 108.7 V', '3 saltos, hasta 6.2 V', 'llegó a 51.4 °C', 'F12 Texto del fabricante'])
    expect(await de(cliente)).toEqual([null, 'bajó a 10 %', '104.2 a 108.7 V', 'llegó a 51.4 °C', null])
  })
  it('la que volvió a pasar lleva en cada vez lo suyo, y lo que sale de medias va con ≈', async () => {
    await lee(CASA)
    const d = (min: number) => hace(min * MIN), soc = (desde: number, V: number[]) => e.ctx.bd.insert(t.crudo).values(V.map((v, i) => ({ sistemaId: casa, ts: new Date(d(desde).getTime() + i * MIN), origen: 'emulado' as const, valores: { ...CASA, 'bateria.soc': v }, fallidas: [] })))
    await soc(300, [14, 10, 12]); await soc(200, [19, 18, 19])
    await pon({ desde: d(300), hasta: d(198), codigo: 'bateria_baja', clase: 'bateria', asunto: 'bateria_baja', veces: 2, episodios: [[d(300).toISOString(), d(298).toISOString()], [d(200).toISOString(), null]] })
    await pon({ desde: d(150), hasta: d(120), codigo: 'red.golpe', clase: 'red', gravedad: 'info', asunto: 'voltaje_calle', titulo: 'Inestabilidad en la red', veces: 2, golpe: { saltos: 3, mayorV: 6.2 } as Fila['golpe'], episodios: [[d(150).toISOString(), d(149).toISOString()], [d(121).toISOString(), null]] })
    // De hace un mes solo queda el cubo, que es una media: 15 puede haber sido 10 y 20.
    const viejo = new Date(Math.floor(d(30 * 24 * 60).getTime() / (5 * MIN)) * 5 * MIN)
    await e.ctx.bd.insert(t.cubos).values({ ...(await e.ctx.bd.select().from(t.cubos).where(eq(t.cubos.sistemaId, casa)).limit(1))[0]!, ts: viejo, soc: 15, origen: 'emulado' })
    await pon({ desde: viejo, hasta: new Date(viejo.getTime() + 10 * MIN), codigo: 'bateria_baja', clase: 'bateria', asunto: 'bateria_baja' })
    const datos = async (a: Date, b: Date) => (await eventos(a, b)).eventos.filter((x) => x.alertaId).map((x) => x.dato)
    expect(await datos(hace(40 * DIA), hace(0))).toEqual(['bajó a ≈ 15 %', 'bajó a 10 %', 'bajó a 18 %', null, '3 saltos, hasta 6.2 V'])
    // Pidiendo solo la segunda, lo suyo.
    expect(await datos(d(210), d(190))).toEqual(['bajó a 18 %'])
  })
  it('la cuenta por días dice lo mismo que los eventos, con lo que cada quien ve, y cuánto llegó a durar', async () => {
    const dias = (token: string, papeles = '') => e.ok<Api.DiasEventos>('GET', `/sistemas/${casa}/eventos/dias${papeles}`, { token }), d = (h: number) => hace(h * HORA)
    await pon({ desde: d(24 * 200), hasta: d(24 * 190), gravedad: 'critica' })
    await pon({ desde: d(8), hasta: d(2), codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', veces: 2, episodios: [[d(8).toISOString(), d(7).toISOString()], [d(3).toISOString(), null]] })
    await pon({ desde: d(5), hasta: d(5), codigo: 'red.golpe', clase: 'red', gravedad: 'info', titulo: 'Inestabilidad en la red' })
    await pon({ desde: d(4), codigo: 'garantia.x.0', clase: 'garantia', asunto: 'garantia' })
    for (const token of [tecnico, cliente]) for (const p of ['', '?papeles=true']) {
      const r = await dias(token, p), todos = (await eventos(hace(399 * DIA), hace(-HORA), token, p.replace('?', '&'))).eventos, suma = (L: { carril: string; n: number }[]) => L.reduce<Record<string, number>>((m, x) => ({ ...m, [x.carril]: (m[x.carril] ?? 0) + x.n }), {})
      const desde = hace(398 * DIA).toISOString().slice(0, 10)
      expect(suma(r.dias.filter((x) => x.dia >= desde))).toEqual(suma(todos.map((x) => ({ carril: x.carril, n: 1 }))))
      expect(!!suma(r.dias).papeles).toBe(!!p)
      expect(suma(r.dias).red).toBe(token === tecnico ? 3 : 2)
    }
    const larga = (await dias(tecnico)).dias.find((x) => x.gravedad === 'critica')!
    expect((Date.parse(larga.hasta!) - Date.parse(larga.dia)) / DIA).toBe(10)
  })
  it('un rango al revés o de más de 400 días, no', async () => {
    for (const [x, y] of [[0, 5], [500 * 24, 0]] as const) expect((await e.pedir('GET', `/sistemas/${casa}/eventos?desde=${hace(x * HORA).toISOString()}&hasta=${hace(y * HORA).toISOString()}`, { token: tecnico })).estado).toBe(400)
    // Se comparan las horas, no cómo están escritas.
    const en = async (a: string, b: string) => (await e.pedir('GET', `/sistemas/${casa}/eventos?desde=2026-12-27T12:00:00${a}&hasta=2026-12-27T12:00:00${b}`, { token: tecnico })).estado
    expect([await en('Z', '.500Z'), await en('.500Z', 'Z')]).toEqual([200, 400])
  })
})

describe('la limpieza', () => {
  const cuantas = async () => (await e.ctx.bd.select({ ts: t.crudo.ts }).from(t.crudo).where(eq(t.crudo.sistemaId, casa))).map((x) => x.ts.getTime()).sort()
  it('respeta las lecturas de alrededor de cada alerta, y la ficha las sigue enseñando meses después', async () => {
    const id = await golpe(), [x] = await e.ctx.bd.select().from(t.alertas).where(eq(t.alertas.id, id))
    // Más lecturas de ese día, lejos de la alerta.
    await e.ctx.bd.insert(t.crudo).values(Array.from({ length: 50 }, (_, i) => ({ sistemaId: casa, ts: new Date(x!.desde.getTime() - 5 * HORA + i * MIN), origen: 'emulado' as const, valores: CASA, fallidas: [] })))
    await e.ctx.bd.insert(t.cubos).values({ sistemaId: casa, ts: new Date(Math.floor((x!.desde.getTime() - 5 * HORA) / 300_000) * 300_000), origen: 'emulado', pv: 800, tension: 129 })
    const antes = await ficha(id), habia = await cuantas()
    e.reloj.t += 60 * DIA
    await entrar()
    await lee(CASA)
    await purgar(e.ctx)
    const quedan = await cuantas()
    expect(habia.length - 50).toBe(quedan.length - 1)
    expect(quedan[0]).toBeGreaterThanOrEqual(x!.desde.getTime() - 15 * MIN)
    const despues = await ficha(id)
    expect(despues.significa).toBe(antes.significa)
    expect(despues.prueba).toMatchObject({ fuente: 'lecturas', puntos: antes.prueba!.puntos })
    // Al acercarse en la gráfica también salen, y dice de qué rato las hay.
    const pide = (d: number, h: number) => e.ok<Api.DetalleSeries>('GET', `/sistemas/${casa}/series/detalle?claves=red.tension&desde=${new Date(d).toISOString()}&hasta=${new Date(h).toISOString()}`, { token: tecnico })
    const dia = await pide(x!.desde.getTime() - 6 * HORA, x!.desde.getTime() + 6 * HORA)
    expect(dia.fuente).toBe('tramos')
    expect(dia.guardado.lecturas.ratos).toHaveLength(1)
    expect((await pide(x!.desde.getTime() - 20_000, x!.desde.getTime() + 20_000)).fuente).toBe('lecturas')
    // Sin la alerta, se van.
    await e.ctx.bd.delete(t.alertas).where(and(eq(t.alertas.sistemaId, casa), eq(t.alertas.id, id)))
    await purgar(e.ctx)
    expect(await cuantas()).toHaveLength(1)
  })
})
