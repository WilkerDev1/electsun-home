/** La instalación de un sistema: rehacerla en cualquier orden, el alta a medias, las fotos, el medidor y quién puede qué. */
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, expectTypeOf, it } from 'vitest'
import type { Api, Salida } from '@electsun/contratos'
import { ahora as calcula, type Cable, type Falta, type Instalacion, type Pieza, type Servicio, type Valor } from '@electsun/instalacion'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno, admin: string, tecnico: string, cliente: string
const casa = idDemo('casa-hibrida'), HORA = 3_600_000, DIA = 24 * HORA
type I = Api.InstalacionSistema
const iso = (ms: number) => new Date(ms).toISOString()
beforeAll(async () => { e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador'); tecnico = await e.entrar('tecnico'); cliente = await e.entrar('cliente') }, 180_000)
afterAll(() => e.cerrar())
/** El reloj no se queda quieto entre dos peticiones. */
beforeEach(() => { e.reloj.t += 60_000 })

type Suelto = Record<string, unknown> & { que: string }
/** Cambios con su hora, un segundo entre cada dos, acabando ahora. */
const con = (lista: Suelto[], fin = e.reloj.t) => lista.map((c, i) => ({ id: randomUUID(), cuando: iso(fin - (lista.length - i) * 1000), ...c }))
const manda = (s: string, lista: object[], token = tecnico) => e.ok<Api.RespuestaCambios>('POST', `/sistemas/${s}/instalacion/cambios`, { token, cuerpo: { cambios: lista } })
const lee = (s: string, token = tecnico) => e.ok<I>('GET', `/sistemas/${s}/instalacion`, { token })
const alta = async (mas: object = {}, token = tecnico) => (await e.ok<{ sistema: Api.Sistema; avisos: Api.AvisoCompatibilidad[] }>('POST', '/sistemas', { token, cuerpo: {
  cliente: { nombre: 'Cliente de prueba', correo: null, telefono: null }, nombre: 'A medias', tipo: 'hibrido', sector: '', latitud: 18.47, longitud: -69.93, equipos: [], ...mas,
} })).sistema
const pieza = (i: I, id: string) => i.piezas.find((p) => p.id === id)
const cable = (i: I, id: string) => i.cables.find((c) => c.id === id)

it('las formas son las del paquete', () => {
  expectTypeOf<Api.Pieza>().toEqualTypeOf<Pieza>()
  expectTypeOf<Api.Cable>().toEqualTypeOf<Cable>()
  expectTypeOf<Api.Servicio>().toEqualTypeOf<Servicio>()
  expectTypeOf<Api.ValorInstalacion>().toEqualTypeOf<Valor>()
  expectTypeOf<I['equipos']>().toEqualTypeOf<Instalacion['equipos']>()
  expectTypeOf<I['strings']>().toEqualTypeOf<Instalacion['strings']>()
  expectTypeOf<NonNullable<I['faltan']>['piezas']>().toEqualTypeOf<Falta[]>()
})

describe('un sistema de hoy', () => {
  it('sale deducido de su ficha, sin un solo amperaje inventado', async () => {
    const i = await lee(idDemo('nave-inyeccion')).catch(() => null) ?? await lee((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: admin })).find((s) => s.tipo === 'inyeccion')!.id, admin)
    expect(i.deducida).toBe(true)
    expect(i.piezas.length).toBeGreaterThan(5)
    expect([...i.piezas, ...i.cables].filter((x) => x.anotado || ('amperios' in x && x.amperios) || ('calibre' in x && x.calibre))).toEqual([])
    expect(i.sueltos).toEqual([])
  })
  it('lo del circuito de siempre es lo mismo en los dos sitios, se anote donde se anote', async () => {
    const i = await lee(casa), ficha = () => e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token: tecnico }), de = async (tramo: string) => (await ficha()).circuito.find((x) => x.tramo === tramo)
    expect(pieza(i, 'breaker-bateria')).toMatchObject({ amperios: 200, anotado: { quien: 'Rafael Demo' } })
    await manda(casa, con([{ que: 'pieza', pieza: 'breaker-bateria', datos: { amperios: 175 } }]))
    expect(await de('bateria')).toMatchObject({ calibre: '2/0 AWG', conductores: 2, proteccionA: 175, anotadoPor: 'Rafael Demo' })
    e.reloj.t += 60_000
    await e.ok('PUT', `/sistemas/${casa}/circuito`, { token: tecnico, cuerpo: { tramos: [{ tramo: 'bateria', proteccionA: 200, calibre: '1/0 AWG' }] } })
    const luego = await lee(casa)
    expect(pieza(luego, 'breaker-bateria')!.amperios).toBe(200)
    expect(luego.cables.find((c) => c.de === 'breaker-bateria')!.calibre).toBe('1/0 AWG')
    // Una anotación de antes que llega tarde no pisa la nueva.
    await manda(casa, con([{ que: 'pieza', pieza: 'breaker-bateria', datos: { amperios: 60 } }], e.reloj.t - 10 * 60_000))
    expect(pieza(await lee(casa), 'breaker-bateria')!.amperios).toBe(200)
  })
  it('el voltaje es el de la red de la ficha, y anotarlo aquí la cambia', async () => {
    const s = await alta()
    expect((await lee(s.id)).servicio).toBeNull()
    await manda(s.id, con([{ que: 'servicio', datos: { voltaje: '120/208', fases: 3 } }, { que: 'servicio', datos: { amperios: 150 } }]))
    expect((await lee(s.id)).servicio).toMatchObject({ voltaje: '120/208', fases: 3, amperios: 150, medicionNeta: null })
    const red = async () => (await e.ok<Api.FichaSistema>('GET', `/sistemas/${s.id}/ficha`, { token: tecnico })).red
    expect(await red()).toMatchObject({ tensionFasesV: 208, tensionNeutroV: 120, fases: 3, origen: 'anotada', anotadaPor: 'Rafael Demo' })
    e.reloj.t += 60_000
    // Una que no es ninguna de las tres no se disfraza de otra.
    await e.ok('PUT', `/sistemas/${s.id}`, { token: tecnico, cuerpo: { red: { tensionFasesV: 220, tensionNeutroV: 127, fases: 3 } } })
    expect((await lee(s.id)).servicio).toMatchObject({ voltaje: null, fases: 3, amperios: 150 })
    await manda(s.id, con([{ que: 'servicio', datos: { voltaje: '120/240', fases: 1 } }], e.reloj.t - 30_000))
    expect(await red()).toMatchObject({ tensionFasesV: 220 })
    expect((await e.pedir('POST', `/sistemas/${s.id}/instalacion/cambios`, { token: tecnico, cuerpo: { cambios: con([{ que: 'servicio', datos: { voltaje: '120/240' } }]) } })).estado).toBe(400)
  })
})

/** Un día de trabajo entero: lo que se hace en la casa, en su orden. */
function jornada() {
  const inversor = randomUUID(), panel = randomUUID(), bateria = randomUUID(), sobra = randomUUID(), s1 = randomUUID(), s2 = randomUUID(), malo = randomUUID()
  return con([
    { que: 'equipo', equipo: inversor, datos: { es: { tipo: 'inversor' } } },
    { que: 'como', datos: { pinza: 'inversor', bypass: true } },
    { que: 'equipo', equipo: panel, datos: { es: { tipo: 'panel', marca: 'Marca X', modelo: 'P-500' }, cantidad: 18 } },
    { que: 'string', string: s1, datos: { mppt: 1, nombre: 'Techo sur', panelId: panel, enSerie: 9 } },
    { que: 'string', string: s2, datos: { mppt: 2, nombre: 'Techo norte', panelId: panel, enSerie: 8 } },
    { que: 'string', string: malo, datos: { mppt: 3, nombre: 'Error', panelId: panel, enSerie: 8 } },
    { que: 'equipo', equipo: bateria, datos: { es: { tipo: 'bateria', modelo: 'B-5' }, cantidad: 2 } },
    { que: 'equipo', equipo: sobra, datos: { es: { tipo: 'otro', modelo: 'No era' } } },
    { que: 'cable', cable: 'salida>bypass', datos: { calibre: '4 AWG', material: 'cobre', largoM: 12 } },
    { que: 'insertar', cable: 'salida>bypass', pieza: { id: 'corte-1', clase: 'seccionador', nombre: 'Corte rápido' }, nuevo: 'corte-1>' },
    { que: 'insertar', cable: 'corte-1>', pieza: { id: 'otro-1', clase: 'breaker', nombre: 'Otro', amperios: 60 }, nuevo: 'otro-1>' },
    { que: 'pieza', pieza: 'corte-1', datos: { amperios: 100 } },
    { que: 'cable', cable: 'corte-1>', datos: { largoM: 5 } },
    { que: 'string', string: s2, datos: { enSerie: 9, nombre: 'Techo oeste' } },
    { que: 'quitar_string', string: malo },
    { que: 'equipo', equipo: inversor, datos: { es: { tipo: 'inversor', marca: 'Marca Y', modelo: 'I-8' }, serie: 'PRUEBA-1' } },
    { que: 'pieza', pieza: `fusible:${s1}`, datos: { amperios: 15 } },
    { que: 'pieza', pieza: `fusible:${s1}`, datos: { amperios: 20 } },
    { que: 'quitar_equipo', equipo: sobra },
    { que: 'armar', piezas: [{ id: 'b-aire', clase: 'breaker', nombre: 'Aire', amperios: 30, polos: 2 }, { id: 'aire', clase: 'carga', nombre: 'Aire', motor: true }], cables: [{ id: 'c1', de: 'tablero-casa', a: 'b-aire' }, { id: 'c2', de: 'b-aire', a: 'aire', calibre: '10 AWG' }] },
    { que: 'quitar', pieza: 'otro-1' },
    { que: 'quitar', pieza: 'protector' },
    { que: 'servicio', datos: { voltaje: '120/240', fases: 1, amperios: 200 } },
    { que: 'servicio', datos: { amperios: 125, medicionNeta: true } },
    { que: 'como', datos: { tipo: 'hibrido' } },
  ])
}

describe('sin señal', () => {
  const nuevo = async (id: string) => { await e.ctx.bd.delete(t.sistemas).where(eq(t.sistemas.id, id)); return alta({ id }) }
  it('en orden queda como se hizo', async () => {
    const id = randomUUID(), J = jornada()
    await nuevo(id)
    const r = await manda(id, J), i = r.instalacion!
    expect(r.rechazados).toEqual([])
    expect(i.sueltos).toEqual([])
    expect(i).toMatchObject({ deducida: false, como: { tipo: 'hibrido', pinza: 'inversor', bypass: true }, servicio: { voltaje: '120/240', fases: 1, amperios: 125, medicionNeta: true } })
    expect(i.strings.map((x) => [x.nombre, x.enSerie])).toEqual([['Techo sur', 9], ['Techo oeste', 9]])
    expect(i.equipos.map((x) => [x.tipo, x.modelo, x.cantidad])).toEqual([['inversor', 'Marca Y I-8', 1], ['panel', 'Marca X P-500', 18], ['bateria', 'B-5', 2]])
    // Los dos trozos conservan el calibre. El largo se perdió al partirlo, y luego se midió uno.
    expect(cable(i, 'salida>bypass')).toMatchObject({ a: 'corte-1', calibre: '4 AWG' })
    expect(cable(i, 'salida>bypass')!.largoM ?? null).toBeNull()
    expect(cable(i, 'corte-1>')).toMatchObject({ de: 'corte-1', a: 'bypass', calibre: '4 AWG' })
    expect(pieza(i, 'corte-1')).toMatchObject({ amperios: 100, anotado: { quien: 'Rafael Demo' } })
    expect(i.piezas.find((p) => p.clase === 'fusible' && p.amperios === 20)).toBeTruthy()
    expect(pieza(i, 'protector')).toBeUndefined()
    expect(pieza(i, 'tierra')).toBeTruthy()
    // Lo que sale lo entiende el paquete.
    expect(() => calcula({ servicio: i.servicio, piezas: i.piezas, cables: i.cables, equipos: i.equipos, strings: i.strings }, {})).not.toThrow()
  })
  it('en cualquier orden, a trozos y repetido, queda igual', async () => {
    const id = randomUUID(), J = jornada()
    // Un orden distinto cada vez, pero el mismo si se repite la prueba.
    let semilla = 7
    const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647
    const foto = (i: I) => ({ version: i.version, sueltos: i.sueltos })
    await nuevo(id)
    const bien = foto((await manda(id, J)).instalacion!)
    for (let n = 0; n < 12; n++) {
      await nuevo(id)
      const L = J.map((c) => [azar(), c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c)
      while (L.length) {
        const lote = L.splice(0, 1 + Math.floor(azar() * 7))
        await manda(id, azar() < 0.4 ? [...lote, J[Math.floor(azar() * J.length)]!].filter((c, i, T) => T.indexOf(c) === i) : lote)
      }
      expect(foto(await lee(id)), `vuelta ${n}`).toEqual(bien)
    }
  })
  it('deshacer y rehacer', async () => {
    const s = await alta(), [a] = con([{ que: 'pieza', pieza: 'salida', datos: { amperios: 50 } }], e.reloj.t - 50_000), [b] = con([{ que: 'pieza', pieza: 'salida', datos: { amperios: 70 } }], e.reloj.t - 40_000)
    const amperios = async () => pieza(await lee(s.id), 'salida')?.amperios ?? null
    await manda(s.id, con([{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }], e.reloj.t - 60_000))
    await manda(s.id, [a!, b!])
    expect(await amperios()).toBe(70)
    const [atras] = con([{ que: 'deshacer', cambio: b!.id }], e.reloj.t - 20_000)
    await manda(s.id, [atras!])
    expect(await amperios()).toBe(50)
    await manda(s.id, con([{ que: 'deshacer', cambio: atras!.id }]))
    expect(await amperios()).toBe(70)
    const registro = await e.ok<Api.CambioAnotado[]>('GET', `/sistemas/${s.id}/instalacion/cambios`, { token: tecnico })
    expect(registro.find((x) => x.cambio.id === b!.id)).toMatchObject({ quien: 'Rafael Demo', deshecho: false, antes: { amperios: 50 } })
    // Lo que ya está en la ficha no se deshace así.
    expect((await manda(s.id, con([{ que: 'deshacer', cambio: registro.at(-1)!.cambio.id }]))).rechazados).toMatchObject([{ codigo: 'ya_en_la_ficha' }])
  })
  it('lo que no encuentra su sitio se dice, y aparece cuando lo tiene', async () => {
    const s = await alta(), panel = randomUUID(), string = randomUUID()
    const r = await manda(s.id, con([{ que: 'string', string, datos: { mppt: 1, nombre: 'Uno', panelId: panel, enSerie: 8 } }, { que: 'pieza', pieza: `fusible:${string}`, datos: { amperios: 20 } }]))
    expect(r.rechazados).toEqual([])
    expect(r.instalacion!.sueltos!.map((x) => x.que).sort()).toEqual(['pieza', 'string'])
    const luego = await manda(s.id, con([{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }, { que: 'equipo', equipo: panel, datos: { es: { tipo: 'panel' }, cantidad: 8 } }]))
    expect(luego.instalacion!.sueltos).toEqual([])
    expect(pieza(luego.instalacion!, `fusible:${string}`)!.amperios).toBe(20)
  })
})

describe('de una vez', () => {
  it('la segunda se entera de que cambió; repetir la primera no', async () => {
    const s = await alta({ cambios: con([{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }]) }), i = await lee(s.id)
    const cuerpo = { id: randomUUID(), version: i.version, servicio: { voltaje: '120/240', fases: 1, amperios: 100, medicionNeta: null }, cables: i.cables, piezas: i.piezas.map((p) => (p.id === 'salida' ? { ...p, amperios: 60, nombre: 'Salida' } : p)) }
    const pon = (x: object, token = tecnico) => e.pedir('PUT', `/sistemas/${s.id}/instalacion`, { token, cuerpo: x })
    const r = await pon(cuerpo)
    expect(r.estado).toBe(200)
    expect(pieza(r.cuerpo, 'salida')).toMatchObject({ amperios: 60, nombre: 'Salida', anotado: { quien: 'Rafael Demo' } })
    // Solo lo que cambió queda anotado.
    expect(r.cuerpo.piezas.filter((p: Pieza) => p.anotado).map((p: Pieza) => p.id)).toEqual(['salida'])
    expect(r.cuerpo.servicio).toMatchObject({ amperios: 100, voltaje: '120/240' })
    expect((await pon(cuerpo)).cuerpo.version).toBe(r.cuerpo.version)
    expect(await pon({ ...cuerpo, id: randomUUID() }, admin)).toMatchObject({ estado: 409, cuerpo: { codigo: 'cambio' } })
    // Quitar una pieza y no su cable no se puede guardar, ni quitar lo de la ficha.
    const otra = (piezas: Pieza[]) => pon({ ...cuerpo, id: randomUUID(), version: r.cuerpo.version, piezas, cables: r.cuerpo.cables })
    expect((await otra(r.cuerpo.piezas.filter((p: Pieza) => p.id !== 'salida'))).estado).toBe(400)
    expect((await otra(r.cuerpo.piezas.filter((p: Pieza) => p.clase !== 'inversor'))).estado).toBe(400)
    // Lo que alguien anotó antes en otra pieza, y llega después, sigue entrando.
    await manda(s.id, con([{ que: 'pieza', pieza: 'principal', datos: { amperios: 100 } }], e.reloj.t - 30 * 60_000))
    expect(pieza(await lee(s.id), 'principal')!.amperios).toBe(100)
  })
})

describe('crear a medias', () => {
  it('con el cliente, el sitio y el tipo ya existe; dice qué falta y toda la app lo aguanta', async () => {
    const s = await alta({}, admin), i = await lee(s.id, admin)
    expect(i.faltan!.ficha.map((x) => x.que)).toEqual(['inversor', 'paneles', 'strings', 'bateria'])
    expect(s).toMatchObject({ potenciaKwp: null, almacenamientoKwh: null, monitoreo: null })
    for (const r of ['', '/ficha', '/instalacion', '/historia?periodo=dia', '/historia?periodo=mes', '/salud', '/alertas', '/ahora', '/strings', '/visitas', '/historial', '/fotos', '/series?claves=pv.potencia', '/pronostico', '/rendimiento', '/ahorro', '/bateria', '/calle', '/calor', '/monitoreo', '/documentos', '/clima'].filter(Boolean)) {
      const x = await e.pedir('GET', `/sistemas/${s.id}${r}`, { token: admin })
      expect([200, 400, 404], `${r} ${JSON.stringify(x.cuerpo)}`).toContain(x.estado)
    }
    for (const r of ['/flota', '/semana', '/listas/sistemas', '/agenda']) expect((await e.pedir('GET', r, { token: admin })).estado, r).not.toBe(500)
  })
  it('un equipo del que no se sabe el modelo va sin él, y no se le pone potencia', async () => {
    const s = await alta({ cambios: con([{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }, { que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'panel' }, cantidad: 12 } }]) })
    expect(s.equipos.map((x) => [x.tipo, x.marca, x.modelo, x.serie, x.ficha])).toEqual([['inversor', '', '', null, []], ['panel', '', '', null, []]])
    expect(s).toMatchObject({ potenciaKwp: null, potenciaInversorKw: null })
    const i = await lee(s.id)
    expect(i.equipos.every((x) => x.tecnica === null)).toBe(true)
    expect(i.faltan!.piezas.some((f) => f.datos.includes('modelo'))).toBe(true)
  })
  it('repetir el alta devuelve el mismo sistema, también a la vez; y no el de otro', async () => {
    const id = randomUUID(), n = async () => (await e.ctx.bd.select().from(t.clientes)).length, antes = await n()
    const T = await Promise.all([alta({ id }), alta({ id }), alta({ id })])
    expect(new Set(T.map((x) => x.id))).toEqual(new Set([id]))
    expect(await n()).toBe(antes + 1)
    const suyo = await alta({ nombre: 'De la oficina' }, admin)
    expect((await e.pedir('POST', '/sistemas', { token: tecnico, cuerpo: { id: suyo.id, cliente: { nombre: 'Cliente de prueba', correo: null, telefono: null }, nombre: 'X2', tipo: 'hibrido', sector: '', latitud: 18.47, longitud: -69.93, equipos: [] } }))).toMatchObject({ estado: 409, cuerpo: { codigo: 'ya_existe' } })
  })
  it('si lo creó y ya es de otro, repetir el alta dice que está hecha y no se lo enseña', async () => {
    const id = randomUUID(); await alta({ id })
    await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, id))
    await expect(alta({ id })).rejects.toThrow(/409.*ya_creado/)
  })
  it('conectar el Link después no pierde nada', async () => {
    const id = randomUUID()
    await alta({ id }); await manda(id, jornada())
    const antes = await lee(id)
    await e.ctx.bd.insert(t.links).values({ linkId: 'EL-PRUEBA16', claveHash: 'x', codigoHash: 'x', sistemaId: id })
    const luego = await lee(id), sin = (i: I) => ({ piezas: i.piezas.filter((p) => p.clase !== 'monitoreo'), cables: i.cables.filter((c) => c.de !== 'monitoreo') })
    expect(pieza(antes, 'monitoreo')).toBeUndefined()
    expect(pieza(luego, 'monitoreo')).toBeTruthy()
    expect(sin(luego)).toEqual(sin(antes))
  })
  it('cambiar un equipo por otro en una visita deja sus cables como estaban', async () => {
    const viejo = randomUUID(), s = await alta({ cambios: con([{ que: 'equipo', equipo: viejo, datos: { es: { tipo: 'inversor', modelo: 'Viejo' } } }], e.reloj.t - 60_000) })
    const suyo = cable(await lee(s.id), `principal>inversor:${viejo}`)!
    await manda(s.id, con([{ que: 'cable', cable: suyo.id, datos: { calibre: '6 AWG' } }]))
    const nuevo = randomUUID()
    await e.ctx.bd.update(t.equipos).set({ retirado: e.ctx.ahora() }).where(eq(t.equipos.id, viejo))
    await e.ctx.bd.insert(t.equipos).values({ id: nuevo, sistemaId: s.id, tipo: 'inversor', marca: '', modelo: 'Nuevo', cantidad: 1, reemplazaA: viejo })
    const i = await lee(s.id)
    expect(cable(i, suyo.id)!.calibre).toBe('6 AWG')
    expect(i.piezas.find((p) => p.clase === 'inversor')!.equipo).toBe(nuevo)
    expect(i.sueltos).toEqual([])
  })
  it('quién da la garantía del catálogo no se pierde al corregir la serie ni la fecha', async () => {
    const uno = (await e.ok<{ id: string; type: string; warrantyYears?: number }[]>('GET', '/catalogo', { token: tecnico })).find((c) => c.type === 'inverter' && typeof c.warrantyYears === 'number')!, equipo = randomUUID()
    const s = await alta({ equipos: [{ id: equipo, catalogoId: uno.id, cantidad: 1, instalado: '2026-01-10' }] }), de = async () => (await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: admin })).equipos[0]!
    const [g] = (await de()).garantias
    await e.ok('PUT', `/equipos/${equipo}`, { token: admin, cuerpo: { garantias: [{ concepto: g!.concepto, vence: g!.vence, condiciones: null, da: 'El distribuidor' }] } })
    await manda(s.id, con([{ que: 'equipo', equipo, datos: { serie: 'PRUEBA-4' } }]))
    expect(await de()).toMatchObject({ serie: 'PRUEBA-4', garantias: [{ concepto: 'Garantía de producto', vence: g!.vence, da: 'El distribuidor' }] })
    await manda(s.id, con([{ que: 'equipo', equipo, datos: { instalado: '2026-03-10' } }]))
    const x = await de()
    expect(x.garantias).toMatchObject([{ concepto: 'Garantía de producto', vence: `${2026 + uno.warrantyYears!}-03-10`, da: 'El distribuidor' }])
  })
  it('corregir el modelo cambia la garantía que puso el catálogo y respeta la escrita; lo que estuvo en una visita no se borra', async () => {
    const catalogo = await e.ok<{ id: string; type: string; warrantyYears?: number }[]>('GET', '/catalogo', { token: tecnico }), I = catalogo.filter((c) => c.type === 'inverter')
    const uno = I.find((c) => typeof c.warrantyYears === 'number')!, otro = I.find((c) => c.warrantyYears === undefined)!, equipo = randomUUID()
    const s = await alta({ equipos: [{ id: equipo, catalogoId: uno.id, cantidad: 1, instalado: '2026-01-10' }] }), de = async () => (await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: tecnico })).equipos[0]!
    expect((await de()).garantias.map((g) => g.concepto)).toEqual(['Garantía de producto'])
    await e.ctx.bd.update(t.equipos).set({ garantias: [...(await e.ctx.bd.select().from(t.equipos).where(eq(t.equipos.id, equipo)))[0]!.garantias, { concepto: 'Ampliada', vence: '2040-01-01', condiciones: null }] }).where(eq(t.equipos.id, equipo))
    await manda(s.id, con([{ que: 'equipo', equipo, datos: { es: { catalogoId: otro.id }, serie: 'PRUEBA-2' } }]))
    const x = await de()
    expect(x).toMatchObject({ id: equipo, catalogoId: otro.id, serie: 'PRUEBA-2', instalado: '2026-01-10' })
    expect(x.garantias.map((g) => [g.concepto, g.vence])).toEqual([['Ampliada', '2040-01-01']])
    // La serie corregida en la oficina es más nueva que la que sale tarde del teléfono.
    e.reloj.t += 60_000
    await e.ok('PUT', `/equipos/${equipo}`, { token: admin, cuerpo: { serie: 'PRUEBA-3' } })
    await manda(s.id, con([{ que: 'equipo', equipo, datos: { serie: 'PRUEBA-VIEJA', instalado: '2026-02-02' } }], e.reloj.t - 30_000))
    expect(await de()).toMatchObject({ serie: 'PRUEBA-3', instalado: '2026-02-02' })
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: iso(e.reloj.t), tecnicoId: idDemo('tecnico') } })
    await e.ok('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    const r = await manda(s.id, con([{ que: 'quitar_equipo', equipo }]))
    expect(r.instalacion!.sueltos).toMatchObject([{ que: 'quitar_equipo', porque: 'Ya hay una visita con ese equipo: se retira en una visita.' }])
    expect((await de()).id).toBe(equipo)
  })
})

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64')
function sube(s: string, x: Record<string, string>, token = tecnico) {
  const f = new FormData()
  for (const [k, v] of Object.entries(x)) f.append(k, v)
  f.append('archivo', new Blob([JPEG], { type: 'image/jpeg' }), 'x.jpg')
  return e.pedir<Api.FotoPieza>('POST', `/sistemas/${s}/instalacion/fotos`, { token, cuerpo: f })
}
describe('fotos de una pieza', () => {
  it('sin visita, sin repetirse, y quitarla dos veces contesta bien', async () => {
    const clienteId = randomUUID(), tomada = iso(e.reloj.t - 3 * HORA), x = { pieza: 'principal', que: 'tablero', clienteId, tomada }
    const f = await sube(casa, x)
    expect(f).toMatchObject({ estado: 200, cuerpo: { pieza: 'principal', que: 'tablero', tomada, recibida: iso(e.reloj.t), quien: 'Rafael Demo' } })
    expect((await sube(casa, x)).cuerpo.id).toBe(f.cuerpo.id)
    expect((await lee(casa)).fotos.map((y) => y.id)).toEqual([f.cuerpo.id])
    expect((await e.pedir('GET', `/fotos/${f.cuerpo.id}`, { token: cliente })).estado).toBe(200)
    // No se cuela entre las de las visitas.
    expect((await e.ok<Api.PaginaFotos>('GET', `/sistemas/${casa}/fotos?porPagina=100`, { token: admin })).filas.map((y) => y.id)).not.toContain(f.cuerpo.id)
    const quita = () => e.pedir('DELETE', `/fotos/${f.cuerpo.id}`, { token: tecnico })
    expect([(await quita()).estado, (await quita()).estado]).toEqual([200, 200])
    await sube(casa, x)
    expect((await lee(casa)).fotos).toEqual([])
    expect((await e.pedir('GET', `/fotos/${f.cuerpo.id}`, { token: tecnico })).estado).toBe(404)
  })
  it('la de una placa enseña la serie: al cliente no le llega', async () => {
    const f = await sube(casa, { pieza: 'principal', que: 'placa' })
    expect((await lee(casa, cliente)).fotos).toEqual([])
    expect((await e.pedir('GET', `/fotos/${f.cuerpo.id}`, { token: cliente })).estado).toBe(404)
    expect((await e.pedir('GET', `/fotos/${f.cuerpo.id}`, { token: tecnico })).estado).toBe(200)
  })
})

describe('el medidor', () => {
  it('con dos lecturas, lo que se compró de verdad frente a lo que contó el inversor', async () => {
    const s = await alta({ cambios: con([{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }, { que: 'como', datos: { pinza: 'inversor' } }]) })
    await e.ctx.bd.insert(t.links).values({ linkId: 'EL-MEDIDOR16', claveHash: 'x', codigoHash: 'x', sistemaId: s.id })
    // Diez días enteros con 12 kWh de la calle cada uno, a partir de la medianoche de aquí.
    const hoy = Math.floor((e.reloj.t - 4 * HORA) / DIA) * DIA + 4 * HORA
    for (let d = 10; d >= 1; d--) await e.ctx.bd.insert(t.diarios).values({ sistemaId: s.id, dia: iso(hoy - d * DIA).slice(0, 10), importada: 12, exportada: 0, cobertura: 1, origen: 'real' })
    // Y hoy, leído hasta ahora, que es mediodía.
    await e.ctx.bd.insert(t.diarios).values({ sistemaId: s.id, dia: iso(hoy).slice(0, 10), importada: 5, exportada: 0, cobertura: 0.51, origen: 'real' })
    const anota = (x: object, token = tecnico) => e.pedir<Api.Medidor>('POST', `/sistemas/${s.id}/instalacion/lecturas`, { token, cuerpo: x })
    const a = randomUUID(), mala = randomUUID(), b = randomUUID()
    const uno = await anota({ id: a, ts: iso(hoy - 10 * DIA), kwh: 5000 })
    expect(uno.cuerpo.marca!.comprado).toMatchObject({ valor: 125 })
    expect(uno.cuerpo.comparaciones).toEqual([])
    await anota({ id: mala, ts: iso(hoy - DIA), kwh: 51150 })
    const dos = await anota({ id: b, ts: iso(hoy - DIA), kwh: 5115, enLugarDe: mala }), M = dos.cuerpo
    expect((await anota({ id: b, ts: iso(hoy - DIA), kwh: 5115, enLugarDe: mala })).cuerpo).toEqual(M)
    expect(M.lecturas.map((l) => [l.kwh, l.cambiadaPor]).sort()).toEqual([[5000, null], [5115, null], [51150, b]])
    // El medidor dice 115 en nueve días y el inversor vio 108: siete se fueron por donde él no ve.
    expect(M.comparaciones).toMatchObject([{ desdeId: a, hastaId: b, dias: 9, real: { valor: 115, tipo: 'calculado' }, visto: { valor: 108 }, fuera: { valor: 7 } }])
    expect(M.marca).toMatchObject({ desdeId: b, marca: { valor: 5132, tipo: 'estimado' } })
    // Un día casi sin datos no se cuenta como si no se hubiera comprado nada.
    await e.ctx.bd.update(t.diarios).set({ cobertura: 0.4 }).where(and(eq(t.diarios.sistemaId, s.id), eq(t.diarios.dia, iso(hoy - 5 * DIA).slice(0, 10))))
    expect((await lee(s.id)).medidor.comparaciones[0]).toMatchObject({ real: { valor: 115 }, visto: { valor: null, porque: 'falta_historia' }, fuera: { valor: null } })
    const f = await sube(s.id, { pieza: 'medidor', que: 'medidor', lecturaId: b })
    expect((await lee(s.id)).medidor.lecturas.find((l) => l.id === b)!.foto).toBe(f.cuerpo.url)
  })
})

describe('el dibujo', () => {
  it('lo que mueve el cliente es suyo y no cambia el del técnico', async () => {
    const pon = (x: object, token: string) => e.ok<Api.Dibujo>('PUT', `/sistemas/${casa}/instalacion/dibujo`, { token, cuerpo: x })
    expect((await lee(casa)).dibujo).toEqual({ alta: {}, ancha: {}, montaje: {}, propio: { alta: false, ancha: false, montaje: false } })
    await pon({ forma: 'alta', sitios: { salida: [1, 2] } }, tecnico)
    expect((await lee(casa, cliente)).dibujo).toMatchObject({ alta: { salida: [1, 2] }, propio: { alta: false } })
    expect(await pon({ forma: 'alta', sitios: { salida: [9, 9] } }, cliente)).toMatchObject({ alta: { salida: [9, 9] }, propio: { alta: true, ancha: false } })
    expect((await lee(casa)).dibujo).toMatchObject({ alta: { salida: [1, 2] }, propio: { alta: false } })
    // Vacía es «ordenar solo», también para él; nula, volver a la del técnico.
    expect((await pon({ forma: 'alta', sitios: {} }, cliente))).toMatchObject({ alta: {}, propio: { alta: true } })
    expect((await pon({ forma: 'alta', sitios: null }, cliente))).toMatchObject({ alta: { salida: [1, 2] }, propio: { alta: false } })
    // Cada forma guarda lo suyo, también la del montaje.
    await pon({ forma: 'montaje', sitios: { salida: [4, 5] } }, tecnico)
    expect(await pon({ forma: 'montaje', sitios: { salida: [7, 7] } }, cliente)).toEqual({
      alta: { salida: [1, 2] }, ancha: {}, montaje: { salida: [7, 7] }, propio: { alta: false, ancha: false, montaje: true },
    })
    expect((await lee(casa)).dibujo).toMatchObject({ alta: { salida: [1, 2] }, montaje: { salida: [4, 5] } })
    // Una de antes que llega tarde no pisa.
    expect((await pon({ forma: 'alta', sitios: { salida: [0, 0] }, cuando: iso(e.reloj.t - HORA) }, tecnico)).alta).toEqual({ salida: [1, 2] })
    // Mover una pieza no es anotar nada.
    expect((await lee(casa)).version).toBe((await lee(casa, cliente)).version)
  })
})

describe('quién puede', () => {
  it('el cliente mira, sin lo que falta ni lo suelto, y no cambia nada más que su dibujo', async () => {
    const i = await lee(casa, cliente)
    expect(i).toMatchObject({ faltan: null, sueltos: null })
    for (const [m, r, cuerpo] of [['POST', '/cambios', { cambios: con([{ que: 'pieza', pieza: 'salida', datos: {} }]) }], ['GET', '/cambios', undefined], ['PUT', '', { id: randomUUID(), version: i.version, piezas: [], cables: [], servicio: null }], ['POST', '/lecturas', { id: randomUUID(), ts: iso(e.reloj.t), kwh: 1 }]] as const)
      expect((await e.pedir(m, `/sistemas/${casa}/instalacion${r}`, { token: cliente, cuerpo })).estado, r).toBe(403)
    expect((await sube(casa, { pieza: 'salida' }, cliente)).estado).toBe(403)
  })
  it('lo ajeno no existe, ni por el sistema ni por el equipo', async () => {
    const ajeno = await alta({}, admin)
    for (const token of [tecnico, cliente]) {
      expect((await e.pedir('GET', `/sistemas/${ajeno.id}/instalacion`, { token })).estado).toBe(404)
      expect((await e.pedir('PUT', `/sistemas/${ajeno.id}/instalacion/dibujo`, { token, cuerpo: { forma: 'alta', sitios: {} } })).estado).toBe(404)
    }
    expect((await e.pedir('POST', `/sistemas/${ajeno.id}/instalacion/cambios`, { token: tecnico, cuerpo: { cambios: con([{ que: 'pieza', pieza: 'salida', datos: {} }]) } })).estado).toBe(404)
    expect((await sube(ajeno.id, { pieza: 'salida' })).estado).toBe(404)
    const foto = (await sube(ajeno.id, { pieza: 'salida' }, admin)).cuerpo.id
    for (const m of ['GET', 'DELETE'] as const) expect((await e.pedir(m, `/fotos/${foto}`, { token: tecnico })).estado).toBe(404)
    const mio = await alta(), deOtro = (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })).equipos[0]!.id
    const r = await manda(mio.id, con([{ que: 'equipo', equipo: deOtro, datos: { serie: 'ROBADA' } }, { que: 'quitar_equipo', equipo: deOtro }]))
    expect(r.rechazados.map((x) => x.codigo)).toEqual(['equipo_ajeno', 'equipo_ajeno'])
  })
  it('quien estuvo y ya no la atiende entra con lo de aquel día, y nada más', async () => {
    const s = await alta({}, admin)
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: iso(e.reloj.t), tecnicoId: idDemo('tecnico') } })
    await e.ok('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    await e.ctx.bd.update(t.visitas).set({ estado: 'cancelada', cancelada: e.ctx.ahora(), motivoCancelada: 'Prueba' }).where(eq(t.visitas.id, v.id))
    const mio = con([{ que: 'como', datos: { bypass: true } }]), viejo = con([{ que: 'como', datos: { bypass: false } }], e.reloj.t - 3 * DIA)
    const r = await manda(s.id, [...mio, ...viejo])
    expect(r).toMatchObject({ instalacion: null, rechazados: [{ id: viejo[0]!.id, codigo: 'no_es_tu_visita' }] })
    expect((await lee(s.id, admin)).como.bypass).toBe(true)
    expect((await e.pedir('GET', `/sistemas/${s.id}/instalacion`, { token: tecnico })).estado).toBe(404)
    e.reloj.t += 9 * DIA
    expect((await e.pedir('POST', `/sistemas/${s.id}/instalacion/cambios`, { token: tecnico, cuerpo: { cambios: con([{ que: 'como', datos: {} }]) } })).estado).toBe(404)
    e.reloj.t -= 9 * DIA
  })
})

it('una visita puesta a mano que no quedó resuelta sigue por agendar hasta que se resuelva', async () => {
  const s = await alta({}, admin), fila = async () => (await e.ok<Salida<'semana'>>('GET', '/agenda', { token: await e.entrar('administrador') })).porAgendar.find((f) => f.casa === s.id)
  const visita = async (motivo: string, resuelta: boolean, oficina?: string[]) => {
    const { id } = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', motivo, programada: iso(e.reloj.t), tecnicoId: idDemo('tecnico') } })
    await e.ok('POST', '/agenda/hechos', { token: tecnico, cuerpo: { id: randomUUID(), visita: id, que: 'termine', cuando: iso(e.reloj.t), resueltos: resuelta ? [`visita:${id}`] : [], ...(!resuelta && { nota: 'Falta la pieza' }) } })
    await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion', enviada: e.ctx.ahora() }).where(eq(t.visitas.id, id))
    await e.ok('POST', `/visitas/${id}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Prueba', ...(oficina && { resueltos: oficina.map((m) => m.replace('ESTA', id)) }) } })
    return id
  }
  await visita('Resuelta', true)
  expect(await fila()).toBeUndefined()
  // La oficina la da por resuelta aunque él dijera que no.
  await visita('Dada por buena', false, ['visita:ESTA'])
  expect(await fila()).toBeUndefined()
  const id = await visita('Cambiar el breaker', false)
  expect(await fila()).toMatchObject({ motivos: [{ id: `visita:${id}`, texto: 'Cambiar el breaker' }], vuelve: { visita: id, porque: 'a_medias', nota: 'Falta la pieza' } })
  // Sigue aunque pase un mes largo sin que nadie la toque.
  e.reloj.t += 40 * DIA
  expect((await fila())!.motivos.map((m) => m.id)).toContain(`visita:${id}`)
  e.reloj.t -= 40 * DIA
  admin = await e.entrar('administrador'); tecnico = await e.entrar('tecnico')
  await visita('La segunda', true, ['visita:ESTA', `visita:${id}`])
  expect(await fila()).toBeUndefined()
})
