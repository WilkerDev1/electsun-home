/** Varios inversores por sistema: cada uno es un equipo, y se sabe cuáles son sus strings, su Link y su pinza. */
import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { gemelo } from '../src/consultas/equipos.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const INV = 'eq-inv-huawei-sun2000-20ktl-m3'
let e: Entorno, admin: string, panel: string
beforeAll(async () => {
  e = await crearEntorno({ flota: false }); admin = await e.entrar('administrador')
  panel = (await e.ok<{ id: string }[]>('GET', '/catalogo?tipo=panel', { token: admin }))[0]!.id
}, 180_000)
afterAll(() => e.cerrar())
beforeEach(() => { e.reloj.t += 60_000 })

type Creado = { sistema: Api.Sistema; avisos: Api.AvisoCompatibilidad[] }
const alta = (mas: object) => e.pedir<Creado & { codigo?: string }>('POST', '/sistemas', { token: admin, cuerpo: { cliente: { nombre: 'Cliente de prueba', correo: null, telefono: null }, nombre: 'Nave', tipo: 'inyeccion', sector: '', latitud: 18.47, longitud: -69.93, equipos: [], ...mas } })
const nave = async (n: number, mas: object = {}) => { const r = await alta({ equipos: [{ catalogoId: INV, cantidad: n, serie: 'NAVE-1' }, { catalogoId: panel, cantidad: 90 }], ...mas }); expect(r.estado).toBe(200); return r.cuerpo.sistema }
const ver = (id: string) => e.ok<Api.Sistema>('GET', `/sistemas/${id}`, { token: admin })
const inversores = (s: Api.Sistema) => s.equipos.filter((x) => x.tipo === 'inversor')
const manda = (id: string, L: object[]) => (e.reloj.t += 10_000, e.ok<Api.RespuestaCambios>('POST', `/sistemas/${id}/instalacion/cambios`, { token: admin, cuerpo: { cambios: L.map((c, i) => ({ id: randomUUID(), cuando: new Date(e.reloj.t - (L.length - i) * 1000).toISOString(), ...c })) } }))
const suLink = async (linkId: string) => (await e.ctx.bd.select().from(t.linkInversores).where(eq(t.linkInversores.linkId, linkId)))[0]?.inversorId ?? null

describe('el alta', () => {
  it('cinco inversores iguales son cinco equipos, y repetirla no los duplica', async () => {
    const id = randomUUID(), primero = randomUUID(), cuerpo = { id, equipos: [{ id: primero, catalogoId: INV, cantidad: 5, serie: 'NAVE-1' }, { catalogoId: panel, cantidad: 90 }] }
    for (let n = 0; n < 2; n++) expect((await alta(cuerpo)).estado).toBe(200)
    const s = await ver(id), I = inversores(s)
    expect(I.map((x) => [x.id, x.cantidad, x.serie])).toEqual([[primero, 1, 'NAVE-1'], ...[2, 3, 4, 5].map((k) => [gemelo(primero, k), 1, null])])
    expect(s.equipos.map((x) => x.tipo)).toEqual([...Array(5).fill('inversor'), 'panel'])
    expect(s.potenciaInversorKw).toBe(100)
  })
  it('cada string, de su inversor; con uno solo no se dice', async () => {
    const [a, b] = [randomUUID(), randomUUID()], string = (nombre: string, mppt: number, inversorId?: string) => ({ nombre, mppt, panelCatalogoId: panel, enSerie: 15, ...(inversorId && { inversorId }) })
    const equipos = [{ id: a, catalogoId: INV, cantidad: 1 }, { id: b, catalogoId: INV, cantidad: 1 }]
    // Uno que no es del sistema no pasa, ni deja nada a medias.
    expect(await alta({ equipos, strings: [string('A1', 1, randomUUID())] })).toMatchObject({ estado: 400, cuerpo: { codigo: 'inversor_desconocido' } })
    const r = await alta({ equipos, strings: [string('A1', 1, a), string('B1', 1, b), string('?', 2)] })
    expect(r.cuerpo.sistema.strings.map((x) => [x.nombre, x.inversorId])).toEqual([['A1', a], ['B1', b], ['?', null]])
    const uno = await alta({ equipos: [{ catalogoId: INV, cantidad: 1 }], strings: [string('A1', 1)] })
    expect(uno.cuerpo.sistema.strings[0]).not.toHaveProperty('inversorId')
    // Por dentro sí queda, para saberlo el día que haya otro.
    expect((await e.ctx.bd.select().from(t.strings).where(eq(t.strings.sistemaId, uno.cuerpo.sistema.id)))[0]!.inversorId).toBe(inversores(uno.cuerpo.sistema)[0]!.id)
  })
  it('la entrada 1 de cada inversor es otra: no se avisa de tres strings en paralelo', async () => {
    const con = async (quien: (ids: string[], i: number) => string | undefined) => {
      const ids = [randomUUID(), randomUUID(), randomUUID()]
      return (await alta({ equipos: ids.map((id) => ({ id, catalogoId: INV, cantidad: 1 })), strings: ids.map((_, i) => ({ nombre: `S${i}`, mppt: 1, panelCatalogoId: panel, enSerie: 15, inversorId: quien(ids, i) })) })).cuerpo.avisos.map((x) => x.codigo)
    }
    expect(await con((ids, i) => ids[i])).not.toContain('mppt_strings')
    expect(await con(() => undefined)).not.toContain('mppt_strings')
    expect(await con((ids) => ids[0])).toContain('mppt_strings')
  })
  it('caben 400 strings y 100 líneas, y ni uno más', async () => {
    const strings = Array.from({ length: 401 }, (_, i) => ({ nombre: `S${i}`, mppt: 1, panelCatalogoId: panel, enSerie: 15 })), equipos = Array.from({ length: 101 }, () => ({ catalogoId: panel, cantidad: 1 }))
    expect((await alta({ strings: strings.slice(1), equipos: equipos.slice(1) })).estado).toBe(200)
    expect((await alta({ strings })).estado).toBe(400)
    expect((await alta({ equipos })).estado).toBe(400)
  })
})

describe('desde la instalación', () => {
  it('un string y la pinza dicen de qué inversor son, y al quitarlo dejan de decirlo', async () => {
    const s = await nave(2), [a, b] = inversores(s).map((x) => x.id) as [string, string], p = s.equipos.find((x) => x.tipo === 'panel')!.id, string = randomUUID()
    const r = await manda(s.id, [{ que: 'string', string, datos: { mppt: 1, nombre: 'Uno', panelId: p, enSerie: 15, inversorId: b } }, { que: 'como', datos: { pinza: 'entrada', pinzaDe: b } }])
    expect(r.rechazados).toEqual([])
    expect(r.instalacion).toMatchObject({ como: { pinza: 'entrada', pinzaDe: b }, deducida: false, sueltos: [] })
    expect((await ver(s.id)).strings).toMatchObject([{ id: string, inversorId: b }])
    expect(r.instalacion!.strings).toMatchObject([{ id: string, inversorId: b }])
    // Guardarla entera sin ese dato, que sale de otro, no apunta un cambio que nadie hizo.
    const i = r.instalacion!, apuntadas = (x: Api.InstalacionSistema) => x.piezas.filter((q) => q.anotado).map((q) => q.id)
    expect(i.piezas.some((q) => q.inversor)).toBe(true)
    const igual = await e.ok<Api.InstalacionSistema>('PUT', `/sistemas/${s.id}/instalacion`, { token: admin, cuerpo: { id: randomUUID(), version: i.version, servicio: i.servicio, cables: i.cables, piezas: i.piezas.map(({ inversor: _, ...q }) => q) } })
    expect(apuntadas(igual)).toEqual(apuntadas(i))
    expect((await manda(s.id, [{ que: 'como', datos: { pinzaDe: a } }])).instalacion!.como.pinzaDe).toBe(a)
    expect((await manda(s.id, [{ que: 'como', datos: { pinzaDe: null } }])).instalacion!.como.pinzaDe).toBeNull()
    await manda(s.id, [{ que: 'como', datos: { pinzaDe: b } }])
    const fin = await manda(s.id, [{ que: 'quitar_equipo', equipo: b }])
    expect(fin.instalacion!.como).not.toHaveProperty('pinzaDe')
    expect((await e.ctx.bd.select().from(t.strings).where(eq(t.strings.id, string)))[0]!.inversorId).toBeNull()
  })
  it('los inversores se añaden de uno en uno, y el de otro sistema no vale', async () => {
    const s = await nave(1), otro = inversores(await nave(1))[0]!.id
    expect((await manda(s.id, [{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' }, cantidad: 3 } }])).rechazados).toMatchObject([{ codigo: 'uno_por_uno' }])
    expect((await manda(s.id, [{ que: 'equipo', equipo: inversores(s)[0]!.id, datos: { cantidad: 3 } }])).rechazados).toMatchObject([{ codigo: 'uno_por_uno' }])
    const r = await manda(s.id, [{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor' } } }, { que: 'como', datos: { pinzaDe: otro } }])
    expect(r.instalacion!.como.pinzaDe).toBeNull()
    expect(r.instalacion!.sueltos).toMatchObject([{ que: 'como', porque: 'Ese inversor no está en el sistema.' }])
    expect((await e.ctx.bd.select().from(t.equipos).where(eq(t.equipos.id, otro)))[0]!.conPinza).toBe(false)
  })
})

describe('en una visita', () => {
  const cambiar = async (sistema: string, cambio: object) => {
    const v = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: new Date(e.reloj.t + 3_600_000).toISOString() } })).id
    await e.ok('POST', `/visitas/${v}/cambios`, { token: admin, cuerpo: { cantidad: 1, ...cambio } })
    await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v))
    expect((await e.pedir('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho', salud: null, motivo: 'Prueba' } })).estado).toBe(200)
  }
  it('el que sustituye a otro se queda con sus strings, su Link y su pinza', async () => {
    const s = await nave(2), [a, b] = inversores(s).map((x) => x.id) as [string, string], p = s.equipos.find((x) => x.tipo === 'panel')!.id
    await manda(s.id, [{ que: 'string', string: randomUUID(), datos: { mppt: 1, nombre: 'De A', panelId: p, enSerie: 15, inversorId: a } }, { que: 'string', string: randomUUID(), datos: { mppt: 1, nombre: 'De B', panelId: p, enSerie: 15, inversorId: b } }, { que: 'como', datos: { pinzaDe: a } }])
    const l = await linkDePrueba(e, 'EL-VAR1-0001')
    await e.ok('POST', `/sistemas/${s.id}/vinculo`, { token: admin, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual', inversorId: a } })
    await cambiar(s.id, { accion: 'reemplazado', equipoId: a, catalogoId: INV, serie: 'NUEVO' })
    const fin = await ver(s.id), nuevo = fin.equipos.find((x) => x.serie === 'NUEVO')!.id
    expect(Object.fromEntries(fin.strings.map((x) => [x.nombre, x.inversorId]))).toEqual({ 'De A': nuevo, 'De B': b })
    expect((await manda(s.id, [{ que: 'como', datos: { bypass: false } }])).instalacion!.como.pinzaDe).toBe(nuevo)
    expect(await suLink(l.linkId)).toBe(nuevo)
    // Retirado sin otro: sus strings se quedan sin dueño, no pasan al que queda. El Link, que ya es el único, solo puede leer a ese.
    await cambiar(s.id, { accion: 'retirado', equipoId: nuevo, catalogoId: null })
    expect((await e.ctx.bd.select().from(t.strings).where(eq(t.strings.sistemaId, s.id)).orderBy(asc(t.strings.nombre))).map((x) => x.inversorId)).toEqual([null, b])
    expect(await suLink(l.linkId)).toBe(b)
    await l.cerrar()
  })
  it('dos iguales agregados de una vez son dos', async () => {
    const s = await nave(1)
    await cambiar(s.id, { accion: 'agregado', equipoId: null, catalogoId: INV, cantidad: 2, serie: 'MAS-1' })
    expect(inversores(await ver(s.id)).map((x) => [x.cantidad, x.serie])).toEqual([[1, 'NAVE-1'], [1, 'MAS-1'], [1, null]])
  })
})

describe('el Link', () => {
  const vincular = (sistema: string, l: { linkId: string; codigo: string }, mas: object = {}) => e.pedir<Api.Monitoreo & { codigo?: string }>('POST', `/sistemas/${sistema}/vinculo`, { token: admin, cuerpo: { linkId: l.linkId, codigo: l.codigo, metodo: 'manual', ...mas } })
  it('lee el que se diga o, si no, el que tenga su serie; sin saberlo, no lo inventa', async () => {
    const s = await nave(3), [a, b] = inversores(s).map((x) => x.id) as [string, string], l = await linkDePrueba(e, 'EL-VAR2-0001')
    expect((await vincular(s.id, l)).cuerpo.inversorId).toBeNull()
    // Que se corrija algo de la ficha no lo aclara.
    await manda(s.id, [{ que: 'equipo', equipo: b, datos: { serie: 'NAVE-2' } }])
    expect(await suLink(l.linkId)).toBeNull()
    // La serie que contesta es la del primero.
    await l.publicar('equipo', { origen: 'emulado', perfil: null, perfilVersion: null, marca: null, modelo: null, serie: 'NAVE-1', firmware: null, puerto: null, candidatos: [] })
    expect(await suLink(l.linkId)).toBe(a)
    expect((await vincular(s.id, l, { inversorId: b })).cuerpo.inversorId).toBe(b)
    expect((await e.ok<{ enlace: unknown }>('GET', `/sistemas/${s.id}/monitoreo`, { token: admin }))).toBeTruthy()
    expect(await vincular(s.id, l, { inversorId: randomUUID() })).toMatchObject({ estado: 400, cuerpo: { codigo: 'inversor_desconocido' } })
    // Uno por inversor.
    const otro = await linkDePrueba(e, 'EL-VAR2-0002')
    expect(await vincular(s.id, otro, { inversorId: b })).toMatchObject({ estado: 409, cuerpo: { codigo: 'inversor_con_link' } })
    expect((await vincular(s.id, otro, { inversorId: a })).cuerpo.links!.map((x) => [x.linkId, x.inversorId])).toEqual([[l.linkId, b], [otro.linkId, a]])
    expect(await e.pedir('DELETE', `/sistemas/${s.id}/vinculo`, { token: admin })).toMatchObject({ estado: 400, cuerpo: { codigo: 'cual_link' } })
    await e.ok('DELETE', `/sistemas/${s.id}/vinculo?link=${l.linkId}`, { token: admin })
    expect(await suLink(otro.linkId)).toBe(a)
    expect(await suLink(l.linkId)).toBeNull()
    await l.cerrar(); await otro.cerrar()
  })
  it('lo que lee y lo que escanea es del suyo, no del primero', async () => {
    const s = await nave(2), [a, b] = inversores(s).map((x) => x.id) as [string, string], p = s.equipos.find((x) => x.tipo === 'panel')!.id
    const string = (nombre: string, inversorId: string) => ({ que: 'string', string: randomUUID(), datos: { mppt: 1, nombre, panelId: p, enSerie: 15, inversorId } })
    await manda(s.id, [string('De A', a), string('De B', b)])
    const l = await linkDePrueba(e, 'EL-VAR5-0001')
    expect((await vincular(s.id, l)).cuerpo.inversorId).toBeNull()
    await l.publicar('estado', { enLinea: true })
    await l.cliente.subscribeAsync(`electsun/v1/${l.linkId}/orden`, { qos: 1 })
    l.cliente.on('message', (_t, carga) => { const o = JSON.parse(carga.toString()) as { id: string; orden: string }; if (o.orden === 'escaneo_profundo') void l.publicar('respuesta', { id: o.id, ok: true, valores: { 'identidad.serie': 'LA-DE-B', 'pv.1.tension': 600 }, fallidas: [] }) })
    const escanear = async () => { e.reloj.t += 60_000; return e.ok<Api.Escaneo>('POST', `/sistemas/${s.id}/escaneos`, { token: admin }) }
    const de = (x: Api.Escaneo, campo: string) => x.deducido.find((d) => d.campo === campo)
    const lecturas = async () => {
      await l.telemetria({ 'pv.potencia': 9000, 'pv.1.tension': 600 })
      const f = await e.ok<Api.FichaSistema>('GET', `/sistemas/${s.id}/ficha`, { token: admin })
      const v = async (id: string) => (await e.ok<Api.EquipoDetalle>('GET', `/equipos/${id}`, { token: admin })).lecturas
      const pv = (L: Api.LecturaEquipo[]) => L.find((x) => x.clave === 'pv.potencia')!.valor.valor
      expect(f.equipos.filter((x) => x.id === a || x.id === b).map((x) => pv(x.lecturas))).toEqual([pv(await v(a)), pv(await v(b))])
      return { a: pv(await v(a)), b: pv(await v(b)), entradas: (await v(p)).filter((x) => x.clave === 'pv.1.tension' && x.valor.valor !== null).map((x) => x.grupo) }
    }
    // Sin saber a cuál lee, no se le pone a ninguno.
    const sin = await escanear()
    expect(sin.inversorId).toBeNull()
    expect(de(sin, 'Serie del inversor')).toMatchObject({ aplicable: false, ficha: null, coincide: null })
    expect(de(sin, 'Strings con tensión')).toMatchObject({ valor: '1', coincide: null })
    expect(await lecturas()).toEqual({ a: null, b: null, entradas: [] })

    await vincular(s.id, l, { inversorId: b })
    const con = await escanear()
    expect(con).toMatchObject({ inversorId: b, comparado: null })
    expect(de(con, 'Strings con tensión')).toMatchObject({ valor: '1', ficha: '1', coincide: true })
    expect((await escanear()).comparado).toMatchObject({ id: con.id })
    expect(await lecturas()).toEqual({ a: null, b: 9000, entradas: ['De B'] })
    await e.ok('POST', `/escaneos/${con.id}/aplicar`, { token: admin, cuerpo: { campos: ['Serie del inversor'] } })
    expect(inversores(await ver(s.id)).map((x) => x.serie)).toEqual(['NAVE-1', 'LA-DE-B'])
    // El que contestó ya no está: lo suyo no se le pone al que queda.
    const otro = await escanear()
    await e.ctx.bd.update(t.escaneos).set({ resultado: { ...otro, deducido: otro.deducido.map((d) => ({ ...d, aplicable: true })) } }).where(eq(t.escaneos.id, otro.id))
    await e.ctx.bd.update(t.equipos).set({ retirado: e.ctx.ahora() }).where(eq(t.equipos.id, b))
    expect(await e.pedir('POST', `/escaneos/${otro.id}/aplicar`, { token: admin, cuerpo: { campos: ['Serie del inversor'] } })).toMatchObject({ estado: 409, cuerpo: { codigo: 'equipo_cambiado' } })
    expect(inversores(await ver(s.id)).map((x) => x.serie)).toEqual(['NAVE-1'])
    await l.cerrar()
  })
  it('el que leía el único sigue siendo suyo cuando llega otro', async () => {
    const s = await nave(1), [a] = inversores(s).map((x) => x.id), l = await linkDePrueba(e, 'EL-VAR3-0001')
    expect((await vincular(s.id, l)).cuerpo).not.toHaveProperty('inversorId')
    await manda(s.id, [{ que: 'equipo', equipo: randomUUID(), datos: { es: { tipo: 'inversor', modelo: 'Otro' } } }])
    expect(await suLink(l.linkId)).toBe(a)
    await l.cerrar()
  })
  it('vinculado antes de anotar el inversor: se apunta al anotarlo', async () => {
    const s = (await alta({})).cuerpo.sistema, l = await linkDePrueba(e, 'EL-VAR4-0001'), inversor = randomUUID()
    await vincular(s.id, l)
    expect(await suLink(l.linkId)).toBeNull()
    await manda(s.id, [{ que: 'equipo', equipo: inversor, datos: { es: { tipo: 'inversor' } } }])
    expect(await suLink(l.linkId)).toBe(inversor)
    await l.cerrar()
  })
})

it('con un solo inversor no sale nada nuevo', async () => {
  for (const s of await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: admin })) {
    const x = await ver(s.id)
    if (inversores(x).length !== 1) continue
    for (const r of ['', '/ficha', '/instalacion', '/monitoreo', '/ahora', '/visitas']) expect(JSON.stringify((await e.pedir('GET', `/sistemas/${s.id}${r}`, { token: admin })).cuerpo), `${s.nombre} ${r}`).not.toMatch(/inversorId|pinzaDe|conPinza/)
  }
})
