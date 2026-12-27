/** Con varios inversores, lo de cada uno: sus avisos, su día, sus strings, y a quién se le enseña. */
import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { abrirDeUno } from '../src/alertas.ts'
import { compararIguales } from '../src/consultas/iguales.ts'
import { consolidar } from '../src/consultas/historia.ts'
import { filtrarValores, guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, local, type Entorno } from './ayuda.ts'

const INV = 'eq-inv-huawei-sun2000-20ktl-m3', MIN = 60_000, ENTRADAS = [1, 2, 3, 4]
let e: Entorno, admin: string, cliente: string, suya: string, panel: string, n = 0
beforeAll(async () => {
  e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador');
  ({ token: cliente, usuario: { id: suya } } = await e.ok<{ token: string; usuario: { id: string } }>('POST', '/sesion/demo', { cuerpo: { rol: 'cliente' } }))
  suya = (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, suya)))[0]!.clienteId!
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())

interface Nave { id: string; I: string[] }
const nave = async (cuantos: number, o: { rumbo?: boolean; inversor?: string } = {}): Promise<Nave> => {
  const I = Array.from({ length: cuantos }, () => randomUUID())
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Nave ${n}`, tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id) => ({ id, catalogoId: o.inversor ?? INV, cantidad: 1 })), { catalogoId: panel, cantidad: 40 * cuantos }],
    strings: I.flatMap((inversorId, i) => ENTRADAS.map((mppt) => ({ nombre: `S${i + 1}.${mppt}`, mppt, panelCatalogoId: panel, enSerie: 10, inversorId, ...((o.rumbo ?? true) && { azimut: 180, inclinacion: 10 }) }))),
  } })
  // Es de la persona de la demostración, para ver lo que le llega.
  await e.ctx.bd.update(t.sistemas).set({ clienteId: suya }).where(eq(t.sistemas.id, r.sistema.id))
  return { id: r.sistema.id, I }
}
/** `da`: qué parte de 5 A da cada entrada de cada uno. */
const manda = (s: Nave, i: number, da: (mppt: number) => number = () => 1, mas: Record<string, number> = {}, ts = new Date(e.reloj.t)) => {
  const A = ENTRADAS.map((m) => 5 * da(m)), w = Math.round(A.reduce((x, a) => x + a * 400, 0))
  return guardarLectura(e.ctx, s.id, ts, 'emulado', { 'pv.potencia': w, 'inversor.potencia': w, 'red.potencia': -500, ...Object.fromEntries(ENTRADAS.flatMap((m, k) => [[`pv.${m}.tension`, 400], [`pv.${m}.corriente`, A[k]!]])), ...mas }, [], { inversorId: s.I[i]! })
}
/** De `desde` en adelante, de cinco en cinco minutos, `minutos` de sol con lo que dé cada entrada. */
const sol = async (s: Nave, minutos: number, da: (i: number, mppt: number) => number = () => 1) => {
  for (let m = 0; m < minutos; m += 5, e.reloj.t += 5 * MIN) for (const i of s.I.keys()) await manda(s, i, (mppt) => da(i, mppt))
}
const abiertas = (s: Nave) => e.ctx.bd.select().from(t.alertas).where(and(eq(t.alertas.sistemaId, s.id), isNull(t.alertas.hasta)))
const codigos = async (s: Nave) => (await abiertas(s)).map((a) => a.codigo).sort()
const de = async (s: Nave, codigo: string) => (await abiertas(s)).filter((a) => a.codigo === codigo)
const pide = <T>(s: Nave, ruta = '', token = admin) => e.ok<T>('GET', `/sistemas/${s.id}${ruta}`, { token })
const alertas = (s: Nave, token = admin) => pide<Api.Alerta[]>(s, '/alertas?activas=true', token)
const quienes = (a: { afectados: { nombre: string; strings: { nombre: string }[]; hasta: string | null }[] | null }) => a.afectados!.filter((x) => !x.hasta).map((x) => [x.nombre, ...x.strings.map((y) => y.nombre)])
const amanece = (dia: string) => { e.reloj.t = local(dia, '09:00').getTime() }

describe('los avisos de cada uno', () => {
  it('el mismo string caído en dos inversores es un aviso, con los dos; al volver uno queda el otro', async () => {
    const s = await nave(3)
    amanece('2026-12-28')
    await sol(s, 60, (i, m) => (i < 2 && m === 2 ? 0 : 1))
    const [a, ...mas] = await de(s, 'string_sin_corriente')
    expect(mas).toEqual([])
    expect(quienes(a!)).toEqual([['Inversor 1', 'S1.2'], ['Inversor 2', 'S2.2']])
    const alerta = (await alertas(s)).find((x) => x.codigo === 'string_sin_corriente')!
    expect(alerta.titulo).toContain('Inversor 1 · S1.2, Inversor 2 · S2.2')
    expect((await pide<Api.Sistema>(s)).inversores!.map((i) => i.sinCorriente)).toEqual([1, 1, 0])
    await sol(s, 5, (i, m) => (i === 1 && m === 2 ? 0 : 1))
    expect(quienes((await de(s, 'string_sin_corriente'))[0]!)).toEqual([['Inversor 2', 'S2.2']])
    expect((await alertas(s)).find((x) => x.codigo === 'string_sin_corriente')!.titulo).not.toContain('Inversor 1')
    await sol(s, 5)
    expect(await de(s, 'string_sin_corriente')).toEqual([])
  })
  it('un string flojo se ve frente a sus iguales, y se cierra con margen', async () => {
    const s = await nave(3)
    amanece('2026-12-28')
    await sol(s, 3 * 60 + 10, (i, m) => (i === 1 && m === 3 ? 0.7 : 1))
    const antes = (await pide<Api.Sistema>(s)).situacion
    await compararIguales(e.ctx, s.id)
    const [a] = await de(s, 'string_flojo')
    expect(quienes(a!)).toEqual([['Inversor 2', 'S2.3']])
    expect(a!.afectados![0]!.diferencia).toBeCloseTo(-0.3, 2)
    expect(a!.desde.getTime()).toBeGreaterThanOrEqual(local('2026-12-28', '09:00').getTime())
    expect((await pide<Api.Sistema>(s)).inversores!.map((i) => i.flojos)).toEqual([0, 1, 0])
    // Volver a mirar no abre otro, y ni la salud ni la frase del sistema cambian.
    await compararIguales(e.ctx, s.id)
    expect((await de(s, 'string_flojo')).length).toBe(1)
    expect((await pide<Api.Sistema>(s)).situacion).toEqual(antes)
    // Para quien va a mirarlo, un caso con ese string y los iguales al lado.
    const { casos } = await pide<Api.FichaSistema>(s, '/ficha')
    const c = casos.find((x) => x.alertaId === a!.id)!
    expect(c).toMatchObject({ clave: 'aviso_equipo', string: { mppt: 3, nombre: 'Inversor 2 · S2.3' } })
    expect(c.pruebas.length).toBeGreaterThan(2)
    // Al cliente, ni el aviso ni la cuenta.
    const suyo = await pide<Api.Sistema>(s, '', cliente)
    expect(await alertas(s, cliente)).toEqual([])
    expect(suyo.inversores!.every((i) => !('flojos' in i))).toBe(true)
    // Con un 12 % menos sigue abierto; con un 5 %, no.
    await e.ctx.bd.delete(t.cubosInversor).where(eq(t.cubosInversor.sistemaId, s.id))
    amanece('2026-12-29'); await sol(s, 190, (i, m) => (i === 1 && m === 3 ? 0.88 : 1)); await compararIguales(e.ctx, s.id)
    expect((await de(s, 'string_flojo')).length).toBe(1)
    await e.ctx.bd.delete(t.cubosInversor).where(eq(t.cubosInversor.sistemaId, s.id))
    amanece('2026-12-30'); await sol(s, 190, (i, m) => (i === 1 && m === 3 ? 0.95 : 1)); await compararIguales(e.ctx, s.id)
    expect(await de(s, 'string_flojo')).toEqual([])
  })
  it('con todos los strings de uno flojos es el inversor; sin saber a dónde miran no se juzga', async () => {
    const s = await nave(3), sin = await nave(3, { rumbo: false })
    amanece('2026-12-28'); await sol(s, 190, (i) => (i === 2 ? 0.75 : 1)); await compararIguales(e.ctx, s.id)
    expect(await codigos(s)).toEqual(['inversor_flojo'])
    const a = (await alertas(s))[0]!
    expect(a).toMatchObject({ titulo: 'Inversor 3 da un 25 % menos que los demás', afectados: [{ inversorId: s.I[2], strings: [], diferencia: -0.25 }] })
    amanece('2026-12-28'); await sol(sin, 190, (i) => (i === 2 ? 0.75 : 1)); await compararIguales(e.ctx, sin.id)
    expect(await codigos(sin)).toEqual([])
  })
  it('poco rato de sol, o el cielo tapado para todos, no dicen nada', async () => {
    const s = await nave(3)
    amanece('2026-12-28'); await sol(s, 150, (i, m) => (i === 1 && m === 3 ? 0.5 : 1)); await compararIguales(e.ctx, s.id)
    expect(await codigos(s)).toEqual([])
    const nube = await nave(3)
    amanece('2026-12-28'); await sol(nube, 190, (i, m) => (i === 1 && m === 3 ? 0.05 : 0.1)); await compararIguales(e.ctx, nube.id)
    expect(await de(nube, 'string_flojo')).toEqual([])
  })
  it('el calor de dos es un solo aviso, y se cierra cuando se enfría el último', async () => {
    const s = await nave(3), T = (g: number[]) => Promise.all(g.map((c, i) => manda(s, i, undefined, { 'inversor.temperatura': c })))
    amanece('2026-12-28')
    for (const [g, espera] of [[[80, 50, 78], ['Inversor 1', 'Inversor 3']], [[60, 50, 72], ['Inversor 3']]] as [number[], string[]][]) {
      await T(g); e.reloj.t += MIN
      expect((await de(s, 'inversor_caliente')).map((a) => quienes(a).flat())).toEqual([espera])
    }
    await T([60, 50, 60])
    expect(await codigos(s)).toEqual([])
  })
  it('dos que avisan en el mismo instante quedan los dos en la lista', async () => {
    const s = await nave(3), nueva = { codigo: 'inversor_caliente', clase: 'equipo' as const, gravedad: 'aviso' as const, asunto: 'inversor_caliente' as const, tecnico: 'x' }
    // En PostgreSQL compiten de verdad; en la base de memoria van en fila.
    await Promise.all(s.I.map((inversorId, k) => abrirDeUno(e.ctx, s.id, { inversorId, nombre: `Inversor ${k + 1}` }, nueva, new Date(e.reloj.t))))
    expect((await de(s, 'inversor_caliente')).map((a) => quienes(a).flat())).toEqual([['Inversor 1', 'Inversor 2', 'Inversor 3']])
  })
  it('uno que no contesta mientras los demás sí: no es el sistema sin conexión, y se dice cuál', async () => {
    const s = await nave(3)
    amanece('2026-12-28')
    await e.ctx.bd.insert(t.links).values(s.I.map((_, i) => ({ linkId: `EL-CADA-000${i}`, claveHash: '', codigoHash: '', sistemaId: s.id, enLinea: true, vinculado: new Date(e.reloj.t - MIN), ultimaLectura: new Date(e.reloj.t) })))
    await e.ctx.bd.insert(t.linkInversores).values(s.I.map((inversorId, i) => ({ linkId: `EL-CADA-000${i}`, inversorId })))
    await sol(s, 10)
    e.reloj.t += 40 * MIN
    for (const i of [0, 1]) { await manda(s, i); await e.ctx.bd.update(t.links).set({ ultimaLectura: new Date(e.reloj.t) }).where(eq(t.links.linkId, `EL-CADA-000${i}`)) }
    await e.vigilar()
    expect(await codigos(s)).toEqual(['inversor_sin_lectura'])
    const v = await pide<Api.Sistema>(s)
    expect((await alertas(s))[0]).toMatchObject({ titulo: 'Inversor 3 sin comunicación', afectados: [{ inversorId: s.I[2] }] })
    expect(v.inversores!.map((i) => [i.seLee, i.vatios === null])).toEqual([[true, false], [true, false], [false, true]])
    // Que los otros sigan hablando no lo da por vuelto.
    e.reloj.t += MIN
    await manda(s, 0)
    expect(await codigos(s)).toEqual(['inversor_sin_lectura'])
    await manda(s, 2)
    expect(await codigos(s)).toEqual([])
    await e.ctx.bd.delete(t.links).where(eq(t.links.sistemaId, s.id))
  })
})

describe('lo de cada inversor', () => {
  it('el sistema los trae con su nombre y lo suyo; el detalle, su día y sus strings', async () => {
    const s = await nave(3)
    amanece('2026-12-28'); await sol(s, 60, (i) => (i === 1 ? 0.5 : 1))
    e.reloj.t -= 5 * MIN; await consolidar(e.ctx, s.id)
    const { inversores } = await pide<Api.Sistema>(s)
    expect(inversores!.map((i) => [i.id, i.nombre, i.potenciaKw, i.vatios, i.strings, i.seLee])).toEqual(s.I.map((id, i) => [id, `Inversor ${i + 1}`, 20, i === 1 ? 4000 : 8000, 4, true]))
    expect(inversores![1]!.hoyKwh ?? inversores![1]!.hoyVan).toBeCloseTo((inversores![0]!.hoyKwh ?? inversores![0]!.hoyVan!) / 2, 1)
    const d = await pide<Api.DetalleInversor>(s, `/inversores/${s.I[1]}`)
    expect(d).toMatchObject({ id: s.I[1], nombre: 'Inversor 2', vatios: 4000, lectura: { valores: { 'pv.potencia': 4000 } }, dia: { fecha: '2026-12-28', origen: 'emulado' } })
    expect(d.dia.ts.length).toBe(288)
    expect(d.dia.pv[d.dia.ts.indexOf(local('2026-12-28', '09:30').toISOString())]).toBe(4000)
    expect(d.dia.pv[d.dia.ts.indexOf(local('2026-12-28', '06:00').toISOString())]).toBe(null)
    expect(d.cadenas.entradas.map((x) => [x.inversorId, x.nombre])).toEqual(ENTRADAS.map((m) => [s.I[1], `S2.${m}`]))
  })
  it('`?inversor=` deja solo lo suyo en los strings y en las series', async () => {
    const s = await nave(2)
    amanece('2026-12-28'); await sol(s, 60, (i) => (i === 1 ? 0.5 : 1))
    const todos = await pide<Api.StringsSistema>(s, '/strings?periodo=dia'), suyos = await pide<Api.StringsSistema>(s, `/strings?periodo=dia&inversor=${s.I[1]}`)
    expect([todos.entradas.length, suyos.entradas.length]).toEqual([8, 4])
    // Se comparan con los de todos aunque solo se enseñen los suyos.
    expect(suyos.entradas).toEqual(todos.entradas.slice(4))
    expect(suyos.entradas[0]!.diferenciaPeriodo.valor).toBeLessThan(0)
    const q = `claves=pv.potencia&desde=${local('2026-12-28', '09:00').toISOString()}&hasta=${local('2026-12-28', '10:00').toISOString()}`
    const mayor = (x: Api.Series) => Math.max(...x.series.find((y) => y.clave === 'pv.potencia')!.valores.flatMap((v) => (v === null ? [] : [v])))
    expect([mayor(await pide<Api.Series>(s, `/series?${q}`)), mayor(await pide<Api.Series>(s, `/series?${q}&inversor=${s.I[1]}`))]).toEqual([12_000, 4000])
  })
  it('un inversor de otro sistema no existe, ni un sistema ajeno', async () => {
    const s = await nave(2), otra = await nave(2), ajeno = await e.ctx.bd.insert(t.clientes).values({ nombre: 'Otra persona de prueba' }).returning()
    const q = `claves=pv.potencia&desde=${new Date(e.reloj.t - 60 * MIN).toISOString()}`
    for (const ruta of [`/inversores/${otra.I[0]}`, `/strings?inversor=${otra.I[0]}`, `/series?${q}&inversor=${otra.I[0]}`, `/series/detalle?${q}&puntos=100&inversor=${otra.I[0]}`, `/inversores/${randomUUID()}`]) expect([ruta, (await e.pedir('GET', `/sistemas/${s.id}${ruta}`, { token: admin })).estado]).toEqual([ruta, 404])
    expect((await e.pedir('GET', `/sistemas/${s.id}/inversores/${s.I[0]}`, { token: cliente })).estado).toBe(200)
    await e.ctx.bd.update(t.sistemas).set({ clienteId: ajeno[0]!.id }).where(eq(t.sistemas.id, s.id))
    expect((await e.pedir('GET', `/sistemas/${s.id}/inversores/${s.I[0]}`, { token: cliente })).estado).toBe(404)
  })
  it('con un solo inversor no viene la lista, y su detalle es lo del sistema', async () => {
    const s = await nave(1)
    amanece('2026-12-28')
    for (let k = 0; k < 6; k++, e.reloj.t += 5 * MIN) await manda(s, 0, (m) => (m === 4 ? 0.7 : 1))
    e.reloj.t -= 5 * MIN
    const v = await pide<Api.Sistema>(s)
    expect(v).not.toHaveProperty('inversores')
    for (const a of await alertas(s)) expect(a).not.toHaveProperty('afectados')
    expect((await pide<Api.StringsSistema>(s, '/strings?periodo=dia')).entradas[0]).not.toHaveProperty('inversorId')
    await compararIguales(e.ctx, s.id)
    expect(await de(s, 'string_flojo')).toEqual([])
    const d = await pide<Api.DetalleInversor>(s, `/inversores/${s.I[0]}`)
    expect(d).toMatchObject({ vatios: 7400, strings: 4, lectura: { valores: { 'pv.potencia': 7400 } } })
    expect(d.dia.pv.filter((x) => x !== null).length).toBeGreaterThanOrEqual(5)
  })
})

describe('el total y lo de cada uno cortan por el mismo sitio', () => {
  const comprobar = async (s: Nave) => {
    const l = await pide<Api.Lectura>(s, '/ahora'), P = s.I.map((i) => l.porInversor![i]!), buenos = P.filter((x) => !x.antigua)
    expect(buenos.length).toBe(l.inversores!.leidos)
    const suma = l.valores['pv.potencia'] ?? l.ausentes!['pv.potencia']!.van!.valor
    expect(buenos.reduce((a, x) => a + (x.valores['pv.potencia'] as number), 0)).toBe(suma)
    expect((await pide<Api.Sistema>(s)).inversores!.map((i) => i.seLee)).toEqual(P.map((x) => !x.antigua))
    return P.map((x) => x.antigua)
  }
  it('con la hora de las lecturas un poco adelantada, el que el total ya no cuenta va como antiguo', async () => {
    const s = await nave(3)
    amanece('2026-12-28')
    for (let k = 0; k < 3; k++, e.reloj.t += 5000) for (const i of s.I.keys()) await manda(s, i)
    for (let k = 0; k < 2; k++, e.reloj.t += 4000) for (const i of [0, 1]) await manda(s, i, undefined, {}, new Date(e.reloj.t + 8000))
    expect(await comprobar(s)).toEqual([false, false, true])
    // Callados todos, todos antiguos.
    e.reloj.t += 10 * MIN
    expect((await pide<Api.Lectura>(s, '/ahora')).antigua).toBe(true)
    expect(Object.values((await pide<Api.Lectura>(s, '/ahora')).porInversor!).map((x) => x.antigua)).toEqual([true, true, true])
  })
  it('el que da lecturas de otro origen tampoco se suma, y lo dice', async () => {
    const s = await nave(3)
    amanece('2026-12-28')
    await guardarLectura(e.ctx, s.id, new Date(e.reloj.t), 'real', { 'pv.potencia': 500 }, [], { inversorId: s.I[2]! })
    e.reloj.t += 1000
    for (const i of [0, 1]) await manda(s, i)
    expect(await comprobar(s)).toEqual([false, false, true])
  })
})

describe('el tope físico crece con el inversor', () => {
  it('una casa se queda como estaba, y uno de 110 kW no pierde su mediodía', async () => {
    expect(filtrarValores({ 'pv.potencia': 99_000 })).toEqual({ 'pv.potencia': 99_000 })
    expect(filtrarValores({ 'pv.potencia': 101_000, 'red.potencia': 101_000 })).toEqual({})
    const grande = (await e.ok<{ id: string; powerKW?: number }[]>('GET', '/catalogo?tipo=inverter', { token: admin })).sort((a, b) => (b.powerKW ?? 0) - (a.powerKW ?? 0))[0]!, w = Math.round(grande.powerKW! * 1400)
    expect(w).toBeGreaterThan(100_000)
    amanece('2026-12-28')
    const llega = async (inversor: string, linkId: string, valores: Record<string, number>) => {
      const s = await nave(2, { inversor }), l = await linkDePrueba(e, linkId)
      await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId, codigo: l.codigo, metodo: 'manual', inversorId: s.I[0] } })
      e.reloj.t += MIN
      await l.telemetria({ 'pv.1.tension': 400, ...valores })
      const v = (await pide<Api.Lectura>(s, '/ahora')).porInversor![s.I[0]!]!.valores
      await l.cerrar()
      return v
    }
    expect(await llega(grande.id, 'EL-CADA-0101', { 'pv.potencia': w })).toMatchObject({ 'pv.1.tension': 400, 'pv.potencia': w })
    // Dos de 20 kW no dan eso, ni el uno ni entre los dos.
    expect(await llega(INV, 'EL-CADA-0102', { 'pv.potencia': w, 'red.potencia': -w })).toEqual({ 'pv.1.tension': 400 })
  })
})
