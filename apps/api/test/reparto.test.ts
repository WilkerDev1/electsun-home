/** La agenda del equipo por la API: lo que ve y decide la oficina, lo que marca el técnico y lo que responde el cliente. Las reglas se prueban en `packages/agenda`. */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { jornada, porAgendar, type Agenda } from '@electsun/agenda'
import type { Api } from '@electsun/contratos'
import { abrirAlerta, cerrarAlerta } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const naco = idDemo('casa-hibrida'), gazcue = idDemo('casa-inyeccion'), finca = idDemo('casa-deye')
const rafael = idDemo('tecnico'), yeison = randomUUID()
// Lunes, 8 de la mañana en Santo Domingo.
const LUNES = Date.parse('2027-01-11T12:00:00Z'), HOY = '2027-01-11', MARTES = '2027-01-12', MIERCOLES = '2027-01-13'
let e: Entorno
let admin: string, tecnico: string, otro: string, cliente: string

beforeAll(async () => {
  e = await crearEntorno({ ahora: new Date(LUNES).toISOString() })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  await e.ctx.bd.insert(t.usuarios).values({ id: yeison, nombre: 'Yeison Demo', correo: 'yeison@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  otro = (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: 'yeison@demo.electsun.test', clave: CLAVE } })).token
})
afterAll(() => e.cerrar())
/** Cada prueba empieza el lunes a las 8, sin visitas abiertas ni avisos. */
beforeEach(async () => {
  e.reloj.t = LUNES
  await e.ctx.bd.delete(t.visitas).where(eq(t.visitas.estado, 'programada'))
  await e.ctx.bd.delete(t.visitas).where(eq(t.visitas.estado, 'cancelada'))
  for (const tabla of [t.hechosVisita, t.ausencias, t.descartes, t.solicitudes, t.alertas]) await e.ctx.bd.delete(tabla)
})

const hora = (h: string, dia = HOY) => Date.parse(`${dia}T${h}:00-04:00`)
const semana = (desde?: string) => e.ok<Api.SemanaDeAgenda>('GET', `/agenda${desde ? `?desde=${desde}` : ''}`, { token: admin })
const fila = async (casa: string) => (await semana()).porAgendar.find((f) => f.casa === casa)
const proponer = (casa: string) => e.ok<Api.Opcion[]>('POST', '/agenda/propuestas', { token: admin, cuerpo: { casa } })
const remediar = (cuerpo: Api.Problema) => e.ok<Api.Opcion[]>('POST', '/agenda/remedios', { token: admin, cuerpo })
const decidir = (decision: Api.Decision) => e.pedir<Api.Decidida & { codigo: string }>('POST', '/agenda/decisiones', { token: admin, cuerpo: decision })
const aceptar = async (decision: Api.Decision) => {
  const r = await decidir(decision)
  expect([r.estado, r.cuerpo.codigo]).toEqual([200, undefined])
  return r.cuerpo.deshacer
}
const alertar = (casa: string, x: Partial<Parameters<typeof abrirAlerta>[2]> = {}, desde = e.ctx.ahora()) =>
  abrirAlerta(e.ctx, casa, { codigo: 'falla.E031', clase: 'equipo', gravedad: 'critica', titulo: 'Bus over voltage', detalle: '', accion: 'contactar', asunto: 'falla_equipo', tecnico: null, ...x }, desde)
/** Una solicitud de esa casa, y la visita puesta donde se diga. */
const pedir = async (casa: string, detalle = 'Suena raro') => {
  const id = randomUUID()
  await e.ctx.bd.insert(t.solicitudes).values({ id, sistemaId: casa, tipo: 'problema', detalle, creada: e.ctx.ahora() })
  return `solicitud:${id}`
}
const poner = async (casa: string, dia = MARTES, quien = rafael, antesDe: string | null = null) => {
  const { opcion } = await e.ok<Api.Puesta>('POST', '/agenda/poner', { token: admin, cuerpo: { casa, tecnico: quien, dia, antesDe } })
  await aceptar(opcion.decision)
  return opcion.visita!
}
const detallar = (visita: string, cuerpo: Api.EntradaDetalleVisita) => e.ok<Api.Decidida>('PUT', `/agenda/visitas/${visita}`, { token: admin, cuerpo })
const marcar = (visita: string, que: Api.EntradaHecho['que'], x: Partial<Api.EntradaHecho> = {}, token = tecnico) =>
  e.pedir('POST', '/agenda/hechos', { token, cuerpo: { id: randomUUID(), visita, que, cuando: new Date(e.reloj.t).toISOString(), ...x } })
const mia = (token = tecnico) => e.ok<Api.MiAgenda>('GET', '/agenda/mia', { token })
const suya = () => e.ok<Api.ProximaDelCliente>('GET', `/sistemas/${naco}/visita`, { token: cliente })
const puesta = async (visita: string, desde?: string) => (await semana(desde)).visitas.find((v) => v.id === visita)
const paradaDe = async (visita: string, desde?: string) => (await semana(desde)).jornadas.flatMap((j) => j.paradas.map((p) => ({ ...p, dia: j.dia, tecnico: j.tecnico }))).find((p) => p.visita === visita)
const cerrarInforme = async (visita: string, resueltos?: string[]) => {
  await e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion', enviada: e.ctx.ahora() }).where(eq(t.visitas.id, visita))
  return e.ok<Api.Visita>('POST', `/visitas/${visita}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud: null, motivo: null, ...(resueltos && { resueltos }) } })
}

describe('la oficina', () => {
  it('ve la semana desde el lunes, con quien trabaja, los feriados y lo que espera', async () => {
    const motivo = await pedir(naco)
    const x = await semana()
    expect(x).toMatchObject({ hoy: HOY, zona: 'America/Santo_Domingo' })
    expect([x.dias[0]!.dia, x.dias.length, x.dias.every((d) => d.feriado === null)]).toEqual([HOY, 7, true])
    expect((await semana('2027-01-18')).dias.find((d) => d.feriado)).toEqual({ dia: '2027-01-21', feriado: expect.stringContaining('Altagracia') })
    expect(x.tecnicos).toEqual([
      { id: rafael, nombre: 'Rafael Demo', base: null, semana: null, trabaja: true }, { id: yeison, nombre: 'Yeison Demo', base: null, semana: null, trabaja: true },
    ])
    expect(x.jornadas).toHaveLength(14)
    expect(x.porAgendar.find((f) => f.casa === naco)).toMatchObject({ visita: null, grave: false, minutos: 120, vuelve: null, motivos: [{ id: motivo, tipo: 'solicitud', texto: 'Suena raro' }] })
    // La fila trae con qué pintarla: de quién es la casa y a qué teléfono se llama.
    expect(x.casas.find((c) => c.id === naco)).toMatchObject({ nombre: 'Villa Naco', cliente: expect.any(String), sector: 'Naco', instalo: rafael })
  })

  it('acepta una propuesta, se ve en todas partes a la vez, y se deshace y se rehace', async () => {
    const motivo = await pedir(naco)
    const opciones = await proponer(naco)
    expect(opciones.length).toBeGreaterThan(0)
    expect((await semana()).visitas).toEqual([])
    const { decision, visita, llega } = opciones[0]!, nueva = decision.visitas[0]!.despues!
    const atras = await aceptar(decision)

    expect(await fila(naco)).toBeUndefined()
    expect(await paradaDe(visita!, nueva.dia!)).toMatchObject({ dia: nueva.dia, tecnico: nueva.tecnico, estado: 'puesta', llega })
    expect(await suya()).toMatchObject({ toca: null, visita: { id: visita, dia: nueva.dia, dicho: null, confirmada: false, motivos: ['Suena raro'], llega: null } })
    const lista = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${naco}/visitas`, { token: admin })
    // La app de antes sigue leyendo `programada`: ahora es la hora calculada.
    expect(lista[0]).toMatchObject({ id: visita, estado: 'programada', tipo: 'correctiva', dia: nueva.dia, programada: new Date(hora('00:00', nueva.dia!) + llega! * 60_000).toISOString() })
    expect((await e.ok<Api.Solicitud[]>('GET', `/sistemas/${naco}/solicitudes`, { token: cliente }))[0]).toMatchObject({ estado: 'en_proceso', visitaId: visita })

    const adelante = await aceptar(atras)
    expect((await fila(naco))!.motivos.map((m) => m.id)).toEqual([motivo])
    expect((await suya()).visita).toBeNull()
    expect((await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${naco}/visitas`, { token: admin })).filter((v) => v.estado !== 'cerrada')).toEqual([])
    expect((await e.ok<Api.Solicitud[]>('GET', `/sistemas/${naco}/solicitudes`, { token: cliente }))[0]!.estado).toBe('enviada')

    await aceptar(adelante)
    expect((await puesta(visita!))).toMatchObject({ id: visita, dia: nueva.dia, tecnico: nueva.tecnico, cancelada: null })
  })

  it('no guarda lo que se decidió sobre algo que ya cambió, ni a quien no existe', async () => {
    await pedir(naco)
    const [a, b] = [(await proponer(naco))[0]!, (await proponer(naco))[0]!]
    await aceptar(a.decision)
    const r = await decidir(b.decision)
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'cambio'])
    expect((await semana(a.decision.visitas[0]!.despues!.dia!)).visitas.filter((v) => v.casa === naco)).toHaveLength(1)

    const v = (await puesta(a.visita!))!, { tipo: _t, informe: _i, ...suelta } = v
    const inventado = await decidir({ visitas: [{ antes: suelta, despues: { ...suelta, tecnico: randomUUID() } }], ausencias: [], descartes: [], visto: {} })
    expect([inventado.estado, inventado.cuerpo.codigo]).toEqual([400, 'datos_invalidos'])
    expect((await e.pedir('POST', '/agenda/propuestas', { token: admin, cuerpo: { casa: randomUUID() } })).estado).toBe(404)
  })

  it('arrastra delante de otra, y enseña cómo queda el día antes de guardar', async () => {
    await pedir(naco); await pedir(gazcue)
    const primera = await poner(naco)
    const { opcion, jornada: queda } = await e.ok<Api.Puesta>('POST', '/agenda/poner', { token: admin, cuerpo: { casa: gazcue, tecnico: rafael, dia: MARTES, antesDe: primera } })
    expect(queda.paradas.map((p) => p.visita)).toEqual([opcion.visita, primera])
    expect((await semana()).jornadas.find((j) => j.tecnico === rafael && j.dia === MARTES)!.paradas.map((p) => p.visita)).toEqual([primera])
    await aceptar(opcion.decision)
    expect((await semana()).jornadas.find((j) => j.tecnico === rafael && j.dia === MARTES)).toEqual(queda)
    const pasado = await e.pedir('POST', '/agenda/poner', { token: admin, cuerpo: { casa: gazcue, tecnico: rafael, dia: '2027-01-08' } })
    expect([pasado.estado, pasado.cuerpo.codigo]).toEqual([409, 'no_se_puede'])
  })

  it('un técnico no viene: reparte su día con la misma decisión, y al deshacer vuelve todo', async () => {
    await pedir(naco); await pedir(gazcue)
    const visitas = [await poner(naco), await poner(gazcue)]
    const ausencia = { id: randomUUID(), tecnico: rafael, desde: MARTES, hasta: MARTES }
    const [reparto] = await remediar({ que: 'no_viene', ausencia })
    expect(reparto!.consecuencia.mueve.map((m) => m.visita).sort()).toEqual([...visitas].sort())
    const atras = await aceptar(reparto!.decision)
    const x = await semana()
    expect(x.ausencias).toEqual([ausencia])
    expect(x.jornadas.filter((j) => j.dia === MARTES).map((j) => [j.tecnico, j.paradas.length, j.turno === null])).toEqual([[rafael, 0, true], [yeison, 2, false]])
    expect((await mia(otro)).visitas.map((v) => v.id).sort()).toEqual([...visitas].sort())
    expect((await mia()).visitas).toEqual([])
    await aceptar(atras)
    expect((await semana()).ausencias).toEqual([])
    expect((await mia()).visitas).toHaveLength(2)
  })

  it('una urgencia dice a quién corre, y cancelar devuelve la casa a la lista con su porqué', async () => {
    await pedir(gazcue)
    const puestaHoy = await poner(gazcue, HOY)
    await alertar(naco)
    expect(await fila(naco)).toMatchObject({ grave: true, motivos: [{ tipo: 'alerta', grave: true }] })
    const [ya] = await remediar({ que: 'urgencia', casa: naco })
    expect(ya!.decision.visitas[0]!.despues!.dia).toBe(HOY)
    await aceptar(ya!.decision)

    const [fuera] = await remediar({ que: 'cancela', visita: puestaHoy, porque: 'Está de viaje' })
    await aceptar(fuera!.decision)
    expect(await fila(gazcue)).toMatchObject({ visita: null, vuelve: { visita: puestaHoy, dia: HOY, porque: 'cancelada' } })
    expect(await e.ok('GET', `/visitas/${puestaHoy}`, { token: admin })).toMatchObject({ estado: 'cancelada', cancelada: { motivo: 'Está de viaje' } })
  })

  it('descarta un motivo con su nota: el mantenimiento pasa al siguiente en todas partes, y se recupera', async () => {
    const vence = async () => (await e.ok<Api.FichaSistema>('GET', `/sistemas/${naco}/ficha`, { token: admin })).mantenimientoVence
    // El de Villa Naco toca el 12 de febrero: a dos semanas ya está en la lista.
    e.reloj.t = Date.parse('2027-02-01T12:00:00Z')
    const [m] = (await fila(naco))!.motivos
    expect([m!.id, await vence()]).toEqual([`mantenimiento:${naco}:2027-02-12`, '2027-02-12'])
    const o = await e.ok<Api.Opcion>('POST', '/agenda/descartar', { token: admin, cuerpo: { casa: naco, motivos: [m!.id], nota: 'Lo hace por su cuenta' } })
    expect((await fila(naco))!.motivos).toHaveLength(1)
    await aceptar(o.decision)
    expect([await fila(naco), await vence()]).toEqual([undefined, '2027-08-12'])
    expect((await suya())).toEqual({ visita: null, toca: '2027-08-12' })
    const [fuera] = await e.ctx.bd.select().from(t.descartes)
    expect(fuera).toMatchObject({ sistemaId: naco, nota: 'Lo hace por su cuenta', quien: expect.stringContaining('Demo') })
    await aceptar({ visitas: [], ausencias: [], descartes: [{ antes: { id: fuera!.id, casa: naco, cuando: fuera!.cuando.getTime(), quien: fuera!.quien, nota: fuera!.nota }, despues: null }], visto: {} })
    expect(await vence()).toBe('2027-02-12')
  })

  it('una solicitud descartada sigue abierta, con su nota, hasta que la oficina la contesta', async () => {
    const motivo = await pedir(naco)
    await aceptar((await e.ok<Api.Opcion>('POST', '/agenda/descartar', { token: admin, cuerpo: { casa: naco, motivos: [motivo], nota: 'Se resolvió por teléfono' } })).decision)
    expect((await semana()).descartes).toMatchObject([{ id: motivo, casa: naco, nota: 'Se resolvió por teléfono', texto: 'Suena raro' }])
    expect(await e.ok('POST', `/solicitudes/${motivo.split(':')[1]}/atender`, { token: admin, cuerpo: { nota: 'Quedó funcionando.' } })).toMatchObject({ estado: 'cerrada' })
    expect((await semana()).descartes).toEqual([])
  })

  it('anota lo que se le dijo al cliente, cuánto tarda y quién más va, sin mover a nadie', async () => {
    await pedir(naco)
    const v = await poner(naco)
    await detallar(v, { dicho: { desde: 540, hasta: 660 }, minutos: 45, acompanan: [yeison] })
    await detallar(v, { confirmada: true })
    expect(await puesta(v)).toMatchObject({ dicho: { desde: 540, hasta: 660 }, minutos: 45, acompanan: [yeison], confirmada: { cuando: LUNES, quien: expect.any(String) } })
    // Quien acompaña lo ve en su día y puede abrir la casa.
    expect((await mia(otro)).visitas).toMatchObject([{ id: v, con: ['Rafael Demo'], confirmada: true }])
    expect((await e.pedir('GET', `/sistemas/${naco}`, { token: otro })).estado).toBe(200)
    // Otra hora es otra pregunta.
    const { deshacer } = await detallar(v, { dicho: { desde: 720, hasta: 1080 } })
    expect((await puesta(v))!.confirmada).toBeNull()
    await aceptar(deshacer)
    expect(await puesta(v)).toMatchObject({ dicho: { desde: 540, hasta: 660 }, confirmada: { cuando: LUNES } })
    await detallar(v, { acompanan: [] })
    expect((await e.pedir('GET', `/sistemas/${naco}`, { token: otro })).estado).toBe(404)
  })

  it('de dónde sale cada técnico y cuándo trabaja cambian lo que se propone', async () => {
    await pedir(naco)
    const v = await poner(naco)
    expect((await paradaDe(v))!.km).toBeNull()
    const ajustar = (cuerpo: Api.EntradaTecnicoAgenda) => e.ok<Api.TecnicoDeAgenda>('PUT', `/agenda/tecnicos/${rafael}`, { token: admin, cuerpo })
    const soloLunes = [null, { desde: 480, hasta: 1080 }, null, null, null, null, null]
    expect(await ajustar({ base: { latitud: 18.5, longitud: -69.99 } })).toMatchObject({ base: { latitud: 18.5, longitud: -69.99 }, semana: null })
    expect((await paradaDe(v))!.km).toBeGreaterThan(5)
    expect(await ajustar({ semana: soloLunes })).toMatchObject({ base: { latitud: 18.5 }, semana: soloLunes })
    expect((await semana()).avisos).toMatchObject([{ que: 'no_trabaja', visita: v, tecnico: rafael, dia: MARTES }])
    await ajustar({ base: null, semana: null })
    expect((await semana()).avisos).toEqual([])
    expect((await e.pedir('PUT', `/agenda/tecnicos/${idDemo('cliente')}`, { token: admin, cuerpo: {} })).estado).toBe(404)
  })

  it('los textos salen redactados, con el enlace al WhatsApp del cliente', async () => {
    await pedir(naco)
    const v = await poner(naco)
    const suTexto = await e.ok<Api.TextoWhatsapp>('GET', `/agenda/textos/tecnico?tecnico=${rafael}&dia=${MARTES}`, { token: admin })
    expect(suTexto.texto).toMatch(/Martes 12 de enero.*Rafael[\s\S]*Villa Naco[\s\S]*Suena raro[\s\S]*Llevar: /)
    expect(suTexto.whatsapp).toMatch(/^https:\/\/wa\.me\/\?text=/)
    const x = await e.ok<Api.TextoWhatsapp>('GET', `/agenda/textos/cliente?visita=${v}`, { token: admin })
    expect(x.texto).toContain('Mañana, martes 12 de enero, pasa Rafael')
    // Sin tramo dicho, no se le promete ninguna hora.
    expect(x.texto).not.toMatch(/\d (am|pm)/)
    expect(decodeURIComponent(x.whatsapp.split('text=')[1]!)).toBe(x.texto)
  })
})

describe('el técnico', () => {
  it('recibe su día y con qué rehacerlo sin señal: el mismo cálculo da lo mismo', async () => {
    await pedir(naco); await pedir(gazcue); await pedir(finca)
    const [a, b] = [await poner(naco, HOY), await poner(gazcue, HOY)]
    await poner(finca, HOY, yeison)
    const x = await mia()
    expect(x.dias[0]!.paradas.map((p) => p.visita)).toEqual([a, b])
    expect(x.visitas).toMatchObject([{ id: expect.any(String), contacto: expect.anything(), llevar: expect.any(Array) }, {}])
    const enElTelefono = x.agenda as unknown as Agenda
    expect(jornada(enElTelefono, rafael, HOY)).toEqual(x.dias[0])
    expect(porAgendar(enElTelefono)).toEqual([])
    // Nada de la casa de otro.
    expect(JSON.stringify(x)).not.toContain(finca)

    // Marca sin señal, y al volver el servidor dice lo mismo que calculó él.
    e.reloj.t = hora('10:40')
    const hechos = [['llegue', '08:20'], ['termine', '10:10'], ['salgo', '10:12']].map(([que, h], n) => ({
      id: randomUUID(), visita: n < 2 ? a : b, que: que as Api.EntradaHecho['que'], cuando: new Date(hora(h!)).toISOString(), ...(que === 'termine' && { resueltos: x.dias[0]!.paradas[0]!.motivos.map((m) => m.id) }),
    }))
    const alli = jornada({ ...enElTelefono, ahora: e.reloj.t, hechos: hechos.map((h) => ({ ...h, tecnico: rafael, cuando: Date.parse(h.cuando) })) }, rafael, HOY)
    // Desordenados y dos veces.
    for (const h of [...hechos.slice().reverse(), ...hechos]) expect((await e.pedir('POST', '/agenda/hechos', { token: tecnico, cuerpo: h })).estado).toBe(200)
    expect((await mia()).dias[0]).toEqual(alli)
    expect(alli.paradas.map((p) => [p.estado, p.real.llega])).toEqual([['terminada', true], ['en_camino', false]])
    expect(await e.ctx.bd.select().from(t.hechosVisita)).toHaveLength(3)
  })

  it('lo que no resolvió vuelve a la lista, y la oficina lo ve', async () => {
    const [uno, dos] = [await pedir(naco, 'Suena raro'), await pedir(naco, 'No carga la batería')]
    const v = await poner(naco, HOY)
    await marcar(v, 'llegue')
    e.reloj.t = hora('09:30')
    expect((await marcar(v, 'termine')).estado).toBe(400)
    await marcar(v, 'termine', { resueltos: [uno!], nota: 'Falta un fusible de 200 A' })
    expect(await fila(naco)).toMatchObject({ visita: null, motivos: [{ id: dos }], vuelve: { visita: v, dia: HOY, porque: 'a_medias', nota: 'Falta un fusible de 200 A' } })
    const otra = (await proponer(naco))[0]!
    expect(otra.decision.visitas[0]!.despues!.sigue).toBe(v)
  })

  it('no había nadie: vuelve con la visita intacta, y una equivocación se borra', async () => {
    await pedir(naco)
    const v = await poner(naco, HOY), id = randomUUID()
    await marcar(v, 'nadie', { id })
    expect(await fila(naco)).toMatchObject({ visita: v, vuelve: { porque: 'nadie', dia: HOY } })
    expect((await e.pedir('DELETE', `/agenda/hechos/${id}`, { token: otro })).estado).toBe(404)
    for (let n = 0; n < 2; n++) expect((await e.pedir('DELETE', `/agenda/hechos/${id}`, { token: tecnico })).estado).toBe(200)
    expect(await fila(naco)).toBeUndefined()
  })

  it('se queda más rato: lo dice, y lo de detrás se corre solo', async () => {
    await pedir(naco); await pedir(gazcue)
    const v = await poner(naco, HOY), luego = await poner(gazcue, HOY)
    await marcar(v, 'llegue')
    const antes = (await paradaDe(luego))!.llega
    await e.ok('PUT', `/visitas/${v}/preparacion`, { token: tecnico, cuerpo: { duracionMin: 180 } })
    expect(await paradaDe(v)).toMatchObject({ estado: 'en_curso', termina: 480 + 180 })
    expect((await paradaDe(luego))!.llega).toBe(antes + 60)
  })

  it('hoy no puede seguir: lo que le faltaba vuelve a la oficina, y lo que hizo se queda', async () => {
    await pedir(naco); await pedir(gazcue); await pedir(finca)
    const [a, b, c] = [await poner(naco, HOY), await poner(gazcue, HOY), await poner(finca, MARTES)]
    await marcar(a, 'llegue')
    const ausencia = { id: randomUUID(), desde: HOY, hasta: HOY }
    for (let n = 0; n < 2; n++) expect((await e.pedir('POST', '/agenda/no-puedo', { token: tecnico, cuerpo: ausencia })).estado).toBe(200)
    const x = await semana()
    expect(x.ausencias).toEqual([{ ...ausencia, tecnico: rafael }])
    expect(x.porAgendar.map((f) => f.visita)).toEqual([b])
    expect(x.jornadas.filter((j) => j.tecnico === rafael).flatMap((j) => j.paradas.map((p) => [p.visita, p.estado]))).toEqual([[a, 'en_curso'], [c, 'puesta']])
  })

  it('al decir que no puede cuenta por qué, y la oficina lo ve en cada visita que vuelve', async () => {
    await pedir(naco); await pedir(gazcue)
    const [a, b] = [await poner(naco, HOY), await poner(gazcue, HOY, yeison)]
    const ausencia = { id: randomUUID(), desde: HOY, hasta: HOY, nota: 'Se dañó la camioneta' }
    for (let n = 0; n < 2; n++) expect((await e.pedir('POST', '/agenda/no-puedo', { token: tecnico, cuerpo: ausencia })).estado).toBe(200)
    const x = await semana()
    expect(x.ausencias).toEqual([{ ...ausencia, tecnico: rafael }])
    expect(x.visitas.map((v) => [v.id, v.soltada?.motivo ?? null, v.soltada?.dia ?? null]).sort()).toEqual([[a, 'Se dañó la camioneta', HOY], [b, null, null]].sort())
    // Deshacer una decisión de la oficina sobre esa ausencia no pierde la nota.
    const suya = x.ausencias[0]!
    const deshacer = await aceptar({ visitas: [], ausencias: [{ antes: suya, despues: null }], descartes: [], visto: {} })
    expect((await semana()).ausencias).toEqual([])
    await aceptar(deshacer)
    expect((await semana()).ausencias).toEqual([suya])
  })

  describe('soltar una visita', () => {
    const soltar = (v: string, x: object = {}, token = tecnico) => e.pedir<{ codigo: string }>('POST', `/visitas/${v}/soltar`, { token, cuerpo: { id: randomUUID(), dia: HOY, motivo: 'Esta se alarga', ...x } })

    it('vuelve a estar por agendar con su motivo; repetirlo no la suelta otra vez aunque ya tenga día', async () => {
      // No la atiende: solo la visita se la da, y al soltarla deja de verla.
      await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, finca))
      await pedir(finca); await pedir(naco)
      const v = await poner(finca, HOY), queda = await poner(naco, HOY), id = randomUUID()
      await detallar(v, { dicho: { desde: 840, hasta: 960 }, confirmada: true })
      await marcar(v, 'salgo')
      for (let n = 0; n < 2; n++) expect((await soltar(v, { id })).estado).toBe(200)
      let x = await semana()
      expect(x.porAgendar.map((f) => f.visita)).toContain(v)
      expect(x.visitas.find((y) => y.id === v)).toMatchObject({ dia: null, tecnico: null, dicho: null, confirmada: null, soltada: { quien: expect.any(String), motivo: 'Esta se alarga', dia: HOY } })
      expect(x.visitas.find((y) => y.id === queda)).toMatchObject({ dia: HOY, soltada: null })
      expect((await e.pedir('GET', `/visitas/${v}`, { token: tecnico })).estado).toBe(404)
      expect((await e.ok<Api.VisitaResumen>('GET', `/visitas/${v}`, { token: admin })).soltada).toMatchObject({ motivo: 'Esta se alarga' })
      // La oficina se la vuelve a poner a él: el reintento atrasado no la toca, y lo que marcó antes no la da por en camino.
      await poner(finca, HOY)
      expect((await soltar(v, { id })).estado).toBe(200)
      x = await semana()
      expect(x.visitas.find((y) => y.id === v)).toMatchObject({ dia: HOY, tecnico: rafael, soltada: null })
      expect((await paradaDe(v))!.estado).toBe('puesta')
      await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: finca, tecnicoId: rafael })
    })

    it('ni la de otro, ni la empezada, ni una que ya cambió de día', async () => {
      await pedir(naco); await pedir(gazcue)
      const ajena = await poner(naco, HOY, yeison), v = await poner(gazcue, MARTES)
      expect(await soltar(ajena)).toMatchObject({ estado: 403, cuerpo: { codigo: 'no_es_tu_visita' } })
      expect((await soltar(ajena, {}, admin)).estado).toBe(403)
      expect(await soltar(v)).toMatchObject({ estado: 409, cuerpo: { codigo: 'cambio' } })
      expect((await soltar(v, { dia: MARTES, motivo: ' ' })).estado).toBe(400)
      e.reloj.t = hora('09:00', MARTES)
      await marcar(v, 'llegue')
      expect(await soltar(v, { dia: MARTES })).toMatchObject({ estado: 409, cuerpo: { codigo: 'ya_empezada' } })
      expect(await paradaDe(v, MARTES)).toMatchObject({ estado: 'en_curso' })
    })
  })

  it('si lo cambiaron mientras no tenía señal, lo que hizo cuenta', async () => {
    // Una casa que no tiene asignada: solo la visita se la da.
    await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, finca))
    await pedir(finca)
    const v = await poner(finca, HOY)
    e.reloj.t = hora('10:00')
    const { opcion } = await e.ok<Api.Puesta>('POST', '/agenda/poner', { token: admin, cuerpo: { casa: finca, tecnico: yeison, dia: MIERCOLES } })
    await aceptar(opcion.decision)
    expect((await e.pedir('GET', `/sistemas/${finca}`, { token: tecnico })).estado).toBe(404)
    expect((await marcar(v, 'llegue', { cuando: new Date(hora('08:40')).toISOString() })).estado).toBe(200)
    expect(await paradaDe(v)).toMatchObject({ dia: HOY, tecnico: rafael, estado: 'en_curso', llega: 8 * 60 + 40 })
    await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: finca, tecnicoId: rafael })
  })

  it('un reloj adelantado no pone hechos en el futuro, y la visita de otro no es suya', async () => {
    await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, naco))
    await pedir(naco)
    const v = await poner(naco, HOY)
    await marcar(v, 'llegue', { cuando: new Date(hora('11:00')).toISOString() })
    expect((await e.ctx.bd.select().from(t.hechosVisita))[0]!.cuando.getTime()).toBe(LUNES)
    expect((await marcar(v, 'llegue', {}, otro)).estado).toBe(404)
    expect((await marcar(randomUUID(), 'llegue')).estado).toBe(404)
    await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: naco, tecnicoId: rafael })
  })

  it('empezar y enviar desde la visita dicen lo mismo que los botones', async () => {
    const motivo = await pedir(naco)
    const v = await poner(naco, HOY)
    e.reloj.t = hora('08:30')
    await e.ok('POST', `/visitas/${v}/empezar`, { token: tecnico })
    expect(await paradaDe(v)).toMatchObject({ estado: 'en_curso', llega: 510, real: { llega: true } })
    e.reloj.t = hora('10:00')
    await cerrarInforme(v)
    expect(await paradaDe(v)).toMatchObject({ estado: 'terminada', termina: 600 })
    expect((await e.ctx.bd.select({ estado: t.solicitudes.estado }).from(t.solicitudes).where(eq(t.solicitudes.id, motivo.split(':')[1]!)))[0]!.estado).toBe('cerrada')
  })
})

describe('el cliente', () => {
  it('ve su visita sin nada de los demás; la hora, solo cuando ya van', async () => {
    expect(await suya()).toEqual({ visita: null, toca: '2027-02-12' })
    await pedir(naco); await pedir(gazcue, 'Asunto de otra casa')
    const antes = await poner(gazcue, HOY), v = await poner(naco, HOY)
    expect(await suya()).toEqual({ toca: null, visita: { id: v, dia: HOY, dicho: null, estado: 'puesta', tecnico: 'Rafael Demo', con: [], motivos: ['Suena raro'], confirmada: false, llega: null } })
    await marcar(v, 'salgo')
    const x = await suya()
    expect(x.visita).toMatchObject({ estado: 'en_camino', llega: expect.any(Number) })
    expect(JSON.stringify(x)).not.toMatch(new RegExp(`${gazcue}|${antes}|otra casa`))
    // Con el técnico de camino ya no se elige otro día desde aquí.
    expect(await e.ok('GET', `/visitas/${v}/otros-dias`, { token: cliente })).toEqual([])
  })

  it('confirma lo que vio, no lo que haya ahora', async () => {
    await pedir(naco)
    const v = await poner(naco)
    const confirmar = (cuerpo: Api.DiaDicho) => e.pedir<Api.ProximaDelCliente & { codigo: string }>('POST', `/visitas/${v}/confirmar`, { token: cliente, cuerpo })
    await detallar(v, { dicho: { desde: 480, hasta: 720 } })
    const vieja = await confirmar({ dia: MARTES, dicho: null })
    expect([vieja.estado, vieja.cuerpo.codigo]).toEqual([409, 'cambio'])
    expect((await confirmar({ dia: MARTES, dicho: { desde: 480, hasta: 720 } })).cuerpo.visita!.confirmada).toBe(true)
    expect((await puesta(v))!.confirmada).toEqual({ cuando: LUNES, quien: expect.any(String) })
  })

  it('elige otro día de los que caben, y queda confirmado', async () => {
    await pedir(naco)
    const v = await poner(naco), de = { dia: MARTES, dicho: null }
    const dias = await e.ok<Api.DiaDicho[]>('GET', `/visitas/${v}/otros-dias`, { token: cliente })
    expect(dias.length).toBeGreaterThan(1)
    expect(dias.every((d) => d.dia >= HOY && Object.keys(d).length === 2)).toBe(true)
    const elegir = (cuerpo: Api.EntradaOtroDia) => e.pedir<Api.ProximaDelCliente & { codigo: string }>('POST', `/visitas/${v}/otro-dia`, { token: cliente, cuerpo })
    const a = dias.at(-1)!
    expect((await elegir({ de, a: { dia: '2027-01-17', dicho: null } })).cuerpo.codigo).toBe('ocupado')
    expect(await elegir({ de, a })).toMatchObject({ estado: 200 })
    expect((await suya()).visita).toMatchObject({ id: v, ...a, confirmada: true })
    expect((await elegir({ de, a })).cuerpo.codigo).toBe('cambio')
    expect(await puesta(v, a.dia)).toMatchObject({ dia: a.dia, dicho: a.dicho, confirmada: { quien: expect.any(String) } })
  })

  it('una que ya terminó no admite respuesta', async () => {
    const v = idDemo('a:preventiva')
    expect(await e.ok('GET', `/visitas/${v}/otros-dias`, { token: cliente })).toEqual([])
    expect((await e.pedir('POST', `/visitas/${v}/confirmar`, { token: cliente, cuerpo: { dia: '2026-08-14', dicho: null } })).cuerpo.codigo).toBe('cambio')
    const ajena = idDemo('c:preventiva')
    expect((await e.pedir('GET', `/visitas/${ajena}/otros-dias`, { token: cliente })).estado).toBe(404)
  })
})

describe('de dónde salen los motivos', () => {
  const motivos = async (casa = gazcue) => (await fila(casa))?.motivos.filter((m) => m.tipo !== 'mantenimiento') ?? []

  it('una alerta que se cierra y vuelve a saltar es otro motivo: lo descartado no la tapa', async () => {
    await alertar(gazcue)
    const [antes] = await motivos()
    expect(antes!.id).toMatch(/^alerta:.+:critica:0$/)
    await aceptar((await e.ok<Api.Opcion>('POST', '/agenda/descartar', { token: admin, cuerpo: { casa: gazcue, motivos: [antes!.id], nota: 'Era una prueba' } })).decision)
    expect(await motivos()).toEqual([])
    e.reloj.t += 60_000
    await cerrarAlerta(e.ctx, gazcue, 'falla.E031', e.ctx.ahora())
    // La misma falla, contada desde la misma hora: es la misma alerta, que se reabre.
    await alertar(gazcue, {}, new Date(LUNES))
    expect((await motivos()).map((m) => m.id)).toEqual([antes!.id.replace(/0$/, '1')])
    // Otra vez el mismo día: la misma, una vez más.
    await cerrarAlerta(e.ctx, gazcue, 'falla.E031', e.ctx.ahora())
    e.reloj.t += 60_000
    await alertar(gazcue)
    expect((await motivos()).map((m) => m.id)).toEqual([antes!.id.replace(/0$/, '2')])
    // Otro día: alerta nueva.
    await cerrarAlerta(e.ctx, gazcue, 'falla.E031', e.ctx.ahora())
    e.reloj.t += 86_400_000
    await alertar(gazcue)
    expect((await motivos())[0]!.id).not.toContain(antes!.id.split(':')[1])
  })

  it('lo de la calle, la garantía y un rato callado no piden ir; un día entero, sí', async () => {
    await alertar(gazcue, { codigo: 'red', clase: 'red', gravedad: 'aviso', titulo: 'Sin calle', accion: 'ninguna' })
    await alertar(gazcue, { codigo: 'garantia.x', clase: 'garantia', gravedad: 'aviso', titulo: 'Garantía por vencer' })
    await alertar(gazcue, { codigo: 'comunicacion', clase: 'comunicacion', gravedad: 'aviso', titulo: 'Sin conexión', accion: 'esperar' })
    expect(await motivos()).toEqual([])
    e.reloj.t += 24 * 3_600_000
    expect(await motivos()).toMatchObject([{ tipo: 'alerta', grave: false }])
  })

  it('lo pedido por un aviso que también espera es el mismo trabajo', async () => {
    await alertar(gazcue)
    const [a] = await e.ok<Api.Alerta[]>('GET', `/sistemas/${gazcue}/alertas?activas=true`, { token: admin })
    await e.ctx.bd.insert(t.solicitudes).values({ sistemaId: gazcue, tipo: 'problema', detalle: 'Se apagó', creada: e.ctx.ahora(), alertaId: a!.id })
    expect((await motivos()).map((m) => [m.tipo, m.minutos]).sort()).toEqual([['alerta', 120], ['solicitud', 0]])
  })

  it('una avería anotada pide volver cuando el informe se envía; una mejora, cuando se acepta', async () => {
    const [averia, mejora] = [randomUUID(), randomUUID()], visita = idDemo('b:alta')
    await e.ctx.bd.insert(t.hallazgos).values([
      { id: averia, visitaId: visita, tipo: 'averia', severidad: 'alta', titulo: 'Disyuntor quemado', descripcion: 'x' }, { id: mejora, visitaId: visita, tipo: 'mejora', severidad: 'baja', titulo: 'Protector', descripcion: 'x' },
    ])
    expect(await motivos()).toMatchObject([{ id: `hallazgo:${averia}`, tipo: 'averia', texto: 'Disyuntor quemado', grave: true }])
    const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${averia}/cotizacion`, { token: admin, cuerpo: { lineas: [{ concepto: 'Disyuntor', cantidad: 1, precio: 100 }] } })
    expect(await motivos()).toEqual([])
    await e.ctx.bd.update(t.cotizaciones).set({ estado: 'aceptada' }).where(eq(t.cotizaciones.id, c.id))
    expect(await motivos()).toMatchObject([{ id: `cotizacion:${c.id}`, tipo: 'cotizacion' }])
    // Se hace y se cierra: el hallazgo queda resuelto y no vuelve.
    const v = await poner(gazcue, HOY)
    await cerrarInforme(v)
    expect((await e.ctx.bd.select({ estado: t.hallazgos.estado }).from(t.hallazgos).where(eq(t.hallazgos.id, averia)))[0]!.estado).toBe('resuelto')
    expect(await motivos()).toEqual([])
    await e.ctx.bd.delete(t.hallazgos).where(eq(t.hallazgos.id, mejora))
  })

  it('al validar se puede decir qué no quedó: solo eso vuelve', async () => {
    const [uno, dos] = [await pedir(finca, 'Suena raro'), await pedir(finca, 'No carga')]
    const v = await poner(finca, HOY)
    await marcar(v, 'llegue')
    await cerrarInforme(v, [uno!])
    expect((await fila(finca))!.motivos.map((m) => m.id)).toEqual([dos])
  })
})
