/** El panel de cada string, el teléfono y las provincias de un técnico, el consumo contado o calculado de cada día, y los escaneos que se comparan. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const casa = idDemo('casa-hibrida')
const detalle = (token: string) => e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token })
beforeAll(async () => {
  e = await crearEntorno()
  ;[cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
}, 60_000)
afterAll(() => e.cerrar())

describe('cada string', () => {
  it('dice qué panel lleva, y a dónde mira se puede anotar y borrar', async () => {
    const s = await detalle(cliente)
    for (const x of s.strings) {
      const panel = s.equipos.find((q) => q.id === x.panelId)!
      expect(x.panel).toEqual({ marca: panel.marca, modelo: panel.modelo, potenciaW: expect.any(Number) })
    }
    const suma = s.strings.reduce((a, x) => a + (x.enSerie * x.panel!.potenciaW!) / 1000, 0)
    expect(suma).toBeCloseTo(s.potenciaKwp!, 1)
    const cambio = { id: randomUUID(), cuando: new Date(e.reloj.t).toISOString(), que: 'string', string: s.strings[0]!.id, datos: { azimut: 95, inclinacion: null } }
    expect((await e.ok<Api.RespuestaCambios>('POST', `/sistemas/${casa}/instalacion/cambios`, { token: tecnico, cuerpo: { cambios: [cambio] } })).rechazados).toEqual([])
    // La lista entera de una vez ya no: borraría lo que otro añadió después de leerla.
    expect((await e.pedir('PUT', `/sistemas/${casa}`, { token: tecnico, cuerpo: { strings: [] } })).estado).toBe(400)
    const ficha = await e.ok<Api.FichaSistema>('GET', `/sistemas/${casa}/ficha`, { token: tecnico })
    expect(ficha.sistema.strings[0]).toMatchObject({ id: s.strings[0]!.id, azimut: 95, inclinacion: null, panel: s.strings[0]!.panel })
    expect(ficha.sistema.strings.slice(1)).toEqual(s.strings.slice(1))
  })
})

describe('los técnicos', () => {
  const editar = (cuerpo: object, token = admin, id = idDemo('tecnico')) => e.pedir<Api.Tecnico>('PUT', `/tecnicos/${id}`, { token, cuerpo })
  it('llevan su teléfono y las provincias que cubren, y solo los cambia la oficina', async () => {
    const [r] = await e.ok<Api.Tecnico[]>('GET', '/tecnicos', { token: admin })
    expect(r).toMatchObject({ telefono: '809-555-0190', provincias: ['Distrito Nacional', 'Santo Domingo', 'San Cristóbal'], sistemas: 3 })
    // Solo cambia lo que se manda, y repetir una provincia no la duplica.
    expect((await editar({ provincias: ['La Vega', ' La Vega ', 'Santiago'] })).cuerpo).toEqual({ ...r, provincias: ['La Vega', 'Santiago'] })
    expect((await editar({ telefono: null })).cuerpo).toMatchObject({ telefono: null, provincias: ['La Vega', 'Santiago'] })
    expect((await editar({ telefono: '809-555-0190' }, tecnico)).estado).toBe(403)
    expect((await editar({ telefono: '809-555-0190' }, admin, idDemo('admin'))).estado).toBe(404)
    expect((await editar({ telefono: '809-555-0190' }, admin, 'nadie')).estado).toBe(404)
    for (const mal of [{}, { telefono: '1' }, { provincias: ['x'] }, { nombre: 'Otro' }]) expect((await editar(mal)).estado, JSON.stringify(mal)).toBe(400)
  })
})

describe('el consumo de cada día', () => {
  it('dice si lo contó el equipo o salió de una cuenta', async () => {
    const pedir = (p: string) => e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=${p}&fecha=2026-12-20`, { token: cliente })
    const dia = eq(t.diarios.dia, '2026-12-15')
    await e.ctx.bd.update(t.diarios).set({ cargaCalculada: false }).where(eq(t.diarios.sistemaId, casa))
    await e.ctx.bd.update(t.diarios).set({ cargaCalculada: true }).where(dia)
    const mes = await pedir('mes')
    expect([mes.puntos[14]!.cargaCalculada, mes.puntos[15]!.cargaCalculada]).toEqual([true, false])
    // Un mes con un solo día calculado ya no es una medida; sin datos, no se dice nada.
    const anio = await pedir('anio')
    expect([anio.puntos[11]!.cargaCalculada, anio.puntos[0]!.cargaCalculada]).toEqual([true, null])
    expect((await pedir('dia')).puntos.every((p) => p.cargaCalculada === undefined)).toBe(true)
  })
})

const OTRO = { perfil: null, marca: null, modelo: null, serie: 'DEMO-OTRA-1' }
describe('escanear otra vez', () => {
  it('trae lo que decía antes, lo que aguanta y lo que hay anotado', async () => {
    const l = await linkDePrueba(e, 'EL-ESCA-0015')
    await l.vincular(casa)
    await l.publicar('estado', { enLinea: true })
    let valores: Record<string, number | string> = {}, bien = true
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    l.cliente.on('message', (_t, carga) => {
      const orden = JSON.parse(carga.toString()) as { id: string; orden: string }
      if (orden.orden === 'escaneo_profundo') void l.publicar('respuesta', bien ? { id: orden.id, ok: true, valores, fallidas: ['red.tension'] } : { id: orden.id, ok: false, error: 'No contestó' })
    })
    const escanear = async (v: typeof valores) => {
      valores = v
      e.reloj.t += 60_000
      return e.ok<Api.Escaneo>('POST', `/sistemas/${casa}/escaneos`, { token: tecnico })
    }
    const fila = (x: Api.Escaneo, clave: string) => x.secciones.flatMap((s) => s.filas).find((f) => f.clave === clave)

    const uno = await escanear({ 'bateria.soc': 60, 'config.reserva': 20, 'pv.1.tension': 300 })
    expect(uno.comparado).toBeNull()
    expect(fila(uno, 'bateria.soc')).not.toHaveProperty('antes')
    expect(fila(uno, 'bateria.soc')!.limite).toEqual({ min: 0, max: 100, de: 'ficha' })
    expect(fila(uno, 'pv.1.tension')!.limite).toMatchObject({ de: 'ficha', max: expect.any(Number) })
    expect(fila(uno, 'config.reserva')!.limite).toBeNull()

    // Uno que falló no sirve para comparar.
    bien = false
    expect(await escanear({})).toMatchObject({ estado: 'error', secciones: [] })
    bien = true
    const dos = await escanear({ 'bateria.soc': 60, 'config.reserva': 35, 'config.nueva': 1, 'identidad.serie': 'DEMO-OTRA-1' })
    expect(dos.comparado).toEqual({ id: uno.id, pedido: uno.pedido })
    expect(fila(dos, 'config.reserva')).toMatchObject({ valor: '35', antes: '20' })
    expect(fila(dos, 'bateria.soc')).toMatchObject({ valor: '60 %', antes: '60 %' })
    // Ni la que no estaba ni la que no se pudo leer tenían valor.
    expect([fila(dos, 'config.nueva')!.antes, fila(dos, 'red.tension')!.antes]).toEqual([null, null])
    const s = await detalle(tecnico)
    expect(dos.deducido.find((d) => d.campo === 'Serie del inversor')).toMatchObject({ valor: 'DEMO-OTRA-1', ficha: s.equipos.find((x) => x.tipo === 'inversor')!.serie, coincide: false })
    // Se guarda con él: al releerlo dice lo mismo.
    expect(await e.ok('GET', `/escaneos/${dos.id}`, { token: tecnico })).toEqual(dos)

    // Con otro inversor puesto, compararlos no dice nada.
    e.reloj.t += 60_000
    await e.ctx.bd.insert(t.relevos).values({ sistemaId: casa, ts: e.ctx.ahora(), antes: OTRO, despues: { ...OTRO, serie: 'DEMO-OTRA-2' } })
    expect((await escanear({ 'bateria.soc': 61 })).comparado).toBeNull()
    await l.cerrar()
  })
})
