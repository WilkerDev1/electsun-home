/** Contra qué se juzga lo producido: el plano de cada string, los días sin sitio para la energía y los grupos que nadie ha visto. */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { equipo } from '@electsun/catalogo'
import type { Api } from '@electsun/contratos'
import { eq } from 'drizzle-orm'
import { STRING_CAIDO } from '../src/alertas.ts'
import { cubos } from '../src/bd/esquema.ts'
import { importarHistoria } from '../src/datos/historico.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { armarPerfil } from '../src/consultas/equipos.ts'
import { entradasDe, GRUPO_SIN_VER } from '../src/dominio/entradas.ts'
import { esperadoDia } from '../src/dominio/produccion.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

const MIN = 60_000
const INVERSOR = 'eq-inv-luxpower-sna-us-6k', BATERIA = 'eq-bat-hinaess-16k'
const P550 = 'eq-mod-ja-solar-jam72s30-550-mr-1500v', P595 = 'eq-mod-cs-595'
let e: Entorno
let admin: string, tecnico: string, cliente: string
beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '12:00').toISOString() })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
})
afterAll(() => e.cerrar())

const ficha = (id: string, token = admin) => e.ok<Api.FichaSistema>('GET', `/sistemas/${id}/ficha`, { token })
const enFlota = async (id: string, token = admin) => (await e.ok<Api.Flota>('GET', '/flota', { token })).sistemas.find((s) => s.id === id)!
const cargar = async (nombre: string, tipo: Api.TipoSistema, strings: object[], bateria = true) => (await e.ok('POST', '/sistemas', { token: admin, cuerpo: {
  cliente: { nombre: `Cliente ${nombre}`, correo: null, telefono: null }, nombre, tipo, sector: 'Sector de prueba', latitud: 18.47, longitud: -69.93,
  equipos: [{ catalogoId: INVERSOR, cantidad: 1 }, ...(bateria ? [{ catalogoId: BATERIA, cantidad: 1 }] : [])], strings,
} })).sistema.id as string

describe('strings de paneles distintos', () => {
  it('la potencia, lo esperado y los límites de cada uno salen de su propio panel', async () => {
    const strings = [
      { mppt: 1, nombre: 'String 1', panelCatalogoId: P550, enSerie: 6, azimut: 180, inclinacion: 10 },
      { mppt: 2, nombre: 'String 2', panelCatalogoId: P595, enSerie: 6, azimut: 180, inclinacion: 10 },
    ]
    const id = await cargar('Dos paneles', 'hibrido', strings)
    const f = await ficha(id)
    expect(f.sistema.potenciaKwp).toBeCloseTo(6.87, 2)
    const grupo = (kwp: number) => ({ kwp, azimut: 180, inclinacion: 10 }), zona = { latitud: 18.47, longitud: -69.93 }
    expect(f.hoy.esperadoKwh.valor).toBeCloseTo(esperadoDia('2026-12-26', { grupos: [grupo(3.3), grupo(3.57)], zona }), 1)
    expect(f.hoy.supuesto).toEqual([])
    const limites = (x: Api.FichaSistema) => Object.fromEntries(x.equipos.flatMap((q) => q.lecturas).filter((r) => /^pv\.\d\.(tension|potencia)$/.test(r.clave)).map((r) => [r.clave, r.limite?.max]))
    const [a, b] = [equipo(P550)!, equipo(P595)!]
    expect(limites(f)['pv.1.potencia']).toBe(3300)
    expect(limites(f)['pv.2.potencia']).toBe(3570)
    expect(limites(f)['pv.1.tension']).toBeCloseTo(a.voc! * 6, 0)
    expect(limites(f)['pv.2.tension']).toBeCloseTo(b.voc! * 6, 0)
  })
  it('dos strings distintos en la misma entrada: la tensión mayor y la suma de sus corrientes, cada una con su ficha', () => {
    const panel = (id: string) => ({ id, tipo: 'panel', catalogoId: id, cantidad: 6 })
    const string = (panelId: string, enSerie: number) => ({ id: panelId, mppt: 1, nombre: panelId, panelId, enSerie, azimut: 180, inclinacion: 10 })
    const [a, b] = [equipo(P550)!, equipo(P595)!]
    const [x] = entradasDe(armarPerfil({ equipos: [panel(P550), panel(P595)], strings: [string(P550, 6), string(P595, 7)] } as never))
    expect(x).toMatchObject({ paneles: 13, wp: 550 * 6 + 595 * 7, vocV: Math.round(b.voc! * 7) })
    expect(x!.iscA).toBeCloseTo(a.isc! + b.isc!, 2)
  })
  it('sin inclinación anotada se supone horizontal, y se dice', async () => {
    const id = await cargar('Sin inclinación', 'hibrido', [{ mppt: 1, nombre: 'String 1', panelCatalogoId: P595, enSerie: 6 }])
    const f = await ficha(id)
    expect(f.hoy).toMatchObject({ supuesto: ['inclinacion'], esperadoKwh: { tipo: 'estimado' } })
    expect(f.hoy.esperadoKwh.valor).toBeCloseTo(3.57 * 4.4 * 0.77, 1)
    expect((await enFlota(id)).supuesto).toEqual(['inclinacion'])
    expect((await e.ok<Api.Rendimiento>('GET', `/sistemas/${id}/rendimiento?periodo=mes`, { token: admin })).supuesto).toEqual(['inclinacion'])
  })
})

describe('la batería llena sin adónde mandar lo que sobra', () => {
  /** Un mes dando el 60 % de lo esperado, con la batería llena de 10 a 16. */
  function* mes(red: number | null, soc = 100, bateria = 0, desde = '2026-11-26') {
    for (let t = local(desde, '00:00').getTime(); t < e.reloj.t; t += 5 * MIN) {
      const h = (t / 3_600_000 - 4 + 24) % 24
      const pv = h > 6.5 && h < 18 ? Math.round(1950 * Math.sin((Math.PI * (h - 6.5)) / 11.5)) : 0
      yield { tipo: 'punto', ts: new Date(t).toISOString(), valores: {
        'pv.potencia': pv, 'bateria.soc': h >= 10 && h < 16 ? soc : 80, 'bateria.potencia': h >= 10 && h < 16 ? bateria : 0, ...(red === null ? {} : { 'red.potencia': red, 'red.tension': 121 }),
      } }
    }
  }
  const de = async (nombre: string, tipo: Api.TipoSistema, ...x: Parameters<typeof mes>) => {
    const id = await cargar(nombre, tipo, [1, 2].map((m) => ({ mppt: m, nombre: `String ${m}`, panelCatalogoId: P595, enSerie: 6, azimut: 180, inclinacion: 15 })))
    await importarHistoria(e.ctx, id, mes(...x))
    const f = await ficha(id)
    return {
      casos: f.casos.map((c) => c.clave), salud: f.salud.componentes.find((c) => c.clave === 'produccion')!,
      flota: (await enFlota(id)).rendimiento, mes: await e.ok<Api.Rendimiento>('GET', `/sistemas/${id}/rendimiento?periodo=mes`, { token: admin }),
    }
  }
  it.each([['aislado', null], ['hibrido', 0]] as const)('un %s que no puede entregar no «produce menos»: no hay caso, y el rendimiento dice por qué', async (tipo, red) => {
    const x = await de(`Lleno ${tipo}`, tipo, red)
    expect(x.casos).not.toContain('produccion_baja')
    expect(x.salud).toMatchObject({ puntaje: null, explicacion: expect.stringContaining('batería se llena') })
    expect(x.flota).toEqual({ valor: null, motivo: 'bateria_llena' })
    expect(x.mes.frenteALoEsperado).toEqual({ valor: null, motivo: 'bateria_llena' })
    expect(x.mes.frenteADespejado).toEqual({ valor: null, motivo: 'bateria_llena' })
    // Hoy a mediodía ya lleva sus dos horas.
    expect(x.mes.diasLlenos).toBe(26)
    expect(x.mes.puntos.find((p) => p.fecha === '2026-12-10')).toMatchObject({ diasLlenos: 1, kwh: expect.any(Number) })
  })
  it('de los días cuyos tramos ya no se guardan vale lo que quedó del día', async () => {
    const id = await cargar('Tramos borrados', 'aislado', [1, 2].map((m) => ({ mppt: m, nombre: `String ${m}`, panelCatalogoId: P595, enSerie: 6, azimut: 180, inclinacion: 15 })))
    await importarHistoria(e.ctx, id, mes(null))
    await e.ctx.bd.delete(cubos).where(eq(cubos.sistemaId, id))
    const x = await e.ok<Api.Rendimiento>('GET', `/sistemas/${id}/rendimiento?periodo=mes`, { token: admin })
    expect(x).toMatchObject({ diasLlenos: 26, frenteALoEsperado: { valor: null, motivo: 'bateria_llena' } })
  })
  // Con los veinte días que hacen falta para juzgar basta.
  it.each([
    ['Vende', 'hibrido', -1500, 100, 0], ['No se llena', 'aislado', null, 90, 0], ['Falta sol', 'aislado', null, 100, 600],
  ] as const)('entregando a la calle, sin llenarse o ayudando la batería, sí se juzga: %s', async (nombre, tipo, red, soc, bateria) => {
    const r = await de(nombre, tipo, red, soc, bateria, '2026-12-05')
    expect(r.casos).toContain('produccion_baja')
    expect(r.flota.valor).toBeLessThan(0.75)
    expect(r.mes.diasLlenos).toBe(0)
  })
})

describe('un grupo de paneles que nunca ha dado nada', () => {
  const casa = idDemo('casa-hibrida')
  let l: Awaited<ReturnType<typeof linkDePrueba>>
  let deAntes: ReturnType<typeof cadena>[]
  const cadena = (x: Api.Sistema['strings'][number]) => ({ id: x.id, mppt: x.mppt, nombre: x.nombre, panelId: x.panelId, enSerie: x.enSerie, azimut: x.azimut, inclinacion: x.inclinacion })
  const anota = async (lista: (Omit<ReturnType<typeof cadena>, 'id'> & { id?: string })[]) => {
    const hay = (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: tecnico })).strings, como = () => ({ id: randomUUID(), cuando: new Date(e.reloj.t).toISOString() })
    await e.ok('POST', `/sistemas/${casa}/instalacion/cambios`, { token: tecnico, cuerpo: { cambios: [
      ...hay.filter((x) => !lista.some((y) => y.id === x.id)).map((x) => ({ ...como(), que: 'quitar_string', string: x.id })),
      ...lista.map(({ id = randomUUID(), ...datos }) => ({ ...como(), que: 'string', string: id, datos })),
    ] } })
  }
  const conTercero = () => anota([...deAntes, { mppt: 3, nombre: 'String 3', panelId: deAntes[0]!.panelId, enSerie: 6, azimut: 180, inclinacion: 10 }])
  async function pasan(minutos: number, tercera: [number, number] | null) {
    for (let i = 0; i < minutos; i += 5) {
      e.reloj.t += 5 * MIN
      await l.telemetria({
        'red.tension': 121, 'pv.potencia': 5000, 'carga.potencia': 900, 'bateria.soc': 70, 'pv.1.corriente': 8, 'pv.1.tension': 300, 'pv.2.corriente': 8, 'pv.2.tension': 300,
        ...(tercera && { 'pv.3.corriente': tercera[0], 'pv.3.tension': tercera[1] }),
      })
    }
  }
  const avisos = (token = tecnico) => e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token })
  const suyo = async (token = tecnico) => (await avisos(token)).find((a) => a.codigo === GRUPO_SIN_VER)

  beforeAll(async () => {
    l = await linkDePrueba(e, 'EL-AAAA-0060')
    await l.vincular(casa)
    await vaciar(e, casa)
    e.reloj.t = local('2026-12-27', '09:00').getTime()
    deAntes = (await ficha(casa)).sistema.strings.map(cadena).slice(0, 2).map((x, i) => ({ ...x, mppt: i + 1, enSerie: 6 }))
    await anota(deAntes)
  })
  afterAll(() => l.cerrar())

  it('una entrada libre a cero no es de nadie', async () => {
    await pasan(60, [0, 0])
    expect((await avisos()).filter((a) => a.asunto === 'aviso_equipo')).toEqual([])
  })
  it('al técnico le dice lo anotado y lo que se ve; no es un string caído ni una falla crítica', async () => {
    const antes = (await ficha(casa)).hoy.esperadoKwh.valor
    await conTercero()
    await pasan(5, [0, 0])
    const a = (await suyo())!
    expect(a).toMatchObject({ titulo: 'Hay 18 paneles anotados y solo se ven dos grupos de tres', gravedad: 'aviso', tecnico: 'Entrada 3 con 0 V y 0 A' })
    expect((await avisos()).some((x) => x.codigo === STRING_CAIDO)).toBe(false)
    const f = await ficha(casa, tecnico)
    const caso = f.casos.find((c) => c.alertaId === a.id)!
    expect(caso).toMatchObject({ clave: 'aviso_equipo', titulo: a.titulo, grupos: { paneles: 18, anotados: 3, vistos: 2 }, string: { mppt: 3, nombre: 'String 3' }, perdidaKwh: null })
    expect(f.casos.filter((c) => c.alertaId === a.id)).toHaveLength(1)
    expect((await enFlota(casa, tecnico))).toMatchObject({ estado: 'aviso', situacion: { tono: 'bien' } })
    // Mientras no se confirme, al sistema no se le reclama lo de ese grupo.
    expect(f.hoy.esperadoKwh.valor).toBe(antes)
  })
  it('al cliente, nada por ningún lado', async () => {
    const id = (await suyo())!.id
    expect(await suyo(cliente)).toBeUndefined()
    const f = await ficha(casa, cliente)
    expect(JSON.stringify(f)).not.toContain(id)
    expect(JSON.stringify(f)).not.toContain('paneles anotados')
    expect(f.sistema.alertasActivas).toBe(f.alertas.length)
    expect(f.salud.componentes.find((c) => c.clave === 'equipos')!.puntaje).toBe(100)
    const fl = await e.ok<Api.Flota>('GET', '/flota', { token: cliente })
    expect(JSON.stringify(fl)).not.toContain(id)
    expect(fl.sistemas.find((s) => s.id === casa)!.estado).toBe('bien')
    expect(JSON.stringify(await e.ok('GET', `/sistemas/${casa}/historial`, { token: cliente }))).not.toContain('paneles anotados')
    expect(JSON.stringify(await e.ok('GET', `/sistemas/${casa}/historial`, { token: tecnico }))).toContain('paneles anotados')
    expect((await e.pedir('POST', '/yo/avisos/leidos', { token: cliente, cuerpo: { ids: [id] } })).estado).toBe(404)
    expect((await e.pedir('POST', `/sistemas/${casa}/solicitudes`, { token: cliente, cuerpo: { tipo: 'problema', detalle: 'Una duda', alertaId: id } })).estado).toBe(400)
  })
  it('se cierra al corregir lo anotado, y vuelve a ser el mismo si se anota otra vez', async () => {
    const { id, desde } = (await suyo())!
    await anota(deAntes)
    expect(await suyo()).toBeUndefined()
    await conTercero()
    expect(await suyo()).toMatchObject({ id, desde })
  })
  it('se cierra cuando aparece; y si después deja de dar, entonces sí es un string caído', async () => {
    await pasan(10, [8, 300])
    expect(await suyo()).toBeUndefined()
    await pasan(45, [0, 0])
    expect(await suyo()).toBeUndefined()
    expect((await avisos()).find((a) => a.codigo === STRING_CAIDO)).toMatchObject({ titulo: 'String 3 sin corriente' })
  })
  it('con la tensión de unos paneles y sin corriente, hay algo conectado: es un string sin corriente', async () => {
    await vaciar(e, casa)
    await pasan(45, [0, 310])
    expect(await suyo()).toBeUndefined()
    expect((await avisos()).some((a) => a.codigo === STRING_CAIDO)).toBe(true)
  })
  it('si el equipo no da esa medida, no se afirma nada', async () => {
    await vaciar(e, casa)
    await pasan(45, null)
    expect((await avisos()).filter((a) => a.asunto === 'aviso_equipo')).toEqual([])
  })
})

describe('por dónde lee el Link', () => {
  it('lo que él dice; de uno anterior, nada', async () => {
    const id = await cargar('Con Link', 'hibrido', [])
    const l = await linkDePrueba(e, 'EL-AAAA-0061')
    await l.vincular(id)
    const via = async () => (await e.ok<Api.FichaMonitoreo>('GET', `/sistemas/${id}/monitoreo`, { token: admin })).diagnostico!.via
    await l.publicar('estado', { enLinea: true, adaptador: { puerto: 'bluetooth', chip: null } })
    expect(await via()).toBeNull()
    for (const x of ['bluetooth', 'rs485', 'red']) {
      await l.publicar('estado', { enLinea: true, via: x })
      expect(await via()).toBe(x)
    }
    await l.cerrar()
  })
})
