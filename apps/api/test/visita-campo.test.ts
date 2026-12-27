/** Lo que se anota en la visita fuera de la hoja, y lo que se deja sin revisar con su motivo. */
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TOPES_CAMPO } from '@electsun/contratos/campo'
import { campos, error, esMala, faltantes, PLANTILLA, sinRevisar } from '@electsun/contratos/visita'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), B = idDemo('casa-inyeccion'), MIN = 60_000
let e: Entorno, admin: string, tecnico: string, cliente: string, colega: string, ajeno: string, visita: string, soc: string
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const hora = (min = 0) => new Date(e.reloj.t + min * MIN).toISOString()
const manda = (cuerpo: object, token = tecnico, id = visita) => e.pedir<Api.GuardadoCampo & { codigo?: string; faltan?: { campo: string }[] }>('PUT', `/visitas/${id}/campo`, { token, cuerpo })
const lee = (token = tecnico, id = visita) => e.ok<Api.CampoVisita>('GET', `/visitas/${id}/campo`, { token })
const nueva = async (sistema = casa) => (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema}/visitas`, { token: tecnico, cuerpo: { tipo: 'preventiva', programada: hora(60) } })).id
const responder = (respuestas: Record<string, unknown>, id = visita) => e.pedir<Api.Visita & { faltan?: { campo: string }[] }>('PUT', `/visitas/${id}/respuestas`, { token: tecnico, cuerpo: { respuestas } })
async function subir(id: string, campo: string, clienteId?: string) {
  const f = new FormData()
  for (const [k, x] of Object.entries({ tipo: 'antes', campo, ...(clienteId && { clienteId }) })) f.set(k, x)
  f.set('archivo', new Blob([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer())]), 'foto.jpg')
  return e.ok<Api.Foto>('POST', `/visitas/${id}/fotos`, { token: tecnico, cuerpo: f })
}
/** Todo contestado y con sus fotos, salvo lo que se diga. */
async function completar(id: string, sistema: string, cambios: Record<string, unknown> = {}, sinFoto: string[] = []) {
  const s = await e.ok<Api.Sistema>('GET', `/sistemas/${sistema}`, { token: tecnico })
  const H = campos(PLANTILLA, { tipo: s.tipo, string: s.strings.map((x) => ({ id: x.id, nombre: x.nombre })), bateria: s.equipos.filter((x) => x.tipo === 'bateria').map((x) => ({ id: x.id, nombre: x.modelo })) })
  const r: Record<string, unknown> = {}
  for (const { campo: c, clave } of H) {
    if (c.tipo === 'foto') { if (!sinFoto.includes(clave)) await subir(id, clave) }
    else if (c.tipo === 'si_no') r[clave] = true
    else if (c.tipo === 'opcion') r[clave] = c.opciones![0]!.valor
    else if (c.tipo === 'texto') r[clave] = c.id === 'resumen_cliente' ? 'Revisado.' : null
    else if (c.obligatorio) r[clave] = c.id === 'v_l1_l2' ? 238 : c.id.startsWith('v_l') ? 119 : c.id === 'frecuencia' ? 60 : 8
  }
  await e.ok('PUT', `/visitas/${id}/respuestas`, { token: tecnico, cuerpo: { respuestas: { ...r, ...cambios } } })
}

beforeAll(async () => {
  e = await crearEntorno()
  const [otro] = await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Colega Demo', correo: 'colega@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) }).returning()
  await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: otro!.id })
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  ;[colega, ajeno] = [await acceder('colega@demo.electsun.test'), await acceder('libre@demo.electsun.test')]
  const s = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })
  soc = s.equipos.find((x) => x.tipo === 'bateria')!.id
  visita = await nueva()
}, 120_000)
afterAll(() => e.cerrar())

describe('la hoja', () => {
  const campo = (id: string) => PLANTILLA.pasos.flatMap((p) => p.campos).find((c) => c.id === id)!
  it('lo que pide cortar, subir o abrir admite «no revisado» con su motivo; lo que el técnico sabe seguro, no', () => {
    for (const id of ['terminales_ok', 'bornes_ok', 'reapriete_hecho', 'cables_ok', 'suciedad', 'antes_paneles']) expect(error(campo(id), { noMedido: 'No era seguro' }), id).toBeNull()
    for (const id of ['sitio_seguro', 'limpieza_hecha', 'prueba_hecha', 'queda_operando', 'cliente_informado', 'proxima_visita', 'resumen_cliente', 'antes_inversor']) expect(error(campo(id), { noMedido: 'No era seguro' }), id).toMatch(/no revisado/)
    expect(error(campo('terminales_ok'), { noMedido: '   ' })).toMatch(/por qué/)
    expect(error(campo('terminales_ok'), { noMedido: 'x'.repeat(301) })).toMatch(/300/)
    expect(esMala(campo('bornes_ok'), { noMedido: 'No era seguro' })).toBe(false)
  })
  it('con el motivo ya no falta, y «No aplica» no deja nada pendiente', () => {
    const c = { tipo: 'hibrido' as const, string: [], bateria: [] }, r: Record<string, Api.Respuesta> = { terminales_ok: { noMedido: 'Sin luz' }, bornes_ok: { noMedido: 'No aplica' }, antes_paneles: { noMedido: 'Llovía' } }
    const faltan = faltantes(PLANTILLA, c, r, []).map((f) => f.campo)
    for (const id of Object.keys(r)) expect(faltan).not.toContain(id)
    expect(faltan).toContain('antes_inversor')
    expect(sinRevisar(PLANTILLA, c, r)).toEqual([{ clave: 'terminales_ok', campo: 'Terminales ajustados', paso: 'Protecciones y tierra', motivo: 'Sin luz' }])
  })
})

describe('lo anotado fuera de la hoja', () => {
  it('se mezcla por clave: dos aparatos no se pisan, y mirar un paso no empieza la visita', async () => {
    expect((await manda({ hecho: hora(), paso: 'tablero' })).cuerpo).toMatchObject({ guardadas: ['paso'], atrasadas: [] })
    expect(await lee()).toMatchObject({ paso: null, firma: null, notas: {} })
    expect((await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token: tecnico })).estado).toBe('programada')

    await Promise.all([
      manda({ hecho: hora(), notas: { tablero: 'Falta una tapa' }, corte: { abierto: { dc: hora() }, pruebas: { p1: { q: 'vivo', ok: true, cuando: hora() } } } }),
      manda({ hecho: hora(), notas: { bateria: 'Limpia' }, corte: { abierto: { calle: hora() }, esperaMin: 5, pruebas: { p2: { q: 'mide', en: 's0', v: 0.4, cuando: hora() } } }, piezas: { mc4: 2 } }, admin),
    ])
    const c = await lee()
    expect(c).toMatchObject({ paso: 'tablero', notas: { tablero: 'Falta una tapa', bateria: 'Limpia' }, piezas: { mc4: 2 }, corte: { esperaMin: 5, apagado: null } })
    expect([Object.keys(c.corte.abierto).sort(), Object.keys(c.corte.pruebas).sort()]).toEqual([['calle', 'dc'], ['p1', 'p2']])
    expect(c.cuando!['notas.tablero']).toBe(hora())
    expect((await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token: tecnico })).estado).toBe('en_curso')
  })

  it('repetir no cambia nada, lo atrasado no borra lo nuevo y lo quitado no vuelve', async () => {
    const vieja = { hecho: hora(1), notas: { tablero: 'Primera' } }
    e.reloj.t += 10 * MIN
    const reciente = { hecho: hora(-1), notas: { tablero: 'Segunda' } }
    await manda(vieja); await manda(reciente)
    const antes = await lee()
    expect((await manda(reciente)).cuerpo).toMatchObject({ guardadas: ['notas.tablero'], atrasadas: [] })
    expect((await manda(vieja)).cuerpo).toMatchObject({ guardadas: [], atrasadas: ['notas.tablero'] })
    expect(await lee()).toEqual(antes)
    await manda({ hecho: hora(), notas: { tablero: null } })
    expect((await manda(reciente)).cuerpo.atrasadas).toEqual(['notas.tablero'])
    expect((await lee()).notas).toEqual({ bateria: 'Limpia' })
    // Un reloj adelantado un año no gana para siempre.
    await manda({ hecho: hora(525_600), notas: { bateria: 'Del futuro' } })
    e.reloj.t += MIN
    await manda({ hecho: hora(), notas: { bateria: 'Limpia y seca' } })
    expect((await lee()).notas.bateria).toBe('Limpia y seca')
  })

  it('las marcas van con su foto, con el identificador del aparato o el del servidor, y se van con ella', async () => {
    const mio = '11111111-1111-4111-8111-111111111111', foto = await subir(visita, 'antes_paneles', mio)
    expect((await manda({ hecho: hora(), marcas: { [mio]: ['M1 1L20 20', { d: 'M5 5h.1', fino: true }] } })).cuerpo.guardadas).toEqual([`marcas.${foto.id}`])
    expect((await lee()).marcas).toEqual({ [foto.id]: ['M1 1L20 20', { d: 'M5 5h.1', fino: true }] })
    const inventada = '22222222-2222-4222-8222-222222222222'
    expect(await manda({ hecho: hora(), notas: { link: 'No entra' }, marcas: { [inventada]: ['M1 1L2 2'] } })).toMatchObject({ estado: 400, cuerpo: { codigo: 'campo_desconocido', faltan: [{ campo: `marcas.${inventada}` }] } })
    expect((await lee()).notas.link).toBeUndefined()
    await e.ok('DELETE', `/fotos/${foto.id}`, { token: tecnico })
    expect((await lee()).marcas).toEqual({})
    expect((await manda({ hecho: hora(), marcas: { [mio]: null } })).estado).toBe(200)
  })

  it('un trazo es solo un dibujo, y nada crece sin tope', async () => {
    for (const malo of ['"><script>alert(1)</script>', 'url(#x)', '']) expect((await manda({ hecho: hora(), manos: { tablero: [malo] } })).estado).toBe(400)
    expect((await manda({ hecho: hora(), otra: 1 })).estado).toBe(400)
    const grande = Array.from({ length: 5 }, () => `M${'1 1 '.repeat(12_000)}`)
    expect(await manda({ hecho: hora(), manos: { tablero: grande } })).toMatchObject({ estado: 413, cuerpo: { codigo: 'dato_grande', faltan: [{ campo: 'manos.tablero' }] } })
    const media = grande.slice(0, 4)
    let ultimo = 200, n = 0
    for (; ultimo === 200 && n < 20; n++) ultimo = (await manda({ hecho: hora(), manos: { [`p${n}`]: media } })).estado
    expect(ultimo).toBe(413)
    const { ocupa } = await lee()
    expect(ocupa).toBeLessThanOrEqual(TOPES_CAMPO.visita)
    expect(ocupa).toBeGreaterThan(TOPES_CAMPO.visita * 0.8)
    // Llena, aún se puede quitar.
    expect((await manda({ hecho: hora(), manos: Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, null])) })).estado).toBe(200)
    expect((await lee()).manos).toEqual({})
  })

  it('solo escribe quien va a la visita o la oficina', async () => {
    const nota = { hecho: hora(), notas: { cierre: 'De otro' } }
    expect(await manda(nota, colega)).toMatchObject({ estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } })
    expect((await manda(nota, ajeno)).estado).toBe(404)
    expect((await manda(nota, cliente)).estado).toBe(403)
    expect((await manda(nota, admin)).estado).toBe(200)
    // Quien acompaña también va.
    const [c] = await e.ctx.bd.select({ id: t.usuarios.id }).from(t.usuarios).where(eq(t.usuarios.correo, 'colega@demo.electsun.test'))
    await e.ctx.bd.update(t.visitas).set({ acompanan: [c!.id] }).where(eq(t.visitas.id, visita))
    expect((await manda({ hecho: hora(), notas: { cierre: 'Del que acompaña' } }, colega)).estado).toBe(200)
    expect((await e.pedir('GET', `/visitas/${visita}/campo`, { token: ajeno })).estado).toBe(404)
  })
})

describe('sin revisar', () => {
  it('se puede enviar sin cortar la corriente ni subir al techo: ni bien ni mal, y queda para la próxima', async () => {
    const no = { noMedido: 'No se pudo cortar' }, bornes = PLANTILLA.pasos.flatMap((p) => p.campos).find((c) => c.id === 'bornes_ok')!.repetirPor ? `bornes_ok#${soc}` : 'bornes_ok'
    await completar(visita, casa, { terminales_ok: no, [bornes]: no, reapriete_hecho: no, antes_paneles: { noMedido: 'Llovía' } }, ['antes_paneles'])
    expect((await responder({ terminales_ok: { noMedido: '  ' } })).estado).toBe(400)
    expect((await responder({ sitio_seguro: no })).estado).toBe(400)
    await manda({ hecho: hora(), firma: { trazos: ['M1 1L9 9'], nombre: 'Cliente Ficticio', cuando: hora() }, corte: { apagado: 'Espera una pieza' }, propuestas: { a1: { tipo: 'mejora', que: 'Protector', n: 1, por: 'No tiene' } } })
    const v = await e.ok<Api.Visita>('POST', `/visitas/${visita}/enviar`, { token: tecnico })
    expect(v.respuestas.terminales_ok).toEqual(no)
    expect(v.hallazgos.filter((h) => /terminal|borne/i.test(h.titulo))).toEqual([])

    // Repetir lo ya guardado contesta bien aunque ya se enviara; algo nuevo, no.
    const c = await lee()
    expect((await manda({ hecho: c.cuando!.firma, firma: c.firma })).estado).toBe(200)
    e.reloj.t += MIN
    expect(await manda({ hecho: hora(), notas: { tablero: 'Tarde' } })).toMatchObject({ estado: 409, cuerpo: { codigo: 'enviada' } })
    expect((await manda({ hecho: hora(), notas: { oficina: 'Llamar' } }, admin)).estado).toBe(200)

    const [suFoto] = await e.ctx.bd.select({ id: t.fotos.id }).from(t.fotos).where(eq(t.fotos.visitaId, visita)).limit(1)
    await manda({ hecho: hora(), manos: { tablero: ['M7 7L77 77'] }, marcas: { [suFoto!.id]: ['M3 3L33 33'] } }, admin)

    // El cliente no ve nada hasta que se publica; después, lo suyo.
    expect((await e.pedir('GET', `/visitas/${visita}/campo`, { token: cliente })).estado).toBe(404)
    await e.ok('POST', `/visitas/${visita}/cerrar`, { token: admin, cuerpo: { resumen: 'Revisado.', salud: v.propuesta!.salud, motivo: null } })
    const suyo = await lee(cliente)
    expect(suyo).toMatchObject({ notas: {}, paso: null, cuando: null, firma: { nombre: 'Cliente Ficticio' }, corte: { abierto: {}, pruebas: {}, esperaMin: null, apagado: 'Espera una pieza' }, propuestas: { a1: { que: 'Protector' } } })
    // La firma y lo marcado en las fotos, sí; las notas, ni escritas ni a mano.
    expect(suyo.marcas).toEqual({ [suFoto!.id]: ['M3 3L33 33'] })
    expect(suyo.manos).toEqual({})
    expect(JSON.stringify(suyo)).not.toMatch(/Llamar|acompaña|Limpia|77 77/)
    expect((await lee(tecnico)).manos).toEqual({ tablero: ['M7 7L77 77'] })
    expect((await manda({ hecho: hora(), notas: { oficina: 'Otra' } }, admin)).cuerpo.codigo).toBe('bloqueada')

    const salud = await e.ok<Api.Salud>('GET', `/sistemas/${casa}/salud`, { token: cliente })
    expect(salud.ultimaVisita).toMatchObject({ visitaId: visita })
    expect(salud.ultimaVisita!.sinRevisar).toEqual(expect.arrayContaining(['Terminales ajustados', 'Reapriete de conexiones']))

    e.reloj.t += 60 * MIN
    const siguiente = await nueva(), pendientes = async (token = tecnico, id = siguiente) => (await e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })).porRevisar
    const quedan = (await pendientes())!
    expect(quedan.map((q) => q.clave)).toEqual(expect.arrayContaining(['terminales_ok', bornes, 'reapriete_hecho']))
    expect(quedan.find((q) => q.clave === 'terminales_ok')).toMatchObject({ campo: 'Terminales ajustados', motivo: 'No se pudo cortar', visitaId: visita })
    expect(quedan.some((q) => q.clave === 'antes_paneles')).toBe(false)
    expect(await pendientes(tecnico, visita)).toBeNull()

    // La siguiente mira los terminales; los bornes siguen esperando a la de después.
    await completar(siguiente, casa, { [bornes]: null, reapriete_hecho: { noMedido: 'No aplica' } })
    await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion', enviada: e.ctx.ahora() }).where(eq(t.visitas.id, siguiente))
    e.reloj.t += 60 * MIN
    const tercera = await nueva()
    expect((await pendientes(tecnico, tercera))!.map((q) => q.clave)).toEqual([bornes])
    // La que ya se envió sigue contando lo que tenía delante entonces.
    expect((await pendientes(tecnico, siguiente))!.map((q) => q.clave)).toContain('terminales_ok')
  })

  it('una visita de antes sigue con su hoja, y en la demostración hay una con algo pendiente', async () => {
    const id = await nueva(B)
    const vieja = structuredClone(PLANTILLA) as Api.Plantilla
    for (const p of vieja.pasos) for (const c of p.campos) delete c.noRevisado
    await e.ctx.bd.update(t.visitas).set({ plantilla: { ...vieja, version: 1 } }).where(eq(t.visitas.id, id))
    expect((await responder({ terminales_ok: { noMedido: 'No se pudo' } }, id)).estado).toBe(400)
    expect((await responder({ terminales_ok: true }, id)).estado).toBe(200)
    const demo = await e.ok<Api.Visita>('GET', `/visitas/${idDemo('b:pendiente')}`, { token: tecnico })
    expect(demo.porRevisar).toMatchObject([{ clave: 'terminales_ok', motivo: 'La casa no podía quedarse sin energía', fecha: '2026-01-17' }])
    expect(await lee(cliente, idDemo('a:preventiva'))).toMatchObject({ firma: { nombre: 'Ana Demo Pérez' }, piezas: { mc4: 2 }, notas: {} })
  })
})
