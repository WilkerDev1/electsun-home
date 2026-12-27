/** Lo que piden las pantallas del técnico: dos voces, contacto, garantías del papel, lecturas por string y propuesta. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { equipo as delCatalogo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, linkDePrueba, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const hibrida = idDemo('casa-hibrida')
const PANEL = 'eq-mod-cs-590', INVERSOR = 'eq-inv-luxpower-sna-us-6k', OTRO = 'eq-inv-deye-sun-8k-sg05lp1-eu-sm2'
beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())

const contacto = { nombre: 'Cliente Ficticio', telefono: '809-555-0190', direccion: 'Calle de Ejemplo 7 (ficticia)', latitud: 18.47, longitud: -69.92 }
const nave = (extra: object = {}) => ({
  cliente: { nombre: contacto.nombre, correo: null, telefono: contacto.telefono },
  nombre: 'Nave de Ejemplo', tipo: 'inyeccion', escena: 'fabrica', sector: 'Naco', latitud: contacto.latitud, longitud: contacto.longitud,
  instalado: '2026-12-01', direccion: contacto.direccion, equipos: [{ catalogoId: INVERSOR, cantidad: 1 }], ...extra,
})
const crear = async (extra: object = {}) => (await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: tecnico, cuerpo: nave(extra) })).sistema
const detalle = (s: string, token = tecnico) => e.ok<Api.Sistema>('GET', `/sistemas/${s}`, { token })
const visitar = (s: string, extra: object = {}) =>
  e.ok<Api.VisitaResumen>('POST', `/sistemas/${s}/visitas`, { token: tecnico, cuerpo: { tipo: 'preventiva', programada: '2026-12-27T13:00:00Z', ...extra } })
const visita = (id: string, token = tecnico) => e.ok<Api.Visita>('GET', `/visitas/${id}`, { token })
const enviada = (id: string) => e.ctx.bd.update(t.visitas).set({ estado: 'pendiente_validacion' }).where(eq(t.visitas.id, id))
const cerrar = (id: string, salud: number | null) =>
  e.pedir<Api.Visita>('POST', `/visitas/${id}/cerrar`, { token: admin, cuerpo: { resumen: 'Hecho.', salud, motivo: null } })

describe('dos voces', () => {
  it('al cliente de tú y con el nombre de su sitio; a los demás, del sitio', async () => {
    const s = await crear()
    expect(s.situacion).toMatchObject({ frase: 'Tu sistema aún no está conectado', fraseCampo: 'El sistema aún no está conectado' })

    const l = await linkDePrueba(e, 'EL-TECN-0001')
    await l.vincular(s.id)
    await l.publicar('estado', { enLinea: true })
    for (let i = 0; i < 2; i++) {
      await l.telemetria({ 'red.tension': 0, 'red.potencia': 0, 'pv.potencia': 0 })
      e.reloj.t += 5000
    }
    // El cliente de esta nave no tiene cuenta: su voz se ve en lo que llega a todos.
    const sistema = await detalle(s.id)
    expect(sistema.situacion).toMatchObject({ frase: 'Sin red eléctrica. Tu fábrica está sin energía', fraseCampo: 'Sin red eléctrica. La fábrica está sin energía' })
    const [alerta] = await e.ok<Api.Alerta[]>('GET', `/sistemas/${s.id}/alertas?activas=true`, { token: tecnico })
    expect(alerta!.detalle).toBe('La fábrica está sin energía hasta que vuelva.')

    // Donde el contrato trae una sola frase, va la de quien pregunta.
    expect((await e.ok<Api.Salud>('GET', `/sistemas/${s.id}/salud`, { token: tecnico })).resumen).toBe(sistema.situacion.fraseCampo)
    const { puntos } = await e.ok<Api.Historia>('GET', `/sistemas/${s.id}/historia?periodo=dia`, { token: tecnico })
    expect(puntos.find((p) => p.situacion)!.situacion).toMatchObject({ frase: 'Sin red eléctrica. Tu fábrica está sin energía', fraseCampo: 'Sin red eléctrica. La fábrica está sin energía' })
    expect((await visitar(s.id, { tipo: 'correctiva' })).motivo).toBe(sistema.situacion.fraseCampo)
    const { whatsapp } = await e.ok<{ whatsapp: string | null }>('POST', `/sistemas/${s.id}/solicitudes`, { token: tecnico, cuerpo: { tipo: 'problema', detalle: '' } })
    expect(decodeURIComponent(whatsapp!)).toContain('Ahora: Sin red eléctrica. La fábrica está sin energía.')
    await l.cerrar()
  })
})

describe('contacto', () => {
  it('el mismo en el sistema y en la visita; el cliente no lo recibe', async () => {
    const s = await crear()
    expect(s.contacto).toEqual(contacto)
    expect((await visitar(s.id)).contacto).toEqual(contacto)
    expect((await detalle(s.id, admin)).contacto).toEqual(contacto)
    expect((await detalle(hibrida, cliente)).contacto).toBeNull()
  })
})

describe('garantías del papel', () => {
  const delInversor = (s: Api.Sistema) => s.equipos.find((x) => x.tipo === 'inversor')!
  const avisos = async (s: string) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${s}/alertas?activas=true`, { token: tecnico })).filter((a) => a.asunto === 'garantia')
  const papel = [
    // Mismo concepto que el catálogo, escrito sin tildes: manda el papel.
    { concepto: 'garantia de producto', vence: '2027-02-01' },
    { concepto: 'Mano de obra', vence: '2029-01-01', condiciones: 'Con mantenimiento anual' },
  ]

  it('se suman a las del catálogo, mandan en el mismo concepto y avisan al vencer', async () => {
    const s = await crear({ equipos: [{ catalogoId: INVERSOR, cantidad: 1, garantias: papel }], reservaPct: 25 })
    expect(s.reservaPct).toBe(25)
    expect(delInversor(s).garantias).toEqual([
      { concepto: 'garantia de producto', vence: '2027-02-01', condiciones: null, estado: 'por_vencer' },
      { concepto: 'Mano de obra', vence: '2029-01-01', condiciones: 'Con mantenimiento anual', estado: 'vigente' },
    ])
    expect((await avisos(s.id)).map((a) => a.detalle)).toEqual([expect.stringContaining('garantia de producto vence')])

    // Corregir el modelo por el escaneo no borra lo anotado.
    const otro = delCatalogo(OTRO)!
    const id = idDemo('escaneo:garantias')
    await e.ctx.bd.insert(t.escaneos).values({
      id, sistemaId: s.id,
      resultado: { id, sistemaId: s.id, estado: 'listo', pedido: e.ctx.ahora().toISOString(), duracionMs: 1, error: null, secciones: [], deducido: [{ campo: 'Modelo del inversor', valor: `${otro.brand} ${otro.modelSeries}`, coincide: false, aplicable: true }] },
    })
    const aplicado = await e.ok<Api.Sistema>('POST', `/escaneos/${id}/aplicar`, { token: tecnico, cuerpo: { campos: ['Modelo del inversor'] } })
    expect(delInversor(aplicado)).toMatchObject({ catalogoId: OTRO })
    expect(delInversor(aplicado).garantias.map((g) => g.concepto)).toEqual(['garantia de producto', 'Mano de obra'])

    // El que entra en una visita trae las suyas.
    const v = await visitar(s.id)
    await e.ok('PUT', `/visitas/${v.id}/cambios`, {
      token: tecnico,
      cuerpo: [{ accion: 'reemplazado', equipoId: delInversor(aplicado).id, catalogoId: INVERSOR, garantias: [{ concepto: 'Extendida', vence: '2035-12-01' }] }],
    })
    await enviada(v.id)
    expect((await cerrar(v.id, null)).estado).toBe(200)
    expect(delInversor(await detalle(s.id)).garantias.map((g) => g.concepto)).toEqual(['Garantía de producto', 'Extendida'])
    expect(await avisos(s.id)).toEqual([])
  })
})

describe('visitas de ejemplo', () => {
  it('un string que da corriente tiene su tensión, y nada sin medir va en cero', async () => {
    // Solo las sembradas: las que cierran otras pruebas van casi vacías.
    const demo = ['casa-hibrida', 'casa-inyeccion', 'casa-deye'].map((x) => idDemo(x))
    const cerradas = (await e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.estado, 'cerrada'))).filter((v) => demo.includes(v.sistemaId))
    expect(cerradas.length).toBeGreaterThan(2)
    for (const { respuestas } of cerradas) {
      const strings = Object.keys(respuestas).filter((k) => k.startsWith('string_corriente#'))
      expect(strings.length).toBeGreaterThan(0)
      for (const k of strings) expect(respuestas[k.replace('corriente', 'voltaje')]).toBeGreaterThan(100)
      expect(Object.entries(respuestas).filter(([, x]) => x === 0)).toEqual([])
    }
  })
})

describe('lecturas del inversor en la visita', () => {
  const cadena = (mppt: number, nombre: string) => ({ mppt, nombre, panelCatalogoId: PANEL, enSerie: 8 })
  const marca = { 'red.tension': 122, 'pv.1.corriente': 9.12, 'pv.1.tension': 330.5, 'pv.2.corriente': 4.2, 'pv.2.tension': 340 }

  async function empezada(linkId: string, potencia: number) {
    const s = await crear({ equipos: [{ catalogoId: INVERSOR, cantidad: 1 }], strings: [cadena(1, 'A'), cadena(1, 'B'), cadena(2, 'C')] })
    const l = await linkDePrueba(e, linkId)
    await l.vincular(s.id)
    await l.publicar('estado', { enLinea: true })
    await l.telemetria({ ...marca, 'pv.potencia': potencia })
    await l.cerrar()
    const v = await e.ok<Api.Visita>('POST', `/visitas/${(await visitar(s.id)).id}/empezar`, { token: tecnico })
    const de = (campo: string, nombre: string) => v.respuestas[`${campo}#${s.strings.find((x) => x.nombre === nombre)!.id}`]
    return { v, de }
  }

  it('cada string con su MPPT; si comparten, la corriente queda para medirla', async () => {
    const { de } = await empezada('EL-TECN-0002', 3000)
    expect([de('string_corriente', 'A'), de('string_corriente', 'B'), de('string_corriente', 'C')]).toEqual([undefined, undefined, 4.2])
    expect([de('string_voltaje', 'A'), de('string_voltaje', 'B'), de('string_voltaje', 'C')]).toEqual([330.5, 330.5, 340])
  })
  it('sin producción no se anota nada por string', async () => {
    const { v, de } = await empezada('EL-TECN-0003', 0)
    expect([de('string_corriente', 'C'), de('string_voltaje', 'C')]).toEqual([undefined, undefined])
    expect(v.respuestas.potencia_fv).toBe(0)
  })
})

describe('propuesta de cierre', () => {
  it('es lo que se publica si nadie lo cambia, y sigue a lo que se corrija', async () => {
    const s = await crear({ equipos: [{ catalogoId: INVERSOR, cantidad: 1 }], strings: ['A', 'B', 'C'].map((nombre, i) => ({ mppt: i + 1, nombre, panelCatalogoId: PANEL, enSerie: 8 })) })
    const v = await visitar(s.id)
    expect((await visita(v.id)).propuesta).toEqual({ resumen: null, salud: null })
    const corriente = (nombre: string) => `string_corriente#${s.strings.find((x) => x.nombre === nombre)!.id}`
    const responder = (respuestas: object, token = tecnico) => e.ok<Api.Visita>('PUT', `/visitas/${v.id}/respuestas`, { token, cuerpo: { respuestas } })
    const escrita = await responder({ resumen_cliente: ' Todo quedó bien. ', [corriente('A')]: 10, [corriente('B')]: 10, [corriente('C')]: 10 })
    expect(escrita.propuesta).toEqual({ resumen: 'Todo quedó bien.', salud: 100 })

    await enviada(v.id)
    const corregida = await responder({ [corriente('C')]: 5 }, admin)
    expect(corregida.propuesta).toEqual({ resumen: 'Todo quedó bien.', salud: 83 })
    expect(corregida.salud).toBe(83)
    expect((await cerrar(v.id, 100)).estado).toBe(422)
    const cerrada = await cerrar(v.id, 83)
    expect(cerrada.estado).toBe(200)
    expect(cerrada.cuerpo.propuesta).toBeNull()
  })
})
