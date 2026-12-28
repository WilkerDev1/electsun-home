/** Las funciones en prueba: apagadas no están, encendidas es como siempre, y en medio no se pierde nada. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { and, eq } from 'drizzle-orm'
import { encendida, EN_PRUEBA, Funcion, rutaApagada, RUTAS, tarjetaApagada, type Api, type DeUnaFuncion } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cargarCuotas } from '../src/consultas/cuotas.ts'
import { leerMotivos } from '../src/consultas/motivos.ts'
import { cargarFunciones, sinCambios } from '../src/funciones.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const TODAS = Funcion.options
let e: Entorno, admin: string, cliente: string, tecnico: string
/** Una casa con plan y cuota automática, para ver si la tarea la cobra. */
let conPlan: string

/** Las sesiones caducan y aquí el reloj corre meses. */
const entran = async () => { ;[admin, cliente, tecnico] = [await e.entrar('administrador'), await e.entrar('cliente'), await e.entrar('tecnico')] }
const pasan = async (dias: number) => { e.reloj.t += dias * 86_400_000; await entran() }
const pon = async (apagadas: readonly Funcion[]) => {
  const de = (on: boolean) => TODAS.filter((f) => !apagadas.includes(f) === on)
  for (const on of [false, true]) if (de(on).length) await e.ok('PUT', '/funciones', { token: admin, cuerpo: { funciones: de(on), encendida: on } })
}

beforeAll(async () => {
  e = await crearEntorno()
  await entran()
  const suyas = await e.ok<Api.Sistema[]>('GET', '/sistemas', { token: cliente })
  conPlan = suyas[0]!.id
  await e.ok('PUT', `/sistemas/${conPlan}/contrato`, { token: admin, cuerpo: { contrato: { nombre: 'Plan Cuidado', desde: '2026-01-01', vence: '2032-01-01', cubreMantenimiento: true, visitasIncluidas: 2, cuota: { moneda: 'DOP', total: 900, cada: 'mes', automatica: true, cancelable: true } } } })
}, 240_000)
afterAll(() => e.cerrar())

// ── Lo que se ve ──
const HISTORIAL = '?desde=2025-12-30T00:00:00.000Z&hasta=2027-01-30T00:00:00.000Z&papeles=true'
/** Las rutas que se leen, con ids de verdad de la demostración. Las de los propios interruptores las nombran: no van. */
async function direcciones(token: string): Promise<string[]> {
  const lista = async <T>(ruta: string): Promise<T[]> => { const r = await e.pedir('GET', ruta, { token }); return r.estado !== 200 ? [] : Array.isArray(r.cuerpo) ? r.cuerpo : r.cuerpo.filas ?? [] }
  const sistemas = (await lista<{ id: string }>('/sistemas')).map((s) => s.id)
  const visitas = (await Promise.all(sistemas.map((s) => lista<{ id: string; estado: string }>(`/sistemas/${s}/visitas`)))).flat()
  const hallazgos = (await e.ctx.bd.select({ id: t.hallazgos.id }).from(t.hallazgos)).map((x) => x.id)
  const clientes = (await e.ctx.bd.select({ id: t.clientes.id }).from(t.clientes)).map((x) => x.id)
  const alertas = await e.ctx.bd.select({ id: t.alertas.id, s: t.alertas.sistemaId }).from(t.alertas)
  const R: string[] = []
  for (const [nombre, r] of Object.entries(RUTAS)) {
    if (r.metodo !== 'GET' || nombre === 'funciones' || nombre === 'ajustesFunciones') continue
    const ruta: string = r.ruta.replace(':vista', 'inicio-cliente')
    if (ruta.startsWith('/sistemas/:id')) for (const s of sistemas) {
      if (ruta.includes(':alerta')) R.push(...alertas.filter((a) => a.s === s).map((a) => ruta.replace(':id', s).replace(':alerta', a.id)))
      // El historial, entero y con sus papeles: es donde salen las cotizaciones y lo que vence.
      else R.push(ruta.replace(':id', s) + (ruta.endsWith('/eventos') ? HISTORIAL : ruta.endsWith('/eventos/dias') ? '?papeles=true' : ''))
    } else if (ruta.startsWith('/visitas/:id')) R.push(...visitas.map((v) => ruta.replace(':id', v.id)))
    else if (ruta.startsWith('/hallazgos/:id')) R.push(...hallazgos.map((h) => ruta.replace(':id', h)))
    else if (ruta.startsWith('/clientes/:id')) R.push(...clientes.map((c) => ruta.replace(':id', c)))
    else if (!ruta.includes(':')) R.push(ruta)
  }
  return R
}

const NOMBRA = /cotiza|factura|\bcobr[oa]s?\b|\bcobrad|contrato|\bplan(es)?\b|cuota/i
const LLAVES = /^(cotizaciones|cotizacionId|facturas|cobros|contrato|contratos|planes|cuota|cobroDelPlan|debe|porCobrar|porApuntar)$/
const vacio = (v: unknown) => v === null || v === 0 || v === false || (Array.isArray(v) && !v.length) || ['{"monedas":[]}', '{"vigentes":0,"de":0}'].includes(JSON.stringify(v))
/** Todo lo de una función apagada que se cuele en una respuesta. */
function colado(x: unknown, camino = ''): string[] {
  // Los documentos se quedan, se llamen como se llamen; la nota de la tarifa es la factura de la EDE y el contrato del servicio, el número de la suya; el id de un motivo de agenda nadie lo lee.
  if (typeof x === 'string') return NOMBRA.test(x) && !/^[a-z_]+:[0-9a-f-]{36}/.test(x) && !/\/documentos\.\d+\.(tipo|nombre)$|fuenteTarifa\.nota$/.test(camino) ? [`${camino} = ${x.slice(0, 90)}`] : []
  if (Array.isArray(x)) return x.flatMap((v, i) => colado(v, `${camino}.${i}`))
  if (!x || typeof x !== 'object') return []
  return Object.entries(x).flatMap(([k, v]) => (LLAVES.test(k) && !(k === 'contrato' && camino.endsWith('.servicio')) ? (vacio(v) ? [] : [`${camino}.${k} = ${JSON.stringify(v).slice(0, 90)}`]) : colado(v, `${camino}.${k}`)))
}
/** Lo que cambia solo con mirar no cuenta al comparar. */
const quieto = (x: unknown) => JSON.stringify(x, (k, v) => (['abierta', 'vista', 'leido', 'hace', 'ultimoAcceso', 'entregada', 'seguimiento', 'deshacerHasta'].includes(k) ? undefined : v))
async function todo(token: string) {
  const R = await direcciones(token), M = new Map<string, unknown>()
  for (const d of R) {
    const r = await e.pedir('GET', d, { token })
    // Un 500 aquí es una respuesta vacía que no cumple su contrato: la pantalla diría «No se pudo cargar».
    expect(r.estado, d).not.toBe(500)
    if (r.estado === 200 && r.cuerpo !== null) M.set(d, r.cuerpo)
  }
  return M
}

describe('con todo apagado', () => {
  let antes: Map<string, unknown>[]
  beforeAll(async () => {
    antes = [await todo(admin), await todo(cliente), await todo(tecnico)]
    // La primera pasada anota cosas como «la abrió»: se mira otra vez, ya quieta.
    antes = [await todo(admin), await todo(cliente), await todo(tecnico)]
    await pon(TODAS)
  }, 240_000)

  it('la demostración sí traía de lo que se apaga: si no, esto no probaría nada', () => {
    const L = antes[0]!.get('/flota') as Api.Flota
    expect(L.cotizaciones!.length).toBeGreaterThan(0)
    expect(colado(antes[1]!.get(`/sistemas/${conPlan}`), 's').length).toBeGreaterThan(0)
  })
  it.each([['administrador', () => admin], ['cliente', () => cliente], ['técnico', () => tecnico]] as const)('%s: ninguna respuesta lleva nada suyo', async (_, token) => {
    const M = await todo(token())
    expect(M.size).toBeGreaterThan(20)
    expect([...M].flatMap(([d, x]) => colado(x, d))).toEqual([])
  }, 240_000)
  it('la cuenta de cada día del historial es la de lo que se enseña', async () => {
    const papeles = (M: Map<string, unknown>) => [...M].flatMap(([d, x]) => (d.endsWith('/eventos/dias?papeles=true') ? (x as Api.DiasEventos).dias.filter((q) => q.carril === 'papeles').map((q) => q.n) : [])).reduce((a, b) => a + b, 0)
    const enseña = (M: Map<string, unknown>) => [...M].flatMap(([d, x]) => (d.endsWith(HISTORIAL) ? (x as Api.EventosSistema).eventos.filter((q) => q.carril === 'papeles') : [])).length
    const ahora = await todo(admin); expect(papeles(antes[0]!)).toBe(enseña(antes[0]!)); expect(papeles(ahora)).toBe(enseña(ahora)); expect(papeles(ahora)).toBeLessThan(papeles(antes[0]!))
  }, 240_000)
  it('lo que escribe en ellas contesta 409 y no toca nada', async () => {
    const [f] = await e.ctx.bd.select().from(t.facturas), [c] = await e.ctx.bd.select().from(t.cotizaciones), [h] = await e.ctx.bd.select().from(t.hallazgos)
    const id = (ruta: string) => (ruta.startsWith('/sistemas') ? conPlan : ruta.startsWith('/facturas') ? f!.id : ruta.startsWith('/cotizaciones') ? c!.id : ruta.startsWith('/hallazgos') ? h!.id : ruta.startsWith('/clientes') ? f!.id : '')
    const [suyo] = await e.ctx.bd.select({ c: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, conPlan))
    const antesF = await e.ctx.bd.select().from(t.facturas), antesC = await e.ctx.bd.select().from(t.cotizaciones)
    for (const nombre of new Set(EN_PRUEBA.flatMap((x) => [...x.rutas]))) {
      const r = RUTAS[nombre]
      if (r.metodo === 'GET') continue
      // La que solo puede llamar el cliente, con su sesión y sobre lo suyo.
      const soyCliente = !(r.roles as readonly string[]).includes('administrador')
      const de = r.ruta.startsWith('/cotizaciones') && soyCliente ? (await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.sistemaId, conPlan)))[0]?.id : r.ruta.startsWith('/clientes') ? suyo!.c : id(r.ruta)
      if (!de) continue
      const res = await e.pedir(r.metodo, r.ruta.replace(':id', de), { token: soyCliente ? cliente : admin, cuerpo: {} })
      expect(`${nombre} ${res.estado} ${res.cuerpo?.codigo}`).toBe(`${nombre} 409 funcion_apagada`)
    }
    expect(await e.ctx.bd.select().from(t.facturas)).toEqual(antesF)
    expect(await e.ctx.bd.select().from(t.cotizaciones)).toEqual(antesC)
    // Ni un sistema nuevo nace con plan.
    const nuevo = await e.pedir('POST', '/sistemas', { token: admin, cuerpo: { cliente: { nombre: 'Cliente De Prueba', correo: null, telefono: null }, nombre: 'Casa nueva', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.93, equipos: [], contrato: { nombre: 'Plan', vence: '2028-01-01', cubreMantenimiento: false } } })
    expect([nuevo.estado, nuevo.cuerpo.codigo, nuevo.cuerpo.mensaje]).toEqual([409, 'funcion_apagada', expect.any(String)])
  })
  it('la tabla de clientes sale sin la columna de planes, y filtrar por lo apagado no filtra', async () => {
    const csv = (await e.pedir('GET', '/listas/clientes?formato=csv', { token: admin })).respuesta.body
    expect(csv.split('\n')[0]).not.toMatch(/Plan|Debe/)
    const todos = await e.ok<Api.PaginaClientes>('GET', '/listas/clientes', { token: admin }), filtrados = await e.ok<Api.PaginaClientes>('GET', '/listas/clientes?debeDias=0&sinPlan=true', { token: admin })
    expect(filtrados.totalFilas).toBe(todos.totalFilas)
  })
  it('al encender vuelve todo como estaba: no se borra nada', async () => {
    await pon([])
    const ahora = [await todo(admin), await todo(cliente), await todo(tecnico)]
    ahora.forEach((M, i) => { for (const [d, x] of antes[i]!) expect([d, quieto(M.get(d))]).toEqual([d, quieto(x)]) })
  }, 240_000)
})

// ── Quién manda ──
describe('los interruptores', () => {
  it('solo el administrador: la oficina, el técnico y el cliente no', async () => {
    for (const token of [tecnico, cliente]) {
      expect((await e.pedir('GET', '/funciones/ajustes', { token })).estado).toBe(403)
      expect((await e.pedir('PUT', '/funciones', { token, cuerpo: { funciones: ['cobros'], encendida: false } })).estado).toBe(403)
    }
    const yo = await e.ok<Api.Usuario>('GET', '/yo', { token: admin })
    await e.ctx.bd.update(t.usuarios).set({ daAccesos: false }).where(eq(t.usuarios.id, yo.id))
    expect((await e.pedir('GET', '/funciones/ajustes', { token: admin })).cuerpo.codigo).toBe('solo_administrador')
    expect((await e.pedir('PUT', '/funciones', { token: admin, cuerpo: { funciones: ['cobros'], encendida: false } })).estado).toBe(403)
    await e.ctx.bd.update(t.usuarios).set({ daAccesos: true }).where(eq(t.usuarios.id, yo.id))
  })
  it('dicen quién y cuándo, y lo que hay dentro con sus números', async () => {
    const antes = await e.ok<Api.AjustesFunciones>('GET', '/funciones/ajustes', { token: admin })
    expect(antes.funciones.map((f) => f.id)).toEqual(EN_PRUEBA.map((f) => f.id))
    expect(antes.funciones.find((f) => f.id === 'planes')!.cuenta.join()).toMatch(/\d+ plan(es)? vigentes?/)
    // De la tabla de preguntas, cada una con las suyas.
    for (const f of antes.funciones) { expect(f.preguntas.length, f.id).toBeGreaterThan(0); expect(f.preguntas.every((q) => q.includes('¿')), f.id).toBe(true) }
    const yo = await e.ok<Api.Usuario>('GET', '/yo', { token: admin })
    const x = await e.ok<Api.AjustesFunciones>('PUT', '/funciones', { token: admin, cuerpo: { funciones: ['hoja'], encendida: false } })
    expect(x.funciones.find((f) => f.id === 'hoja')).toMatchObject({ encendida: false, cambio: { quien: yo.nombre, cuando: new Date(e.reloj.t).toISOString() } })
    expect((await e.ok<Api.Funciones>('GET', '/funciones', { token: cliente })).apagadas).toEqual(['hoja'])
    await pon([])
  })
  it('sacar una del registro la deja siempre encendida, sin tocar nada más', () => {
    const L = EN_PRUEBA as DeUnaFuncion[], guardado = [...L]
    try {
      L.splice(L.findIndex((f) => f.id === 'cotizaciones'), 1)
      expect([encendida('cotizaciones', TODAS), rutaApagada('cotizaciones', TODAS), tarjetaApagada('cotizado', TODAS)]).toEqual([true, false, false])
      expect(rutaApagada('cobros', TODAS)).toBe(true)
    } finally { L.splice(0, L.length, ...guardado) }
  })
})

// ── Los cruces ──
const COMBINACIONES = Array.from({ length: 16 }, (_, i) => TODAS.filter((_, b) => i & (1 << b)))
const lineas = [{ concepto: 'Protector de voltaje', cantidad: 1, precio: 100 }]
describe('los cruces, en las 16 combinaciones', () => {
  let cotizadas: string[] = [], visita: string
  beforeAll(async () => {
    await pon([])
    const [s] = await e.ctx.bd.select({ c: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, conPlan))
    cotizadas = []
    for (let i = 0; i < 16; i++) cotizadas.push((await e.ok<Api.CotizacionCliente>('POST', `/clientes/${s!.c}/cotizaciones`, { token: admin, cuerpo: { motivo: `Cruce ${i}`, sistemaId: conPlan, lineas, vence: '2031-06-01' } })).id)
    // Una visita puesta y sin empezar, para ver qué plantilla se le da.
    visita = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${conPlan}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + 800 * 86_400_000).toISOString() } })).id
  })

  it.each(COMBINACIONES.map((c, i) => [c.join(', ') || 'ninguna', c, i] as const))('apagadas: %s', async (_, apagadas, i) => {
    const on = (f: Funcion) => !apagadas.includes(f)
    await pon(apagadas)
    // Aceptar una cotización: se puede con las cotizaciones encendidas; deja cobro solo con los cobros encendidos.
    const r = await e.pedir('POST', `/cotizaciones/${cotizadas[i]}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    const cobro = await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, cotizadas[i]!))
    expect([r.estado, cobro.length]).toEqual([on('cotizaciones') ? 200 : 409, on('cotizaciones') && on('cobros') ? 1 : 0])
    // La cuota automática: hacen falta los planes y los cobros.
    await pasan(32)
    expect(await cargarCuotas(e.ctx, conPlan) > 0).toBe(on('planes') && on('cobros'))
    // La visita sin empezar: con el formulario apagado, la corta.
    const v = await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token: admin })
    expect([v.plantilla.titulo === 'Visita', v.plantilla.pasos.some((p) => p.campos.some((c) => c.id === 'resumen_cliente'))]).toEqual([!on('hoja'), true])
    // Lo que quedó por apuntar se enseña con los dos encendidos, y apuntarlo dos veces no cobra dos.
    await pon([])
    const d = await e.ok<Api.Cobros>('GET', '/dinero', { token: admin })
    const falta = on('cotizaciones') && !on('cobros')
    expect(!!d.porApuntar?.some((q) => q.cotizacionId === cotizadas[i])).toBe(falta)
    if (falta) {
      const f = await e.ok<Api.Factura>('POST', `/cotizaciones/${cotizadas[i]}/cobro`, { token: admin })
      expect((await e.ok<Api.Factura>('POST', `/cotizaciones/${cotizadas[i]}/cobro`, { token: admin })).id).toBe(f.id)
      expect((await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, cotizadas[i]!))).length).toBe(1)
    }
  }, 60_000)

  it('al volver a encender no se cobra de golpe: lo de en medio queda «sin apuntar»', async () => {
    await pon([])
    await cargarCuotas(e.ctx, conPlan)
    const cuantas = async () => (await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.sistemaId, conPlan))).length
    await pon(['cobros'])
    const antes = await cuantas()
    await pasan(95)
    expect(await cargarCuotas(e.ctx)).toBe(0)
    await pon([])
    expect([await cargarCuotas(e.ctx, conPlan), await cuantas()]).toEqual([0, antes])
    const s = await e.ok<Api.Sistema>('GET', `/sistemas/${conPlan}`, { token: admin })
    expect(s.cobroDelPlan!.sinCobro!.length).toBeGreaterThanOrEqual(3)
  })
  it('tampoco si vuelven sin pasar por Ajustes, con `FUNCIONES` o al sacarlas de prueba', async () => {
    const cuantas = async () => (await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.sistemaId, conPlan))).length, deAntes = e.ctx.config.funciones
    await pon([])
    await cargarCuotas(e.ctx, conPlan)
    const antes = await cuantas(), cambios = await e.ctx.bd.select().from(t.funcionesCambios)
    try {
      // Apagadas de fábrica y sin que nadie las haya tocado, con la ronda de cada seis horas mirando.
      await e.ctx.bd.delete(t.funcionesCambios)
      ;(e.ctx.config as { funciones: string[] }).funciones = []
      await cargarFunciones(e.ctx)
      expect(e.ctx.funciones).toEqual(sinCambios(e.ctx))
      await pasan(95)
      expect(await cargarCuotas(e.ctx)).toBe(0)
      ;(e.ctx.config as { funciones: string[] }).funciones = ['todas']
      await cargarFunciones(e.ctx)
      expect([await cargarCuotas(e.ctx, conPlan), await cuantas()]).toEqual([0, antes])
      // Y el mes que viene se cobra uno, no los que faltan.
      await pasan(32)
      expect(await cargarCuotas(e.ctx, conPlan)).toBeLessThanOrEqual(2)
      expect(await cuantas()).toBeGreaterThan(antes)
    } finally {
      ;(e.ctx.config as { funciones: string[] }).funciones = deAntes
      await e.ctx.bd.delete(t.funcionesCambios)
      if (cambios.length) await e.ctx.bd.insert(t.funcionesCambios).values(cambios.map(({ id: _, ...x }) => x))
      await cargarFunciones(e.ctx)
    }
  })
  it('otro proceso apagó los cobros: aceptar aquí, que aún no lo sabe, no deja uno', async () => {
    await pon([])
    const [s] = await e.ctx.bd.select({ c: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, conPlan))
    const nueva = async (sistemaId?: string) => (await e.ok<Api.CotizacionCliente>('POST', `/clientes/${s!.c}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Desde otro proceso', ...(sistemaId && { sistemaId }), lineas, vence: '2031-06-01' } })).id
    const suya = await nueva(conPlan), suelta = await nueva()
    await e.ok('POST', `/cotizaciones/${suelta}/dicho`, { token: admin, cuerpo: { acepta: true } })
    await e.ctx.bd.insert(t.funcionesCambios).values({ funcion: 'cobros', encendida: false, cuando: e.ctx.ahora(), quien: 'Otro proceso' })
    await e.ok('POST', `/cotizaciones/${suya}/respuesta`, { token: cliente, cuerpo: { acepta: true } })
    await e.ok('PUT', `/cotizaciones/${suelta}/sistema`, { token: admin, cuerpo: { sistemaId: conPlan } })
    for (const id of [suya, suelta]) expect(await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, id))).toEqual([])
    await cargarFunciones(e.ctx)
    await pon([])
  })
})

// ── Lo que no es de ninguna y pasa por el mismo sitio ──
describe('lo que no se apaga', () => {
  it('el número de contrato de la distribuidora sigue, y guardar la instalación no lo borra', async () => {
    const ruta = `/sistemas/${conPlan}/instalacion`
    await pon([])
    await e.ok('POST', `${ruta}/cambios`, { token: admin, cuerpo: { cambios: [{ id: crypto.randomUUID(), cuando: e.ctx.ahora().toISOString(), que: 'servicio', datos: { contrato: '1234567' } }] } })
    await pon(['planes'])
    const x = await e.ok<Api.InstalacionSistema>('GET', ruta, { token: admin })
    expect(x.servicio!.contrato).toBe('1234567')
    await e.ok('PUT', ruta, { token: admin, cuerpo: { id: crypto.randomUUID(), version: x.version, piezas: x.piezas, cables: x.cables, servicio: x.servicio } })
    expect((await e.ok<Api.InstalacionSistema>('GET', ruta, { token: admin })).servicio!.contrato).toBe('1234567')
    expect((await e.ok<Api.Sistema>('GET', `/sistemas/${conPlan}`, { token: admin })).contrato).toBeNull()
    await pon([])
  })
  it('una avería ya cotizada sigue en la agenda y se puede descartar; esa cotización ya no se acepta', async () => {
    await pon([])
    const [v] = await e.ctx.bd.select().from(t.visitas).where(and(eq(t.visitas.sistemaId, conPlan), eq(t.visitas.estado, 'cerrada')))
    const [h] = await e.ctx.bd.insert(t.hallazgos).values({ visitaId: v!.id, tipo: 'inversor', severidad: 'alta', titulo: 'Ventilador parado', descripcion: '', estado: 'abierto' }).returning()
    const c = await e.ok<Api.Cotizacion>('POST', `/hallazgos/${h!.id}/cotizacion`, { token: admin, cuerpo: { lineas, vence: '2031-06-01' } })
    const enAgenda = async () => (await leerMotivos(e.ctx, await e.ctx.bd.select().from(t.sistemas), [], new Set(), [])).some((m) => m.id === `hallazgo:${h!.id}` && !m.resuelto)
    // Con las cotizaciones encendidas se espera a que contesten.
    expect(await enAgenda()).toBe(false)
    expect((await e.pedir('PUT', `/hallazgos/${h!.id}`, { token: admin, cuerpo: { descartar: { motivo: 'Ya no hace falta' } } })).cuerpo.codigo).toBe('cotizado')
    await pon(['cotizaciones'])
    expect(await enAgenda()).toBe(true)
    await e.ok('PUT', `/hallazgos/${h!.id}`, { token: admin, cuerpo: { descartar: { motivo: 'Ya no hace falta' } } })
    expect(await enAgenda()).toBe(false)
    await pon([])
    expect((await e.pedir('POST', `/cotizaciones/${c.id}/respuesta`, { token: cliente, cuerpo: { acepta: true } })).cuerpo.codigo).toBe('no_pendiente')
    expect(await e.ctx.bd.select().from(t.facturas).where(eq(t.facturas.cotizacionId, c.id))).toEqual([])
  })
})

// ── El formulario a medias ──
describe('el formulario de mantenimiento', () => {
  const nueva = async () => (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${conPlan}/visitas`, { token: admin, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + 900 * 86_400_000).toISOString(), tecnicoId: (await e.ok<Api.Usuario>('GET', '/yo', { token: tecnico })).id } })).id

  it('apagado, el técnico hace la visita entera con lo de siempre y el cliente recibe su informe', async () => {
    await pon(['hoja'])
    const v = await nueva()
    const x = await e.ok<Api.Visita>('POST', `/visitas/${v}/empezar`, { token: tecnico })
    expect(x.plantilla.pasos.flatMap((p) => p.campos).filter((c) => c.obligatorio).map((c) => c.id)).toEqual(['resumen_cliente'])
    await e.ok('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { resumen_cliente: 'Todo quedó funcionando.' } } })
    await e.ok('POST', `/visitas/${v}/enviar`, { token: tecnico })
    const c = await e.ok<Api.Visita>('POST', `/visitas/${v}/cerrar`, { token: admin, cuerpo: { salud: (await e.ok<Api.Visita>('GET', `/visitas/${v}`, { token: admin })).propuesta!.salud, motivo: null, resumen: 'Todo quedó funcionando.' } })
    expect(c.estado).toBe('cerrada')
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v}`, { token: cliente })).resumen).toBe('Todo quedó funcionando.')
    await pon([])
  })
  it('el que se empezó antes de apagar se termina y se sube, con sus respuestas de la cola', async () => {
    await pon([])
    const v = await nueva()
    await e.ok('POST', `/visitas/${v}/empezar`, { token: tecnico })
    e.reloj.t += 60_000
    await pon(['hoja'])
    const x = await e.ok<Api.Visita>('GET', `/visitas/${v}`, { token: tecnico })
    expect(x.plantilla.titulo).not.toBe('Visita')
    await e.ok('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { sitio_seguro: true, resumen_cliente: 'Revisado.' } } })
    const f = await e.ok<Api.Visita>('POST', `/visitas/${v}/enviar`, { token: tecnico })
    expect([f.estado, f.respuestas.sitio_seguro]).toEqual(['pendiente_validacion', true])
    await pon([])
  })
  it('lo que llega de la cola de una visita empezada sin señal mientras estaba encendido no se pierde', async () => {
    const v = await nueva(), antes = new Date(e.reloj.t).toISOString()
    e.reloj.t += 60_000
    await pon(['hoja'])
    const x = await e.ok<Api.Visita>('POST', `/visitas/${v}/empezar`, { token: tecnico, cuerpo: { cuando: antes } })
    expect(x.plantilla.titulo).not.toBe('Visita')
    await e.ok('PUT', `/visitas/${v}/respuestas`, { token: tecnico, cuerpo: { respuestas: { sitio_seguro: true } } })
    await pon([])
  })
})
