/** La demostración completa y la flota vista por técnicos y administrador. */
import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { acumuladoNuevo, alimentarFlota, idSitio, muestra, plantaDe, SITIOS } from '../src/datos/flota-demo.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, local, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string, rafael: string, daniela: string, sinNada: string, cliente: string
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const flota = (token: string) => e.ok<Api.Flota>('GET', '/flota', { token })
const sitio = (clave: string) => idSitio(SITIOS.find((s) => s.clave === clave)!)

beforeAll(async () => {
  e = await crearEntorno({ flota: { detalle: 10, historia: 45 } })
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  ;[admin, rafael, daniela, sinNada, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await acceder('tecnico2@demo.electsun.test'), await acceder('libre@demo.electsun.test'), await e.entrar('cliente')]
}, 120_000)
afterAll(() => e.cerrar())

describe('la demostración', () => {
  it('es variada y toda ficticia', async () => {
    const f = await flota(admin)
    expect(f.sistemas.length).toBeGreaterThanOrEqual(10)
    expect(new Set(f.sistemas.map((s) => s.provincia)).size).toBeGreaterThanOrEqual(9)
    expect(new Set(f.sistemas.map((s) => s.escena)).size).toBeGreaterThanOrEqual(5)
    for (const estado of ['bien', 'aviso', 'falla', 'sin_conexion'] as const) expect(f.estados[estado], estado).toBeGreaterThan(0)
    const series = (await e.ctx.bd.select({ serie: t.equipos.serie }).from(t.equipos)).flatMap((x) => (x.serie ? [x.serie] : []))
    // Las únicas sin «DEMO» son las que imita el emulador, con la forma de cada marca.
    const emuladas = readFileSync(new URL('../../emulador/plantas.json', import.meta.url), 'utf8')
    expect(series.filter((s) => !s.startsWith('DEMO') && !emuladas.includes(`"${s}"`))).toEqual([])
    const clientes = await e.ctx.bd.select().from(t.clientes)
    // Quien aún no tiene sistema no ha dado su correo.
    for (const c of [...clientes, ...(await e.ctx.bd.select().from(t.contactos))]) {
      expect(c.telefono, c.nombre).toContain('-555-')
      if (c.correo !== null) expect(c.correo).toMatch(/@demo\.electsun\.test$/)
    }
  })

  it('trae historia de sobra, cortes, agenda, cotizaciones y contratos', async () => {
    const dias = await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, sitio('santiago')))
    expect(dias.length).toBeGreaterThanOrEqual(45)
    expect(new Set(dias.map((d) => d.pv)).size).toBeGreaterThan(20)
    const f = await flota(admin)
    expect(f.agenda.length).toBeGreaterThanOrEqual(5)
    expect(f.cotizaciones!.length).toBeGreaterThanOrEqual(2)
    expect(f.facturas!.map((x) => x.numero)).toContain('FAC-DEMO-0101')
    expect(f.vencimientos.contratos.length).toBeGreaterThan(0)
    expect(f.vencimientos.garantias.length).toBeGreaterThan(0)
    expect(f.vencimientos.mantenimientos.length).toBeGreaterThan(0)
    expect(f.solicitudes.length).toBeGreaterThan(0)
  })

  it('trae pronósticos pasados, así que el pronóstico de hoy ya tiene margen', async () => {
    const p = await e.ok<Api.Pronostico>('GET', `/sistemas/${sitio('santiago')}/pronostico`, { token: admin })
    expect(p.base.diasDeError).toBeGreaterThanOrEqual(7)
    // Lo dicho y lo que fue, día a día: los siete últimos, del más viejo al más nuevo.
    expect(p.pasados).toHaveLength(7)
    expect(p.pasados!.map((d) => d.fecha)).toEqual(p.pasados!.map((d) => d.fecha).sort())
    expect(p.pasados!.every((d) => d.dichoKwh > 0 && d.realKwh > 0 && d.fecha < p.hoy.fecha)).toBe(true)
    expect(p.margen.valor).toBeGreaterThan(0.02)
    expect(p.margen.valor).toBeLessThan(0.4)
    expect(p.dias[1]!.bajo).toBeLessThan(p.dias[1]!.alto!)
  })

  it('sembrar otra vez no duplica ni borra lo cargado a mano', async () => {
    const contar = async () => [(await e.ctx.bd.select().from(t.sistemas)).length, (await e.ctx.bd.select().from(t.equipos)).length, (await e.ctx.bd.select().from(t.visitas)).length]
    const [cli] = await e.ctx.bd.insert(t.clientes).values({ nombre: 'A mano', correo: null, telefono: null }).returning()
    await e.ctx.bd.insert(t.sistemas).values({ clienteId: cli!.id, nombre: 'Cargado a mano', tipo: 'hibrido', escena: 'casa', sector: 'X', latitud: 18.5, longitud: -69.9 })
    const antes = await contar()
    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2, flota: { detalle: 1, historia: 45 } })
    expect(await contar()).toEqual(antes)
    // Las sesiones se rehacen con las cuentas: se vuelve a entrar.
    admin = await e.entrar('administrador')
    rafael = await e.entrar('tecnico')
    daniela = await acceder('tecnico2@demo.electsun.test')
    cliente = await e.entrar('cliente')
  }, 120_000)

  it('la que va suelta de la calle pasa la noche con su batería: nunca se queda sin luz', () => {
    const s = SITIOS.find((x) => x.estado === 'suelto')!, p = plantaDe(s), a = acumuladoNuevo(80)
    let minimo = 100
    for (let ts = local('2027-01-01', '00:00').getTime(), i = 0; i < 30 * 288; i++, ts += 300_000) {
      const v = muestra(p, ts, 5, a, { suelto: true })
      minimo = Math.min(minimo, v['bateria.soc'] as number)
      expect(v['red.potencia']).toBe(0)
    }
    expect(minimo).toBeGreaterThan(20)
  })

  it('mantiene al día las lecturas de la flota, menos la del que está sin conexión', async () => {
    e.reloj.t += 20 * 60_000
    await alimentarFlota(e.ctx)
    const f = await flota(admin)
    const de = (clave: string) => f.sistemas.find((s) => s.id === sitio(clave))!
    expect(de('santiago').ultimaLectura).toBe(new Date(e.reloj.t).toISOString())
    expect(de('santiago').estado).toBe('bien')
    expect(de('bavaro').estado).toBe('sin_conexion')
    expect(de('bavaro').produccionW).toEqual({ valor: null, motivo: expect.any(String) })
    expect(de('haina').estado).toBe('falla')
    // Hay luz en la calle y el inversor no la toma: sigue así, un solo aviso, sin contarlo como apagón.
    expect(de('puertoplata')).toMatchObject({ estado: 'aviso', situacion: { calle: 'con_luz', casa: 'encendida' } })
    const suyas = await e.ok<Api.Alerta[]>('GET', `/sistemas/${sitio('puertoplata')}/alertas?activas=true`, { token: admin })
    expect(suyas.map((a) => a.asunto)).toEqual(['suelto_de_calle'])
    const v = (await e.ok<Api.Lectura>('GET', `/sistemas/${sitio('puertoplata')}/ahora`, { token: admin })).valores
    expect(v).toMatchObject({ 'inversor.estado': 'respaldo', 'red.potencia': 0 })
    expect(v['red.tension']).toBeGreaterThan(110)
  })
})

describe('la flota', () => {
  it('en toda casa el reparto de la energía suma lo que dicen los totales, y su autonomía es la misma', async () => {
    let conReparto = 0
    for (const s of (await flota(admin)).sistemas) {
      for (const periodo of ['dia', 'mes', 'anio']) {
        const h = await e.ok<Api.Historia>('GET', `/sistemas/${s.id}/historia?periodo=${periodo}`, { token: admin }), r = h.repartoEnergia
        if (!r) continue
        conReparto++
        const suma = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0), t = h.totales, donde = `${s.nombre}, ${periodo}`
        for (const x of [r.sol, r.calle, r.bateria, r.sinOrigen]) for (const v of Object.values(x)) expect(v, donde).toBeGreaterThanOrEqual(0)
        if (r.diasFuera) continue
        expect(h.destinoSolar, donde).toEqual(r.sol)
        expect([suma(r.sol), suma(r.calle), suma(r.bateria)].map((v) => v.toFixed(3)), donde).toEqual([t.pv, t.importada, t.descargaBateria].map((v) => (v ?? 0).toFixed(3)))
        expect([r.sol.casa + r.calle.casa + r.bateria.casa + r.sinOrigen.casa, r.sol.bateria + r.calle.bateria + r.sinOrigen.bateria, r.sol.calle + r.bateria.calle + r.sinOrigen.calle].map((v) => v.toFixed(3)), donde)
          .toEqual([t.carga, t.cargaBateria, t.exportada].map((v) => (v ?? 0).toFixed(3)))
        if (s.tipo !== 'aislado' && t.carga) expect(1 - r.calle.casa / t.carga, donde).toBeCloseTo(t.autonomia!, 2)
      }
    }
    expect(conReparto).toBeGreaterThan(20)
  })
  it('cuenta cada sistema una vez y suma solo lo que tiene datos', async () => {
    const f = await flota(admin)
    expect(Object.values(f.estados).reduce((a, b) => a + b, 0)).toBe(f.sistemas.length)
    expect(f.resumen.sistemas).toBe(f.sistemas.length)
    const conDatos = f.sistemas.filter((s) => s.produccionW.valor !== null)
    expect(f.resumen.conDatos).toBe(conDatos.length)
    expect(f.resumen.produccionW.valor).toBeCloseTo(conDatos.reduce((a, s) => a + s.produccionW.valor!, 0), -1)
    expect(f.provincias.reduce((a, p) => a + p.sistemas, 0)).toBe(f.sistemas.length)
    expect(f.tecnicos!.filter((x) => x.sistemas > 0)).toHaveLength(2)
  })

  it('dice de cada uno lo mismo que su ficha', async () => {
    const f = await flota(admin)
    for (const s of f.sistemas) {
      const uno = await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: admin })
      expect([s.nombre, s.situacion.frase, s.situacion.tono, s.alertas, s.provincia], s.nombre)
        .toEqual([uno.nombre, uno.situacion.frase, uno.situacion.tono, uno.alertasActivas, uno.provincia])
    }
  })

  it('cada técnico ve solo lo que atiende, en todas sus listas', async () => {
    for (const [token, numero] of [[rafael, 1], [daniela, 2]] as const) {
      const f = await flota(token)
      const suyos = new Set([...SITIOS.filter((s) => s.tecnico === numero).map(idSitio), ...(numero === 1 ? ['casa-hibrida', 'casa-inyeccion', 'casa-deye'].map(idDemo) : [])])
      expect(new Set(f.sistemas.map((s) => s.id))).toEqual(suyos)
      const mencionados = [
        ...f.alertas, ...f.solicitudes, ...f.actividad, ...f.vencimientos.garantias, ...f.vencimientos.contratos, ...f.vencimientos.mantenimientos,
      ].map((x) => x.sistemaId).concat(f.agenda.map((v) => v.sistemaId))
      expect(mencionados.filter((id) => !suyos.has(id))).toEqual([])
      // De las cotizaciones, las de sus sistemas y sin importes; las facturas son cosa de la oficina.
      expect(f.cotizaciones!.filter((c) => !suyos.has(c.sistemaId) || c.total !== null || c.moneda !== null)).toEqual([])
      expect(f.facturas).toBeNull()
      expect(f.tecnicos).toBeNull()
      const texto = JSON.stringify(f)
      for (const ajeno of SITIOS.filter((s) => s.tecnico !== numero)) expect(texto).not.toContain(ajeno.cliente)
    }
    const vacia = await flota(sinNada)
    expect([vacia.sistemas, vacia.alertas, vacia.agenda, vacia.actividad, vacia.solicitudes, vacia.cotizaciones]).toEqual([[], [], [], [], [], []])
    expect(vacia.resumen.produccionW).toEqual({ valor: null, motivo: expect.any(String) })
  })

  it('el cliente ve solo lo suyo, sin nada de campo ni de otros', async () => {
    const mios = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: cliente })).map((s) => s.id)
    expect(mios.length).toBeGreaterThan(0)
    await e.ok('POST', `/sistemas/${mios[0]}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + 3 * 86_400_000).toISOString() } })
    const [cotizacion] = await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.numero, 'COT-DEMO-0001'))
    const { id: _, ...copia } = cotizacion!
    await e.ctx.bd.insert(t.cotizaciones).values({ ...copia, numero: 'COT-DEMO-0901', estado: 'borrador' })
    const f = await flota(cliente)
    await e.ctx.bd.delete(t.cotizaciones).where(eq(t.cotizaciones.numero, 'COT-DEMO-0901'))
    expect(new Set(f.sistemas.map((s) => s.id))).toEqual(new Set(mios))
    expect(f.resumen.sistemas).toBe(mios.length)
    expect(f.sistemas.every((s) => s.cliente === null && s.tecnico === null)).toBe(true)
    expect(f.tecnicos).toBeNull()
    const mencionados = [
      ...f.alertas, ...f.solicitudes, ...f.actividad, ...f.vencimientos.garantias, ...f.vencimientos.contratos, ...f.vencimientos.mantenimientos,
      ...f.cotizaciones!, ...f.facturas!,
    ].map((x) => x.sistemaId).concat(f.agenda.map((v) => v.sistemaId))
    expect(mencionados.filter((id) => !mios.includes(id))).toEqual([])
    expect(f.alertas.every((a) => a.alerta.tecnico === null)).toBe(true)
    expect(f.agenda.length).toBeGreaterThan(0)
    for (const v of f.agenda) expect([v.contacto, v.tecnicoId, v.tramo, v.salud, v.resumen, v.avance, v.portada]).toEqual([null, null, undefined, null, null, 0, null])
    // Lo que debe y lo que le han cotizado, con sus importes; los borradores no existen para él.
    expect(f.cotizaciones!.map((c) => c.numero)).toContain('COT-DEMO-0001')
    expect(f.cotizaciones!.every((c) => c.estado !== 'borrador' && c.total! > 0)).toBe(true)
    const texto = JSON.stringify(f)
    for (const ajeno of await e.ctx.bd.select().from(t.sistemas)) if (!mios.includes(ajeno.id)) expect(texto).not.toContain(ajeno.id)
  })
})

describe('lo que pinta el inicio', () => {
  it('de cada sistema, lo mismo que dicen su detalle y su ficha', async () => {
    const f = await flota(admin)
    let conLink = 0, conFoto = 0, nuevos = 0
    for (const s of f.sistemas) {
      const uno = await e.ok<Api.FichaSistema>('GET', `/sistemas/${s.id}/ficha`, { token: admin })
      expect(s.monitoreo, s.nombre).toEqual(uno.sistema.monitoreo)
      expect([s.zonaHoraria, s.almacenamientoKwh, s.inversor?.potenciaKw ?? null, s.foto], s.nombre)
        .toEqual([uno.sistema.zonaHoraria, uno.sistema.almacenamientoKwh, uno.sistema.potenciaInversorKw ?? null, uno.sistema.foto ?? null])
      expect(s.inversor?.modelo, s.nombre).toBe(uno.sistema.equipos.find((q) => q.tipo === 'inversor')?.modelo)
      expect(s.puesta, s.nombre).toEqual(uno.puesta && { instalado: uno.puesta.instalado, primeraLectura: uno.puesta.primeraLectura })
      if (s.monitoreo) conLink++
      if (s.foto) conFoto++
      if (s.puesta) nuevos++
    }
    expect([conLink > 3, conFoto > 0, nuevos > 0]).toEqual([true, true, true])
    expect(f.sistemas.some((s) => s.monitoreo?.llegaron?.dias30 !== null && s.monitoreo?.llegaron?.dias30 !== undefined)).toBe(true)
  })

  it('cada sistema dice cuándo toca su mantenimiento, aunque falten meses para que salga en los vencimientos', async () => {
    const f = await flota(admin), cerca = new Map(f.vencimientos.mantenimientos.map((m) => [m.sistemaId, m.vence]))
    for (const [id, vence] of cerca) expect(f.sistemas.find((s) => s.id === id)?.mantenimiento).toBe(vence)
    const lejos = f.sistemas.filter((s) => s.mantenimiento && !cerca.has(s.id))
    expect(lejos.length).toBeGreaterThan(0)
    for (const s of lejos) expect(Date.parse(s.mantenimiento!) - e.reloj.t, s.nombre).toBeGreaterThan(29 * 86_400_000)
  })

  it('lo hecho hoy va aparte de la agenda', async () => {
    const antes = await flota(admin)
    const hoy = antes.agenda.find((v) => v.sistemaId === sitio('haina'))!
    expect(antes.hechas!.map((v) => v.id)).not.toContain(hoy.id)
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada', cerrada: new Date(e.reloj.t) }).where(eq(t.visitas.id, hoy.id))
    const f = await flota(admin)
    await e.ctx.bd.update(t.visitas).set({ estado: 'programada', cerrada: null }).where(eq(t.visitas.id, hoy.id))
    expect(f.agenda.map((v) => v.id)).not.toContain(hoy.id)
    expect(f.hechas!.find((v) => v.id === hoy.id)).toMatchObject({ estado: 'cerrada', avance: 1 })
  })

  it('un inversor parado no acumula producción', async () => {
    const haina = sitio('haina')
    const cubos = await e.ctx.bd.select().from(t.cubos).where(eq(t.cubos.sistemaId, haina))
    const deHoy = cubos.filter((c) => c.ts.getTime() >= Date.parse('2026-12-26T04:00:00Z'))
    expect(deHoy.length).toBeGreaterThan(50)
    expect(deHoy.every((c) => !c.pv && !c.contadores['energia.hoy.pv'])).toBe(true)
  })

  it('el día va por medias horas: lo que ha pasado y un día normal entero', async () => {
    const f = await flota(admin)
    const dia = f.dia!, ahora = Math.floor((e.reloj.t - Date.parse(`${dia.fecha}T04:00:00Z`)) / 1_800_000)
    expect([dia.intervaloMin, dia.pvKw.length, dia.consumoKw.length, dia.esperadoKw.length, dia.esperadoConDatosKw.length, dia.conDatos.length]).toEqual([30, 48, 48, 48, 48, 48])
    // Lo comparable es lo esperado de los que dicen algo: nunca más que lo de todos, y nada donde nadie ha producido.
    dia.esperadoConDatosKw.forEach((v, i) => {
      expect(v === null).toBe(dia.pvKw[i] === null)
      if (v !== null) expect(v).toBeLessThanOrEqual(dia.esperadoKw[i]!)
    })
    expect(dia.esperadoConDatosKw[ahora - 1]!).toBeLessThan(dia.esperadoKw[ahora - 1]!)
    expect(dia.pvKw.slice(ahora + 1).every((v) => v === null)).toBe(true)
    expect(dia.pvKw[ahora - 1]).toBeGreaterThan(0)
    // De noche no se esperan paneles; el total del día normal es el de la ficha de cada uno.
    expect(dia.esperadoKw[2]).toBe(0)
    let esperado = 0
    for (const s of f.sistemas) {
      const uno = await e.ok<Api.FichaSistema>('GET', `/sistemas/${s.id}/ficha`, { token: admin })
      const suyo = s.dia!.esperadoKw.reduce((a: number, v) => a + (v ?? 0), 0) / 2
      if (uno.hoy.esperadoKwh.valor !== null) expect(Math.abs(suyo - uno.hoy.esperadoKwh.valor), s.nombre).toBeLessThan(0.02 * uno.hoy.esperadoKwh.valor + 0.3)
      esperado += suyo
    }
    expect(dia.esperadoKw.reduce((a: number, v) => a + (v ?? 0), 0) / 2).toBeCloseTo(esperado, -1)
    for (const i of [ahora - 6, ahora - 1]) {
      const suman = f.sistemas.filter((s) => s.dia!.pvKw[i] !== null)
      expect(dia.pvKw[i]).toBeCloseTo(suman.reduce((a, s) => a + s.dia!.pvKw[i]!, 0), 0)
      expect(dia.conDatos[i]).toBeGreaterThanOrEqual(suman.length)
    }
    const r = f.resumen
    expect(r.consumoW!.valor).toBeGreaterThan(0)
    expect(r.almacenadoKwh!.valor).toBeGreaterThan(0)
    expect(r.almacenadoKwh!.valor).toBeLessThanOrEqual(r.capacidadLeidaKwh!)
    expect(r.capacidadLeidaKwh!).toBeLessThanOrEqual(r.capacidadKwh!.valor!)
  })
})

describe('lo que faltaba en el inicio', () => {
  const de = (f: Api.Flota, clave: string) => f.sistemas.find((s) => s.id === sitio(clave))!

  it('el rendimiento no se da de un averiado ni de quien no manda desde hace días', async () => {
    const f = await flota(admin)
    expect(de(f, 'haina').rendimiento).toEqual({ valor: null, motivo: 'averiado' })
    expect(de(f, 'bavaro').rendimiento).toEqual({ valor: null, motivo: 'sin_datos' })
    expect(de(f, 'santiago').rendimiento.valor).toBeGreaterThan(0.3)
  })

  it('cada visita de la agenda dice qué llevar, lo mismo que ella; al cliente no', async () => {
    const f = await flota(rafael)
    expect(f.agenda.length).toBeGreaterThan(0)
    for (const v of f.agenda) expect(v.llevar, v.sistema).toEqual((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: rafael })).llevar)
    expect((await flota(cliente)).agenda.every((v) => v.llevar === undefined)).toBe(true)
  })

  it('un aviso visto queda visto para quien lo vio, hasta que vuelva a pasar', async () => {
    const de0 = async (token: string) => (await flota(token)).alertas
    const [uno] = await de0(rafael)
    expect(uno!.leido).toBe(false)
    const marcar = (token: string, ids: string[]) => e.pedir('POST', '/yo/avisos/leidos', { token, cuerpo: { ids } })
    expect((await marcar(rafael, [uno!.alerta.id, uno!.alerta.id])).cuerpo).toEqual({ marcados: 1 })
    expect((await de0(rafael)).find((a) => a.alerta.id === uno!.alerta.id)!.leido).toBe(true)
    expect((await de0(admin)).find((a) => a.alerta.id === uno!.alerta.id)!.leido).toBe(false)
    await e.ctx.bd.update(t.alertas).set({ veces: 2 }).where(eq(t.alertas.id, uno!.alerta.id))
    expect((await de0(rafael)).find((a) => a.alerta.id === uno!.alerta.id)!.leido).toBe(false)
    // Lo ajeno no se marca, ni junto a lo propio.
    expect((await marcar(sinNada, [uno!.alerta.id])).estado).toBe(404)
    expect((await marcar(admin, [uno!.alerta.id, idDemo('nada')])).estado).toBe(404)
    expect((await de0(admin)).find((a) => a.alerta.id === uno!.alerta.id)!.leido).toBe(false)
  })

  it('los amperios salen de la potencia y la tensión de la misma lectura, solo con la red anotada', async () => {
    const ficha = (clave: string) => e.ok<Api.FichaSistema>('GET', `/sistemas/${sitio(clave)}/ficha`, { token: admin })
    const casa = await ficha('santiago')
    const v = casa.lectura!.valores as Record<string, number>
    // Trifásico 120/208 midiendo una fase al neutro: la potencia repartida entre tres.
    expect(casa.red).toMatchObject({ tensionFasesV: 208, tensionNeutroV: 120, fases: 3, origen: 'anotada' })
    expect(casa.lectura!.corrientesCalculadas!.casa).toBeCloseTo(v['carga.potencia']! / (3 * v['red.tension']!), 0)
    await e.ctx.bd.update(t.sistemas).set({ red: null }).where(eq(t.sistemas.id, sitio('santiago')))
    expect((await ficha('santiago')).lectura!.corrientesCalculadas).toBeUndefined()
  })

  it('un corte del Link no sale a la vez como recibido a su hora', async () => {
    const { monitoreo } = await e.ok<Api.FichaSistema>('GET', `/sistemas/${sitio('haina')}/ficha`, { token: admin })
    const media = 30 * 60_000
    let miradas = 0
    for (const dia of monitoreo.llegadas.dias) {
      const inicio = Date.parse(`${dia.fecha}T00:00:00-04:00`)
      for (const [i, tramo] of dia.tramos.entries()) {
        if (!monitoreo.cortes.some((c) => c.hasta && inicio + i * media >= Date.parse(c.desde) && inicio + (i + 1) * media <= Date.parse(c.hasta))) continue
        miradas++
        expect(tramo, `${dia.fecha} ${i}`).not.toBe('llego')
      }
    }
    expect(miradas).toBeGreaterThan(0)
  })
})

describe('las rutas de cada sistema no cruzan clientes ni técnicos', () => {
  const RUTAS = ['clima', 'pronostico', 'rendimiento', 'ahorro', 'bateria', 'calle', 'calor', 'reloj', 'series']
  it('un cliente o un técnico ajeno reciben 404', async () => {
    const ajeno = sitio('lavega')
    const [equipo] = await e.ctx.bd.select({ id: t.equipos.id }).from(t.equipos).where(eq(t.equipos.sistemaId, ajeno))
    for (const token of [cliente, rafael, sinNada]) {
      for (const r of RUTAS) expect((await e.pedir('GET', `/sistemas/${ajeno}/${r}`, { token })).estado, r).toBe(404)
      expect((await e.pedir('GET', `/equipos/${equipo!.id}`, { token })).estado).toBe(404)
    }
    // Y quien lo atiende sí las tiene.
    for (const r of RUTAS) expect((await e.pedir('GET', `/sistemas/${ajeno}/${r}`, { token: daniela })).estado, r).toBe(200)
    expect((await e.pedir('GET', `/equipos/${equipo!.id}`, { token: daniela })).estado).toBe(200)
  })
})
