/** Lo que pidió el diseño nuevo: datos del monitoreo, preparar una visita, la agenda, la foto del sistema y las cotizaciones del técnico. */
import { and, eq, inArray, lt } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { distanciaKm, FACTOR_CALLE } from '../src/dominio/agenda.ts'
import { proponerLlevar } from '../src/dominio/llevar.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion')
const MINUTO = 60_000, DIA = 86_400_000

let e: Entorno
let admin: string, tecnico: string, cliente: string
let link: Awaited<ReturnType<typeof linkDePrueba>>

const avanzar = (ms: number) => { e.reloj.t += ms }
const sistema = (token = admin, id = casa) => e.ok<Api.Sistema>('GET', `/sistemas/${id}`, { token })
const crear = async (x: Record<string, unknown> = {}, id = casa, token = tecnico) =>
  e.ok<Api.VisitaResumen>('POST', `/sistemas/${id}/visitas`, { token, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + DIA).toISOString(), ...x } })
const ver = (id: string, token = tecnico) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })
const preparar = (id: string, cuerpo: Api.EntradaPreparacion | Record<string, unknown>, token = tecnico) => e.pedir<Api.Visita>('PUT', `/visitas/${id}/preparacion`, { token, cuerpo })
const ids = (v: { llevar?: Api.ItemLlevar[] | null }) => v.llevar!.map((x) => x.id)

beforeAll(async () => {
  e = await crearEntorno()
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
}, 120_000)
afterAll(async () => {
  await link?.cerrar()
  await e.cerrar()
})

describe('datos del monitoreo', () => {
  it('señal, cola y en qué tramos llegaron lecturas; sin conexión, lo de ahora va ausente', async () => {
    link = await linkDePrueba(e, 'EL-CAMP-0001')
    await link.vincular(casa)
    await link.publicar('estado', { enLinea: true, red: 'wifi', senal: -67, enCola: 3 })
    // Recién llegado: aún no ha pasado un cuarto de hora del que opinar.
    expect((await sistema()).monitoreo).toMatchObject({ salida: 'wifi', senalDbm: -67, enCola: 3, llegaron: { hoy: null, dias30: null } })

    // Cuatro tramos de cinco minutos, y en el tercero no llega nada.
    for (const llega of [true, true, false, true]) {
      avanzar(MINUTO)
      if (llega) await link.telemetria({ 'bateria.soc': 60 })
      avanzar(4 * MINUTO)
    }
    expect((await sistema(cliente)).monitoreo!.llegaron).toEqual({ hoy: 0.75, dias30: 0.75 })

    await link.publicar('estado', { enLinea: false })
    expect((await sistema()).monitoreo).toMatchObject({ enLinea: false, salida: 'wifi', senalDbm: null, enCola: null, llegaron: { hoy: 0.75 } })
  })

  it('los treinta días salen de la cobertura de cada día, y un día sin nada cuenta como cero', async () => {
    const hace = (n: number) => new Date(e.reloj.t - n * DIA).toISOString().slice(0, 10)
    await e.ctx.bd.delete(t.diarios).where(eq(t.diarios.sistemaId, casa))
    // Fuera lo sembrado de hoy: quedan los tres tramos que mandó este Link.
    await e.ctx.bd.delete(t.cubos).where(and(eq(t.cubos.sistemaId, casa), lt(t.cubos.ts, new Date('2026-12-26T16:00:00Z'))))
    await e.ctx.bd.insert(t.diarios).values([{ sistemaId: casa, dia: hace(2), origen: 'emulado', cobertura: 1 }, { sistemaId: casa, dia: hace(1), origen: 'emulado', cobertura: 0.5 }])
    // Llegó hace cuatro días a media mañana: ese no cuenta; de los tres siguientes, uno no tiene nada.
    await e.ctx.bd.update(t.links).set({ vinculado: new Date(e.reloj.t - 4 * DIA) }).where(eq(t.links.linkId, link.linkId))
    const { dias30, hoy } = (await sistema()).monitoreo!.llegaron!
    // Hoy pesa lo que lleva: 12 h 20 de 24, con tres tramos de 148.
    const parte = 148 / 288
    expect(hoy).toBeCloseTo(3 / 148, 3)
    expect(dias30).toBeCloseTo((1 + 0.5 + (3 / 148) * parte) / (3 + parte), 3)
  })
})

describe('preparar una visita', () => {
  it('la duración sale del tipo si nadie la dice', async () => {
    expect((await crear()).duracionMin).toBe(90)
    expect((await crear({ tipo: 'correctiva', motivo: 'Prueba' })).duracionMin).toBe(120)
    expect((await crear({ tipo: 'puesta_en_marcha' }, casa, admin)).duracionMin).toBe(240)
    expect((await crear({ duracionMin: 45 }, otra)).duracionMin).toBe(45)
    for (const duracionMin of [0, 10, 721, 30.5]) {
      expect((await e.pedir('POST', `/sistemas/${casa}/visitas`, { token: tecnico, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + DIA).toISOString(), duracionMin } })).estado, String(duracionMin)).toBe(400)
    }
  })

  it('propone qué llevar según el tipo, el aviso y los equipos', async () => {
    const [alerta] = await e.ctx.bd.insert(t.alertas).values({ sistemaId: casa, codigo: 'sin_comunicacion', clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', titulo: 't', detalle: 'd', desde: e.ctx.ahora() }).returning()
    const v = await ver((await crear({ tipo: 'correctiva', alertaId: alerta!.id })).id)
    const por = Object.fromEntries(v.llevar!.map((x) => [x.id, x.por]))
    // Lo de cortar y comprobar va siempre.
    expect(por).toMatchObject({ multimetro: 'visita', candado: 'visita', guantes: 'visita', crimpadora: 'visita', 'link-repuesto': 'aviso', rs485: 'aviso', 'llave-bornes': 'equipo' })
    expect(v.llevar!.every((x) => !x.listo && x.cantidad >= 1)).toBe(true)
    expect(new Set(ids(v)).size).toBe(v.llevar!.length)
    // La de siempre sin aviso ni batería no pide nada de eso.
    expect(proponerLlevar({ tipo: 'preventiva', baterias: 0, strings: 2, conLink: true }).map((x) => x.id)).not.toContain('llave-bornes')
    expect(proponerLlevar({ tipo: 'puesta_en_marcha', baterias: 0, strings: 3, conLink: false }).find((x) => x.id === 'mc4')!.cantidad).toBe(3)
  })

  it('se marca y se edita, y mandarlo otra vez al volver la señal no cambia nada', async () => {
    const v = await ver((await crear()).id)
    const mio = '6b0f2f3e-6f7a-4b1a-9a57-2f7f0f7d2b10'
    const lote = { llevar: { multimetro: { listo: true }, limpieza: { cantidad: 2 }, escalera: { quitar: true } }, nuevos: [{ id: mio, tipo: 'pieza', nombre: 'Abrazaderas', cantidad: 12 }] }
    const uno = (await preparar(v.id, lote)).cuerpo
    expect(uno.llevar!.find((x) => x.id === 'multimetro')).toMatchObject({ listo: true })
    expect(uno.llevar!.find((x) => x.id === 'limpieza')).toMatchObject({ cantidad: 2, listo: false })
    expect(ids(uno)).not.toContain('escalera')
    expect(uno.llevar!.find((x) => x.id === mio)).toEqual({ id: mio, tipo: 'pieza', nombre: 'Abrazaderas', cantidad: 12, listo: false, por: 'mano' })
    expect((await preparar(v.id, lote)).cuerpo.llevar).toEqual(uno.llevar)
    // Una marca atrasada de lo que ya se quitó no lo devuelve.
    expect((await preparar(v.id, { llevar: { escalera: { listo: true } }, duracionMin: 60 })).cuerpo).toMatchObject({ duracionMin: 60, llevar: uno.llevar })
    // Preparar no es trabajar la visita: todavía se puede mover, y la lista va con ella.
    const movida = await e.ok<Api.VisitaResumen>('PUT', `/visitas/${v.id}`, { token: admin, cuerpo: { programada: new Date(e.reloj.t + 3 * DIA).toISOString() } })
    expect((await ver(movida.id)).llevar).toEqual(uno.llevar)
    expect((await preparar(v.id, lote, cliente)).estado).toBe(403)
    await e.ok('POST', `/visitas/${v.id}/cancelar`, { token: tecnico, cuerpo: { motivo: 'Prueba' } })
    expect((await preparar(v.id, lote)).estado).toBe(409)
  })

  it('al cliente no le llega la lista', async () => {
    const informe = await ver(idDemo('a:preventiva'), cliente)
    expect(informe.llevar).toBeNull()
    expect(informe.duracionMin).toBe(90)
    // De una cerrada que nadie preparó no se inventa.
    expect((await ver(idDemo('a:preventiva'))).llevar).toBeNull()
  })
})

describe('la agenda', () => {
  it('dice lo lejos que queda cada parada de la anterior, marcado como estimación', async () => {
    await e.ctx.bd.delete(t.visitas).where(inArray(t.visitas.estado, ['programada', 'en_curso']))
    const dia = (n: number, hora: number) => `2027-01-${String(n).padStart(2, '0')}T${String(hora).padStart(2, '0')}:00:00Z`
    const a = await crear({ programada: dia(4, 13) })
    const b = await crear({ programada: dia(4, 18) }, otra)
    const c = await crear({ programada: dia(5, 13) }, otra, admin)
    const agenda = await e.ok<Api.VisitaResumen[]>('GET', '/visitas/pendientes', { token: tecnico })
    const [de, hasta] = [await sistema(admin, casa), await sistema(admin, otra)]
    const km = Math.round(distanciaKm(de, hasta) * FACTOR_CALLE * 10) / 10
    expect(km).toBeGreaterThan(0)
    expect(Object.fromEntries(agenda.map((v) => [v.id, v.tramo]))).toEqual({ [a.id]: null, [b.id]: { desdeVisitaId: a.id, km, estimado: true }, [c.id]: null })
    const flota = await e.ok<Api.Flota>('GET', '/flota', { token: tecnico })
    expect(flota.agenda.find((v) => v.id === b.id)!.tramo).toMatchObject({ km, estimado: true })
  })
})

describe('la foto del sistema', () => {
  it('es la de una visita cerrada, y quien ve el sistema puede abrirla', async () => {
    const foto = (await sistema(cliente)).foto!
    expect(foto).toMatch(/^\/api\/fotos\/[0-9a-f-]{36}$/)
    const [f] = await e.ctx.bd.select().from(t.fotos).where(eq(t.fotos.id, foto.split('/').at(-1)!))
    expect(f!.campo).toBe('despues_paneles')
    expect((await e.pedir('GET', foto.replace('/api', ''), { token: cliente })).estado).toBe(200)
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })).find((s) => s.id === casa)!.foto).toBe(foto)
  })
  it('lo de una visita sin cerrar no vale de miniatura', async () => {
    await e.ctx.bd.update(t.visitas).set({ estado: 'en_curso' }).where(eq(t.visitas.sistemaId, casa))
    expect((await sistema(cliente)).foto).toBeNull()
    await e.ctx.bd.update(t.visitas).set({ estado: 'cerrada' }).where(eq(t.visitas.sistemaId, casa))
  })
})

describe('las cotizaciones del técnico', () => {
  it('ve en qué van y hasta cuándo, sin importes ni borradores', async () => {
    const [una] = await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.numero, 'COT-DEMO-0001'))
    const { id: _, ...copia } = una!
    await e.ctx.bd.insert(t.cotizaciones).values({ ...copia, numero: 'COT-DEMO-0900', estado: 'borrador' })
    const oficina = (await e.ok<Api.Flota>('GET', '/flota', { token: admin })).cotizaciones!
    const campo = (await e.ok<Api.Flota>('GET', '/flota', { token: tecnico })).cotizaciones!
    expect(oficina.map((c) => c.numero)).toContain('COT-DEMO-0900')
    expect(oficina.every((c) => c.total! > 0 && c.moneda === 'DOP')).toBe(true)
    expect(campo.map((c) => c.numero).sort()).toEqual(oficina.filter((c) => c.estado !== 'borrador').map((c) => c.numero).sort())
    expect(campo.length).toBeGreaterThan(0)
    expect(campo.every((c) => c.total === null && c.moneda === null && !!c.estado && !!c.vence)).toBe(true)
    expect((await e.ok<Api.Flota>('GET', '/flota', { token: tecnico })).facturas).toBeNull()
  })
})
