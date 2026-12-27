/** Auditoría interna 1: I11, I12, I13 e I19, y lo que necesita el técnico: cambios de equipo, fotos, contacto y avería. */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const hibrida = idDemo('casa-hibrida'), inyeccion = idDemo('casa-inyeccion'), finca = idDemo('casa-deye')
const entrarTodos = async () => {
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
}
beforeAll(async () => {
  e = await crearEntorno()
  await entrarTodos()
})
afterAll(() => e.cerrar())

/** Hay pruebas que adelantan el reloj: la fecha se cuenta desde él. */
const manana = () => new Date(e.reloj.t + 86_400_000).toISOString()
const detalle = (s: string, token = admin) => e.ok<Api.Sistema>('GET', `/sistemas/${s}`, { token })
const visitar = (s: string, extra: object = {}) =>
  e.ok<Api.VisitaResumen>('POST', `/sistemas/${s}/visitas`, { token: tecnico, cuerpo: { tipo: 'correctiva', programada: manana(), ...extra } })
/** La visita completa ya la cubre `cadena.test.ts`: aquí solo interesa lo que pasa al cerrar. */
async function cerrar(visitaId: string) {
  await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, visitaId))
  return e.ok<Api.Visita>('POST', `/visitas/${visitaId}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: null } })
}

describe('I11: una cotización vencida se puede rehacer', () => {
  it('no deja el hallazgo atascado', async () => {
    const hallazgo = idDemo('a:mejora')
    e.reloj.t += 25 * 86_400_000
    await entrarTodos()
    const vieja = (await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${hibrida}/cotizaciones`, { token: admin })).find((c) => c.hallazgoId === hallazgo)!
    expect(vieja.estado).toBe('vencida')
    const nueva = await e.pedir('POST', `/hallazgos/${hallazgo}/cotizacion`, { token: admin, cuerpo: { lineas: [{ concepto: 'Protector', cantidad: 1, precio: 7000 }] } })
    expect(nueva.estado).toBe(200)
    expect(nueva.cuerpo).toMatchObject({ estado: 'enviada', subtotal: 7000 })
    expect(nueva.cuerpo.numero).not.toBe(vieja.numero)
  })
  it('aceptar una cotización pide la visita de reparación, y el día lo pone la oficina', async () => {
    const c = (await e.ok<Api.Cotizacion[]>('GET', `/sistemas/${hibrida}/cotizaciones`, { token: cliente })).find((x) => x.estado === 'enviada')!
    expect(await e.ok<Api.Cotizacion>('POST', `/cotizaciones/${c.id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })).toMatchObject({ estado: 'aceptada', visita: null })
    const visitas = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${hibrida}/visitas`, { token: admin })
    expect(visitas.filter((v) => v.hallazgoId === c.hallazgoId)).toEqual([])
    const { porAgendar } = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: admin })
    expect(porAgendar.find((f) => f.casa === hibrida)!.motivos).toContainEqual(expect.objectContaining({ id: `cotizacion:${c.id}`, tipo: 'cotizacion', texto: c.motivo }))
  })
})

describe('I12: cerrar la visita actualiza el equipo y la alerta', () => {
  let visita: Api.VisitaResumen, viejo: Api.EquipoInstalado, alertaId: string

  it('los cambios se guardan en la visita y no tocan nada hasta cerrar', async () => {
    const { deEvento } = await import('../src/alertas.ts')
    await deEvento(e.ctx, hibrida, { v: 1, ts: e.ctx.ahora().toISOString(), tipo: 'falla', codigo: 'E031', texto: 'Bus over voltage', gravedad: 'critica', clase: 'equipo', asunto: 'otro', activo: true })
    alertaId = (await e.ok<Api.Alerta[]>('GET', `/sistemas/${hibrida}/alertas?activas=true`, { token: admin })).find((a) => a.codigo === 'falla.E031')!.id
    visita = await visitar(hibrida, { alertaId })
    viejo = (await detalle(hibrida)).equipos.find((x) => x.tipo === 'inversor')!

    const guardar = (cuerpo: object) => e.pedir('PUT', `/visitas/${visita.id}/cambios`, { token: tecnico, cuerpo })
    expect((await guardar([{ accion: 'reemplazado', equipoId: viejo.id, catalogoId: 'no-existe' }])).estado).toBe(400)
    expect((await guardar([{ accion: 'retirado', equipoId: idDemo('nadie'), catalogoId: null }])).estado).toBe(400)
    expect((await guardar([{ accion: 'agregado', equipoId: null, catalogoId: null }])).estado).toBe(400)
    const r = await guardar([{ accion: 'reemplazado', equipoId: viejo.id, catalogoId: 'eq-inv-luxpower-sna-us-6k', serie: 'DEMO-NUEVO-1', nota: 'Quemado' }])
    expect(r.estado).toBe(200)
    expect(r.cuerpo.cambios[0].descripcion).toContain(viejo.modelo)
    expect((await detalle(hibrida)).equipos.find((x) => x.tipo === 'inversor')!.id).toBe(viejo.id)
  })

  it('al cerrar: equipo nuevo con su garantía, el viejo en el historial y la alerta cerrada', async () => {
    const cerrada = await cerrar(visita.id)
    expect(cerrada.cambios).toHaveLength(1)
    const inversores = (await detalle(hibrida)).equipos.filter((x) => x.tipo === 'inversor')
    expect(inversores).toHaveLength(1)
    expect(inversores[0]).toMatchObject({ catalogoId: 'eq-inv-luxpower-sna-us-6k', serie: 'DEMO-NUEVO-1' })
    expect(inversores[0]!.instalado).toBe(e.ctx.ahora().toISOString().slice(0, 10))
    expect(inversores[0]!.garantias[0]).toMatchObject({ estado: 'vigente' })
    const [retirado] = await e.ctx.bd.select().from(t.equipos).where(eq(t.equipos.id, viejo.id))
    expect(retirado!.retirado).not.toBeNull()
    const alertas = await e.ok<Api.Alerta[]>('GET', `/sistemas/${hibrida}/alertas?activas=true`, { token: admin })
    expect(alertas.some((a) => a.id === alertaId)).toBe(false)
  })

  it('cambiar parte de los paneles y agregar equipos', async () => {
    const paneles = (await detalle(finca)).equipos.find((x) => x.tipo === 'panel')!
    const v = await visitar(finca)
    await e.ok('PUT', `/visitas/${v.id}/cambios`, { token: tecnico, cuerpo: [
      { accion: 'reemplazado', equipoId: paneles.id, catalogoId: paneles.catalogoId, cantidad: 2 },
      { accion: 'agregado', equipoId: null, catalogoId: 'eq-bat-hinaess-16k' },
    ] })
    await cerrar(v.id)
    const despues = (await detalle(finca)).equipos
    expect(despues.filter((x) => x.tipo === 'panel').reduce((n, x) => n + x.cantidad, 0)).toBe(paneles.cantidad)
    expect(despues.filter((x) => x.tipo === 'bateria').map((x) => x.catalogoId)).toContain('eq-bat-hinaess-16k')
  })
})

describe('averiado', () => {
  it('lo marca el técnico, manda sobre la salud y el titular, y se quita', async () => {
    const marcar = (averiado: boolean, motivo = '') => e.ok<Api.SistemaResumen>('PUT', `/sistemas/${finca}/averia`, { token: tecnico, cuerpo: { averiado, motivo } })
    const s = await marcar(true, 'Inversor apagado')
    expect(s.averiado).toMatchObject({ motivo: 'Inversor apagado' })
    expect(s.situacion.tono).toBe('urgente')
    // En la flota, a quien atiende le llega con su motivo y desde cuándo; al cliente no.
    for (const [token, quiere] of [[admin, s.averiado], [tecnico, s.averiado], [cliente, undefined]] as const) expect((await e.ok<Api.Flota>('GET', '/flota', { token })).sistemas.find((x) => x.id === finca)?.averiado).toEqual(quiere)
    const salud = await e.ok<Api.Salud>('GET', `/sistemas/${finca}/salud`, { token: admin })
    expect(salud.estado).toBe('averiado')
    expect(salud.resumen).toContain('Inversor apagado')
    expect((await e.pedir('PUT', `/sistemas/${finca}/averia`, { token: cliente, cuerpo: { averiado: false, motivo: '' } })).estado).toBe(403)
    expect((await marcar(false)).averiado).toBeNull()
  })
})

describe('I13: el escaneo no niega el inversor correcto', () => {
  it('un nombre genérico de la misma familia no es una contradicción', async () => {
    const l = await linkDePrueba(e, 'EL-AAAA-0013')
    await l.vincular(inyeccion)
    await l.publicar('estado', { enLinea: true })
    const escanear = async (s: string, modelo: string, marca: string, perfil: string) => {
      await l.publicar('equipo', { origen: 'emulado', perfil, perfilVersion: '0.1.0', marca, modelo, serie: null, firmware: null, puerto: null, candidatos: [] })
      await l.cliente.subscribeAsync('electsun/v1/EL-AAAA-0013/orden', { qos: 1 })
      let contestado: Promise<void> | undefined
      l.cliente.once('message', (_t, carga) => { contestado = l.publicar('respuesta', { id: JSON.parse(carga.toString()).id, ok: true, valores: { 'identidad.modelo': modelo }, fallidas: [] }) })
      const escaneo = await e.ok<Api.Escaneo>('POST', `/sistemas/${s}/escaneos`, { token: tecnico })
      // La confirmación al Link sale después de entregar la respuesta: hay que esperarla antes de cerrar.
      await contestado
      return escaneo.deducido.find((d) => d.campo === 'Modelo del inversor')!
    }
    // Casa de inyección: el catálogo trae Huawei SUN2000 y el equipo dice solo la familia.
    expect((await escanear(inyeccion, 'SUN2000', 'Huawei', 'huawei-sun2000')).coincide).toBe(true)
    expect((await escanear(inyeccion, 'Deye Híbrido monofásico', 'Deye', 'deye')).coincide).toBe(false)
    await l.cerrar()
  })
})

describe('fotos y hallazgos del técnico', () => {
  const formulario = (datos: Buffer, clienteId: string) => {
    const f = new FormData()
    for (const [k, v] of Object.entries({ tipo: 'antes', campo: 'antes_paneles', rotulo: 'Paneles', clienteId })) f.set(k, v)
    f.set('archivo', new Blob([new Uint8Array(datos)]), 'foto.jpg')
    return f
  }
  const archivos = () => (existsSync(join(e.carpeta, 'fotos')) ? readdirSync(join(e.carpeta, 'fotos')).length : 0)

  it('reintentar no duplica, y una foto se puede quitar con su archivo', async () => {
    const v = await visitar(hibrida)
    const foto = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer()
    const antes = archivos(), clienteId = idDemo('foto-1')
    const [a, b] = await Promise.all([1, 2].map(() => e.ok<Api.Foto>('POST', `/visitas/${v.id}/fotos`, { token: tecnico, cuerpo: formulario(foto, clienteId) })))
    expect(a!.id).toBe(b!.id)
    expect(a!.campo).toBe('antes_paneles')
    expect(archivos()).toBe(antes + 1)

    const hallazgo = { tipo: 'aves', severidad: 'baja', titulo: 'Nidos', descripcion: 'Bajo los paneles', clienteId: idDemo('hallazgo-1') }
    const anotar = () => e.ok<Api.Hallazgo>('POST', `/visitas/${v.id}/hallazgos`, { token: tecnico, cuerpo: hallazgo })
    const [h1, h2] = await Promise.all([anotar(), anotar()])
    expect(h1.id).toBe(h2.id)
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: tecnico })).hallazgos).toHaveLength(1)

    expect((await e.pedir('DELETE', a!.url.slice(4), { token: cliente })).estado).toBe(403)
    await e.ok('DELETE', a!.url.slice(4), { token: tecnico })
    expect(archivos()).toBe(antes)
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: tecnico })).fotos).toEqual([])

    const otra = await e.ok<Api.Foto>('POST', `/visitas/${v.id}/fotos`, { token: tecnico, cuerpo: formulario(foto, idDemo('foto-2')) })
    await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v.id))
    expect((await e.pedir('DELETE', otra.url.slice(4), { token: admin })).estado).toBe(409)
  })

  it('el técnico ve a quién llamar y adónde ir; el cliente no', async () => {
    const [v] = await e.ok<Api.VisitaResumen[]>('GET', '/visitas/pendientes', { token: tecnico })
    expect(v!.contacto).toMatchObject({ nombre: expect.stringContaining('Demo'), telefono: expect.stringMatching(/^809-555-01\d\d$/), direccion: expect.any(String), latitud: expect.any(Number) })
    const delCliente = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${hibrida}/visitas`, { token: cliente })
    expect(delCliente.every((x) => x.contacto === null)).toBe(true)
  })
})

describe('alta de un cliente con contrato y dirección', () => {
  it('los guarda, y quien va a la visita sabe adónde ir', async () => {
    const contrato = { nombre: 'Mantenimiento anual', vence: '2027-12-01', cubreMantenimiento: true }
    const { sistema } = await e.ok('POST', '/sistemas', { token: admin, cuerpo: {
      cliente: { nombre: 'Cliente con Contrato', correo: null, telefono: null }, nombre: 'Casa con contrato', tipo: 'inyeccion', sector: 'Naco', latitud: 18.47, longitud: -69.93,
      equipos: [{ catalogoId: 'eq-inv-solis-s6-gr1p3k', cantidad: 1 }], direccion: 'Calle de Ejemplo 9 (ficticia)', contrato,
    } })
    expect((await detalle(sistema.id)).contrato).toEqual({ ...contrato, visitas: null, cuota: null })
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema.id}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: manana() } })
    expect(v.contacto?.direccion).toBe('Calle de Ejemplo 9 (ficticia)')
  })
})

describe('I19: sembrar no borra lo que no creó', () => {
  it('un sistema cargado a mano, de un cliente sin correo, sigue ahí', async () => {
    const entrada = {
      cliente: { nombre: 'Vecino de Prueba', correo: null, telefono: null }, nombre: 'Casa a mano', tipo: 'inyeccion', sector: 'Naco', latitud: 18.47, longitud: -69.93,
      instalado: '2026-12-01', equipos: [{ catalogoId: 'eq-inv-solis-s6-gr1p3k', cantidad: 1 }],
    }
    const { sistema } = await e.ok('POST', '/sistemas', { token: admin, cuerpo: entrada })
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: manana() } })
    // Otro del mismo correo de la demo: tampoco es de la siembra.
    const propio = (await e.ok('POST', '/sistemas', { token: admin, cuerpo: { ...entrada, nombre: 'Anexo', cliente: { ...entrada.cliente, correo: 'cliente@demo.electsun.test' } } })).sistema
    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2 })
    await entrarTodos()
    const nombres = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: admin })).map((s) => s.nombre)
    expect(nombres).toEqual(expect.arrayContaining(['Casa a mano', 'Anexo', 'Villa Naco']))
    expect(nombres.filter((n) => n === 'Villa Naco')).toHaveLength(1)
    expect((await e.ok('GET', `/visitas/${v.id}`, { token: admin })).sistemaId).toBe(sistema.id)
    expect((await detalle(propio.id)).equipos).toHaveLength(1)
  })
})
