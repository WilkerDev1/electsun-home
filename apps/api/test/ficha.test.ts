/** La ficha de un sistema en una respuesta, su historial, sus fotos, sus strings y el circuito anotado. */
import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { deEvento, evaluarReglas } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion')
const MINUTO = 60_000

let e: Entorno
let admin: string, tecnico: string, cliente: string

const ficha = (token: string, sistema = casa) => e.ok<Api.FichaSistema>('GET', `/sistemas/${sistema}/ficha`, { token })
const historial = (token: string, consulta = '', sistema = casa) => e.ok<Api.PaginaHistorial>('GET', `/sistemas/${sistema}/historial${consulta}`, { token })

beforeAll(async () => {
  e = await crearEntorno()
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
})
afterAll(() => e.cerrar())

describe('la ficha en una respuesta', () => {
  it('trae el sistema, sus equipos con ficha y límites, y lo que cada cuenta puede ver', async () => {
    const puesta = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2026-12-29T13:00:00Z', motivo: 'Prueba' } })
    const [mia, campo] = [await ficha(cliente), await ficha(tecnico)]
    for (const x of [mia, campo]) {
      expect(x.equipos.map((q) => q.id)).toEqual(x.sistema.equipos.map((q) => q.id))
      expect(x.salud.componentes.length).toBeGreaterThan(2)
      expect(x.hoy.esperadoKwh.valor).toBeGreaterThan(5)
      const inversor = x.equipos[x.sistema.equipos.findIndex((q) => q.tipo === 'inversor')]!
      expect(inversor.tecnica).toMatchObject({ tipo: 'inversor', potenciaKw: expect.any(Number), mpptMaxV: expect.any(Number) })
      expect(inversor.lecturas.find((l) => l.clave === 'inversor.temperatura')!.limite).toMatchObject({ de: 'seguridad' })
      expect(x.equipos.find((q) => q.tecnica?.tipo === 'panel')!.tecnica).toMatchObject({ vocV: expect.any(Number), impA: expect.any(Number) })
      expect(x.equipos.find((q) => q.tecnica?.tipo === 'bateria')!.tecnica).toMatchObject({ capacidadKwh: expect.any(Number) })
    }
    expect(mia.sistema.contacto).toBeNull()
    expect(mia.lectura!.valores).not.toHaveProperty(['inversor.bus.tension'])
    expect(mia.monitoreo.diagnostico).toBeNull()
    expect(mia.cotizaciones![0]).toMatchObject({ numero: 'COT-DEMO-0001', total: expect.any(Number), enviada: expect.any(String) })
    expect(campo.cotizaciones![0]).toMatchObject({ numero: 'COT-DEMO-0001', total: null, moneda: null })
    // El cliente sabe de la próxima visita, sin su contenido.
    expect(mia.proximaVisita).toMatchObject({ id: puesta.id, estado: 'programada', dia: '2026-12-29', tecnicoId: null, portada: null })
    expect(mia.mantenimientoVence).toBe('2027-02-12')
    expect(mia.puesta).toBeNull()
    expect(mia.generador === null || mia.generador.potenciaW !== undefined).toBe(true)
  })

  it('las visitas del plan salen de lo anotado y de las preventivas cerradas', async () => {
    const pon = (contrato: object) => e.ok<Api.Sistema>('PUT', `/sistemas/${casa}/contrato`, { token: admin, cuerpo: { contrato: { nombre: 'Plan Cuidado (demo)', vence: '2027-02-28', cubreMantenimiento: true, ...contrato } } })
    expect((await pon({ visitasIncluidas: 2 })).contrato!.visitas).toEqual({ incluidas: 2, usadas: 1 })
    // Un periodo que empieza después de la preventiva de agosto: aún no se ha usado ninguna.
    expect((await pon({ visitasIncluidas: 2, desde: '2026-09-01' })).contrato!.visitas).toEqual({ incluidas: 2, usadas: 0 })
    expect((await pon({ visitasIncluidas: null })).contrato!.visitas).toBeNull()
  })

  it('el circuito se anota por partes, se corrige y se borra; nada se calcula', async () => {
    expect((await ficha(cliente)).circuito.filter((x) => x.tramo === 'generador')).toEqual([])
    const { sistema } = await ficha(tecnico)
    const string = sistema.strings[0]!.id
    const anota = (tramos: object[], token = tecnico) => e.pedir<Api.TramoAnotado[]>('PUT', `/sistemas/${casa}/circuito`, { token, cuerpo: { tramos } })
    expect((await anota([{ tramo: 'generador', calibre: '8 AWG' }], cliente)).estado).toBe(403)
    expect((await anota([{ tramo: 'string', calibre: '10 AWG' }])).estado).toBe(400)
    expect((await anota([{ tramo: 'string', stringId: idDemo('nada'), calibre: '10 AWG' }])).estado).toBe(400)
    await anota([{ tramo: 'generador', calibre: '8 AWG', proteccionA: 40 }, { tramo: 'string', stringId: string, tipo: 'PV 1000 V', conductores: 2 }])
    const de = async (tramo: string) => (await ficha(cliente)).circuito.find((x) => x.tramo === tramo && (tramo !== 'string' || x.stringId === string))
    expect(await de('generador')).toMatchObject({ calibre: '8 AWG', proteccionA: 40, tipo: null, conductores: null, anotadoPor: expect.any(String) })
    await anota([{ tramo: 'generador', proteccionA: null }])
    expect(await de('generador')).toMatchObject({ calibre: '8 AWG', proteccionA: null })
    await anota([{ tramo: 'generador', calibre: null }])
    expect(await de('generador')).toBeUndefined()
    // Lo que no se mandó sigue como estaba anotado al instalar.
    expect(await de('string')).toMatchObject({ tipo: 'PV 1000 V', conductores: 2, calibre: '10 AWG', proteccionA: 20 })
  })
})

describe('diagnóstico', () => {
  it('un string sin corriente sale con sus lecturas, lo perdido estimado y qué medir según la ficha', async () => {
    const { sistema } = await ficha(tecnico)
    const mppts = [...new Set(sistema.strings.map((s) => s.mppt))].sort()
    expect(mppts.length).toBeGreaterThan(1)
    const caido = mppts[0]!
    const valores = Object.fromEntries(mppts.flatMap((m) => [
      [`pv.${m}.corriente`, m === caido ? 0 : 8], [`pv.${m}.tension`, m === caido ? 0 : 320], [`pv.${m}.potencia`, m === caido ? 0 : 2560],
    ]))
    // Antes daba: el que nunca ha dado nada no es un string caído.
    await guardarLectura(e.ctx, casa, new Date(e.reloj.t - 65 * MINUTO), 'emulado', { ...valores, [`pv.${caido}.corriente`]: 8, [`pv.${caido}.tension`]: 320, [`pv.${caido}.potencia`]: 2560 }, [])
    for (let atras = 60; atras >= 0; atras -= 5) await guardarLectura(e.ctx, casa, new Date(e.reloj.t - atras * MINUTO), 'emulado', valores, [])

    const [mio, campo] = [(await ficha(cliente)).casos, (await ficha(tecnico)).casos]
    const caso = campo.find((c) => c.clave === 'string_sin_corriente')!
    expect(caso).toMatchObject({ alertaId: expect.any(String), gravedad: 'aviso', titulo: 'String 1 sin corriente', toca: ['continua'], string: { mppt: caido } })
    expect(caso.string!.ids.length).toBeGreaterThan(0)
    expect(caso.pruebas.find((p) => p.clave === `pv.${caido}.corriente`)).toMatchObject({ valor: { valor: 0 }, limite: { de: 'ficha' } })
    expect(caso.pruebas.length).toBeGreaterThan(2)
    expect(caso.perdidaKwh).toMatchObject({ tipo: 'estimado' })
    expect(caso.perdidaKwh!.valor).toBeGreaterThan(0.5)
    expect(caso.medir!.find((m) => m.id === `voc:${caido}`)).toMatchObject({ segun: 'ficha', esperado: { max: expect.any(Number) } })
    expect(caso.medir!.find((m) => m.id === `aislamiento:${caido}`)).toMatchObject({ segun: 'plantilla', esperado: { min: 1 } })
    // Las dos se miden sobre algo vivo: la app no puede darlas por cortadas.
    expect(caso.medir!.map((m) => m.conTension)).toEqual(caso.medir!.map(() => true))
    expect(caso.llevar!.length).toBeGreaterThan(3)
    expect(caso.grafica!.claves[0]).toBe(`pv.${caido}.corriente`)
    const delCliente = mio.find((c) => c.clave === 'string_sin_corriente')!
    expect(delCliente).toMatchObject({ medir: null, llevar: null, vecinos: null })
    expect(delCliente.pruebas).toEqual(caso.pruebas)

    const strings = await e.ok<Api.StringsSistema>('GET', `/sistemas/${casa}/strings`, { token: cliente })
    expect(strings.ts).toHaveLength(24)
    const malo = strings.entradas.find((x) => x.mppt === caido)!
    expect(malo.potenciaW.filter((w) => w !== null).length).toBeGreaterThan(0)
    const mes = await e.ok<Api.StringsSistema>('GET', `/sistemas/${casa}/strings?periodo=mes`, { token: cliente })
    expect(mes.ts).toHaveLength(30)
    expect(mes.entradas).toHaveLength(mppts.length)
  })

  it('cuando el inversor avisa, el caso es ese aviso y sabe de qué string habla', async () => {
    await deEvento(e.ctx, casa, { v: 1, ts: new Date(e.reloj.t).toISOString(), tipo: 'falla', codigo: 'PV1', texto: 'Pérdida de string', gravedad: 'critica', clase: 'equipo', asunto: 'otro', activo: true })
    const x = await ficha(tecnico)
    const aviso = x.alertas.find((a) => a.codigo === 'falla.PV1')!
    expect(aviso.tecnico).toContain('Sin corriente: String 1')
    const casos = x.casos.filter((c) => c.alertaId === aviso.id)
    expect(casos).toHaveLength(1)
    expect(casos[0]).toMatchObject({ clave: 'string_sin_corriente', gravedad: 'critica' })
    expect((await ficha(cliente)).alertas.find((a) => a.id === aviso.id)!.tecnico).toBeNull()
  })

  it('el apagón trae la calle en cero, la batería y, solo en campo, los vecinos', async () => {
    await evaluarReglas(e.ctx, casa, { 'red.tension': 0 }, e.ctx.ahora(), true)
    await guardarLectura(e.ctx, casa, e.ctx.ahora(), 'emulado', { 'red.tension': 0, 'bateria.soc': 61 }, [])
    const caso = (await ficha(tecnico)).casos.find((c) => c.clave === 'sin_red')!
    expect(caso).toMatchObject({ gravedad: 'info', toca: ['alterna'], perdidaKwh: null })
    expect(caso.pruebas.map((p) => p.clave)).toContain('bateria.soc')
    expect(caso.vecinos!.length).toBeGreaterThan(0)
    expect(caso.vecinos![0]).toMatchObject({ km: expect.any(Number), calle: expect.any(String) })
    expect((await ficha(cliente)).casos.find((c) => c.clave === 'sin_red')!.vecinos).toBeNull()

    // Sin el servicio anotado no se dice cuánto debe dar, por mucho que haya medido: estos días, 122 V.
    const anotar = (red: unknown, token = tecnico) => e.ok('PUT', `/sistemas/${casa}`, { token, cuerpo: { red } })
    await anotar(null)
    const medir = async () => (await ficha(tecnico)).casos.find((c) => c.clave === 'sin_red')!.medir!
    expect(await medir()).toEqual([{ id: 'tension_calle', que: 'Tensión en el breaker de entrada (falta anotar la red)', unidad: 'V', esperado: { min: null, max: null }, segun: null, conTension: true, falta: 'red' }])
    // Lo medido solo sirve para proponerlo, y solo a quien puede confirmarlo.
    expect((await ficha(tecnico)).red).toEqual({ tensionFasesV: null, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'propuesta', anotadaPor: null, fecha: null })
    expect((await ficha(cliente)).red).toBeNull()

    await anotar({ tensionFasesV: 240, tensionNeutroV: 120, fases: 1 })
    const anotada = { tensionFasesV: 240, tensionNeutroV: 120, fases: 1, frecuenciaHz: 60, origen: 'anotada', anotadaPor: expect.any(String), fecha: '2026-12-26' }
    expect((await ficha(cliente)).red).toEqual(anotada)
    const rangos = async () => (await medir()).map((m) => [m.id, m.que, m.esperado, m.falta])
    const de240 = [
      ['tension_calle', 'Tensión en el breaker de entrada, L1-L2', { min: 208, max: 252 }, undefined],
      ['tension_calle_ln', 'Tensión en el breaker de entrada, L1-N', { min: 108, max: 132 }, undefined],
    ]
    expect(await rangos()).toEqual(de240)
    // Un mes con la calle baja no baja lo que se espera.
    const dias = await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, casa))
    await e.ctx.bd.update(t.diarios).set({ medidas: { 'red.tension': [88, 92, 95] } }).where(eq(t.diarios.sistemaId, casa))
    expect(await rangos()).toEqual(de240)
    for (const d of dias) await e.ctx.bd.update(t.diarios).set({ medidas: d.medidas }).where(and(eq(t.diarios.sistemaId, casa), eq(t.diarios.dia, d.dia)))
    // Trifásico de 208 y solo fase y neutro.
    await anotar({ tensionFasesV: 208, tensionNeutroV: 120, fases: 3 })
    expect((await medir())[0]!.esperado).toEqual({ min: 187, max: 229 })
    await anotar({ tensionFasesV: null, tensionNeutroV: 120, fases: 1 })
    expect(await rangos()).toEqual([['tension_calle', 'Tensión en el breaker de entrada, L1-N', { min: 108, max: 132 }, undefined]])
    expect((await e.pedir('PUT', `/sistemas/${casa}`, { token: tecnico, cuerpo: { red: { tensionFasesV: null, tensionNeutroV: null, fases: 1 } } })).estado).toBe(400)
    expect((await e.pedir('PUT', `/sistemas/${casa}`, { token: cliente, cuerpo: { red: null } })).estado).toBe(403)
    await anotar(null)
    expect((await medir())[0]).toMatchObject({ falta: 'red' })
  })

  it('cuando la salud dice que produce poco, sale como caso con lo que faltó, estimado', async () => {
    const finca = idDemo('casa-deye')
    expect((await ficha(admin, finca)).casos.map((c) => c.clave)).not.toContain('produccion_baja')
    await e.ctx.bd.update(t.diarios).set({ pv: sql`${t.diarios.pv} * 0.4` }).where(eq(t.diarios.sistemaId, finca))
    const x = await ficha(admin, finca)
    expect(x.salud.componentes.find((c) => c.clave === 'produccion')!.puntaje).toBeLessThan(75)
    const caso = x.casos.find((c) => c.clave === 'produccion_baja')!
    expect(caso).toMatchObject({ alertaId: null, gravedad: 'info', perdidaKwh: { tipo: 'estimado' } })
    expect(caso.perdidaKwh!.valor).toBeGreaterThan(10)
    expect(caso.pruebas[0]!.valor.valor).toBeLessThan(80)
    expect(caso.llevar!.map((i) => i.id)).toContain('limpieza')
  })

  it('marcado como averiado va primero', async () => {
    await e.ok('PUT', `/sistemas/${casa}/averia`, { token: tecnico, cuerpo: { averiado: true, motivo: 'Inversor apagado' } })
    const [primero] = (await ficha(cliente)).casos
    expect(primero).toMatchObject({ clave: 'averiado', gravedad: 'critica', titulo: 'Marcado como averiado: Inversor apagado' })
    await e.ok('PUT', `/sistemas/${casa}/averia`, { token: tecnico, cuerpo: { averiado: false } })
  })
})

describe('recién instalado', () => {
  it('no puntúa la salud hasta llevar siete días y dice qué pasos faltan', async () => {
    const { sistema } = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', {
      token: tecnico, cuerpo: {
        cliente: { nombre: 'Cliente Demo Nuevo', correo: null, telefono: null }, nombre: 'Casa recién puesta', tipo: 'hibrido', sector: 'Naco',
        latitud: 18.47, longitud: -69.93, instalado: '2026-12-25',
        equipos: [{ catalogoId: 'eq-inv-luxpower-10k', cantidad: 1, instalado: '2026-12-25', instaladoPor: 'Técnica Demo' }, { catalogoId: 'eq-mod-cs-590', cantidad: 8 }, { catalogoId: 'eq-bat-hinaess-16k', cantidad: 1 }],
        strings: [{ mppt: 1, nombre: 'String 1', panelCatalogoId: 'eq-mod-cs-590', enSerie: 8 }],
      },
    })
    let x = await ficha(tecnico, sistema.id)
    expect(x.salud).toMatchObject({ puntaje: null, estado: 'desconocida' })
    expect(x.salud.resumen).toContain('siete días')
    expect(x.sistema.equipos.find((q) => q.tipo === 'inversor')!.instaladoPor).toBe('Técnica Demo')
    expect(x.puesta).toMatchObject({ instalado: '2026-12-25', saludDesde: '2027-01-01', primeraLectura: null })
    const hechos = () => Object.fromEntries(x.puesta!.pasos.map((p) => [p.clave, p.hecho]))
    expect(hechos()).toMatchObject({ link_en_linea: false, strings_medidos: false, aislamiento: false, respaldo_probado: false, carga_completa: false, primer_dia: false, siete_dias: false })
    expect(x.lectura).toBeNull()
    expect(x.hoy.pvKwh).toEqual({ valor: null, motivo: 'sin_datos' })

    await guardarLectura(e.ctx, sistema.id, e.ctx.ahora(), 'emulado', { 'pv.potencia': 1200, 'bateria.soc': 100 }, [])
    x = await ficha(tecnico, sistema.id)
    expect(x.puesta!.primeraLectura).toBe(new Date(e.reloj.t).toISOString())
    expect(hechos().carga_completa).toBe(true)

    // Una semana después ya no está por salir.
    await e.ctx.bd.update(t.sistemas).set({ instalado: '2026-12-01' }).where(eq(t.sistemas.id, sistema.id))
    expect((await ficha(tecnico, sistema.id)).puesta).toBeNull()
  })
})

describe('historial y fotos', () => {
  it('mezcla visitas, avisos, apagones y más, lo más reciente primero y por páginas', async () => {
    const todo = await historial(tecnico, '?porPagina=100')
    expect(todo.totalFilas).toBe(todo.filas.length)
    expect(todo.filas.map((f) => f.ts)).toEqual([...todo.filas.map((f) => f.ts)].sort().reverse())
    expect(new Set(todo.filas.map((f) => f.id)).size).toBe(todo.filas.length)
    for (const tipo of ['visita', 'hallazgo', 'apagon', 'cotizacion']) expect(todo.filas.some((f) => f.tipo === tipo), tipo).toBe(true)
    const visita = todo.filas.find((f) => f.tipo === 'visita' && f.visita!.tipo === 'preventiva')!
    expect(visita.quien).toEqual(expect.any(String))
    expect(visita.visita!.fotos).toBeGreaterThan(0)
    expect(visita.visita!.medidas.length).toBeGreaterThan(0)
    expect(visita.visita!.medidas[0]).toMatchObject({ etiqueta: expect.any(String), valor: expect.any(Number), malo: expect.any(Boolean) })

    const una = await historial(cliente, '?porPagina=2&pagina=2')
    expect(una.filas).toHaveLength(2)
    expect((await historial(cliente, '?tipos=apagon,cotizacion')).filas.every((f) => f.tipo === 'apagon' || f.tipo === 'cotizacion')).toBe(true)
  })

  it('el cliente solo ve lo publicado: ni visitas a medias ni sus fotos', async () => {
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: tecnico, cuerpo: { tipo: 'correctiva', programada: '2026-12-26T18:00:00Z', motivo: 'Revisión' } })
    await e.ok('POST', `/visitas/${v.id}/empezar`, { token: tecnico })
    const ids = async (token: string) => (await historial(token, '?tipos=visita&porPagina=100')).filas.map((f) => f.visitaId)
    expect(await ids(tecnico)).toContain(v.id)
    expect(await ids(cliente)).not.toContain(v.id)

    const fotos = await e.ok<Api.PaginaFotos>('GET', `/sistemas/${casa}/fotos?porPagina=2`, { token: cliente })
    expect(fotos.filas).toHaveLength(2)
    expect(fotos.totalFilas).toBeGreaterThan(2)
    expect(fotos.filas[0]).toMatchObject({ visitaId: expect.any(String), fecha: expect.any(String), url: expect.stringContaining('/api/fotos/') })
  })

  it('al cerrar un cambio queda quién instaló, que es nuevo, y lo que duró la visita', async () => {
    const completa = idDemo('a:preventiva')
    await e.ctx.bd.update(t.visitas).set({ estado: 'en_curso', empezada: new Date(e.reloj.t - 90 * MINUTO) }).where(eq(t.visitas.id, completa))
    const antes = (await ficha(tecnico)).sistema.equipos.find((q) => q.tipo === 'bateria')!
    await e.ok('POST', `/visitas/${completa}/cambios`, { token: tecnico, cuerpo: { accion: 'reemplazado', equipoId: antes.id, catalogoId: 'eq-bat-hinaess-16k', cantidad: antes.cantidad } })
    const enviada = await e.ok<Api.Visita>('POST', `/visitas/${completa}/enviar`, { token: tecnico })
    await e.ok('POST', `/visitas/${completa}/cerrar`, { token: admin, cuerpo: { resumen: 'Batería cambiada.', salud: enviada.propuesta!.salud, motivo: null } })

    const x = await ficha(cliente)
    const nueva = x.sistema.equipos.find((q) => q.tipo === 'bateria')!
    expect(nueva.id).not.toBe(antes.id)
    expect(nueva.instaladoPor).toBe(enviada.tecnico)
    expect(x.equipos.find((q) => q.id === nueva.id)!.cambiado).toBe('2026-12-26')
    const todo = await historial(cliente, '?porPagina=100')
    expect(todo.filas.find((f) => f.tipo === 'visita' && f.visitaId === completa)!.visita).toMatchObject({ duracionMin: 90, cambios: 1 })
    expect(todo.filas.some((f) => f.tipo === 'cambio' && f.equipoId === antes.id)).toBe(true)
  })

  it('una duración que no es creíble no se cuenta', async () => {
    const completa = idDemo('a:preventiva')
    const dura = async (min: number) => {
      await e.ctx.bd.update(t.visitas).set({ enviada: new Date(e.reloj.t), empezada: new Date(e.reloj.t - min * MINUTO) }).where(eq(t.visitas.id, completa))
      return (await historial(cliente, '?porPagina=100')).filas.find((f) => f.tipo === 'visita' && f.visitaId === completa)!.visita!.duracionMin
    }
    expect(await dura(1)).toBeNull()
    expect(await dura(3 * 24 * 60)).toBeNull()
    expect(await dura(45)).toBe(45)
  })
})

describe('series por día', () => {
  it('da media, mínimo y máximo de cada día y los kWh por separado', async () => {
    const claves = 'bateria.soc,energia.hoy.pv,energia.hoy.importada,energia.hoy.exportada,energia.hoy.cargaBateria,energia.hoy.descargaBateria'
    const x = await e.ok<Api.Series>('GET', `/sistemas/${casa}/series?claves=${claves}&desde=2026-12-20&intervalo=dia`, { token: cliente })
    expect(x.intervaloMin).toBe(1440)
    expect(x.ts).toHaveLength(7)
    const soc = x.series[0]!
    expect(soc.minimos).toHaveLength(7)
    soc.valores.forEach((v, i) => {
      if (v === null) return
      expect(soc.minimos![i]!).toBeLessThanOrEqual(v)
      expect(soc.maximos![i]!).toBeGreaterThanOrEqual(v)
    })
    for (const s of x.series.slice(1)) {
      expect(s.minimos).toBeUndefined()
      expect(s.valores.filter((v) => v !== null).length).toBeGreaterThan(0)
    }
    const horas = await e.ok<Api.Series>('GET', `/sistemas/${casa}/series?claves=bateria.soc`, { token: cliente })
    expect(horas.series[0]!.minimos).toBeUndefined()
  })
})

describe('lecturas que llegan', () => {
  it('por medias horas: a tiempo, tarde o nunca; y la señal de un Link callado, con su fecha', async () => {
    const link = await linkDePrueba(e, 'EL-FICH-0001')
    await link.publicar('estado', { enLinea: true, senal: -61 })
    await link.vincular(otra)
    // Vinculado a las 12:00. Media hora a tiempo…
    const inicio = e.reloj.t
    for (let i = 0; i < 30; i += 5) { e.reloj.t = inicio + i * MINUTO; await link.telemetria({ 'pv.potencia': 900 }) }
    // …luego sin internet una hora, y al volver manda la media hora que guardó. La otra no llega nunca.
    e.reloj.t = inicio + 30 * MINUTO
    await link.publicar('estado', { enLinea: false })
    e.reloj.t = inicio + 90 * MINUTO
    await link.publicar('estado', { enLinea: true, senal: -74 })
    for (let i = 30; i < 60; i += 5) await link.publicar('telemetria', { seq: 100 + i, ts: new Date(inicio + i * MINUTO).toISOString(), origen: 'emulado', valores: { 'pv.potencia': 800 }, fallidas: [] })
    e.reloj.t = inicio + 120 * MINUTO
    await link.publicar('estado', { enLinea: false })

    const x = await ficha(tecnico, otra)
    expect(x.monitoreo.llegadas.intervaloMin).toBe(30)
    expect(x.monitoreo.llegadas.dias).toHaveLength(14)
    const hoy = x.monitoreo.llegadas.dias.at(-1)!
    expect(hoy.tramos).toHaveLength(48)
    // 12:00 local es el tramo 24.
    expect(hoy.tramos.slice(23, 29)).toEqual([null, 'llego', 'tarde', 'falta', 'falta', null])
    expect(x.monitoreo.cortes.find((c) => c.minutos === 60)).toMatchObject({ llegoDespues: true })
    expect(x.sistema.monitoreo).toMatchObject({ enLinea: false, senalDbm: null, ultimaSenal: { dbm: -74, ts: expect.any(String) } })
    expect(x.sistema.monitoreo!.llegaron).toBeDefined()
    // En la lista no se calcula.
    const lista = await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })
    expect(lista.find((s) => s.id === otra)!.monitoreo!.llegaron).toBeUndefined()
    const cortes = (await historial(tecnico, '?tipos=corte_link', otra)).filas
    expect(cortes.find((c) => c.detalle === 'Las lecturas llegaron después.')).toBeTruthy()
    const guardados = await e.ctx.bd.select({ tarde: t.cubos.tarde }).from(t.cubos).where(and(eq(t.cubos.sistemaId, otra), eq(t.cubos.tarde, true)))
    expect(guardados.length).toBe(6)
    await link.cerrar()
  })
})

describe('lo que lee un inversor de verdad', () => {
  /** Tres horas de un día nuevo, cada cinco minutos, con contadores que suben. */
  const madrugada = async (dia: string, tambien: (h: number) => Record<string, number>) => {
    const cero = Date.parse(`${dia}T04:00:00Z`)
    for (let t = cero; t <= cero + 180 * MINUTO; t += 5 * MINUTO) {
      const h = (t - cero) / (60 * MINUTO)
      e.reloj.t = t
      await guardarLectura(e.ctx, casa, new Date(t), 'real', {
        'bateria.soc': 60, 'bateria.celda.max': 3.342, 'bateria.celda.min': 3.311, 'bateria.temperatura': 27,
        'energia.hoy.pv': 0, 'energia.hoy.importada': h, 'energia.hoy.exportada': 0, 'energia.hoy.cargaBateria': 0, 'energia.hoy.descargaBateria': h, ...tambien(h),
      }, [])
    }
    const x = await ficha(tecnico), historia = await e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=dia&fecha=${dia}`, { token: tecnico })
    return { x, totales: historia.totales }
  }

  it('las celdas y la temperatura de la batería van como medidas; el consumo sale de la cuenta mientras el equipo no lo cuente', async () => {
    const { x, totales } = await madrugada('2027-01-05', () => ({}))
    const lecturas = x.equipos[x.sistema.equipos.findIndex((q) => q.tipo === 'bateria')]!.lecturas
    for (const [clave, valor] of [['bateria.celda.max', 3.342], ['bateria.celda.min', 3.311], ['bateria.temperatura', 27]] as const) {
      expect(lecturas.find((l) => l.clave === clave)!.valor, clave).toEqual({ valor, tipo: 'medido' })
    }
    const { ahora } = await e.ok<Api.Bateria>('GET', `/sistemas/${casa}/bateria`, { token: tecnico })
    expect([ahora.celdaMaxV, ahora.celdaMinV, ahora.temperaturaC, ahora.diferenciaCeldasMv]).toEqual([
      { valor: 3.342, tipo: 'medido' }, { valor: 3.311, tipo: 'medido' }, { valor: 27, tipo: 'medido' }, { valor: 31, tipo: 'calculado' },
    ])
    expect(totales).toMatchObject({ carga: 6, cargaCalculada: true })
  })

  it('si el equipo cuenta el consumo, manda su contador y va como medido', async () => {
    const { totales } = await madrugada('2027-01-07', (h) => ({ 'energia.hoy.carga': h * 1.9 }))
    expect(totales).toMatchObject({ carga: 5.7, cargaCalculada: false })
    const { actual } = await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=dia&fecha=2027-01-07`, { token: tecnico })
    expect(actual.consumoKwh).toMatchObject({ valor: 5.7, tipo: 'medido' })
  })
})
