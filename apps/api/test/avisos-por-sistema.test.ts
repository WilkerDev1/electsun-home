/**
 * Qué le llega a cada quien según sus reglas (`docs/avisos.md`): general, los míos, grupos y sistemas, la noche, la pausa y
 * los temas nuevos. Lo de mandar, reintentar y no repetir está en `notificaciones.test.ts`.
 */
import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { VER_COMO, type Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { abrirAlerta, abrirSinComunicacion, cerrarAlerta, evaluarReglas, SIN_COMUNICACION, SUELTO } from '../src/alertas.ts'
import { decidir, finDeNoche, NOCHE, SIN_ELEGIR, type Suyas } from '../src/avisos/decidir.ts'
import { mensajeroDeMentira } from '../src/avisos/mensajero.ts'
import * as t from '../src/bd/esquema.ts'
import { GOLPE_CALLE } from '../src/dominio/entradas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { CLAVE, crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

const mensajero = mensajeroDeMentira()
let e: Entorno
const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion'), finca = idDemo('casa-deye')
const HOY = '2026-12-28'

type Quien = 'ana' | 'tecnico' | 'oficina'
const CORREOS: Record<Quien, string> = { ana: 'cliente@demo.electsun.test', tecnico: 'tecnico@demo.electsun.test', oficina: 'admin@demo.electsun.test' }
const token = {} as Record<Quien, string>
const ficha = (q: string) => `ficha-de-prueba-${q}-0000000000`

const entrar = async (q: Quien) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: CORREOS[q], clave: CLAVE } })).token
const apuntar = (tk: string, f: string | null) => e.ok('POST', '/yo/aparatos', { token: tk, cuerpo: { ficha: f, plataforma: 'android' } })
const nuevos = async (q: Quien) => (await e.ok<Api.AvisosNuevos>('GET', '/yo/avisos/nuevos', { token: token[q] })).avisos
/** Cada aviso de la lista en corto: qué, de qué sistema y por qué canal. */
const lista = async (q: Quien) => (await nuevos(q)).map((a) => `${a.que} ${nombres[a.destino.sistemaId ?? ''] ?? '-'} ${a.canal}`).sort()
const nombres: Record<string, string> = { [casa]: 'casa', [otra]: 'otra', [finca]: 'finca' }
const a = (hora: string, dia = HOY) => { e.reloj.t = local(dia, hora).getTime() }
const pasa = (min: number) => { e.reloj.t += min * 60_000 }
const vuelta = () => e.despachar()
const tras = async (min = 8) => { await vuelta(); pasa(min); await vuelta() }
const suyos = (q: Quien) => mensajero.enviados.filter((x) => x.ficha === ficha(q))

const ahora = () => new Date(e.reloj.t)
const falla = (sistema: string, codigo = 'prueba.falla') => abrirAlerta(e.ctx, sistema, { codigo, clase: 'equipo', gravedad: 'critica', asunto: 'falla_equipo', tecnico: 'F01' }, ahora())
const apagon = (sistema: string) => abrirAlerta(e.ctx, sistema, { codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', tecnico: null }, ahora())

const regla = (nivel: Api.NivelAviso, x: Partial<Api.ReglaAvisos> = {}): Api.ReglaAvisos => ({ nivel, cambios: {}, noche: false, ...x })
const ajustes = (q: Quien) => e.ok<Api.AjustesAvisos>('GET', '/yo/avisos/ajustes', { token: token[q] })
const general = (q: Quien, cuerpo: Api.EntradaAvisosGeneral) => e.ok<Api.AjustesAvisos>('PUT', '/yo/avisos/ajustes', { token: token[q], cuerpo })
const deSistema = (q: Quien, id: string, cuerpo: { regla?: Api.ReglaAvisos | null; mio?: boolean; seguro?: boolean }) => e.ok<Api.AvisosDeSistema>('PUT', `/sistemas/${id}/avisos`, { token: token[q], cuerpo })
const verSistema = (q: Quien, id: string) => e.ok<Api.AvisosDeSistema>('GET', `/sistemas/${id}/avisos`, { token: token[q] })
const grupo = (q: Quien, nombre: string, criterio: Api.CriterioGrupo, r: Api.ReglaAvisos) => e.ok<Api.AjustesAvisos>('POST', '/yo/avisos/grupos', { token: token[q], cuerpo: { nombre, criterio, regla: r, seguro: true } })

async function limpiar() {
  for (const s of [casa, otra, finca]) await vaciar(e, s)
  await e.ctx.bd.delete(t.visitas).where(eq(t.visitas.estado, 'programada'))
  for (const x of [t.avisosAjustes, t.avisosSistemas, t.avisosGrupos, t.avisos, t.sucesos, t.aparatos]) await e.ctx.bd.delete(x)
}

beforeAll(async () => { e = await crearEntorno({ ahora: local(HOY, '10:00').toISOString(), mensajero }) })
afterAll(() => e.cerrar())
beforeEach(async () => {
  a('10:00')
  await limpiar()
  for (const q of Object.keys(CORREOS) as Quien[]) {
    token[q] = await entrar(q)
    await apuntar(token[q], ficha(q))
  }
  mensajero.enviados.length = 0
})

/** Sistemas de más, para lo que pide muchos. */
const crear = async (n: number, x: Partial<typeof t.sistemas.$inferInsert> = {}) => (await e.ctx.bd.insert(t.sistemas)
  .values(Array.from({ length: n }, (_, i) => ({ clienteId: idDemo('cliente:casa-hibrida'), nombre: `Nave ${i + 1}`, tipo: 'hibrido' as const, sector: 'Naco', latitud: 18.47, longitud: -69.9, ...x }))).returning()).map((s) => s.id)
const quitar = (ids: string[]) => e.ctx.bd.delete(t.sistemas).where(inArray(t.sistemas.id, ids))

describe('la decisión', () => {
  const s = { id: casa, tipo: 'hibrido' as const, provincia: 'Santiago', tecnicos: ['t1'] }
  const elegido = (x: Partial<Suyas>): Suyas => ({ ...SIN_ELEGIR, ...x })
  const g = (r: Api.ReglaAvisos, criterio: Api.CriterioGrupo = { de: 'lista', sistemas: [casa] }) => ({ id: randomUUID(), nombre: 'g', regla: r, criterio })

  it('manda la del sistema; luego los míos, los grupos y la general', () => {
    const grupos = [g(regla('importante'))], mio = new Map([[casa, { regla: null, mio: true }]])
    expect(decidir('administrador', SIN_ELEGIR, s)).toMatchObject({ de: 'general', mio: false, modos: { fallas: 'suena', apagones: 'no' } })
    expect(decidir('administrador', elegido({ grupos }), s)).toMatchObject({ de: 'grupo', modos: { apagones: 'calla' } })
    expect(decidir('administrador', elegido({ grupos, sistemas: mio }), s)).toMatchObject({ de: 'mios', mio: true, modos: { apagones: 'suena', otros: 'calla' }, noche: { sistema: true, trabajo: false } })
    expect(decidir('administrador', elegido({ grupos, sistemas: new Map([[casa, { regla: regla('nada'), mio: true }]]) }), s)).toMatchObject({ de: 'sistema', mio: true, modos: { fallas: 'no', apagones: 'no' } })
  })

  it('entre grupos gana en cada tema el que más avisa, y el filtro pide todo lo que dice', () => {
    const grupos = [g(regla('nada')), g(regla('grave', { cambios: { bateria: 'suena' } })), g(regla('importante'))]
    expect(decidir('cliente', elegido({ grupos }), s).modos).toMatchObject({ fallas: 'suena', apagones: 'calla', bateria: 'suena', otros: 'no' })
    const filtro = (c: object) => decidir('cliente', elegido({ grupos: [g(regla('nada'), { de: 'filtro', ...c } as Api.CriterioGrupo)] }), s).de
    expect([filtro({}), filtro({ tipo: 'hibrido', provincia: 'Santiago', tecnicoId: 't1' }), filtro({ tipo: 'hibrido', tecnicoId: 't2' }), filtro({ provincia: 'La Vega' })]).toEqual(['grupo', 'grupo', 'general', 'general'])
  })

  it('lo del trabajo sale de la general, y solo `nada` lo apaga', () => {
    expect(decidir('cliente', elegido({ general: regla('grave'), sistemas: new Map([[casa, { regla: regla('nada'), mio: false }]]) }), s).modos.visitas).toBe('suena')
    expect(decidir('cliente', elegido({ general: regla('nada') }), s).modos.visitas).toBe('no')
    expect(decidir('cliente', elegido({ general: regla('todo', { cambios: { visitas: 'calla' } }) }), s).modos.visitas).toBe('calla')
  })

  it('la noche puede cruzar las 12, no cruzarlas o no haber', () => {
    const fin = (hora: string, n: Api.NocheAvisos | null) => finDeNoche(local(HOY, hora), n)?.toISOString() ?? null
    const dia = (hora: string, d = HOY) => local(d, hora).toISOString()
    expect([fin('20:59', NOCHE), fin('21:00', NOCHE), fin('06:59', NOCHE), fin('07:00', NOCHE)]).toEqual([null, dia('07:00', '2026-12-29'), dia('07:00'), null])
    const siesta = { desde: 13 * 60, hasta: 15 * 60 }
    expect([fin('12:59', siesta), fin('14:00', siesta), fin('15:00', siesta), fin('23:00', siesta)]).toEqual([null, dia('15:00'), null, null])
    expect([fin('23:00', null), fin('23:00', { desde: 0, hasta: 0 })]).toEqual([null, null])
  })
})

describe('los míos', () => {
  it('su casa le suena, de noche también; de las demás, solo la falla', async () => {
    await deSistema('oficina', casa, { mio: true })
    a('23:00')
    await apagon(casa)
    await apagon(otra)
    await falla(finca)
    await tras()
    expect(await lista('oficina')).toEqual(['apagon casa mio', 'falla finca grave'])
    expect(suyos('oficina').every((x) => x.urgente)).toBe(true)
    // Y la que no es de los míos sigue callada de día.
    expect((await ajustes('oficina')).mios).toEqual({ sistemas: [{ id: casa, nombre: 'Villa Naco' }], regla: { nivel: 'todo', cambios: {}, noche: true } })
  })

  it('con visita puesta, la falla no le llega por la general y sí por los míos', async () => {
    await e.ctx.bd.insert(t.visitas).values([casa, otra].map((sistemaId) => ({ sistemaId, tipo: 'correctiva' as const, estado: 'programada' as const, plantilla: PLANTILLA, dia: '2026-12-30', tecnicoId: idDemo('tecnico') })))
    await e.ctx.bd.delete(t.sucesos)
    await deSistema('oficina', casa, { mio: true })
    await falla(casa)
    await falla(otra)
    await tras()
    expect(await lista('oficina')).toEqual(['falla casa mio'])
    // Con regla propia tampoco importa la visita.
    await deSistema('oficina', otra, { regla: regla('grave') })
    await falla(otra, 'prueba.otra')
    await tras()
    expect(await lista('oficina')).toEqual(['falla casa mio', 'falla otra grave'])
  })

  it('diez fallas de golpe: una que dice cuántas, y la de los míos aparte', async () => {
    const mas = await crear(7)
    await deSistema('oficina', casa, { mio: true })
    for (const s of [casa, otra, finca, ...mas]) await falla(s)
    await tras()
    await vuelta()
    expect((await nuevos('oficina')).map((x) => [x.titulo, x.canal]).sort()).toEqual([['9 sistemas con falla grave', 'grave'], ['El inversor reporta una falla', 'mio']])
    expect(suyos('oficina').filter((x) => x.urgente).length).toBe(2)
    // Acabadas, se quitan del teléfono sin sonar.
    mensajero.enviados.length = 0
    for (const s of [casa, otra, finca, ...mas]) await cerrarAlerta(e.ctx, s, 'prueba.falla', ahora())
    await vuelta()
    expect([await lista('oficina'), suyos('oficina')]).toEqual([[], [{ ficha: ficha('oficina'), numero: 0, urgente: false }]])
    await quitar(mas)
  })
})

describe('grupos y sistemas', () => {
  it('en dos grupos, uno `nada` y otro `importante`, gana `importante`; con regla propia `nada`, no llega', async () => {
    await grupo('oficina', 'Nada', { de: 'lista', sistemas: [casa] }, regla('nada'))
    pasa(1)
    const r = await grupo('oficina', 'Importante', { de: 'lista', sistemas: [casa, otra] }, regla('importante'))
    expect(r.grupos.map((g) => [g.nombre, g.cuantos])).toEqual([['Nada', 1], ['Importante', 2]])
    expect(await verSistema('oficina', casa)).toMatchObject({ de: 'grupo', mio: false, propia: null, modos: { fallas: 'suena', apagones: 'calla', otros: 'no' }, grupos: [{ nombre: 'Nada' }, { nombre: 'Importante' }] })
    await apagon(casa)
    await falla(casa)
    await tras()
    expect(await lista('oficina')).toEqual(['apagon casa silencio', 'falla casa grave'])

    expect((await deSistema('oficina', casa, { regla: regla('nada'), seguro: true })).de).toBe('sistema')
    // Lo que ya estaba puesto se quita.
    expect(await lista('oficina')).toEqual([])
    await vaciar(e, casa)
    await e.ctx.bd.delete(t.avisos)
    mensajero.enviados.length = 0
    await apagon(casa)
    await falla(casa)
    await tras()
    expect([await lista('oficina'), suyos('oficina')]).toEqual([[], []])
    // Sin ella, vuelve lo de los grupos.
    expect((await deSistema('oficina', casa, { regla: null })).de).toBe('grupo')
    expect(await e.ctx.bd.select().from(t.avisosSistemas)).toEqual([])
  })

  it('un filtro recoge el sistema creado después, y quien lo calla todo lo confirma', async () => {
    const cuerpo = { nombre: 'Aislados', criterio: { de: 'filtro', tipo: 'aislado' }, regla: regla('nada') }
    const sin = await e.pedir<any>('POST', '/yo/avisos/grupos', { token: token.oficina, cuerpo })
    expect([sin.estado, sin.cuerpo.codigo]).toEqual([409, 'callas_lo_grave'])
    const antes = (await grupo('oficina', 'Aislados', { de: 'filtro', tipo: 'aislado' }, regla('todo'))).grupos[0]!
    const [nuevo] = await crear(1, { tipo: 'aislado' })
    expect((await ajustes('oficina')).grupos[0]!.cuantos).toBe(antes.cuantos + 1)
    await apagon(nuevo!)
    await tras()
    expect(await nuevos('oficina')).toMatchObject([{ que: 'apagon', canal: 'aviso', texto: 'Nave 1 · Naco', destino: { sistemaId: nuevo } }])
    await quitar([nuevo!])
  })

  it('el técnico que deja de atenderlo deja de recibirlo aunque tenga regla', async () => {
    await deSistema('tecnico', casa, { mio: true, regla: regla('todo') })
    await grupo('tecnico', 'Casa', { de: 'lista', sistemas: [casa] }, regla('todo'))
    await apagon(casa)
    await tras()
    expect(await lista('tecnico')).toEqual(['apagon casa mio'])
    await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, casa))
    try {
      // Ni se le entrega lo de antes, ni el nombre, ni le llega lo nuevo.
      expect(await lista('tecnico')).toEqual([])
      const r = await ajustes('tecnico')
      expect([r.mios.sistemas, r.sistemas, r.grupos[0]!.criterio, r.grupos[0]!.cuantos]).toEqual([[], [], { de: 'lista', sistemas: [] }, 0])
      mensajero.enviados.length = 0
      await falla(casa)
      await tras()
      expect([await lista('tecnico'), suyos('tecnico')]).toEqual([[], []])
    } finally { await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: idDemo('tecnico') }) }
  })

  it('nadie marca, agrupa ni pregunta por lo que no ve; filtrar por técnico es de la oficina', async () => {
    const pide = async (q: Quien, metodo: 'GET' | 'PUT' | 'POST', ruta: string, cuerpo?: unknown) => (await e.pedir(metodo, ruta, { token: token[q], cuerpo })).estado
    expect(await pide('ana', 'PUT', `/sistemas/${finca}/avisos`, { mio: true })).toBe(404)
    expect(await pide('ana', 'GET', `/sistemas/${finca}/avisos`)).toBe(404)
    const de = (criterio: object) => ({ nombre: 'x', criterio, regla: regla('todo') })
    expect(await pide('ana', 'POST', '/yo/avisos/grupos', de({ de: 'lista', sistemas: [casa, finca] }))).toBe(404)
    for (const q of ['ana', 'tecnico'] as const) expect(await pide(q, 'POST', '/yo/avisos/grupos', de({ de: 'filtro', tecnicoId: idDemo('tecnico') }))).toBe(403)
    expect(await pide('oficina', 'POST', '/yo/avisos/grupos', de({ de: 'filtro', tecnicoId: idDemo('admin') }))).toBe(404)
    expect((await grupo('oficina', 'Suyos', { de: 'filtro', tecnicoId: idDemo('tecnico') }, regla('todo'))).grupos[0]!.cuantos).toBeGreaterThanOrEqual(3)
    expect(await e.ctx.bd.select().from(t.avisosGrupos).where(eq(t.avisosGrupos.usuarioId, idDemo(CORREOS.ana)))).toEqual([])
  })

  it('mirando como otro se lee lo de fábrica y no se guarda nada', async () => {
    await deSistema('oficina', casa, { mio: true })
    const cabeceras = { [VER_COMO]: `cliente:${casa}` }
    const r = await e.ok<Api.AjustesAvisos>('GET', '/yo/avisos/ajustes', { token: token.oficina, cabeceras })
    expect([r.general.nivel, r.mios.sistemas, r.aparatos.n]).toEqual(['todo', [], 0])
    expect((await e.ok<Api.AvisosDeSistema>('GET', `/sistemas/${casa}/avisos`, { token: token.oficina, cabeceras })).mio).toBe(false)
    for (const [metodo, ruta] of [['PUT', `/sistemas/${casa}/avisos`], ['PUT', '/yo/avisos/ajustes'], ['POST', '/yo/avisos/prueba']] as const) {
      expect((await e.pedir(metodo, ruta, { token: token.oficina, cuerpo: {}, cabeceras })).estado).toBe(409)
    }
  })
})

describe('la noche y la pausa', () => {
  it('con la pausa puesta, solo lo grave; al quitarla, sale lo que esperaba', async () => {
    await general('ana', { pausa: local(HOY, '18:00').toISOString() })
    await apagon(casa)
    await falla(casa)
    await tras()
    expect(await lista('ana')).toEqual(['falla casa grave'])
    expect(suyos('ana').length).toBe(1)
    expect((await ajustes('ana')).pausa).toBe(local(HOY, '18:00').toISOString())
    await general('ana', { pausa: null })
    await vuelta()
    expect(await lista('ana')).toEqual(['apagon casa aviso', 'falla casa grave'])
  })

  it('lo que ya había salido se entrega callado durante la pausa, sin quitarlo', async () => {
    await apagon(casa)
    await tras()
    expect(await lista('ana')).toEqual(['apagon casa aviso'])
    await general('ana', { pausa: local(HOY, '18:00').toISOString() })
    expect(await lista('ana')).toEqual(['apagon casa silencio'])
    await general('ana', { pausa: null })
    expect(await lista('ana')).toEqual(['apagon casa aviso'])
  })

  it('la pausa que acaba de día suelta lo que esperaba', async () => {
    await general('ana', { pausa: local(HOY, '12:00').toISOString() })
    await apagon(casa)
    await tras()
    expect(await lista('ana')).toEqual([])
    a('12:00')
    await vuelta()
    expect(await lista('ana')).toEqual(['apagon casa aviso'])
  })

  it('la noche cambiada a otras horas, la que cruza las 12 y ninguna', async () => {
    for (const [noche, hora, sale] of [
      [{ desde: 13 * 60, hasta: 15 * 60 }, '14:00', false], [{ desde: 13 * 60, hasta: 15 * 60 }, '23:00', true],
      [{ desde: 23 * 60, hasta: 5 * 60 }, '22:00', true], [{ desde: 23 * 60, hasta: 5 * 60 }, '00:30', false], [null, '02:00', true],
    ] as const) {
      a(hora)
      await vaciar(e, casa)
      await e.ctx.bd.delete(t.avisos)
      await general('ana', { noche })
      await apagon(casa)
      await tras()
      expect(await lista('ana'), `${JSON.stringify(noche)} ${hora}`).toEqual(sale ? ['apagon casa aviso'] : [])
    }
    // La regla que pide la noche suena en ella.
    a('23:30')
    await vaciar(e, casa)
    await e.ctx.bd.delete(t.avisos)
    await general('ana', { noche: NOCHE, general: regla('todo', { noche: true }) })
    await apagon(casa)
    await tras()
    expect(await lista('ana')).toEqual(['apagon casa aviso'])
  })

  it('si cambia la regla con avisos pendientes, vale la nueva', async () => {
    await apagon(casa)
    await vuelta()
    await general('ana', { general: regla('todo', { cambios: { apagones: 'no' } }) })
    pasa(6)
    await vuelta()
    expect([await lista('ana'), suyos('ana')]).toEqual([[], []])
  })

  it('lo que llegó callado no gasta del tope de lo que suena, aunque luego vuelva a sonar', async () => {
    const calladas = regla('todo', { cambios: { fallas: 'calla' } })
    await general('ana', { general: calladas, seguro: true })
    for (let i = 0; i < 21; i += 3) {
      for (const j of [0, 1, 2]) await falla(casa, `prueba.callada-${i + j}`)
      await tras()
    }
    expect(new Set((await nuevos('ana')).map((x) => x.canal))).toEqual(new Set(['silencio']))
    await general('ana', { general: regla('todo') })
    mensajero.enviados.length = 0
    await falla(casa, 'prueba.sonora')
    await tras()
    expect(await nuevos('ana')).toHaveLength(22)
    expect(suyos('ana')).toMatchObject([{ urgente: true }])
  })

  it('lo que caducaría esperando llega callado en vez de perderse', async () => {
    await e.ctx.bd.insert(t.visitas).values({ sistemaId: casa, tipo: 'correctiva', estado: 'programada', plantilla: PLANTILLA, dia: '2026-12-29', tecnicoId: idDemo('tecnico') })
    await e.ctx.bd.delete(t.sucesos)
    await general('tecnico', { noche: { desde: 17 * 60, hasta: 7 * 60 } })
    a('18:00')
    await vuelta()
    expect(await lista('tecnico')).toEqual(['manana - silencio'])
    expect(suyos('tecnico')).toMatchObject([{ urgente: false }])
  })

  it('lo callado llega de noche sin prisa', async () => {
    a('23:00')
    await general('ana', { general: regla('importante') })
    await apagon(casa)
    await tras()
    expect(await lista('ana')).toEqual(['apagon casa silencio'])
    expect(suyos('ana')).toMatchObject([{ urgente: false }])
  })
})

describe('los temas nuevos', () => {
  const soc = (v: number) => guardarLectura(e.ctx, casa, ahora(), 'emulado', { 'bateria.soc': v }, []).then(() => evaluarReglas(e.ctx, casa, { 'bateria.soc': v, 'red.tension': 0 }, ahora()))

  it('batería baja: dice cuánto, y bajar y subir alrededor del umbral no lo repite', async () => {
    await soc(18)
    await tras()
    expect(await nuevos('ana')).toMatchObject([{ que: 'bateria', tema: 'bateria', canal: 'aviso', titulo: 'Batería al 18 %', texto: 'Villa Naco' }])
    mensajero.enviados.length = 0
    for (const v of [24, 19, 35, 17, 31, 15]) { pasa(2); await soc(v); await tras() }
    expect(suyos('ana').filter((x) => x.urgente || x.numero)).toEqual([])
    expect((await e.ctx.bd.select().from(t.avisos).where(and(eq(t.avisos.que, 'bateria'), eq(t.avisos.usuarioId, idDemo(CORREOS.ana))))).length).toBe(1)
  })

  it('sin una lectura de ahora no dice cuánto', async () => {
    await abrirAlerta(e.ctx, casa, { codigo: 'bateria_baja', clase: 'bateria', gravedad: 'aviso', asunto: 'bateria_baja', tecnico: null }, ahora())
    await tras()
    expect((await nuevos('ana'))[0]!.titulo).toBe('Batería baja')
  })

  it('sin datos dice desde cuándo, y al volver se quita sin sonar', async () => {
    await abrirSinComunicacion(e.ctx, casa, local(HOY, '09:50'))
    await tras()
    expect(await nuevos('ana')).toMatchObject([{ que: 'conexion', titulo: 'Sin datos desde las 9:50 am', texto: 'Villa Naco' }])
    mensajero.enviados.length = 0
    await cerrarAlerta(e.ctx, casa, SIN_COMUNICACION, ahora())
    await vuelta()
    expect([await lista('ana'), suyos('ana')]).toEqual([[], [{ ficha: ficha('ana'), numero: 0, urgente: false }]])
    // Sin cambios no hay nada que apuntar.
    await e.ctx.bd.update(t.alertas).set({ detalle: 'otra cosa' }).where(eq(t.alertas.sistemaId, casa))
    await e.ctx.bd.update(t.alertas).set({ hasta: ahora() }).where(eq(t.alertas.sistemaId, casa))
    expect(await e.ctx.bd.select().from(t.sucesos)).toEqual([])
  })

  it('hay luz y el inversor no la toma', async () => {
    await abrirAlerta(e.ctx, casa, { codigo: SUELTO, clase: 'red', gravedad: 'aviso', asunto: 'suelto_de_calle', tecnico: null }, ahora())
    await tras(6)
    expect(await lista('ana')).toEqual([])
    pasa(2)
    await vuelta()
    expect(await nuevos('ana')).toMatchObject([{ que: 'suelto', tema: 'apagones', titulo: 'Hay luz, pero el inversor no la toma', texto: 'Villa Naco' }])
  })

  it('lo informativo y la inestabilidad de la red no se apuntan', async () => {
    await abrirAlerta(e.ctx, casa, { codigo: 'red.voltaje', clase: 'red', gravedad: 'info', asunto: 'voltaje_calle', tecnico: null }, ahora())
    await abrirAlerta(e.ctx, casa, { codigo: GOLPE_CALLE, clase: 'red', gravedad: 'info', asunto: 'aviso_equipo', tecnico: null, titulo: 'Inestabilidad en la red', detalle: '' }, ahora())
    expect(await e.ctx.bd.select().from(t.sucesos)).toEqual([])
  })

  it('la oficina recibe lo que no es grave solo si su regla lo dice', async () => {
    const calor = (s: string) => abrirAlerta(e.ctx, s, { codigo: 'inversor_caliente', clase: 'equipo', gravedad: 'aviso', asunto: 'inversor_caliente', tecnico: null }, ahora())
    await calor(casa)
    await tras()
    expect(await lista('oficina')).toEqual([])
    await general('oficina', { general: regla('todo') })
    await calor(otra)
    await tras()
    expect(await lista('oficina')).toEqual(['aviso otra silencio'])
  })
})

describe('la vuelta de la luz', () => {
  it('a quien salió de la app después del corte no atasca los demás avisos', async () => {
    await apagon(casa)
    await tras()
    await e.ok('DELETE', '/sesion', { token: token.ana })
    await cerrarAlerta(e.ctx, casa, 'red.apagon', ahora())
    await falla(otra)
    await tras()
    expect(await lista('oficina')).toEqual(['falla otra grave'])
    expect(await e.ctx.bd.select().from(t.sucesos)).toEqual([])
  })
})

describe('los teléfonos sin mensajero', () => {
  it('cuentan para generar avisos, no se les manda nada, y la ficha llega después', async () => {
    await e.ctx.bd.delete(t.aparatos)
    await apuntar(token.ana, null)
    expect((await ajustes('ana')).aparatos).toEqual({ n: 1, despierta: false })
    await falla(casa)
    await tras()
    expect([await lista('ana'), mensajero.enviados]).toEqual([['falla casa grave'], []])
    await apuntar(token.ana, ficha('ana'))
    expect((await ajustes('ana')).aparatos).toEqual({ n: 1, despierta: true })
    expect(await e.ctx.bd.select().from(t.aparatos)).toHaveLength(1)
    await e.ok('DELETE', '/sesion', { token: token.ana })
    expect(await e.ctx.bd.select().from(t.aparatos)).toEqual([])
  })

  it('la prueba sale a los suyos, aun en pausa y de noche, sin mirar qué eligió', async () => {
    a('23:00')
    await general('ana', { general: regla('nada'), seguro: true, pausa: local('2026-12-30', '00:00').toISOString() })
    expect(await e.ok('POST', '/yo/avisos/prueba', { token: token.ana })).toEqual({ aparatos: 1 })
    await vuelta()
    expect(suyos('ana')).toMatchObject([{ urgente: true }])
    expect(await nuevos('ana')).toMatchObject([{ que: 'prueba', canal: 'aviso', titulo: 'Aviso de prueba' }])
    pasa(1)
    await e.ok('POST', '/yo/avisos/prueba', { token: token.ana })
    await vuelta()
    expect(await nuevos('ana')).toHaveLength(1)
    expect(suyos('ana')).toHaveLength(2)
    expect([await lista('oficina'), suyos('oficina')]).toEqual([[], []])
  })

  it('las funciones apagadas y los temas de cada papel', async () => {
    expect((await ajustes('ana')).temas.map((x) => x.tema)).toEqual(['fallas', 'apagones', 'bateria', 'conexion', 'otros', 'visitas', 'cotizaciones'])
    const r = await ajustes('tecnico')
    expect([r.general.nivel, r.noche, r.pausa, r.niveles.grave.apagones, r.niveles.todo.otros]).toEqual(['importante', NOCHE, null, 'no', 'calla'])
  })
})
