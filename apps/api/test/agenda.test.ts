/** Auditoría de funciones: la agenda (I2, I3, I4, I6), las solicitudes (I10, M18), la foto del sistema (I11) y los cambios sueltos (I16). */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { deEvento } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string, otro: string, otroId: string
const tecnicoId = idDemo('tecnico'), hibrida = idDemo('casa-hibrida')

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
  otroId = randomUUID()
  await e.ctx.bd.insert(t.usuarios).values({ id: otroId, nombre: 'Otro Demo', correo: 'otro@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  otro = (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: 'otro@demo.electsun.test', clave: CLAVE } })).token
})
afterAll(() => e.cerrar())

const dentro = (dias: number) => new Date(e.reloj.t + dias * 86_400_000).toISOString()
const nuevo = async (nombre = 'Sistema de prueba', token = admin) => (await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', {
  token,
  cuerpo: {
    cliente: { nombre: 'Cliente Ficticio', correo: null, telefono: null }, nombre, tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92, instalado: '2026-01-10',
    equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }, { catalogoId: 'eq-mod-cs-590', cantidad: 8 }, { catalogoId: 'eq-bat-hinaess-16k', cantidad: 1 }],
    strings: [1, 2].map((n) => ({ mppt: n, nombre: `String ${n}`, panelCatalogoId: 'eq-mod-cs-590', enSerie: 4 })),
  },
})).sistema
const programar = (s: string, extra: object = {}, token = admin) =>
  e.ok<Api.VisitaResumen>('POST', `/sistemas/${s}/visitas`, { token, cuerpo: { tipo: 'correctiva', programada: dentro(2), motivo: 'Prueba', ...extra } })
const detalle = (v: string, token = admin) => e.ok<Api.Visita>('GET', `/visitas/${v}`, { token })
const delCliente = (s = hibrida) => e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${s}/visitas`, { token: cliente })
const solicitudes = (s = hibrida) => e.ok<Api.Solicitud[]>('GET', `/sistemas/${s}/solicitudes`, { token: admin })
const falla = async (s: string, codigo: string) => {
  await deEvento(e.ctx, s, { v: 1, ts: new Date(e.reloj.t).toISOString(), tipo: 'falla', codigo, texto: 'Falla de prueba', gravedad: 'critica', clase: 'equipo', asunto: 'otro', activo: true })
  return (await e.ok<Api.Alerta[]>('GET', `/sistemas/${s}/alertas?activas=true`, { token: admin })).find((a) => a.codigo === `falla.${codigo}`)!.id
}
const enviada = (v: string) => e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, v))
const cerrar = (v: string) => e.ok<Api.Visita>('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: null } })

describe('I3: una visita se mueve y se cancela', () => {
  it('no se agenda ni se mueve a una fecha pasada', async () => {
    const crear = await e.pedir('POST', `/sistemas/${hibrida}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2020-01-01T13:00:00Z' } })
    expect([crear.estado, crear.cuerpo.codigo]).toEqual([400, 'fecha_pasada'])
    const v = await programar(hibrida)
    const mover = await e.pedir('PUT', `/visitas/${v.id}`, { token: tecnico, cuerpo: { programada: '2020-01-01T13:00:00Z' } })
    expect([mover.estado, mover.cuerpo.codigo]).toEqual([400, 'fecha_pasada'])
    expect((await e.ok<Api.VisitaResumen>('PUT', `/visitas/${v.id}`, { token: tecnico, cuerpo: { programada: dentro(5) } })).programada).toBe(dentro(5))
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
  })

  it('empezada sin anotar nada vuelve a «programada»; con algo anotado ya no se mueve', async () => {
    const s = await nuevo()
    const v = await programar(s.id, { tecnicoId })
    await e.ok('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    const movida = await e.ok<Api.VisitaResumen>('PUT', `/visitas/${v.id}`, { token: tecnico, cuerpo: { programada: dentro(3) } })
    expect(movida.estado).toBe('programada')
    expect((await detalle(v.id)).sistemaInicial).toBeNull()

    await e.ok('PUT', `/visitas/${v.id}/respuestas`, { token: tecnico, cuerpo: { respuestas: { sitio_seguro: true } } })
    const r = await e.pedir('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { programada: dentro(4) } })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'ya_empezada'])
    // Pero sí se puede cancelar, con motivo.
    expect((await e.pedir('POST', `/visitas/${v.id}/cancelar`, { token: tecnico, cuerpo: {} })).estado).toBe(400)
    const c = await e.ok<Api.VisitaResumen>('POST', `/visitas/${v.id}/cancelar`, { token: tecnico, cuerpo: { motivo: 'No había nadie' } })
    expect(c).toMatchObject({ estado: 'cancelada', cancelada: { motivo: 'No había nadie' } })
    expect((await e.pedir('PUT', `/visitas/${v.id}/respuestas`, { token: admin, cuerpo: { respuestas: {} } })).estado).toBe(409)
    // El sistema no es suyo: sin visita abierta, deja de verlo.
    expect((await e.pedir('GET', `/visitas/${v.id}`, { token: tecnico })).estado).toBe(404)
    expect((await e.pedir('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { programada: dentro(4) } })).estado).toBe(409)
  })

  it('un hallazgo anotado de antemano no impide mover una programada', async () => {
    const v = await programar(hibrida)
    await e.ok('POST', `/visitas/${v.id}/hallazgos`, { token: admin, cuerpo: { tipo: 'otro', severidad: 'baja', titulo: 'Llevar escalera', descripcion: 'La del otro día no alcanza' } })
    expect((await e.ok<Api.VisitaResumen>('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { programada: dentro(6) } })).programada).toBe(dentro(6))
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
  })

  it('al cancelar, la solicitud vuelve a estar por atender y el aviso admite otra visita', async () => {
    const alertaId = await falla(hibrida, 'A1')
    const { solicitud } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${hibrida}/solicitudes`, { token: cliente, cuerpo: { tipo: 'problema', alertaId } })
    const v = await programar(hibrida, { alertaId })
    expect((await solicitudes()).find((x) => x.id === solicitud.id)).toMatchObject({ estado: 'en_proceso', visitaId: v.id })
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'El cliente no puede' } })
    expect((await solicitudes()).find((x) => x.id === solicitud.id)).toMatchObject({ estado: 'enviada', visitaId: null })
    const otra = await programar(hibrida, { alertaId })
    expect(otra.id).not.toBe(v.id)
    expect((await delCliente()).map((x) => x.id)).not.toContain(v.id)
    await e.ok('POST', `/visitas/${otra.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
  })
})

describe('I4: el cliente ve lo que está en marcha, y nunca una próxima visita en el pasado', () => {
  it('lo empezado y lo enviado se ven sin contenido; lo vencido sin empezar sale por confirmar', async () => {
    const enCurso = await programar(hibrida, { tecnicoId })
    await e.ok('POST', `/visitas/${enCurso.id}/empezar`, { token: tecnico })
    await e.ok('PUT', `/visitas/${enCurso.id}/respuestas`, { token: tecnico, cuerpo: { respuestas: { resumen_cliente: 'Borrador interno' } } })
    const vencida = await programar(hibrida, { programada: dentro(1) })
    const antes = e.reloj.t
    e.reloj.t += 2 * 86_400_000
    const lista = await delCliente()
    expect(lista.find((v) => v.id === enCurso.id)).toMatchObject({ estado: 'en_curso', resumen: null, salud: null, avance: 0, portada: null, tecnicoId: null })
    expect(lista.find((v) => v.id === vencida.id)).toMatchObject({ estado: 'programada', porConfirmar: true })
    expect((await e.pedir('GET', `/visitas/${enCurso.id}`, { token: cliente })).estado).toBe(404)
    // La de la agenda, que aún no llega, tiene su fecha.
    expect(lista.find((v) => v.id === idDemo('a:proxima'))).toMatchObject({ porConfirmar: false })
    e.reloj.t = antes
    for (const v of [enCurso, vencida]) await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
  })
})

describe('I2: quién atiende cada sistema', () => {
  it('el que crea la oficina se asigna, y sus visitas sin empezar pasan con él', async () => {
    const s = await nuevo()
    expect(s.tecnico).toBeNull()
    const tecnicos = await e.ok<Api.Tecnico[]>('GET', '/tecnicos', { token: admin })
    expect(tecnicos.map((x) => x.nombre)).toEqual(['Otro Demo', 'Rafael Demo'])
    const porHacer = await programar(s.id), empezada = await programar(s.id, { tipo: 'preventiva' })
    expect(porHacer.tecnico).toBeNull()
    expect((await e.pedir('GET', `/sistemas/${s.id}`, { token: otro })).estado).toBe(404)

    const asignado = await e.ok<Api.Sistema>('PUT', `/sistemas/${s.id}/tecnico`, { token: admin, cuerpo: { tecnicoId: otroId } })
    expect(asignado.tecnico).toEqual({ id: otroId, nombre: 'Otro Demo' })
    expect((await detalle(porHacer.id, otro)).tecnico).toBe('Otro Demo')
    await e.ok('POST', `/visitas/${empezada.id}/empezar`, { token: otro })

    await e.ok('PUT', `/sistemas/${s.id}/tecnico`, { token: admin, cuerpo: { tecnicoId } })
    expect((await detalle(porHacer.id)).tecnicoId).toBe(tecnicoId)
    // La que ya empezó la termina quien la empezó, y mientras tanto sigue viendo el sistema.
    expect((await detalle(empezada.id, otro)).tecnicoId).toBe(otroId)
    expect((await e.ok<Api.VisitaResumen[]>('GET', '/visitas/pendientes', { token: otro })).map((v) => v.id)).toEqual([empezada.id])
    await e.ok('POST', `/visitas/${empezada.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
    expect((await e.pedir('GET', `/sistemas/${s.id}`, { token: otro })).estado).toBe(404)
  })

  it('al programar o mover, la oficina elige quién va; un técnico no', async () => {
    const s = await nuevo()
    const v = await programar(s.id, { tecnicoId: otroId })
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: otro })).map((x) => x.id)).toContain(s.id)
    await e.ok('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { tecnicoId } })
    expect((await e.pedir('GET', `/visitas/${v.id}`, { token: otro })).estado).toBe(404)
    const r = await e.pedir('PUT', `/visitas/${v.id}`, { token: tecnico, cuerpo: { tecnicoId: otroId } })
    expect([r.estado, r.cuerpo.codigo]).toEqual([403, 'solo_oficina'])
    expect((await e.pedir('POST', `/sistemas/${hibrida}/visitas`, { token: tecnico, cuerpo: { tipo: 'correctiva', programada: dentro(2), tecnicoId: otroId } })).estado).toBe(403)
    expect((await e.pedir('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: dentro(2), tecnicoId: idDemo('admin') } })).cuerpo.codigo).toBe('no_es_tecnico')
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
  })

  it('el técnico que crea un sistema queda asignado', async () => {
    expect((await nuevo('Del técnico', tecnico)).tecnico).toMatchObject({ id: tecnicoId })
  })
})

describe('I10 y M18: un aviso, una visita, y sus solicitudes se resuelven con ella', () => {
  it('programar desde el aviso enlaza las solicitudes, y cerrar las resuelve', async () => {
    const alertaId = await falla(hibrida, 'B1')
    const pedir = (tipo: string) => e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${hibrida}/solicitudes`, { token: cliente, cuerpo: { tipo, alertaId } })
    const primera = (await pedir('problema')).solicitud
    const [v, repetida] = await Promise.all([1, 2].map(() => programar(hibrida, { alertaId })))
    expect(repetida!.id).toBe(v!.id)
    // La que llega con la visita ya puesta nace enlazada; una ampliación, no.
    const despues = (await pedir('revision')).solicitud, ampliar = (await pedir('expansion')).solicitud
    expect(despues).toMatchObject({ estado: 'en_proceso', visitaId: v!.id })
    expect(ampliar).toMatchObject({ estado: 'enviada', visitaId: null })
    await enviada(v!.id)
    await cerrar(v!.id)
    const lista = await solicitudes()
    expect([primera, despues].map((x) => lista.find((y) => y.id === x.id)!.estado)).toEqual(['cerrada', 'cerrada'])
    expect(lista.find((y) => y.id === ampliar.id)!.estado).toBe('enviada')
  })

  it('una solicitud se da por atendida sin visita; con una abierta, no', async () => {
    const { solicitud } = await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${hibrida}/solicitudes`, { token: cliente, cuerpo: { tipo: 'otro', detalle: 'Duda' } })
    const atendida = await e.ok<Api.Solicitud>('POST', `/solicitudes/${solicitud.id}/atender`, { token: tecnico, cuerpo: { nota: 'Se explicó por teléfono' } })
    expect(atendida).toMatchObject({ estado: 'cerrada', nota: 'Se explicó por teléfono' })
    const suyas = await e.ok<Api.Solicitud[]>('GET', `/sistemas/${hibrida}/solicitudes`, { token: cliente })
    expect(suyas.find((x) => x.id === solicitud.id)!.nota).toBeNull()

    const con = (await e.ok<{ solicitud: Api.Solicitud }>('POST', `/sistemas/${hibrida}/solicitudes`, { token: cliente, cuerpo: { tipo: 'mantenimiento' } })).solicitud
    const v = await programar(hibrida, { solicitudId: con.id, tipo: 'preventiva' })
    const r = await e.pedir('POST', `/solicitudes/${con.id}/atender`, { token: admin, cuerpo: {} })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'con_visita'])
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
    expect((await e.ok<Api.Solicitud>('POST', `/solicitudes/${con.id}/atender`, { token: admin, cuerpo: {} })).estado).toBe('cerrada')
  })
})

describe('I6: una sola próxima visita', () => {
  it('una reparación no propone otra ni mueve el calendario de mantenimiento', async () => {
    const s = await nuevo()
    const alta = await programar(s.id, { tipo: 'puesta_en_marcha' })
    await enviada(alta.id)
    const cerrada = await cerrar(alta.id)
    const preventivas = async () => (await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${s.id}/visitas`, { token: admin })).filter((v) => v.tipo === 'preventiva')
    expect(cerrada.proxima).toBe('2027-06-26')
    const [agenda] = await preventivas()
    e.reloj.t += 10 * 86_400_000
    const rep = await programar(s.id)
    await enviada(rep.id)
    expect((await cerrar(rep.id)).proxima).toBe('2027-06-26')
    expect(await preventivas()).toHaveLength(1)
    // Si la de la agenda se mueve, el informe dice la nueva.
    await e.ok('PUT', `/visitas/${agenda!.id}`, { token: admin, cuerpo: { programada: '2027-07-10T13:00:00Z' } })
    expect((await detalle(rep.id)).proxima).toBe('2027-07-10')
    await e.ok('POST', `/visitas/${agenda!.id}/cancelar`, { token: admin, cuerpo: { motivo: 'Fin de la prueba' } })
    const sin = await programar(s.id)
    await enviada(sin.id)
    expect((await cerrar(sin.id)).proxima).toBeNull()
    expect((await preventivas()).filter((v) => v.estado === 'programada')).toEqual([])
    e.reloj.t -= 10 * 86_400_000
  })
})

describe('I11 e I16: los equipos de la visita', () => {
  it('dos personas anotan y quitan sin pisarse, y el informe guarda lo que había', async () => {
    const s = await nuevo()
    const bateria = s.equipos.find((x) => x.tipo === 'bateria')!, panel = s.equipos.find((x) => x.tipo === 'panel')!
    const v = await programar(s.id, { tecnicoId })
    await e.ok('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    const clienteId = randomUUID()
    const agregar = (cuerpo: object, token: string) => e.ok<Api.Visita>('POST', `/visitas/${v.id}/cambios`, { token, cuerpo })
    const retirar = { accion: 'retirado', equipoId: panel.id, catalogoId: null, cantidad: 1 }
    const cambiar = { accion: 'reemplazado', equipoId: bateria.id, catalogoId: 'eq-bat-hinaess-hi-5', cantidad: 1, clienteId }
    await Promise.all([agregar(retirar, tecnico), agregar(cambiar, admin)])
    // Un reintento no lo repite.
    const juntos = await agregar(cambiar, admin)
    expect(juntos.cambios.map((c) => c.accion).sort()).toEqual(['reemplazado', 'retirado'])
    const sin = await e.ok<Api.Visita>('DELETE', `/cambios/${juntos.cambios.find((c) => c.accion === 'retirado')!.id}`, { token: tecnico })
    expect(sin.cambios.map((c) => c.id)).toEqual([clienteId])
    expect((await e.pedir('DELETE', `/cambios/${clienteId}`, { token: otro })).estado).toBe(404)
    // La lista entera, como hasta ahora, conserva el identificador de lo que no cambia.
    const { id: _id, descripcion: _d, ...entrada } = sin.cambios[0]!
    expect((await e.ok<Api.Visita>('PUT', `/visitas/${v.id}/cambios`, { token: tecnico, cuerpo: [entrada] })).cambios[0]!.id).toBe(clienteId)

    await e.ok('PUT', `/visitas/${v.id}/respuestas`, { token: tecnico, cuerpo: { respuestas: { [`soh#${bateria.id}`]: 97 } } })
    await enviada(v.id)
    const informe = await cerrar(v.id)
    expect((await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: admin })).equipos.map((x) => x.id)).not.toContain(bateria.id)
    expect(informe.sistemaInicial!.equipos.map((x) => x.id)).toContain(bateria.id)
    expect(informe.sistemaInicial!.strings).toHaveLength(2)
    expect(informe.respuestas[`soh#${bateria.id}`]).toBe(97)
  })

  it('una visita de antes, sin foto, sigue como estaba aunque alguien intente escribir en ella', async () => {
    const vieja = idDemo('a:preventiva')
    expect((await e.pedir('PUT', `/visitas/${vieja}/respuestas`, { token: admin, cuerpo: { respuestas: {} } })).estado).toBe(409)
    expect((await e.pedir('POST', `/visitas/${vieja}/cambios`, { token: admin, cuerpo: { accion: 'agregado', equipoId: null, catalogoId: 'eq-bat-hinaess-hi-5' } })).estado).toBe(409)
    expect((await detalle(vieja)).sistemaInicial).toBeNull()
  })
})
