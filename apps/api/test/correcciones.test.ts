/** Auditoría de funciones: garantías (I9), lo que se corrige (I12), cotizaciones (I14), escaneos (I15), el acceso del cliente y los menores. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api, MsgEvento } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { deEvento, evaluarReglas } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
/** La casa híbrida como sale de la siembra, antes de que ninguna prueba la toque. */
let recien: { sistema: Api.Sistema; ficha: Api.FichaSistema }
const hibrida = idDemo('casa-hibrida'), inyeccion = idDemo('casa-inyeccion')

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
  recien = { sistema: await e.ok('GET', `/sistemas/${hibrida}`, { token: admin }), ficha: await e.ok('GET', `/sistemas/${hibrida}/ficha`, { token: admin }) }
})
afterAll(() => e.cerrar())

const manana = () => new Date(e.reloj.t + 86_400_000).toISOString()
const cuerpoSistema = (extra: object = {}) => ({
  cliente: { nombre: 'Cliente Ficticio', correo: null, telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92, instalado: '2026-01-10',
  equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }, { catalogoId: 'eq-mod-cs-590', cantidad: 8 }, { catalogoId: 'eq-bat-hinaess-16k', cantidad: 1 }],
  strings: [1, 2].map((n) => ({ mppt: n, nombre: `String ${n}`, panelCatalogoId: 'eq-mod-cs-590', enSerie: 4 })),
  ...extra,
})
type Creado = { sistema: Api.Sistema; avisos: Api.AvisoCompatibilidad[] }
const crear = (extra: object = {}, token = admin) => e.ok<Creado>('POST', '/sistemas', { token, cuerpo: cuerpoSistema(extra) })
const ver = (s: string, token = admin) => e.ok<Api.Sistema>('GET', `/sistemas/${s}`, { token })
const alertasDe = (s: string, activas = true, token = admin) => e.ok<Api.Alerta[]>('GET', `/sistemas/${s}/alertas?activas=${activas}`, { token })
const evento = (s: string, x: Partial<MsgEvento> & { codigo: string }) =>
  deEvento(e.ctx, s, { v: 1, ts: new Date(e.reloj.t).toISOString(), tipo: 'falla', texto: x.codigo, gravedad: 'aviso', clase: 'equipo', asunto: 'otro', activo: true, ...x })
const enviada = (v: string) => e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v))
const cerrar = (v: string) => e.ok<Api.Visita>('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: null } })
const visita = (s: string, extra: object = {}) =>
  e.ok<Api.VisitaResumen>('POST', `/sistemas/${s}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: manana(), motivo: 'Prueba', ...extra } })
const anotar = (v: string, tipo: string, extra: object = {}) =>
  e.ok<Api.Hallazgo>('POST', `/visitas/${v}/hallazgos`, { token: admin, cuerpo: { tipo, severidad: 'media', titulo: 'Algo', descripcion: 'Visto en la prueba', ...extra } })
const cobertura = (h: string) => e.ok<Api.Cobertura>('GET', `/hallazgos/${h}/cobertura`, { token: admin })

describe('I9: la garantía es del equipo, sea cual sea el tipo de hallazgo', () => {
  it('lo del paso del inversor lleva el inversor; una avería sin equipo dice que falta', async () => {
    const v = await visita(inyeccion)
    const r = await e.ok<Api.Visita>('PUT', `/visitas/${v.id}/respuestas`, { token: admin, cuerpo: { respuestas: { sin_fallas: false } } })
    const inversor = (await ver(inyeccion)).equipos.find((x) => x.tipo === 'inversor')!
    const sugerido = r.hallazgos.find((h) => h.tipo === 'averia')!
    expect(sugerido.equipoId).toBe(inversor.id)
    expect(await cobertura(sugerido.id)).toMatchObject({ cubierto: 'garantia' })

    const suelto = await anotar(v.id, 'averia', { titulo: 'El inversor no arranca' })
    expect(await cobertura(suelto.id)).toMatchObject({ cubierto: null, faltaEquipo: true })
    await e.ok('PUT', `/hallazgos/${suelto.id}`, { token: tecnico, cuerpo: { equipoId: inversor.id } })
    expect(await cobertura(suelto.id)).toMatchObject({ cubierto: 'garantia' })
    // Un equipo de otra casa no vale.
    const ajeno = (await ver(hibrida)).equipos[0]!.id
    expect((await e.pedir('PUT', `/hallazgos/${suelto.id}`, { token: admin, cuerpo: { equipoId: ajeno } })).cuerpo.codigo).toBe('equipo_ajeno')
    expect((await e.pedir('POST', `/visitas/${v.id}/hallazgos`, { token: admin, cuerpo: { tipo: 'averia', severidad: 'baja', titulo: 'x', descripcion: 'x', equipoId: ajeno } })).cuerpo.codigo).toBe('equipo_ajeno')
  })

  it('cuenta también la de los paneles, y con dos baterías distintas pregunta cuál', async () => {
    const { sistema } = await crear({
      equipos: [
        { catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 },
        { catalogoId: 'eq-mod-cs-590', cantidad: 8, garantias: [{ concepto: 'Paneles', vence: '2036-01-01' }] },
        { catalogoId: 'eq-bat-hinaess-16k', cantidad: 1 },
        { catalogoId: 'eq-bat-hinaess-hi-5', cantidad: 1, garantias: [{ concepto: 'La de la segunda', vence: '2030-01-01' }] },
      ],
    })
    const v = await visita(sistema.id)
    const panel = sistema.equipos.find((x) => x.tipo === 'panel')!, segunda = sistema.equipos.filter((x) => x.tipo === 'bateria')[1]!
    expect(await cobertura((await anotar(v.id, 'otro', { equipoId: panel.id })).id)).toMatchObject({ cubierto: 'garantia' })
    expect(await cobertura((await anotar(v.id, 'bateria')).id)).toMatchObject({ cubierto: null, faltaEquipo: true })
    const r = await cobertura((await anotar(v.id, 'bateria', { equipoId: segunda.id })).id)
    expect(r.explicacion).toContain('La de la segunda')
  })
})

describe('I12: lo que se crea se puede corregir', () => {
  it('datos y strings: los que siguen conservan su identificador', async () => {
    const { sistema } = await crear()
    const [uno, dos] = sistema.strings
    const panel = sistema.equipos.find((x) => x.tipo === 'panel')!.id
    const editar = (cuerpo: object) => e.pedir<Creado>('PUT', `/sistemas/${sistema.id}`, { token: admin, cuerpo })
    const r = await editar({
      nombre: 'Nombre corregido', sector: 'Gazcue', direccion: 'Calle Ficticia 9', escena: 'comercio',
      strings: [{ id: uno!.id, mppt: 1, nombre: 'Techo sur', panelId: panel, enSerie: 5, azimut: 180 }, { mppt: 2, nombre: 'Techo nuevo', panelId: panel, enSerie: 3 }],
    })
    expect(r.estado).toBe(200)
    expect(r.cuerpo.sistema).toMatchObject({ nombre: 'Nombre corregido', sector: 'Gazcue', escena: 'comercio' })
    expect(r.cuerpo.sistema.contacto!.direccion).toBe('Calle Ficticia 9')
    expect(r.cuerpo.sistema.strings.map((s) => s.nombre)).toEqual(['Techo sur', 'Techo nuevo'])
    expect(r.cuerpo.sistema.strings[0]!.id).toBe(uno!.id)
    expect(r.cuerpo.sistema.strings.map((s) => s.id)).not.toContain(dos!.id)
    const inversor = sistema.equipos.find((x) => x.tipo === 'inversor')!.id
    expect((await editar({ strings: [{ mppt: 1, nombre: 'x', panelId: inversor, enSerie: 1 }] })).cuerpo).toMatchObject({ codigo: 'equipo_ajeno' })
    const deOtra = (await ver(hibrida)).strings[0]!.id
    expect((await editar({ strings: [{ id: deOtra, mppt: 1, nombre: 'x', panelId: panel, enSerie: 1 }] })).cuerpo).toMatchObject({ codigo: 'string_ajeno' })
    expect((await ver(sistema.id)).strings).toHaveLength(2)
  })

  it('las garantías de un equipo, también del recién cambiado', async () => {
    const { sistema } = await crear()
    const vieja = sistema.equipos.find((x) => x.tipo === 'bateria')!
    const v = await visita(sistema.id)
    await e.ok('POST', `/visitas/${v.id}/cambios`, { token: admin, cuerpo: { accion: 'reemplazado', equipoId: vieja.id, catalogoId: 'eq-bat-hinaess-hi-5' } })
    await enviada(v.id)
    await cerrar(v.id)
    const nueva = (await ver(sistema.id)).equipos.find((x) => x.tipo === 'bateria')!
    const poner = (garantias: object[]) => e.ok<Api.Sistema>('PUT', `/equipos/${nueva.id}`, { token: admin, cuerpo: { garantias, serie: 'FICTICIA-1' } })
    const s = await poner([{ concepto: 'Del papel', vence: '2027-02-01' }])
    expect(s.equipos.find((x) => x.id === nueva.id)).toMatchObject({ serie: 'FICTICIA-1', garantias: [{ concepto: 'Del papel', estado: 'por_vencer' }] })
    const aviso = async () => (await alertasDe(sistema.id)).filter((a) => a.asunto === 'garantia')
    expect((await aviso()).map((a) => a.detalle)).toEqual([expect.stringContaining('Del papel')])
    // Corregida, el aviso se va; lo viejo ya no está instalado y no se toca.
    await poner([])
    expect(await aviso()).toEqual([])
    expect((await e.pedir('PUT', `/equipos/${vieja.id}`, { token: admin, cuerpo: { notas: 'x' } })).cuerpo.codigo).toBe('retirado')
  })

  it('contrato: se renueva y se quita, y su aviso termina', async () => {
    const poner = (contrato: object | null) => e.ok<Api.Sistema>('PUT', `/sistemas/${hibrida}/contrato`, { token: admin, cuerpo: { contrato } })
    const delContrato = async () => (await alertasDe(hibrida)).filter((a) => a.asunto === 'contrato')
    expect((await delContrato()).map((a) => a.titulo)).toEqual(['Contrato por vencer'])
    expect((await alertasDe(hibrida, true, cliente)).find((a) => a.asunto === 'contrato')!.titulo).toBe('Tu contrato está por vencer')
    expect((await poner({ nombre: 'Plan renovado', vence: '2028-03-31', cubreMantenimiento: true })).contrato!.nombre).toBe('Plan renovado')
    expect(await delContrato()).toEqual([])
    await poner({ nombre: 'Plan corto', vence: '2027-01-31', cubreMantenimiento: true })
    expect(await delContrato()).toHaveLength(1)
    expect((await poner(null)).contrato).toBeNull()
    expect(await delContrato()).toEqual([])
    await poner({ nombre: 'Plan Cuidado (demo)', vence: '2027-02-28', cubreMantenimiento: true })
  })

  it('un hallazgo se descarta con motivo; no el resuelto ni el que tiene cotización en curso', async () => {
    const v = await visita(hibrida)
    const h = await anotar(v.id, 'otro')
    const descartar = (id: string, cuerpo: object = { descartar: { motivo: 'No era nada' } }) => e.pedir<Api.Hallazgo>('PUT', `/hallazgos/${id}`, { token: tecnico, cuerpo })
    expect((await descartar(h.id, { descartar: { motivo: '' } })).estado).toBe(400)
    expect((await descartar(h.id)).cuerpo).toMatchObject({ estado: 'descartado', motivoDescarte: 'No era nada' })
    await enviada(v.id)
    await cerrar(v.id)
    const suyo = (await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: cliente })).hallazgos[0]!
    expect(suyo).toMatchObject({ estado: 'descartado', motivoDescarte: null })
    expect((await descartar(idDemo('c:aves'))).cuerpo).toMatchObject({ codigo: 'resuelto' })
    expect((await descartar(idDemo('a:mejora'))).cuerpo).toMatchObject({ codigo: 'cotizado' })
  })

  it('una factura se marca pagada, con su fecha y su forma', async () => {
    await e.ok('POST', `/cotizaciones/${idDemo('cot:a')}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    const facturas = () => e.ok<Api.Factura[]>('GET', `/sistemas/${hibrida}/facturas`, { token: cliente })
    const pendiente = (await facturas()).find((f) => f.estado === 'pendiente')!
    const pagar = (id: string, fecha = '2026-12-26') => e.pedir<Api.Factura>('POST', `/facturas/${id}/pago`, { token: admin, cuerpo: { fecha, forma: 'transferencia' } })
    expect((await pagar(pendiente.id, '2027-01-30')).cuerpo).toMatchObject({ codigo: 'fecha_futura' })
    expect((await pagar(pendiente.id)).cuerpo).toMatchObject({ estado: 'pagada', pagada: '2026-12-26', formaPago: 'transferencia' })
    expect((await pagar(pendiente.id)).estado).toBe(409)
    expect((await pagar((await facturas()).find((f) => f.estado === 'cubierta')!.id)).estado).toBe(409)
    expect((await facturas()).find((f) => f.id === pendiente.id)!.estado).toBe('pagada')
  })
})

describe('I14 e I15', () => {
  it('dos cotizaciones aceptadas se hacen en una sola visita, y las dos dicen cuándo', async () => {
    const dos = [randomUUID(), randomUUID()]
    await e.ctx.bd.insert(t.hallazgos).values(dos.map((id) => ({ id, visitaId: idDemo('a:preventiva'), tipo: 'mejora' as const, severidad: 'baja' as const, titulo: 'Mejora', descripcion: 'x' })))
    const cotizaciones = []
    for (const h of dos) cotizaciones.push(await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h}/cotizacion`, { token: admin, cuerpo: { lineas: [{ concepto: 'x', cantidad: 1, precio: 100 }] } }))
    const aceptadas = await Promise.all(cotizaciones.map((c) => e.ok<Api.Cotizacion>('POST', `/cotizaciones/${c.id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })))
    expect(aceptadas.map((c) => c.visita)).toEqual([null, null])
    const [opcion] = await e.ok<Api.Opcion[]>('POST', '/agenda/propuestas', { token: admin, cuerpo: { casa: hibrida } })
    await e.ok('POST', '/agenda/decisiones', { token: admin, cuerpo: opcion!.decision })
    const lista = await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${hibrida}/cotizaciones`, { token: cliente })
    const cuando = aceptadas.map((x) => lista.find((c) => c.id === x.id)!.visita)
    expect(cuando[0]).toMatchObject({ id: opcion!.visita, porConfirmar: false })
    expect(cuando[1]).toEqual(cuando[0])
    const agenda = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${hibrida}/visitas`, { token: cliente })
    expect(agenda.filter((v) => v.id === opcion!.visita)).toHaveLength(1)
  })

  it('los escaneos de un sistema se listan, el último primero', async () => {
    for (const [n, pedido] of [[1, '2026-12-20T10:00:00.000Z'], [2, '2026-12-25T10:00:00.000Z'], [3, '2026-12-22T10:00:00.000Z']] as const) {
      const id = idDemo(`escaneo:${n}`)
      await e.ctx.bd.insert(t.escaneos).values({ id, sistemaId: inyeccion, resultado: { id, sistemaId: inyeccion, estado: 'listo', pedido, duracionMs: n, error: null, secciones: [], deducido: [] } })
    }
    expect((await e.ok<Api.Escaneo[]>('GET', `/sistemas/${inyeccion}/escaneos`, { token: tecnico })).map((x) => x.duracionMs)).toEqual([2, 3, 1])
  })
})

describe('el acceso del cliente (m12) y su correo', () => {
  const usar = async (enlace: string, clave = 'mi-clave-nueva-1') =>
    e.ok<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave } })
  const enlace = (s: string, token = tecnico) => e.pedir<Api.Acceso & { codigo?: string }>('POST', `/sistemas/${s}/acceso`, { token })
  const editar = (s: string, cuerpo: object, token = tecnico) => e.pedir<Creado & { codigo?: string }>('PUT', `/sistemas/${s}`, { token, cuerpo })
  const entra = async (correo: string, clave = 'mi-clave-nueva-1') => (await e.pedir('POST', '/sesion', { cuerpo: { correo, clave } })).estado

  it('el técnico solo da enlace mientras la cuenta no tenga clave, y queda quién lo creó', async () => {
    const { sistema } = await crear({ cliente: { nombre: 'Nuevo Ficticio', correo: null, telefono: null } }, tecnico)
    expect((await enlace(sistema.id)).cuerpo.codigo).toBe('sin_cuenta')
    // Sin correo, el técnico puede ponerlo: nace la cuenta.
    expect((await editar(sistema.id, { cliente: { correo: 'uno@ejemplo.test' } })).estado).toBe(200)
    expect((await ver(sistema.id, tecnico)).cuenta).toEqual({ correo: 'uno@ejemplo.test', clavePuesta: false, enlace: null })
    const a = await enlace(sistema.id)
    expect(a.estado).toBe(200)
    await usar(a.cuerpo.enlace)
    const r = await enlace(sistema.id)
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'clave_ya_puesta'])
    expect((await ver(sistema.id, tecnico)).cuenta).toMatchObject({ clavePuesta: true, enlace: null })
    expect((await ver(sistema.id)).cuenta!.enlace).toMatchObject({ creadoPor: 'Rafael Demo', creado: new Date(e.reloj.t).toISOString(), usado: new Date(e.reloj.t).toISOString() })
    expect((await enlace(sistema.id, admin)).estado).toBe(200)

    // Cambiarlo después es cosa de la oficina, y la entrada pasa al correo nuevo.
    expect((await editar(sistema.id, { cliente: { correo: 'dos@ejemplo.test' } })).cuerpo.codigo).toBe('solo_oficina')
    expect((await editar(sistema.id, { cliente: { correo: 'dos@ejemplo.test', nombre: 'Nombre Nuevo' } }, admin)).estado).toBe(200)
    expect([await entra('uno@ejemplo.test'), await entra('dos@ejemplo.test')]).toEqual([401, 200])
    expect((await ver(sistema.id)).contacto!.nombre).toBe('Nombre Nuevo')
  })

  it('un correo que ya es de otro no se toma sin más', async () => {
    const { sistema } = await crear({}, tecnico)
    const ajeno = 'cliente@demo.electsun.test'
    expect((await editar(sistema.id, { cliente: { correo: ajeno } })).cuerpo.codigo).toBe('correo_con_cuenta')
    expect((await editar(sistema.id, { cliente: { correo: 'tecnico@demo.electsun.test' } }, admin)).cuerpo.codigo).toBe('correo_de_equipo')
    const r = await editar(sistema.id, { cliente: { correo: ajeno } }, admin)
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'correo_de_otro_cliente'])
    const unido = await editar(sistema.id, { cliente: { correo: ajeno }, unir: true }, admin)
    expect(unido.cuerpo.sistema.contacto!.nombre).toBe('Ana Demo Pérez')
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: cliente })).map((s) => s.id)).toContain(sistema.id)
  })

  it('M17: al dar de alta, se dice que el correo ya tenía dueño; con uno de Electsun no se crea', async () => {
    const { avisos } = await crear({ cliente: { nombre: 'Otro Nombre', correo: 'cliente3@demo.electsun.test', telefono: null } })
    expect(avisos.map((a) => a.codigo)).toContain('cliente_existente')
    const r = await e.pedir('POST', '/sistemas', { token: admin, cuerpo: cuerpoSistema({ cliente: { nombre: 'x y', correo: 'tecnico@demo.electsun.test', telefono: null } }) })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'correo_de_equipo'])
  })
})

describe('menores', () => {
  it('M1 y M2: un calentamiento es un solo aviso, con un consejo que no se contradice', async () => {
    const { sistema } = await crear()
    const calientes = async (activas = true) => (await alertasDe(sistema.id, activas)).filter((a) => a.asunto === 'inversor_caliente')
    await evaluarReglas(e.ctx, sistema.id, { 'inversor.temperatura': 80 }, e.ctx.ahora())
    await evento(sistema.id, { codigo: 'W013', asunto: 'inversor_caliente', tipo: 'alarma' })
    await evento(sistema.id, { codigo: 'E025', asunto: 'inversor_caliente', gravedad: 'critica' })
    let uno = await calientes()
    expect((await alertasDe(sistema.id)).length).toBe(1)
    expect(uno[0]).toMatchObject({ gravedad: 'critica', accion: 'contactar' })
    expect(uno[0]!.tecnico).toContain('W013')
    expect(uno[0]!.tecnico).toContain('E025')
    // Se va cuando nadie lo sostiene: ni el inversor ni la temperatura.
    await evento(sistema.id, { codigo: 'W013', asunto: 'inversor_caliente', tipo: 'alarma', activo: false })
    await evaluarReglas(e.ctx, sistema.id, { 'inversor.temperatura': 50 }, e.ctx.ahora())
    expect(await calientes()).toHaveLength(1)
    await evento(sistema.id, { codigo: 'E025', asunto: 'inversor_caliente', activo: false })
    expect(await calientes()).toHaveLength(0)

    e.reloj.t += 60_000
    await evaluarReglas(e.ctx, sistema.id, { 'inversor.temperatura': 80 }, e.ctx.ahora())
    uno = await calientes()
    expect(uno[0]).toMatchObject({ gravedad: 'aviso', accion: 'esperar' })
  })

  it('M2: cada perfil marca cuáles de sus avisos son de temperatura, sin adivinarlo por el texto al llegar', () => {
    // La prueba sí mira el texto: así no se cuela un código de calor sin marcar.
    const sinMarca = cargarPerfiles().flatMap((p) => p.registros.flatMap((r) => Object.entries(r.bits ?? {})
      .filter(([, a]) => /caliente|sobretemperatura|temperatura del (disipador|radiador)/i.test(a.texto) && !a.asunto.endsWith('_caliente'))
      .map(([n]) => `${p.id} ${r.clave} ${n}`)))
    expect(sinMarca).toEqual([])
  })

  it('M3: la alarma de un string dice cuál se quedó sin corriente', async () => {
    const { sistema } = await crear()
    const medir = (dos: number) => e.ctx.bd.insert(t.ultimos).values({
      sistemaId: sistema.id, ts: e.ctx.ahora(), origen: 'emulado', ritmo: 10, fallidas: [],
      valores: { 'pv.1.corriente': [9, e.reloj.t], 'pv.2.corriente': [dos, e.reloj.t] },
    }).onConflictDoUpdate({ target: t.ultimos.sistemaId, set: { valores: { 'pv.1.corriente': [9, e.reloj.t], 'pv.2.corriente': [dos, e.reloj.t] } } })
    await medir(8)
    await evento(sistema.id, { codigo: 'PV1', texto: 'Pérdida de string' })
    const texto = async () => (await alertasDe(sistema.id)).find((a) => a.codigo === 'falla.PV1')!.tecnico
    expect(await texto()).toBe('PV1: Pérdida de string')
    // La lectura llega un momento después: la repetición del aviso lo completa.
    await medir(0)
    await evento(sistema.id, { codigo: 'PV1', texto: 'Pérdida de string' })
    expect(await texto()).toBe('PV1: Pérdida de string · Sin corriente: String 2')
  })

  it('M6: una consulta de contrato no habla del inversor ni tutea a Electsun', async () => {
    const finca = idDemo('casa-deye')
    await e.ok('PUT', `/sistemas/${finca}/contrato`, { token: admin, cuerpo: { contrato: { nombre: 'Plan Cuidado (demo)', vence: '2027-03-01', cubreMantenimiento: true } } })
    const alertaId = (await alertasDe(finca)).find((a) => a.asunto === 'contrato')!.id
    const r = await e.ok<{ solicitud: Api.Solicitud; whatsapp: string }>('POST', `/sistemas/${finca}/solicitudes`, { token: admin, cuerpo: { tipo: 'problema', alertaId } })
    expect(r.solicitud.equipoId).toBeNull()
    const mensaje = decodeURIComponent(r.whatsapp)
    expect(mensaje).toContain('Consulta de contrato')
    expect(mensaje).toContain('Contrato por vencer')
    expect(mensaje).not.toContain('Tu contrato')
    expect(mensaje).not.toContain('Equipo')
  })

  it('M16: si la falla sigue tras cerrar la visita, es el mismo aviso y no otro', async () => {
    const { sistema } = await crear()
    const desde = new Date(e.reloj.t).toISOString()
    await evento(sistema.id, { codigo: 'F9', ts: desde })
    const [aviso] = await alertasDe(sistema.id)
    const v = await visita(sistema.id, { alertaId: aviso!.id })
    await enviada(v.id)
    await cerrar(v.id)
    expect(await alertasDe(sistema.id)).toEqual([])
    e.reloj.t += 60_000
    await evento(sistema.id, { codigo: 'F9', ts: desde, repetido: true })
    const historial = [...(await alertasDe(sistema.id)), ...(await alertasDe(sistema.id, false))]
    expect(historial.map((a) => [a.id, a.hasta])).toEqual([[aviso!.id, null]])
  })

  it('M20: el contrato de la demo cubre su mantenimiento, y el catálogo no mezcla W y kW', async () => {
    const { sistema: s, ficha: { mantenimientoVence } } = recien
    expect(mantenimientoVence).toMatch(/^\d{4}-/)
    expect(s.contrato!.vence >= mantenimientoVence!).toBe(true)
    const inversores = await e.ok<{ powerW?: number; powerKW?: number }[]>('GET', '/catalogo?tipo=inverter', { token: admin })
    expect(inversores.filter((x) => x.powerKW !== undefined && x.powerW !== undefined)).toEqual([])
    expect((await e.ok<{ powerW?: number }[]>('GET', '/catalogo?tipo=panel', { token: admin })).some((x) => x.powerW)).toBe(true)
  })

  it('el resumen de salud va sin punto final', async () => {
    const { indice, equipos, produccion, mantenimiento } = await import('../src/dominio/indice.ts')
    const bien = indice([produccion(Array.from({ length: 25 }, () => ({ real: 10, esperado: 10 }))), equipos(true, null), mantenimiento('2027-01-01', '2026-12-26')], false)
    expect(bien.resumen).toBe('Todo en orden')
  })
})
