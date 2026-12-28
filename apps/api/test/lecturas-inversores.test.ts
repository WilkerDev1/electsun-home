/** Varios inversores que se leen a la vez: lo de cada uno, lo de la planta y lo que no se puede decir cuando uno calla. */
import { randomUUID } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { ahora as segunPaquete, lecturasDe, type Instalacion } from '@electsun/instalacion'
import * as t from '../src/bd/esquema.ts'
import { consolidar } from '../src/consultas/historia.ts'
import type { DeQuien } from '../src/consultas/planta.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, local, type Entorno } from './ayuda.ts'

const INV = 'eq-inv-huawei-sun2000-20ktl-m3', MIN = 60_000
let e: Entorno, admin: string, panel: string, n = 0
beforeAll(async () => {
  e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador')
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())

interface Nave { id: string; I: string[] }
/** `n` inversores con un string en cada una de sus dos entradas; `sueltos`: strings que nadie dijo de quién son. */
const nave = async (cuantos: number, o: { pinza?: number | null; sueltos?: number[]; tipo?: string; bateria?: boolean } = {}): Promise<Nave> => {
  const I = Array.from({ length: cuantos }, () => randomUUID())
  const string = (nombre: string, mppt: number, inversorId?: string) => ({ nombre, mppt, panelCatalogoId: panel, enSerie: 15, ...(inversorId && { inversorId }) })
  const r = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: `Cliente de prueba ${++n}`, correo: null, telefono: null }, nombre: `Nave ${n}`, tipo: o.tipo ?? 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93,
    equipos: [...I.map((id) => ({ id, catalogoId: INV, cantidad: 1 })), { catalogoId: panel, cantidad: 30 * cuantos }, ...(o.bateria ? [{ catalogoId: 'eq-bat-weco-16k0-lv', cantidad: 1 }] : [])],
    strings: [...I.flatMap((id, i) => [1, 2].map((m) => string(`S${i + 1}.${m}`, m, id))), ...(o.sueltos ?? []).map((m, i) => string(`?${i + 1}`, m))],
  } })
  const id = r.sistema.id, pinza = o.pinza === undefined ? 0 : o.pinza
  if (pinza !== null) await pinzaEn(id, I[pinza]!)
  return { id, I }
}
const cambios = (id: string, L: object[]) => (e.reloj.t += 1000, e.ok<Api.RespuestaCambios>('POST', `/sistemas/${id}/instalacion/cambios`, { token: admin, cuerpo: { cambios: L.map((c, i) => ({ id: randomUUID(), cuando: new Date(e.reloj.t - (L.length - i)).toISOString(), ...c })) } }))
const pinzaEn = (id: string, inversor: string | null) => cambios(id, [{ que: 'como', datos: { pinza: 'entrada', pinzaDe: inversor } }])

/** Un cambio de equipo, por una visita que se cierra. */
const visita = async (sistema: string, cambio: object) => {
  const v = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: new Date(e.reloj.t + 60 * MIN).toISOString() } })).id
  await e.ok('POST', `/visitas/${v}/cambios`, { token: admin, cuerpo: { cantidad: 1, ...cambio } })
  await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v))
  await e.ok('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Prueba' } })
}

/** Lo que contesta un inversor de conexión a la red dando `w` por cada entrada. */
const lee = (w: number, mas: Record<string, number> = {}, sin: string[] = []) => Object.fromEntries(Object.entries({
  'pv.potencia': 2 * w, ...Object.fromEntries([1, 2].flatMap((k) => [[`pv.${k}.tension`, 600], [`pv.${k}.corriente`, w / 600]])), 'inversor.potencia': 2 * w - 100, 'red.potencia': 700, 'red.tension': 480, ...mas,
}).filter(([k]) => !sin.includes(k)))
const manda = (s: Nave, i: number | DeQuien, valores: Record<string, number>, ts = new Date(e.reloj.t), origen: 'real' | 'emulado' = 'emulado') =>
  guardarLectura(e.ctx, s.id, ts, origen, valores, [], typeof i === 'number' ? { inversorId: s.I[i]! } : i)
/** Todos a la vez, menos los que callan. */
const vuelta = async (s: Nave, w = 3000, callan: number[] = [], mas: (i: number) => Record<string, number> = () => ({})) => { for (const i of s.I.keys()) if (!callan.includes(i)) await manda(s, i, lee(w, mas(i))) }
const lectura = (s: Nave, token = admin) => e.ok<Api.Lectura>('GET', `/sistemas/${s.id}/ahora`, { token })
const dia = (s: Nave, fecha: string) => e.ok<Api.Historia>('GET', `/sistemas/${s.id}/historia?periodo=dia&fecha=${fecha}`, { token: admin })

describe('lo de ahora', () => {
  it('suma los paneles, la calle es la de la pinza, y cada uno conserva lo suyo', async () => {
    const s = await nave(3, { pinza: 1 })
    await vuelta(s, 3000, [], (i) => ({ 'red.potencia': [111, 700, 333][i]! }))
    const l = await lectura(s)
    expect(l).toMatchObject({ inversores: { leidos: 3, de: 3 }, ausentes: {}, antigua: false, valores: { 'pv.potencia': 18_000, 'red.potencia': 700, 'carga.potencia': 18_400 } })
    expect(l).not.toHaveProperty('cargaCalculada')
    expect(Object.keys(l.porInversor!)).toEqual(s.I)
    expect(l.porInversor![s.I[0]!]).toMatchObject({ valores: { 'pv.potencia': 6000, 'red.potencia': 111 }, antigua: false })
  })
  it('con uno callado, «2 de 3»: el total no va, ni el callado cuenta como cero', async () => {
    const s = await nave(3)
    await vuelta(s); e.reloj.t += 5 * MIN; await vuelta(s, 3000, [2])
    const l = await lectura(s)
    expect(l.inversores).toEqual({ leidos: 2, de: 3 })
    expect(l.valores).not.toHaveProperty(['pv.potencia'])
    expect(l.valores).not.toHaveProperty(['carga.potencia'])
    expect(l.ausentes!['pv.potencia']).toEqual({ porque: 'faltan_inversores', van: { valor: 12_000, leidos: 2, de: 3 } })
    expect(l.valores['red.potencia']).toBe(700)
    expect(l.porInversor![s.I[2]!]!.antigua).toBe(true)
    // Y en la flota.
    const f = (await e.ok<Api.Flota>('GET', '/flota', { token: admin })), suyo = f.sistemas.find((x) => x.id === s.id)!
    expect(suyo).toMatchObject({ inversores: { leidos: 2, de: 3 }, produccionW: { valor: null, motivo: 'incompleto', van: { valor: 12_000, leidos: 2, de: 3 } }, consumoW: { valor: null } })
    expect(f.resumen.incompletos).toBeGreaterThan(0)
    // Al volver, vuelve el total.
    await manda(s, 2, lee(3000))
    expect((await lectura(s)).valores['pv.potencia']).toBe(18_000)
  })
  it('los cinco a la vez: ninguna suma pisa a otra', async () => {
    const s = await nave(5)
    for (let k = 0; k < 6; k++) { e.reloj.t += 5000; await Promise.all(s.I.map((_, i) => manda(s, i, lee(1000 + 100 * i)))) }
    const suma = 2 * (5000 + 1000)
    expect((await lectura(s)).valores['pv.potencia']).toBe(suma)
    expect((await e.ctx.bd.select().from(t.cubos).where(eq(t.cubos.sistemaId, s.id))).map((c) => [c.pv, c.van])).toEqual([[suma, null]])
    expect((await e.ctx.bd.select().from(t.crudoInversor).where(eq(t.crudoInversor.sistemaId, s.id))).length).toBe(30)
    // La misma hora otra vez no es otra lectura.
    await manda(s, 0, lee(9000))
    expect((await lectura(s)).valores['pv.potencia']).toBe(suma)
  })
  it('sin decir quién tiene la pinza, no hay calle ni casa', async () => {
    const s = await nave(2, { pinza: null })
    await vuelta(s)
    expect((await lectura(s)).ausentes).toMatchObject({ 'red.potencia': { porque: 'falta_pinza' }, 'carga.potencia': { porque: 'falta_pinza' } })
    // Al decirlo, el total de ahora se rehace con lo ya leído.
    await pinzaEn(s.id, s.I[1]!)
    expect((await lectura(s)).valores).toMatchObject({ 'red.potencia': 700, 'carga.potencia': 12_500 })
  })
  it('el que declara lo del grupo suma solo lo suyo, y se dice', async () => {
    const s = await nave(2)
    await manda(s, 0, lee(3000, { 'pv.potencia': 12_000, 'inversor.potencia': 11_800 })); await manda(s, 1, lee(3000))
    const l = await lectura(s)
    expect(l).toMatchObject({ valores: { 'pv.potencia': 12_000, 'carga.potencia': 12_700 }, cargaCalculada: true })
    // En la lista también: ahí la tarjeta le pone «≈».
    const enLista = async (id: string) => (await e.ok<Api.Flota>('GET', '/flota', { token: admin })).sistemas.find((x) => x.id === id)!.consumoW
    expect(await enLista(s.id)).toEqual({ valor: 12_700, tipo: 'calculado' })
    const medida = await nave(3); await vuelta(medida)
    expect(await enLista(medida.id)).toMatchObject({ tipo: 'medido' })
    expect(l.porInversor![s.I[0]!]).toMatchObject({ pvPropio: 6000, valores: { 'pv.potencia': 12_000 } })
    expect(l.porInversor![s.I[1]!]).not.toHaveProperty('pvPropio')
  })
  it('el que no da sus entradas deja el total como estimado', async () => {
    const s = await nave(2), sin = [1, 2].flatMap((k) => [`pv.${k}.tension`, `pv.${k}.corriente`])
    await manda(s, 0, lee(3000, {}, sin)); await manda(s, 1, lee(3000))
    expect(await lectura(s)).toMatchObject({ pvEstimado: true, valores: { 'pv.potencia': 12_000 } })
  })
  it('un string sin inversor: el que no lee esa entrada no está entero, y no se dice «2 de 2»', async () => {
    const s = await nave(2, { sueltos: [3] }), sin = ['pv.potencia']
    await manda(s, 0, lee(3000, {}, sin)); await manda(s, 1, lee(3000, { 'pv.3.tension': 600, 'pv.3.corriente': 1 }, sin))
    const l = await lectura(s)
    expect(l.inversores).toEqual({ leidos: 1, de: 2 })
    expect(l.ausentes!['pv.potencia']!.van).toEqual({ valor: 6600, leidos: 1, de: 2 })
  })
  it('al cliente le llega lo de cada inversor, solo lo que puede ver', async () => {
    const s = await nave(2), [c] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'cliente')), cliente = await e.entrar('cliente')
    await vuelta(s, 3000, [], () => ({ 'inversor.bus.tension': 700 }))
    expect((await e.pedir('GET', `/sistemas/${s.id}/ahora`, { token: cliente })).estado).toBe(404)
    await e.ctx.bd.update(t.sistemas).set({ clienteId: c!.clienteId! }).where(eq(t.sistemas.id, s.id))
    const l = await lectura(s, cliente)
    expect(l.valores).toHaveProperty(['pv.potencia'])
    expect(l.porInversor![s.I[0]!]!.valores).toHaveProperty(['pv.potencia'])
    for (const v of [l.valores, ...Object.values(l.porInversor!).map((x) => x.valores)]) expect(v).not.toHaveProperty(['inversor.bus.tension'])
    expect((await lectura(s)).porInversor![s.I[0]!]!.valores).toHaveProperty(['inversor.bus.tension'])
  })
})

describe('dice lo mismo que el paquete de la instalación', () => {
  const comparar = async (s: Nave) => {
    const inst = await e.ok<Api.InstalacionSistema>('GET', `/sistemas/${s.id}/instalacion`, { token: admin }), l = await lectura(s)
    const a = segunPaquete(inst as unknown as Instalacion, lecturasDe(inst as unknown as Instalacion, null, {}, Object.fromEntries(Object.entries(l.porInversor!).filter(([, x]) => x.ts && !x.antigua).map(([id, x]) => [id, x.valores]))))
    const mio = (k: string) => (l.valores[k] !== undefined ? { valor: l.valores[k] } : { valor: null, ...(l.ausentes![k]!.van && { van: l.ausentes![k]!.van }) }), suyo = (v: { valor: number | null; van?: unknown }) => ({ valor: v.valor, ...(v.van ? { van: v.van } : {}) })
    return { paneles: [mio('pv.potencia'), suyo(a.planta!.paneles)], casa: [mio('carga.potencia').valor, a.casa.valor], porque: [l.ausentes!['carga.potencia']?.porque, (a.casa as { porque?: string }).porque] }
  }
  const iguales = ([a, b]: unknown[]) => expect(a).toEqual(b)
  it('todos, uno callado, un string sin dueño y la pinza sin decir', async () => {
    const s = await nave(3, { pinza: 1 })
    await vuelta(s)
    let c = await comparar(s); iguales(c.paneles); iguales(c.casa); expect(c.casa[0]).toBe(18_400)
    e.reloj.t += 5 * MIN; await vuelta(s, 3000, [0])
    c = await comparar(s); iguales(c.paneles); iguales(c.casa); iguales(c.porque); expect(c.casa[0]).toBe(null)
    const suelto = await nave(2, { sueltos: [3] })
    await manda(suelto, 0, lee(3000, {}, ['pv.potencia'])); await manda(suelto, 1, lee(3000))
    c = await comparar(suelto); iguales(c.paneles); expect(c.paneles[0]).toEqual({ valor: null, van: { valor: 6000, leidos: 1, de: 2 } })
    const sin = await nave(2, { pinza: null })
    await pinzaEn(sin.id, null); await vuelta(sin)
    c = await comparar(sin); iguales(c.paneles); iguales(c.casa); iguales(c.porque)
  })
  it('dos inversores con la misma batería, con dos distintas y sin poder saberlo', async () => {
    const s = await nave(2, { tipo: 'hibrido', bateria: true }), bat = (a: number, soc = 71) => ({ 'bateria.potencia': Math.round(52.4 * a), 'bateria.tension': 52.4, 'bateria.soc': soc, 'bateria.corriente': a, 'inversor.potencia': 5900 + Math.round(52.4 * a) })
    const rato = async (de: (i: number) => Record<string, number>, sin: string[] = []) => {
      for (let k = 0; k < 4; k++) { e.reloj.t += 5 * MIN; for (const i of s.I.keys()) await manda(s, i, lee(3000, de(i), sin)) }
      const inst = await e.ok<Api.InstalacionSistema>('GET', `/sistemas/${s.id}/instalacion`, { token: admin }), l = await lectura(s)
      const a = segunPaquete(inst as unknown as Instalacion, lecturasDe(inst as unknown as Instalacion, null, {}, Object.fromEntries(Object.entries(l.porInversor!).map(([id, x]) => [id, x.valores]))))
      return { l, a: a.planta! as unknown as { bateria: { valor: number | null; porque?: string } } }
    }
    let { l, a } = await rato(() => bat(60))
    expect([l.valores['bateria.potencia'], a.bateria.valor, l.bateriaEstimada]).toEqual([3144, 3144, true])
    e.reloj.t += 7 * 60 * MIN;
    ({ l, a } = await rato((i) => bat(i ? 30 : 60)))
    expect([l.valores['bateria.potencia'], a.bateria.valor]).toEqual([4716, 4716])
    expect(l).not.toHaveProperty('bateriaEstimada')
    e.reloj.t += 7 * 60 * MIN;
    ({ l, a } = await rato(() => bat(60), ['bateria.corriente']))
    expect([l.valores['bateria.potencia'], l.ausentes!['bateria.potencia'], a.bateria.valor, a.bateria.porque]).toEqual([undefined, { porque: 'bateria_compartida' }, null, 'bateria_compartida'])
  })
  it('una entrada que no llega, y la transferencia puesta en la planta eléctrica', async () => {
    const s = await nave(2)
    await manda(s, 0, lee(3000, {}, ['pv.2.tension', 'pv.2.corriente'])); await manda(s, 1, lee(3000))
    let c = await comparar(s); iguales(c.paneles); iguales(c.casa); expect(c.paneles[0]).toEqual({ valor: 12_000 })
    await cambios(s.id, [{ que: 'como', datos: { generador: 'transferencia' } }])
    await vuelta(s)
    c = await comparar(s); iguales(c.casa); expect(c.casa[0]).toBe(12_500)
    await cambios(s.id, [{ que: 'pieza', pieza: 'transferencia', datos: { posicion: 'breaker-generador' } }])
    e.reloj.t += MIN; await vuelta(s)
    c = await comparar(s); iguales(c.casa); expect(c.casa[0]).toBe(null)
    expect((await lectura(s)).ausentes!['carga.potencia']).toEqual({ porque: 'planta_electrica' })
    await cambios(s.id, [{ que: 'pieza', pieza: 'transferencia', datos: { posicion: 'principal' } }])
    e.reloj.t += MIN; await vuelta(s)
    c = await comparar(s); iguales(c.casa); expect(c.casa[0]).toBe(12_500)
  })
})

describe('la historia', () => {
  /** Un día de sol de 9 a 15 h a 6 kW cada uno, de cinco en cinco minutos, con su contador. */
  const jornada = async (s: Nave, fecha: string, calla: (i: number, hora: number) => boolean, conContador = true) => {
    for (const i of s.I.keys()) for (let m = 0; m < 14 * 60; m += 5) {
      const ts = new Date(local(fecha, '05:00').getTime() + m * MIN), hora = 5 + m / 60, w = hora >= 9 && hora < 15 ? 3000 : 0
      if (calla(i, hora)) continue
      const kwh = Math.min(Math.max(hora - 9, 0), 6) * 6
      await manda(s, i, lee(w, { 'inversor.potencia': 2 * w, 'red.potencia': 0, ...(conContador && { 'energia.hoy.pv': Math.round(kwh * 100) / 100 }) }), ts)
    }
    await consolidar(e.ctx, s.id)
  }
  it('un inversor que calla a ratos no parte el día, si se le oye al final; el que calla del todo deja el día sin total', async () => {
    const s = await nave(2)
    e.reloj.t = local('2026-12-27', '20:00').getTime()
    await jornada(s, '2026-12-27', (i, h) => i === 1 && h >= 10 && h < 11)
    const h = await dia(s, '2026-12-27')
    expect(h.totales.pv).toBeCloseTo(72, 0)
    expect(h.totales).not.toHaveProperty('van')
    // El rato en que calló no tiene total, y lo dice.
    const de = (hora: string) => h.puntos.find((p) => p.ts === local('2026-12-27', hora).toISOString())!
    expect(de('09:30')).toMatchObject({ pv: 12_000, carga: 12_000 })
    expect(de('10:30')).toMatchObject({ pv: null, carga: null, van: { pv: { valor: 6000, leidos: 1, de: 2 } } })

    e.reloj.t = local('2026-12-28', '20:00').getTime()
    await jornada(s, '2026-12-28', (i, hora) => i === 1 && hora > 11)
    const roto = await dia(s, '2026-12-28')
    expect(roto.totales).toMatchObject({ pv: null, carga: null, van: { pv: { leidos: 1, de: 2 } } })
    expect(roto.totales.van!.pv!.valor).toBeCloseTo(48, 0)
    // En la semana suma lo que se supo, y se dice cuántos días son así.
    const semana = await e.ok<Api.Historia>('GET', `/sistemas/${s.id}/historia?periodo=semana&fecha=2026-12-28`, { token: admin })
    const mes = await e.ok<Api.Historia>('GET', `/sistemas/${s.id}/historia?periodo=mes&fecha=2026-12-28`, { token: admin })
    expect(mes.totales.pv).toBeCloseTo(120, 0)
    expect(mes.totales.diasIncompletos).toBe(1)
    expect(mes.puntos.filter((p) => p.van).map((p) => [p.pv, p.van!.pv!.leidos])).toEqual([[null, 1]])
    expect(semana.puntos.length).toBe(7)
    // El récord y el rendimiento no salen de un día a medias.
    const r = await e.ok<Api.Rendimiento>('GET', `/sistemas/${s.id}/rendimiento?periodo=dia&fecha=2026-12-28`, { token: admin })
    const s2 = async (que: string) => e.ok<Record<string, unknown>>('GET', `/sistemas/${s.id}/${que}`, { token: admin })
    const mesR = await s2('rendimiento?periodo=mes&fecha=2026-12-28') as unknown as Api.Rendimiento
    expect(mesR).toMatchObject({ diasIncompletos: 1, kwhPorKwp: { valor: null, motivo: 'incompleto' } })
    expect(r).toMatchObject({ generacionKwh: { valor: null, motivo: 'incompleto', van: { leidos: 1, de: 2 } }, record: { fecha: '2026-12-27' } })
  })
  it('por la calle pasa lo de todos: su contador puede subir más deprisa que el de una vivienda', async () => {
    const s = await nave(5), desde = local('2026-12-27', '00:00').getTime()
    e.reloj.t = local('2026-12-27', '20:00').getTime()
    // 130 kW entregados de 10 a 12 h, más de lo que cabe en el tope de una vivienda, y 40 kWh de fondo comprados de noche.
    for (let m = 5; m < 19 * 60; m += 5) {
      const h = m / 60, sale = Math.min(Math.max(h - 10, 0), 2) * 130, w = h > 10 && h <= 12 ? 13_000 : 0
      await manda(s, 0, lee(w, { 'red.potencia': w ? -130_000 : 0, 'energia.hoy.pv': sale / 5, 'energia.hoy.exportada': sale, 'energia.hoy.importada': Math.min(h, 5) * 8 }), new Date(desde + m * MIN))
      if (m % 30 === 0) for (const i of [1, 2, 3, 4]) await manda(s, i, lee(w, { 'energia.hoy.pv': sale / 5 }), new Date(desde + m * MIN))
    }
    await consolidar(e.ctx, s.id)
    expect((await dia(s, '2026-12-27')).totales).toMatchObject({ pv: 260, importada: 40, exportada: 260 })
  })
  it('sin contador, un rato callado es un trozo de día que nadie midió', async () => {
    const s = await nave(2)
    e.reloj.t = local('2026-12-27', '20:00').getTime()
    await jornada(s, '2026-12-27', (i, h) => i === 1 && h >= 10 && h < 12.5, false)
    expect((await dia(s, '2026-12-27')).totales).toMatchObject({ pv: null, van: { pv: { leidos: 1, de: 2 } } })
  })
})

describe('de uno a varios, y al revés', () => {
  const enTabla = async (s: Nave) => [(await e.ctx.bd.select().from(t.crudo).where(eq(t.crudo.sistemaId, s.id))).length, (await e.ctx.bd.select().from(t.crudoInversor).where(eq(t.crudoInversor.sistemaId, s.id))).length]
  it('con uno solo no se escribe nada nuevo; al añadir otro, lo de antes sigue donde estaba y es del primero', async () => {
    const s = await nave(1, { pinza: null })
    const l = await linkDePrueba(e, 'EL-DOS1-0001')
    await l.vincular(s.id)
    for (let k = 0; k < 4; k++) { e.reloj.t += MIN; await l.telemetria(lee(3000)) }
    expect(await enTabla(s)).toEqual([4, 0])
    expect(await lectura(s)).not.toHaveProperty('inversores')
    const antes = await e.ctx.bd.select().from(t.crudo).where(eq(t.crudo.sistemaId, s.id)).orderBy(asc(t.crudo.ts))

    await visita(s.id, { accion: 'agregado', equipoId: null, catalogoId: INV })
    const otro = (await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: admin })).equipos.find((x) => x.tipo === 'inversor' && x.id !== s.I[0])!.id
    await pinzaEn(s.id, s.I[0]!)
    // Un Link y dos inversores: «1 de 2», que es la verdad.
    expect((await lectura(s)).inversores).toEqual({ leidos: 1, de: 2 })
    e.reloj.t += MIN; await l.telemetria(lee(3000))
    const l2 = await linkDePrueba(e, 'EL-DOS1-0002')
    await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: l2.linkId, codigo: l2.codigo, metodo: 'manual', inversorId: otro } })
    await l2.telemetria(lee(2000))
    expect(await enTabla(s)).toEqual([4, 2])
    expect(await e.ctx.bd.select().from(t.crudo).where(eq(t.crudo.sistemaId, s.id)).orderBy(asc(t.crudo.ts))).toEqual(antes)
    const v = await lectura(s)
    expect(v).toMatchObject({ inversores: { leidos: 2, de: 2 }, valores: { 'pv.potencia': 10_000 } })
    expect(v.porInversor![s.I[0]!]!.valores['pv.potencia']).toBe(6000)

    // De la cola, de cuando estaba solo: a lo de antes. Repetida, ni eso.
    const vieja = new Date(antes[0]!.ts.getTime() - 20_000)
    for (let k = 0; k < 2; k++) await l.publicar('telemetria', { ts: vieja.toISOString(), seq: 900, origen: 'emulado', valores: lee(3000), fallidas: [] })
    expect(await enTabla(s)).toEqual([5, 2])
    expect((await lectura(s)).inversores).toEqual({ leidos: 2, de: 2 })

    // Se quita el segundo: vuelve a ser uno, con lo suyo.
    await visita(s.id, { accion: 'retirado', equipoId: otro, catalogoId: null })
    const uno = await lectura(s)
    expect(uno).not.toHaveProperty('inversores')
    expect(uno.valores['pv.potencia']).toBe(6000)
    e.reloj.t += MIN; await l2.telemetria(lee(9000)); await l.telemetria(lee(3100))
    expect((await lectura(s)).valores['pv.potencia']).toBe(6200)
    expect(await enTabla(s)).toEqual([6, 2])
    await l.cerrar(); await l2.cerrar()
  })
  it('un Link que no se sabe a cuál lee cuenta, y al saberse lo suyo pasa a ese inversor', async () => {
    const s = await nave(2), l = await linkDePrueba(e, 'EL-DOS2-0001')
    await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual' } })
    await l.telemetria(lee(3000)); e.reloj.t += MIN; await l.telemetria(lee(3000))
    const sin = await lectura(s)
    expect(sin).toMatchObject({ inversores: { leidos: 1, de: 2 }, ausentes: { 'pv.potencia': { van: { valor: 6000, leidos: 1, de: 2 } } } })
    expect(Object.values(sin.porInversor!).map((x) => x.ts)).toEqual([null, null])
    await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual', inversorId: s.I[1]! } })
    const con = await lectura(s)
    expect(con.inversores).toEqual({ leidos: 1, de: 2 })
    expect(con.porInversor![s.I[1]!]!.valores['pv.potencia']).toBe(6000)
    for (const T of [t.crudoInversor, t.cubosInversor, t.ultimosInversor]) expect(new Set((await e.ctx.bd.select({ p: T.puesto }).from(T).where(eq(T.sistemaId, s.id))).map((x) => x.p))).toEqual(new Set([s.I[1]!]))
    await l.cerrar()
  })
  it('una lectura real no se suma con una emulada', async () => {
    const s = await nave(2)
    await manda(s, 0, lee(3000), undefined, 'emulado'); e.reloj.t += 1000; await manda(s, 1, lee(3000), undefined, 'real')
    expect(await lectura(s)).toMatchObject({ origen: 'real', inversores: { leidos: 1, de: 2 } })
  })
})

describe('los Links', () => {
  it('uno por inversor; se quita, se ajusta y se consulta el que se diga, y otro no pasa', async () => {
    const s = await nave(2), L = [await linkDePrueba(e, 'EL-UNO1-0001'), await linkDePrueba(e, 'EL-UNO1-0002'), await linkDePrueba(e, 'EL-UNO1-0003')]
    const vincular = (k: number, inversorId?: string) => e.pedir<Api.Monitoreo & { codigo?: string }>('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: L[k]!.linkId, codigo: L[k]!.codigo, metodo: 'manual', ...(inversorId && { inversorId }) } })
    await vincular(0, s.I[0]); await vincular(1, s.I[1])
    expect(await vincular(2)).toMatchObject({ estado: 409, cuerpo: { codigo: 'sistema_con_link' } })
    for (const l of L.slice(0, 2)) await l.publicar('estado', { enLinea: true })
    const ficha = (q = '', token = admin) => e.pedir('GET', `/sistemas/${s.id}/monitoreo${q}`, { token })
    expect((await ficha()).estado).toBe(200)
    expect((await ficha(`?link=${L[1]!.linkId}`)).cuerpo).toMatchObject({ monitoreo: { linkId: L[1]!.linkId } })
    // El de otro sistema, o de nadie, no existe aquí.
    expect((await ficha(`?link=${L[2]!.linkId}`)).estado).toBe(404)
    for (const [m, r] of [['POST', 'escaneos'], ['POST', 'monitoreo/identificar'], ['DELETE', 'vinculo']] as const) expect(await e.pedir(m, `/sistemas/${s.id}/${r}`, { token: admin })).toMatchObject({ estado: 400, cuerpo: { codigo: 'cual_link' } })
    // Se cae uno: el sistema sigue con conexión. De día, que de noche no se avisa.
    e.reloj.t = local('2026-12-29', '11:00').getTime()
    for (const l of L.slice(0, 2)) await l.telemetria(lee(3000))
    await L[1]!.publicar('estado', { enLinea: false })
    const calla = (k: number) => L[k]!.evento({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', activo: true })
    await calla(1)
    const abiertas = () => e.ctx.bd.select().from(t.alertas).where(and(eq(t.alertas.sistemaId, s.id), eq(t.alertas.clase, 'comunicacion')))
    expect(await abiertas()).toEqual([])
    expect((await e.ok<Api.FichaMonitoreo>('GET', `/sistemas/${s.id}/monitoreo`, { token: admin })).monitoreo!.enLinea).toBe(true)
    // Si a nadie se le oye hace rato, sí.
    e.reloj.t += 15 * MIN; await calla(0)
    expect(await abiertas()).toHaveLength(1)
    await e.ok('DELETE', `/sistemas/${s.id}/vinculo?link=${L[1]!.linkId}`, { token: admin })
    expect((await e.ctx.bd.select().from(t.links).where(eq(t.links.sistemaId, s.id))).map((x) => x.linkId)).toEqual([L[0]!.linkId])
    for (const l of L) await l.cerrar()
  })
  it('el relevo de uno no corta los contadores del otro', async () => {
    const s = await nave(2), L = [await linkDePrueba(e, 'EL-REL1-0001'), await linkDePrueba(e, 'EL-REL1-0002')]
    const dice = (k: number, serie: string) => L[k]!.publicar('equipo', { origen: 'emulado', perfil: null, perfilVersion: null, marca: null, modelo: null, serie, firmware: null, puerto: null, candidatos: [] })
    for (const k of [0, 1]) await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: L[k]!.linkId, codigo: L[k]!.codigo, metodo: 'manual', inversorId: s.I[k]! } })
    await dice(0, 'PRUEBA-A'); await dice(1, 'PRUEBA-B')
    const relevos = () => e.ctx.bd.select().from(t.relevos).where(eq(t.relevos.sistemaId, s.id))
    expect(await relevos()).toEqual([])
    await dice(1, 'PRUEBA-C')
    expect((await relevos()).map((r) => r.puesto)).toEqual([s.I[1]!])
    for (const l of L) await l.cerrar()
  })
})
