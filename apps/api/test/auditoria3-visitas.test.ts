/** Auditoría 3: lo trabajado sin señal entra siempre, cada quien escribe en lo suyo y lo que dice el técnico manda. */
import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import type { Api } from '@electsun/contratos'
import { abrirAlerta } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const naco = idDemo('casa-hibrida'), gazcue = idDemo('casa-inyeccion'), rafael = idDemo('tecnico'), ana = randomUUID(), luis = randomUUID()
let e: Entorno, admin: string, tecnico: string, cliente: string, deAna: string, deLuis: string, imagen: Buffer
beforeAll(async () => {
  e = await crearEntorno()
  imagen = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer()
  const claveHash = await cifrar(CLAVE)
  // Ana y Luis no tienen esta casa asignada: solo la ven por sus visitas.
  await e.ctx.bd.insert(t.usuarios).values([[ana, 'Ana'], [luis, 'Luis']].map(([id, nombre]) => ({ id: id!, nombre: `${nombre} Demo`, correo: `${nombre!.toLowerCase()}@demo.electsun.test`, rol: 'tecnico' as const, claveHash })))
  const entra = async (n: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: `${n}@demo.electsun.test`, clave: CLAVE } })).token
  ;[admin, tecnico, cliente, deAna, deLuis] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente'), await entra('ana'), await entra('luis')]
}, 120_000)
afterAll(() => e.cerrar())

const iso = (ms = 0) => new Date(e.reloj.t + ms).toISOString(), MIN = 60_000, HORA = 60 * MIN
const visitar = async (tecnicoId: string, x: object = {}) => (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${naco}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: iso(HORA), tecnicoId, ...x } })).id
const pasar = (id: string, tecnicoId: string | null) => e.ok('PUT', `/visitas/${id}`, { token: admin, cuerpo: { tecnicoId } })
const cancelar = (id: string) => e.ok('POST', `/visitas/${id}/cancelar`, { token: admin, cuerpo: { motivo: 'El cliente no puede' } })
const ver = (id: string, token = admin) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })
const subir = (id: string, campo: string, token: string, x: Record<string, string> = {}) => {
  const f = new FormData()
  for (const [k, v] of Object.entries({ tipo: 'antes', campo, ...x })) f.set(k, v)
  f.set('archivo', new Blob([new Uint8Array(imagen)]), 'foto.jpg')
  return e.pedir<Api.Foto>('POST', `/visitas/${id}/fotos`, { token, cuerpo: f })
}
const responder = (id: string, texto: string, token: string, x: object = {}) => e.pedir<Api.Visita>('PUT', `/visitas/${id}/respuestas`, { token, cuerpo: { respuestas: { resumen_cliente: texto }, ...x } })
const termine = (visita: string, x: Partial<Api.EntradaHecho> = {}): Api.EntradaHecho => ({ id: randomUUID(), visita, que: 'termine', cuando: iso(), resueltos: [], ...x })
const marcar = (h: Api.EntradaHecho, token = tecnico) => e.pedir('POST', '/agenda/hechos', { token, cuerpo: h })
const cerrar = (id: string, x: object = {}) => e.pedir<Api.Visita>('POST', `/visitas/${id}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: 'Prueba', ...x } })
/** Lo que sale de la cola del teléfono, en su orden. */
const todo = async (v: string, token: string, texto = 'Hecho sin señal') => {
  const hallazgo = randomUUID(), cambio = randomUUID()
  const inversor = (await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: admin })).equipos.find((q) => q.tipo === 'inversor')!
  const r = {
    salgo: await marcar({ id: randomUUID(), visita: v, que: 'salgo', cuando: iso(-3 * MIN) }, token),
    llegue: await marcar({ id: randomUUID(), visita: v, que: 'llegue', cuando: iso(-2 * MIN) }, token),
    empezar: await e.pedir('POST', `/visitas/${v}/empezar`, { token, cuerpo: { cuando: iso(-MIN) } }),
    hoja: await responder(v, texto, token),
    foto: await subir(v, 'antes_inversor', token, { clienteId: randomUUID() }),
    hallazgo: await e.pedir('POST', `/visitas/${v}/hallazgos`, { token, cuerpo: { clienteId: hallazgo, tipo: 'averia', severidad: 'media', titulo: 'Borne flojo', descripcion: 'El de la salida' } }),
    corregir: await e.pedir('PUT', `/hallazgos/${hallazgo}`, { token, cuerpo: { titulo: 'Borne muy flojo' } }),
    cambio: await e.pedir('POST', `/visitas/${v}/cambios`, { token, cuerpo: { clienteId: cambio, accion: 'retirado', equipoId: inversor.id, catalogoId: null, cantidad: 1, serie: null, nota: null } }),
    quitarCambio: await e.pedir('DELETE', `/cambios/${cambio}`, { token }),
    firma: await e.pedir('PUT', `/visitas/${v}/campo`, { token, cuerpo: { hecho: iso(), firma: { trazos: ['M1 1L9 9'], nombre: 'Cliente Ficticio', cuando: iso() } } }),
    enviar: await e.pedir<Api.Visita>('POST', `/visitas/${v}/enviar`, { token, cuerpo: { termine: termine(v, { nota: 'Falta el fusible' }) } }),
  }
  return { estados: Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x.estado])), enviada: r.enviar.cuerpo }
}
const BIEN = { salgo: 200, llegue: 200, empezar: 200, hoja: 200, foto: 200, hallazgo: 200, corregir: 200, cambio: 200, quitarCambio: 200, firma: 200, enviar: 200 }
async function completar(id: string) {
  const s = await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: tecnico }), r: Record<string, unknown> = {}
  const H = campos(PLANTILLA, { tipo: s.tipo, string: s.strings.map((x) => ({ id: x.id, nombre: x.nombre })), bateria: s.equipos.filter((x) => x.tipo === 'bateria').map((x) => ({ id: x.id, nombre: x.modelo })) })
  for (const { campo: c, clave } of H) {
    if (c.tipo === 'foto') expect((await subir(id, clave, tecnico)).estado).toBe(200)
    else if (c.tipo === 'si_no') r[clave] = true
    else if (c.tipo === 'opcion') r[clave] = c.opciones![0]!.valor
    else if (c.tipo === 'texto') r[clave] = c.id === 'resumen_cliente' ? 'Revisado.' : null
    else if (c.obligatorio) r[clave] = c.id === 'v_l1_l2' ? 238 : c.id.startsWith('v_l') ? 119 : c.id === 'frecuencia' ? 60 : 8
  }
  await e.ok('PUT', `/visitas/${id}/respuestas`, { token: tecnico, cuerpo: { respuestas: r } })
}
const pedido = async (sistema: string, visitaId?: string) => {
  const id = randomUUID()
  await e.ctx.bd.insert(t.solicitudes).values({ id, sistemaId: sistema, tipo: 'problema', detalle: 'Suena raro', creada: e.ctx.ahora(), ...(visitaId && { visitaId, estado: 'en_proceso' }) })
  return id
}
const estadoDe = async (id: string) => (await e.ctx.bd.select().from(t.solicitudes).where(eq(t.solicitudes.id, id)))[0]!.estado
const porValidar = (id: string) => e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion', enviada: e.ctx.ahora() }).where(eq(t.visitas.id, id))

describe('C1. Lo hecho sin señal entra aunque la oficina cambiara la visita', () => {
  it('cancelada mientras tanto: vuelve a estar en marcha, con todo, y la oficina ve por qué', async () => {
    const pide = await pedido(naco), v = await visitar(ana, { solicitudId: pide })
    await cancelar(v)
    expect(await estadoDe(pide)).toBe('enviada')
    expect((await e.pedir('GET', `/visitas/${v}`, { token: deAna })).estado).toBe(404)
    const { estados, enviada } = await todo(v, deAna)
    expect(estados).toEqual(BIEN)
    expect(enviada.id).toBe(v)
    const o = await ver(v)
    expect(o).toMatchObject({ estado: 'pendiente_validacion', cancelada: null, tecnico: 'Ana Demo', llego: { porque: 'cancelada', motivo: 'El cliente no puede', visitaId: null }, aparte: [], cambios: [] })
    expect(o.respuestas.resumen_cliente).toBe('Hecho sin señal')
    expect([o.fotos.length, o.hallazgos.map((h) => h.titulo)]).toEqual([1, ['Borne muy flojo']])
    // No la rechaza por lo que falte: se dice.
    expect(o.faltan!.length).toBeGreaterThan(0)
    expect(o.cierre).toMatchObject({ dicho: true, quien: 'Ana Demo', nota: 'Falta el fusible', resueltos: [], pendientes: [{ id: `solicitud:${pide}`, texto: 'Suena raro' }] })
    expect(await estadoDe(pide)).toBe('en_proceso')
    expect((await cerrar(v)).estado).toBe(200)
    expect(await estadoDe(pide)).toBe('enviada')
  })

  it('pasada a otro que ya había anotado: se guardan las dos, cada una con su nombre', async () => {
    const pide = await pedido(naco), v = await visitar(ana, { solicitudId: pide })
    await pasar(v, luis)
    expect((await responder(v, 'Lo de Luis', deLuis)).estado).toBe(200)
    const suyas = (await e.ctx.bd.select().from(t.hechosVisita).where(eq(t.hechosVisita.visitaId, v))).length
    const { estados, enviada } = await todo(v, deAna, 'Lo de Ana')
    expect(estados).toEqual(BIEN)
    expect(enviada.id).not.toBe(v)

    const [luego, aparte] = [await ver(v), await ver(enviada.id)]
    expect(luego).toMatchObject({ estado: 'en_curso', tecnico: 'Luis Demo', llego: null, respuestas: { resumen_cliente: 'Lo de Luis' }, fotos: [], hallazgos: [], aparte: [{ id: aparte.id, tecnico: 'Ana Demo', estado: 'pendiente_validacion' }] })
    expect(aparte).toMatchObject({ estado: 'pendiente_validacion', tecnico: 'Ana Demo', llego: { porque: 'reasignada', motivo: null, visitaId: v }, respuestas: { resumen_cliente: 'Lo de Ana' }, aparte: [{ id: v, tecnico: 'Luis Demo', estado: 'en_curso' }] })
    expect(aparte.fotos).toHaveLength(1)
    // Lo que marcó Ana es de su viaje: la de Luis no figura como terminada.
    const deCada = async (id: string) => (await e.ctx.bd.select().from(t.hechosVisita).where(eq(t.hechosVisita.visitaId, id))).map((h) => [h.que, h.tecnicoId === ana ? 'ana' : 'luis']).sort()
    expect((await deCada(v)).length).toBe(suyas)
    expect(await deCada(aparte.id)).toEqual([['llegue', 'ana'], ['salgo', 'ana'], ['termine', 'ana']])
    // Con el identificador de siempre, Ana lee la suya y Luis la suya.
    expect((await ver(v, deAna)).id).toBe(aparte.id)
    expect((await ver(v, deLuis)).id).toBe(v)
    // Y las dos se validan por separado: la de Ana no cierra la de Luis.
    expect((await cerrar(aparte.id, { resueltos: [`solicitud:${pide}`] })).estado).toBe(200)
    expect(await estadoDe(pide)).toBe('cerrada')
    expect((await ver(v)).estado).toBe('en_curso')
    await cancelar(v)
  })

  it('varios envíos a la vez abren una sola aparte, y repetirlos no duplica', async () => {
    const v = await visitar(ana), clienteId = randomUUID()
    await pasar(v, luis)
    const R = await Promise.all([responder(v, 'A', deAna), subir(v, 'antes_inversor', deAna, { clienteId }), e.pedir('POST', `/visitas/${v}/empezar`, { token: deAna })])
    expect(R.map((x) => x.estado)).toEqual([200, 200, 200])
    expect((await subir(v, 'antes_inversor', deAna, { clienteId })).cuerpo.id).toBe((R[1].cuerpo as Api.Foto).id)
    const aparte = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.aparteDe, v))
    expect(aparte).toHaveLength(1)
    // En la agenda de la oficina sale marcada.
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: admin })
    expect(semana.visitas.find((x) => x.id === aparte[0]!.id)?.llego).toMatchObject({ porque: 'reasignada', visitaId: v })
    await cancelar(v); await cancelar(aparte[0]!.id)
  })

  it('se la quitaron sin dársela a nadie: vuelve a ser suya', async () => {
    const v = await visitar(ana)
    await pasar(v, null)
    expect((await responder(v, 'La hice', deAna)).cuerpo).toMatchObject({ id: v, estado: 'en_curso', tecnico: 'Ana Demo', llego: { porque: 'reasignada', visitaId: null } })
    await cancelar(v)
  })

  it('ya enviada y cancelada por la oficina, una repetición tardía no la revive', async () => {
    const v = await visitar(ana)
    await porValidar(v); await cancelar(v)
    expect(await responder(v, 'Tarde', deAna)).toMatchObject({ estado: 409, cuerpo: { codigo: 'bloqueada' } })
    expect((await ver(v)).estado).toBe('cancelada')
  })

  it('con trabajo anotado, tampoco desde la agenda se le da a otro', async () => {
    const v = await visitar(ana)
    await responder(v, 'Empecé', deAna)
    const semana = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: admin }), { tipo: _t, informe: _i, soltada: _s, llego: _l, ...antes } = semana.visitas.find((x) => x.id === v)!
    const r = await e.pedir<{ codigo: string }>('POST', '/agenda/decisiones', { token: admin, cuerpo: { visitas: [{ antes, despues: { ...antes, tecnico: luis } }], ausencias: [], descartes: [], visto: {} } })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'empezada'])
    expect((await ver(v)).tecnico).toBe('Ana Demo')
    await cancelar(v)
  })
})

describe('I6. En una visita ajena no se escribe', () => {
  it('403 a quien tiene la casa asignada pero no va; 404 a quien no tiene que ver', async () => {
    const v = await visitar(ana), id = randomUUID()
    const suya = (await subir(v, 'antes_inversor', deAna)).cuerpo, cambio = randomUUID()
    const inversor = (await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: admin })).equipos.find((q) => q.tipo === 'inversor')!
    const retiro = { accion: 'retirado', equipoId: inversor.id, catalogoId: null, cantidad: 1, serie: null, nota: null }
    await e.ok('POST', `/visitas/${v}/cambios`, { token: deAna, cuerpo: { ...retiro, clienteId: cambio } })
    const intenta = async (token: string) => Object.fromEntries(await Promise.all(([
      ['PUT', `/visitas/${v}`, { programada: iso(48 * HORA) }], ['POST', `/visitas/${v}/empezar`, {}], ['PUT', `/visitas/${v}/preparacion`, { duracionMin: 60 }], ['PUT', `/visitas/${v}/respuestas`, { respuestas: { resumen_cliente: 'x' } }],
      ['PUT', `/visitas/${v}/campo`, { hecho: iso(), notas: { a: 'x' } }], ['POST', `/visitas/${v}/hallazgos`, { clienteId: id, tipo: 'averia', severidad: 'alta', titulo: 'x', descripcion: 'x' }],
      ['PUT', `/visitas/${v}/cambios`, []], ['POST', `/visitas/${v}/cambios`, retiro], ['DELETE', `/cambios/${cambio}`, undefined], ['DELETE', `/fotos/${suya.id}`, undefined], ['POST', `/visitas/${v}/enviar`, {}], ['POST', `/visitas/${v}/cancelar`, { motivo: 'Prueba' }],
    ] as const).map(async ([metodo, ruta, cuerpo]) => [`${metodo} ${ruta.replace(/[0-9a-f-]{36}/, ':id')}`, (await e.pedir(metodo, ruta, { token, cuerpo })).estado])))
    // Rafael atiende esta casa, pero la visita es de Ana.
    expect(Object.entries(await intenta(tecnico)).filter(([, x]) => x !== 403)).toEqual([])
    expect((await subir(v, 'antes_inversor', tecnico)).estado).toBe(403)
    expect(Object.entries(await intenta(deLuis)).filter(([, x]) => x !== 404)).toEqual([])
    expect(await ver(v)).toMatchObject({ estado: 'en_curso', respuestas: {}, cambios: [{ id: cambio }], fotos: [{ id: suya.id }], hallazgos: [] })
    await cancelar(v)
  })
})

describe('C2. Lo que dice el técnico manda sobre lo que se supone', () => {
  for (const [adelanto, como] of [[-1000, 'dentro del envío'], [2000, 'dentro del envío'], [-1000, 'después'], [2000, 'después'], [-1000, 'antes']] as const) {
    it(`«no quedó resuelto» ${como}, con el teléfono a ${adelanto} ms: la solicitud sigue abierta`, async () => {
      const v = await visitar(rafael), s = await pedido(naco, v)
      await completar(v)
      const dice = termine(v, { cuando: iso(adelanto), nota: 'Falta el fusible' })
      if (como === 'antes') expect((await marcar(dice)).estado).toBe(200)
      expect((await e.pedir('POST', `/visitas/${v}/enviar`, { token: tecnico, cuerpo: como === 'dentro del envío' ? { termine: dice } : undefined })).estado).toBe(200)
      if (como === 'después') {
        expect((await ver(v)).cierre).toMatchObject({ dicho: false, quien: null, nota: null, pendientes: [] })
        e.reloj.t += 400
        expect((await marcar(dice)).estado).toBe(200)
      }
      expect((await ver(v)).cierre).toMatchObject({ dicho: true, quien: 'Rafael Demo', nota: 'Falta el fusible', resueltos: [], pendientes: expect.arrayContaining([{ id: `solicitud:${s}`, texto: 'Suena raro' }]) })
      expect(await e.ctx.bd.select().from(t.hechosVisita).where(and(eq(t.hechosVisita.visitaId, v), eq(t.hechosVisita.que, 'termine')))).toHaveLength(1)
      expect((await cerrar(v)).estado).toBe(200)
      expect(await estadoDe(s)).toBe('enviada')
      expect((await ver(v, cliente)).cierre).toBeUndefined()
    })
  }

  it('si la oficina cierra antes de que llegue, se vuelve a abrir lo que dejó; si ella lo decidió, no', async () => {
    for (const decide of [false, true]) {
      const v = await visitar(rafael), s = await pedido(naco, v)
      await completar(v)
      await e.ok('POST', `/visitas/${v}/enviar`, { token: tecnico })
      expect((await cerrar(v, decide ? { resueltos: [`solicitud:${s}`] } : {})).estado).toBe(200)
      expect(await estadoDe(s)).toBe('cerrada')
      expect((await marcar(termine(v, { nota: 'Falta el fusible' }))).estado).toBe(200)
      expect(await estadoDe(s)).toBe(decide ? 'cerrada' : 'enviada')
      expect((await ver(v)).cierre!.quien).toBe(decide ? 'La oficina' : 'Rafael Demo')
    }
  })

  it('si lo dice dos veces vale lo último, en el orden que llegue', async () => {
    for (const alReves of [false, true]) {
      const v = await visitar(rafael), s = await pedido(naco, v)
      const antes = termine(v, { cuando: iso(-5 * MIN), resueltos: [`solicitud:${s}`] }), luego = termine(v, { cuando: iso(-MIN), nota: 'Volvió a fallar' })
      for (const h of alReves ? [luego, antes, luego] : [antes, luego, antes]) expect((await marcar(h)).estado).toBe(200)
      const quedan = await e.ctx.bd.select().from(t.hechosVisita).where(eq(t.hechosVisita.visitaId, v))
      expect(quedan.map((h) => h.id)).toEqual([luego.id])
      await cancelar(v)
    }
  })

  it('m2. repetir el envío con su «terminé» contesta igual, también con la visita ya cerrada', async () => {
    const v = await visitar(rafael), cuerpo = { termine: termine(v) }
    await completar(v)
    const envia = () => e.pedir<Api.Visita>('POST', `/visitas/${v}/enviar`, { token: tecnico, cuerpo })
    expect((await envia()).cuerpo.estado).toBe('pendiente_validacion')
    expect((await envia()).estado).toBe(200)
    expect((await cerrar(v)).estado).toBe(200)
    expect(await envia()).toMatchObject({ estado: 200, cuerpo: { estado: 'cerrada' } })
    // Sin él, como siempre.
    expect(await e.pedir('POST', `/visitas/${v}/enviar`, { token: tecnico })).toMatchObject({ estado: 409, cuerpo: { codigo: 'bloqueada' } })
    expect((await e.pedir('POST', `/visitas/${v}/enviar`, { token: tecnico, cuerpo: { termine: termine(randomUUID()) } })).estado).toBe(400)
  })
})

describe('I5. Solo se da por resuelto lo de esa casa', () => {
  it('ni lo de otra ni lo que no existe se cierra, y la visita sí', async () => {
    const v = await visitar(rafael), ajena = await pedido(gazcue), suya = await pedido(naco)
    await abrirAlerta(e.ctx, gazcue, { codigo: 'falla.E031', clase: 'equipo', gravedad: 'critica', titulo: 'x', detalle: '', accion: 'contactar', asunto: 'falla_equipo', tecnico: null }, e.ctx.ahora())
    const alerta = async () => (await e.ctx.bd.select().from(t.alertas).where(and(eq(t.alertas.sistemaId, gazcue), eq(t.alertas.codigo, 'falla.E031'))))[0]!
    const malos = [`solicitud:${ajena}`, `alerta:${(await alerta()).id}`, 'solicitud:abc', 'solicitud', `mantenimiento:${gazcue}:2026-12-26`]
    expect((await marcar(termine(v, { resueltos: [...malos, `solicitud:${suya}`] }))).estado).toBe(200)
    const [h] = await e.ctx.bd.select().from(t.hechosVisita).where(eq(t.hechosVisita.visitaId, v))
    expect(h!.resueltos).toEqual([`solicitud:${suya}`])
    // Lo que se hubiera guardado antes de comprobarlo tampoco pasa.
    await e.ctx.bd.update(t.hechosVisita).set({ resueltos: [...malos, `solicitud:${suya}`] }).where(eq(t.hechosVisita.visitaId, v))
    await porValidar(v)
    expect((await cerrar(v)).estado).toBe(200)
    expect([await estadoDe(ajena), await estadoDe(suya), (await alerta()).hasta]).toEqual(['enviada', 'cerrada', null])
    expect((await e.pedir('GET', '/agenda', { token: admin })).estado).toBe(200)
  })
})

describe('I7. Las notas del técnico no se publican', () => {
  it('ni la del cambio ni las de la hoja llegan al cliente, tampoco por la ficha del equipo', async () => {
    const v = await visitar(rafael), s = await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: tecnico }), inv = s.equipos.find((x) => x.tipo === 'inversor')!
    await e.ok('POST', `/visitas/${v}/cambios`, { token: tecnico, cuerpo: { accion: 'reemplazado', equipoId: inv.id, catalogoId: inv.catalogoId, cantidad: 1, serie: 'X1', nota: 'NOTA-INTERNA' } })
    await e.ok('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { 'terminales_ok:nota': 'NOTA-INTERNA', resumen_cliente: 'Para usted' } } })
    await porValidar(v)
    await cerrar(v, { resumen: 'Para usted' })
    const nuevo = (await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: tecnico })).equipos.find((x) => x.tipo === 'inversor')!
    const rutas = [`/visitas/${v}`, `/sistemas/${naco}`, `/sistemas/${naco}/ficha`, `/sistemas/${naco}/historial`, `/equipos/${nuevo.id}`]
    const llega = async (token: string) => (await Promise.all(rutas.map((r) => e.ok('GET', r, { token })))).map((x) => JSON.stringify(x).includes('NOTA-INTERNA'))
    expect(await llega(cliente)).toEqual(rutas.map(() => false))
    expect((await llega(tecnico))[0]).toBe(true)
    expect(await ver(v, cliente)).toMatchObject({ resumen: 'Para usted', respuestas: { resumen_cliente: 'Para usted' } })
  })
})

describe('I8. Lo que se empezó hace rato no se rellena con lo de ahora', () => {
  const lee = (pv: number, soc: number) => guardarLectura(e.ctx, naco, new Date(e.reloj.t), 'emulado', { 'pv.potencia': pv, 'pv.1.corriente': pv / 300, 'pv.1.tension': 300, 'bateria.soc': soc, 'red.tension': 121, 'red.frecuencia': 60, 'carga.potencia': 900 }, [])
  it('usa la lectura de esa hora, luego la media de su tramo, o nada', async () => {
    const mediodia = Date.parse('2026-12-28T16:02:00Z'), llegada = new Date(mediodia).toISOString()
    e.reloj.t = mediodia - 30_000; await lee(3000, 80)
    e.reloj.t = mediodia + 60_000; await lee(3200, 81)
    e.reloj.t = Date.parse('2026-12-29T01:00:00Z'); await lee(0, 33)
    const empieza = async (cuando?: string) => { const v = await visitar(rafael), x = await e.ok<Api.Visita>('POST', `/visitas/${v}/empezar`, { token: tecnico, cuerpo: cuando ? { cuando } : undefined }); return { v, x } }

    const a = await empieza(llegada)
    expect(a.x.lecturaInversor).toMatchObject({ ts: new Date(mediodia - 30_000).toISOString(), valores: { 'pv.potencia': 3000, 'bateria.soc': 80 } })
    expect(a.x.delInversor!.length).toBeGreaterThan(0)
    const [llego] = await e.ctx.bd.select().from(t.hechosVisita).where(eq(t.hechosVisita.visitaId, a.v)), [fila] = await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.id, a.v))
    expect([llego!.cuando.toISOString(), fila!.empezada!.toISOString()]).toEqual([llegada, llegada])
    // Terminó a la una y subió de noche: la visita duró una hora.
    await e.ok('POST', '/agenda/hechos', { token: tecnico, cuerpo: termine(a.v, { cuando: new Date(mediodia + HORA).toISOString() }) })
    await porValidar(a.v); await cerrar(a.v)
    const h = await e.ok<{ hechos: Api.Hecho[] }>('GET', `/sistemas/${naco}/historial?tipos=visita`, { token: admin })
    expect(JSON.stringify(h)).toContain('"duracionMin":60')

    // Sin las lecturas sueltas, que se guardan tres días, queda el tramo.
    await e.ctx.bd.delete(t.crudo).where(eq(t.crudo.sistemaId, naco))
    const b = await empieza(llegada)
    expect(b.x.lecturaInversor!.valores).toMatchObject({ 'pv.potencia': 3100, 'bateria.soc': 80.5 })
    // De esa hora no hay nada: no se inventa.
    const c = await empieza(new Date(mediodia - 3 * HORA).toISOString())
    expect([c.x.lecturaInversor, c.x.delInversor, c.x.respuestas]).toEqual([null, null, {}])
    // La de ahora, y una hora futura cuenta como ahora.
    for (const x of [await empieza(), await empieza(iso(HORA))]) expect(x.x.lecturaInversor!.valores['bateria.soc']).toBe(33)
  })
})

describe('Repetidos y tardíos', () => {
  it('I9. la foto lleva cuándo se hizo y, aparte, cuándo llegó', async () => {
    const v = await visitar(rafael), hace = iso(-5 * HORA)
    const de = async (tomada?: string) => { const { tomada: x, recibida } = (await subir(v, 'antes_inversor', tecnico, tomada === undefined ? {} : { tomada })).cuerpo; return [x, recibida] }
    expect(await de(hace)).toEqual([hace, iso()])
    // Futura, ilegible o sin decir: la de llegada. La foto no se pierde por eso.
    for (const mala of [iso(HORA), 'ayer', undefined]) expect(await de(mala)).toEqual([iso(), iso()])
    await cancelar(v)
  })
  it('m1. quitar dos veces una foto o un cambio contesta bien; uno que nunca existió, no', async () => {
    const v = await visitar(rafael), f = (await subir(v, 'antes_inversor', tecnico)).cuerpo, clienteId = randomUUID()
    const panel = (await e.ok<Api.Sistema>('GET', `/sistemas/${naco}`, { token: tecnico })).equipos.find((x) => x.tipo === 'panel')!
    await e.ok('POST', `/visitas/${v}/cambios`, { token: tecnico, cuerpo: { clienteId, accion: 'retirado', equipoId: panel.id, catalogoId: null, cantidad: 1, serie: null, nota: null } })
    for (const ruta of [`/fotos/${f.id}`, `/cambios/${clienteId}`]) {
      for (let i = 0; i < 2; i++) expect((await e.pedir('DELETE', ruta, { token: tecnico })).estado).toBe(200)
      expect((await e.pedir('DELETE', ruta, { token: deLuis })).estado).toBe(404)
    }
    expect((await e.pedir('DELETE', `/fotos/${randomUUID()}`, { token: tecnico })).estado).toBe(404)
    await cancelar(v)
  })
  it('m3. una respuesta vieja que sale tarde no pisa la nueva, ni devuelve la que se borró', async () => {
    const v = await visitar(rafael), pon = async (x: string | null, ms: number) => (await e.ok<Api.Visita>('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { resumen_cliente: x }, hecho: iso(ms) } })).respuestas.resumen_cliente
    expect(await pon('A las 11', -HORA)).toBe('A las 11')
    expect(await pon('A las 10, en la tableta', -2 * HORA)).toBe('A las 11')
    expect(await pon(null, -30 * MIN)).toBeUndefined()
    expect(await pon('A las 11 y pico', -45 * MIN)).toBeUndefined()
    expect(await pon('Ahora', 0)).toBe('Ahora')
    await cancelar(v)
  })
})
