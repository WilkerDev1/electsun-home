/** Las tablas del escritorio, el buscador, el CSV, la tarifa que pone el cliente y lo que ve de su sistema. */
import { eq, inArray, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { METRICAS, RUTAS, type Api, type NombreApi, type Ruta } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { paginar, TOPE_CSV } from '../src/consultas/listas.ts'
import { celda, csv } from '../src/csv.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

const SERIE_DEL_CAMBIO = 'FICTICIA-9988776655'
let e: Entorno
let admin: string, tecnico: string, cliente: string, sinNada: string
const casa = idDemo('casa-hibrida')
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token

beforeAll(async () => {
  e = await crearEntorno({ flota: { detalle: 4, historia: 45 } })
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  // Una visita cerrada de la casa del cliente, con un equipo que se instaló y su serie.
  await e.ctx.bd.update(t.visitas).set({ cambios: [{ accion: 'agregado', equipoId: null, catalogoId: null, cantidad: 1, serie: SERIE_DEL_CAMBIO, nota: null, descripcion: 'Agregado: prueba' }] })
    .where(eq(t.visitas.id, idDemo('a:preventiva')))
  ;[admin, tecnico, cliente, sinNada] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente'), await acceder('libre@demo.electsun.test')]
}, 180_000)
afterAll(() => e.cerrar())

const lista = <T = any>(nombre: string, token: string, consulta = '') => e.ok<T>('GET', `/listas/${nombre}${consulta}`, { token })
const texto = async (ruta: string, token: string) => {
  const r = await e.pedir('GET', ruta, { token })
  expect(r.estado, ruta).toBe(200)
  return r.respuesta.body
}
/** Las filas de un CSV, respetando las comillas. */
function leer(x: string): string[][] {
  expect(x.startsWith('\uFEFF')).toBe(true)
  const filas: string[][] = [[]]
  let celdaActual = '', dentro = false
  for (let i = 1; i < x.length; i++) {
    const c = x[i]!
    if (dentro) {
      if (c === '"' && x[i + 1] === '"') { celdaActual += '"'; i++ } else if (c === '"') dentro = false
      else celdaActual += c
    } else if (c === '"') dentro = true
    else if (c === ',') { filas.at(-1)!.push(celdaActual); celdaActual = '' }
    else if (c === '\r' && x[i + 1] === '\n') { filas.at(-1)!.push(celdaActual); celdaActual = ''; filas.push([]); i++ }
    else celdaActual += c
  }
  return filas.slice(0, -1)
}

describe('las tablas', () => {
  it('sistemas: se filtran, se ordenan y se paginan en el servidor', async () => {
    const todas = await lista<Api.PaginaSistemas>('sistemas', admin)
    expect(todas.totalFilas).toBe(13)
    expect(todas).toMatchObject({ pagina: 1, porPagina: 25 })
    expect(todas.filas.map((f) => f.nombre)).toEqual([...todas.filas.map((f) => f.nombre)].sort((a, b) => a.localeCompare(b, 'es')))
    expect(todas.opciones.estado!.reduce((a, o) => a + o.n, 0)).toBe(13)

    const paginas = await Promise.all([1, 2, 3].map((n) => lista<Api.PaginaSistemas>('sistemas', admin, `?orden=-potenciaKwp&porPagina=5&pagina=${n}`)))
    expect(paginas.map((p) => p.filas.length)).toEqual([5, 5, 3])
    const kwp = paginas.flatMap((p) => p.filas.map((f) => f.potenciaKwp!))
    expect(kwp).toEqual([...kwp].sort((a, b) => b - a))
    expect(new Set(paginas.flatMap((p) => p.filas.map((f) => f.id))).size).toBe(13)

    const falla = await lista<Api.PaginaSistemas>('sistemas', admin, '?estado=falla')
    expect(falla.totalFilas).toBeGreaterThan(0)
    expect(falla.filas.every((f) => f.estado === 'falla')).toBe(true)
    // Los desplegables salen de todo lo que se ve, no de lo ya filtrado.
    expect(falla.opciones).toEqual(todas.opciones)

    const provincia = todas.filas.find((f) => f.provincia)!.provincia!
    const deAlli = await lista<Api.PaginaSistemas>('sistemas', admin, `?provincia=${encodeURIComponent(provincia)}`)
    expect(deAlli.filas.every((f) => f.provincia === provincia)).toBe(true)
    // Sin acentos ni mayúsculas, y con las palabras en cualquier orden.
    expect((await lista<Api.PaginaSistemas>('sistemas', admin, '?q=NACO%20villa')).filas.map((f) => f.nombre)).toEqual(['Villa Naco'])

    for (const mal of ['orden=claveHash', 'orden=toString', 'orden=__proto__']) {
      const r = await e.pedir('GET', `/listas/sistemas?${mal}`, { token: admin })
      expect([r.estado, r.cuerpo.codigo], mal).toEqual([400, 'orden_invalido'])
    }
    for (const mal of ['porPagina=1000', 'pagina=0', 'estado=otro', 'inventado=1']) expect((await e.pedir('GET', `/listas/sistemas?${mal}`, { token: admin })).estado, mal).toBe(400)
  })

  it('lo que no se sabe va al final en los dos sentidos', async () => {
    for (const orden of ['salud', '-salud', 'socPct', '-socPct']) {
      const campo = orden.replace('-', '')
      const v = (await lista<Api.PaginaSistemas>('sistemas', admin, `?orden=${orden}&porPagina=200`)).filas.map((f: any) => (campo === 'socPct' ? f.socPct.valor : f.salud))
      const hay = v.filter((x) => x !== null)
      expect(v.slice(hay.length).every((x) => x === null), orden).toBe(true)
      expect(hay, orden).toEqual([...hay].sort((a, b) => (orden.startsWith('-') ? b - a : a - b)))
    }
  })

  it('cada quien ve solo lo suyo, en todas', async () => {
    const mios = await lista<Api.PaginaSistemas>('sistemas', cliente)
    expect(mios.filas.map((f) => f.id)).toEqual([casa])
    expect(mios.filas[0]).toMatchObject({ cliente: null, tecnico: null })
    expect(mios.opciones.tecnico).toBeUndefined()
    const delTecnico = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })).map((s) => s.id).sort()
    expect((await lista<Api.PaginaSistemas>('sistemas', tecnico, '?porPagina=200')).filas.map((f) => f.id).sort()).toEqual(delTecnico)
    expect(delTecnico.length).toBeLessThan(12)

    for (const nombre of ['sistemas', 'visitas', 'alertas', 'equipos'] as const) {
      const ids = (filas: any[]) => [...new Set(filas.map((f) => f.sistemaId ?? f.id))]
      expect(ids((await lista(nombre, cliente, '?porPagina=200')).filas), nombre).toEqual([casa])
      expect(ids((await lista(nombre, tecnico, '?porPagina=200')).filas).every((i) => delTecnico.includes(i)), nombre).toBe(true)
      expect(await lista(nombre, sinNada), nombre).toMatchObject({ totalFilas: 0, filas: [] })
      // Pedir el sistema de otro por el filtro no enseña nada.
      if (nombre !== 'sistemas') expect((await lista(nombre, cliente, `?sistema=${idDemo('casa-deye')}`)).totalFilas, nombre).toBe(0)
    }
    expect(await lista('clientes', sinNada)).toMatchObject({ totalFilas: 0 })
    expect((await e.pedir('GET', '/listas/clientes', { token: cliente })).estado).toBe(403)
    for (const nombre of ['cotizaciones', 'facturas']) expect((await e.pedir('GET', `/listas/${nombre}`, { token: tecnico })).estado).toBe(403)
    for (const nombre of ['cotizaciones', 'facturas']) expect((await lista(nombre, cliente)).filas.every((f: any) => f.sistemaId === casa && f.cliente === null)).toBe(true)
  })

  it('clientes: la oficina los ve todos; el técnico, los que atiende', async () => {
    const todos = await lista<Api.PaginaClientes>('clientes', admin, '?orden=-potenciaKwp&porPagina=200')
    // Los trece de la flota y uno que todavía no tiene sistema.
    expect(todos.totalFilas).toBe(14)
    expect(todos.filas.map((f) => f.sistemas.length).sort()).toEqual([0, ...Array(13).fill(1)])
    const delTecnico = await lista<Api.PaginaClientes>('clientes', tecnico, '?porPagina=200')
    const atendidos = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })).map((s) => s.id).sort()
    expect(delTecnico.filas.flatMap((f) => f.sistemas.map((s) => s.id)).sort()).toEqual(atendidos)
    expect((await lista<Api.PaginaClientes>('clientes', admin, '?cuenta=true')).filas.every((f) => f.cuenta)).toBe(true)
    expect((await lista<Api.PaginaClientes>('clientes', admin, '?q=%40demo.electsun.test')).totalFilas).toBe(13)
  })

  it('visitas: al cliente, como en su historial', async () => {
    const porRuta = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${casa}/visitas`, { token: cliente })
    const porLista = await lista<Api.PaginaVisitas>('visitas', cliente, '?porPagina=200')
    expect(porLista.filas.map(({ provincia: _p, cliente: _c, ...v }) => v)).toEqual(porRuta)
    const delTecnico = await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${casa}/visitas`, { token: tecnico })
    const suyas = await lista<Api.PaginaVisitas>('visitas', tecnico, `?sistema=${casa}&porPagina=200`)
    expect(suyas.filas.map(({ provincia: _p, cliente: _c, ...v }) => v)).toEqual(delTecnico)
    const cerradas = await lista<Api.PaginaVisitas>('visitas', admin, '?estado=cerrada&desde=2026-01-01&hasta=2026-12-26&orden=programada')
    expect(cerradas.filas.every((f) => f.estado === 'cerrada' && f.cliente)).toBe(true)
    expect(cerradas.filas.map((f) => f.programada)).toEqual(cerradas.filas.map((f) => f.programada).sort())
  })

  it('alertas: por provincia, por técnico y sin las de garantías y contratos', async () => {
    const todas = await lista<Api.PaginaAlertas>('alertas', admin, '?porPagina=200'), uno = todas.filas.find((f) => f.provincia)!
    const suyas = await lista<Api.PaginaAlertas>('alertas', admin, `?porPagina=200&provincia=${encodeURIComponent(uno.provincia!)}`)
    expect(suyas.totalFilas).toBe(todas.opciones.provincia!.find((o) => o.valor === uno.provincia)!.n)
    expect(new Set(suyas.filas.map((f) => f.provincia))).toEqual(new Set([uno.provincia]))
    const f = await e.ok<Api.Flota>('GET', '/flota', { token: admin }), t1 = f.sistemas.find((s) => s.tecnico)!.tecnico!, deEl = new Set(f.sistemas.filter((s) => s.tecnico?.id === t1.id).map((s) => s.id))
    const porTecnico = await lista<Api.PaginaAlertas>('alertas', admin, `?porPagina=200&tecnico=${t1.id}`)
    expect(porTecnico.totalFilas).toBeGreaterThan(0)
    expect(porTecnico.filas.every((x) => deEl.has(x.sistemaId))).toBe(true)
    const vence = (x: Api.FilaAlerta) => x.alerta.asunto === 'garantia' || x.alerta.asunto === 'contrato'
    const sin = await lista<Api.PaginaAlertas>('alertas', admin, '?porPagina=200&vencimientos=false'), solo = await lista<Api.PaginaAlertas>('alertas', admin, '?porPagina=200&vencimientos=true')
    expect(sin.filas.some(vence)).toBe(false)
    expect(solo.filas.every(vence)).toBe(true)
    expect(sin.totalFilas + solo.totalFilas).toBe(todas.totalFilas)
    const orden = todas.filas.map((x) => x.alerta.desde).sort(), corte = orden[Math.floor(orden.length / 2)]!, previas = await lista<Api.PaginaAlertas>('alertas', admin, `?porPagina=200&antes=${encodeURIComponent(corte)}`)
    expect(previas.totalFilas).toBe(orden.filter((d) => d < corte).length)
    // Preguntar por el técnico no le abre nada a un cliente.
    expect((await lista<Api.PaginaAlertas>('alertas', cliente, `?tecnico=${t1.id}`)).totalFilas).toBe(0)
  })

  it('las abiertas de `flota` son las mismas que las de la lista: no se corta ninguna', async () => {
    for (const token of [admin, tecnico]) {
      const f = await e.ok<Api.Flota>('GET', '/flota', { token }), l = await lista<Api.PaginaAlertas>('alertas', token, '?abierta=true&porPagina=200')
      expect(f.alertas.map((a) => a.alerta.id).sort()).toEqual(l.filas.map((a) => a.alerta.id).sort())
    }
  })
  it('flota: con más de cincuenta avisos abiertos llegan todos', async () => {
    const base = await e.ctx.bd.select().from(t.alertas).limit(1), nuevas = Array.from({ length: 60 }, (_, i) => ({ ...base[0]!, id: idDemo(`muchas:${i}`), sistemaId: casa, codigo: `prueba_${i}`, desde: new Date(e.ctx.ahora().getTime() - (i + 1) * 60_000), hasta: null }))
    await e.ctx.bd.insert(t.alertas).values(nuevas)
    try { expect((await e.ok<Api.Flota>('GET', '/flota', { token: admin })).alertas.length).toBeGreaterThanOrEqual(60) } finally { await e.ctx.bd.delete(t.alertas).where(inArray(t.alertas.id, nuevas.map((a) => a.id))) }
  })

  it('equipos: en cuántos sistemas está cada modelo, y solo los de quien pregunta', async () => {
    for (const token of [admin, tecnico]) {
      const p = await lista<Api.PaginaEquipos>('equipos', token, '?porPagina=200'), m = p.modelos[0]!
      expect(p.totalFilas).toBeLessThanOrEqual(200)
      for (const q of p.modelos) {
        const suyos = p.filas.filter((f) => f.catalogoId === q.catalogoId)
        expect(q).toEqual({ catalogoId: q.catalogoId, sistemas: new Set(suyos.map((f) => f.sistemaId)).size, unidades: suyos.reduce((a, f) => a + f.cantidad, 0) })
      }
      const solo = await lista<Api.PaginaEquipos>('equipos', token, `?porPagina=200&catalogo=${m.catalogoId}`)
      expect(new Set(solo.filas.map((f) => f.catalogoId))).toEqual(new Set([m.catalogoId]))
      expect(solo.modelos).toEqual(p.modelos)
    }
    expect((await lista<Api.PaginaEquipos>('equipos', sinNada)).modelos).toEqual([])
  })

  it('alertas: con el mismo texto que la ruta de cada sistema', async () => {
    for (const [quien, token] of [['cliente', cliente], ['tecnico', tecnico]] as const) {
      const porRuta = await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas`, { token })
      const porLista = await lista<Api.PaginaAlertas>('alertas', token, `?sistema=${casa}&porPagina=200`)
      expect(new Map(porLista.filas.map((f) => [f.alerta.id, f.alerta])), quien).toEqual(new Map(porRuta.map((a) => [a.id, a])))
    }
    const abiertas = await lista<Api.PaginaAlertas>('alertas', admin, '?abierta=true&orden=gravedad&porPagina=200')
    expect(abiertas.totalFilas).toBeGreaterThan(0)
    expect(abiertas.filas.every((f) => f.alerta.hasta === null)).toBe(true)
    const pesos = abiertas.filas.map((f) => ({ critica: 0, aviso: 1, info: 2 })[f.alerta.gravedad])
    expect(pesos).toEqual([...pesos].sort())
    const uno = abiertas.filas[0]!
    const palabra = uno.alerta.titulo.split(' ')[0]!
    expect((await lista<Api.PaginaAlertas>('alertas', admin, `?q=${encodeURIComponent(palabra)}&porPagina=200`)).filas.map((f) => f.alerta.id)).toContain(uno.alerta.id)
  })

  it('equipos: garantías y serie según quien pregunta', async () => {
    const todos = await lista<Api.PaginaEquipos>('equipos', admin, '?porPagina=200&tipo=inversor')
    expect(todos.filas.every((f) => f.tipo === 'inversor' && f.serie && !f.serie.includes('•'))).toBe(true)
    expect(todos.filas.some((f) => f.imagen)).toBe(true)
    const mios = await lista<Api.PaginaEquipos>('equipos', cliente, '?porPagina=200&tipo=inversor')
    expect(mios.filas[0]!.serie).toMatch(/^••••.{4}$/)
    const entera = todos.filas.find((f) => f.id === mios.filas[0]!.id)!.serie!
    // Con la serie entera no encuentra lo que solo ve enmascarado.
    expect((await lista<Api.PaginaEquipos>('equipos', cliente, `?q=${entera}`)).totalFilas).toBe(0)
    expect((await lista<Api.PaginaEquipos>('equipos', cliente, `?q=${entera.slice(-4)}`)).totalFilas).toBeGreaterThan(0)
    const vigentes = await lista<Api.PaginaEquipos>('equipos', admin, '?garantia=vigente&orden=garantiaVence&porPagina=200')
    expect(vigentes.filas.every((f) => f.garantiaEstado === 'vigente' && f.garantiaVence! >= '2026-12-26')).toBe(true)
    const sin = await lista<Api.PaginaEquipos>('equipos', admin, '?garantia=sin_garantia&porPagina=200')
    expect(sin.filas.every((f) => f.garantiaVence === null)).toBe(true)
  })

  it('cotizaciones y facturas: sin borradores para el cliente, con lo que suman', async () => {
    const [propia] = await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.sistemaId, casa))
    await e.ctx.bd.insert(t.cotizaciones).values({ ...propia!, id: idDemo('borrador'), numero: 'COT-BORRADOR', estado: 'borrador' })
    expect((await lista<Api.PaginaCotizaciones>('cotizaciones', admin, '?porPagina=200')).filas.map((f) => f.numero)).toContain('COT-BORRADOR')
    expect((await lista<Api.PaginaCotizaciones>('cotizaciones', cliente, '?porPagina=200')).filas.map((f) => f.numero)).not.toContain('COT-BORRADOR')
    expect((await lista<Api.PaginaCotizaciones>('cotizaciones', cliente, '?q=borrador')).totalFilas).toBe(0)

    const todas = await lista<Api.PaginaFacturas>('facturas', admin, '?porPagina=1')
    const enteras = await lista<Api.PaginaFacturas>('facturas', admin, '?porPagina=200')
    expect(todas.sumas).toEqual(enteras.sumas)
    for (const s of enteras.sumas) expect(s.total).toBeCloseTo(enteras.filas.filter((f) => f.moneda === s.moneda).reduce((a, f) => a + f.total, 0), 2)
  })
})

describe('el buscador', () => {
  const buscar = (q: string, token: string, mas = '') => e.ok<Api.Busqueda>('GET', `/buscar?q=${encodeURIComponent(q)}${mas}`, { token })

  it('encuentra sistemas, clientes, equipos y visitas, con lo que no cupo contado', async () => {
    const r = await buscar('villa', admin)
    const naco = r.sistemas.find((s) => s.id === casa)!
    expect(naco).toMatchObject({ nombre: 'Villa Naco', cliente: expect.any(String) })
    expect(r.visitas.length).toBeGreaterThan(0)
    const nombre = naco.cliente!
    expect((await buscar(nombre, admin)).clientes[0]).toMatchObject({ nombre, sistemas: [{ id: casa, nombre: 'Villa Naco' }] })
    const demo = await buscar('demo', admin, '&limite=2')
    expect(demo.clientes).toHaveLength(2)
    expect(demo.totales.clientes).toBeGreaterThan(2)
    expect((await buscar('deye', admin)).equipos.length).toBeGreaterThan(0)
    for (const corto of ['', 'a', ' ']) expect((await buscar(corto, admin)).totales).toEqual({ sistemas: 0, clientes: 0, equipos: 0, visitas: 0 })
  })

  it('respeta los permisos', async () => {
    const ajenos = await e.ctx.bd.select().from(t.sistemas).where(ne(t.sistemas.id, casa))
    const otros = await e.ctx.bd.select().from(t.clientes).where(inArray(t.clientes.id, ajenos.map((s) => s.clienteId)))
    for (const q of [...ajenos.map((s) => s.nombre), ...otros.map((c) => c.nombre), 'demo', 'electsun', 'visita', 'inversor', 'panel']) {
      const r = await buscar(q, cliente, '&limite=20')
      expect(r.clientes, q).toEqual([])
      const ids = [...r.sistemas.map((s) => s.id), ...r.equipos.map((x) => x.sistemaId), ...r.visitas.map((v) => v.sistemaId)]
      expect(ids.every((i) => i === casa), q).toBe(true)
      expect((await buscar(q, sinNada)).totales, q).toEqual({ sistemas: 0, clientes: 0, equipos: 0, visitas: 0 })
    }
    const atendidos = new Set((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: tecnico })).map((s) => s.id))
    for (const s of ajenos.filter((x) => !atendidos.has(x.id))) expect((await buscar(s.nombre, tecnico)).sistemas.map((x) => x.id)).not.toContain(s.id)
  })
})

describe('el CSV', () => {
  it('no deja que una celda sea una fórmula', () => {
    for (const [de, a] of [['=1+1', "'=1+1"], ['+18095550000', "'+18095550000"], ['-2', "'-2"], ['@SUM(A1)', "'@SUM(A1)"], ['\t=1', "\"'\t'=1\""], ['  =1', "'  =1"], ['＝1', "'＝1"]]) {
      expect(celda(de), de).toBe(a)
    }
    expect(celda('=HYPERLINK("http://x";"a")')).toBe('"\'=HYPERLINK(""http://x"";""a"")"')
    // Ni escondida detrás de un punto y coma o de un salto de línea.
    expect(celda('hola;=1+1')).toBe('"hola;\'=1+1"')
    expect(celda('hola\n@x')).toBe('"hola\n\'@x"')
    expect([celda(-5), celda(0), celda(null), celda(undefined), celda(NaN), celda(true), celda('a,b')]).toEqual(['-5', '0', '', '', '', 'sí', '"a,b"'])
    expect(csv([['a', 'b'], [1, null]])).toBe('\uFEFFa,b\r\n1,\r\n')
  })

  it('nunca sale cortado sin avisar', () => {
    const tabla = { clave: (n: number) => String(n), porDefecto: 'n', orden: { n: (n: number) => n }, texto: () => [], filtros: [], opciones: {} }
    const filas = Array.from({ length: TOPE_CSV + 1 }, (_, i) => i)
    const pedir = (x: number[], formato: 'json' | 'csv') => paginar(x, { pagina: 1, porPagina: 25, formato }, tabla)
    expect(pedir(filas.slice(1), 'csv').filas).toHaveLength(TOPE_CSV)
    expect(() => pedir(filas, 'csv')).toThrow(/demasiadas filas/)
    expect(pedir(filas, 'json')).toMatchObject({ totalFilas: TOPE_CSV + 1, porPagina: 25 })
  })

  it('las tablas salen enteras, con lo mismo que en pantalla y sin fórmulas', async () => {
    await e.ctx.bd.update(t.sistemas).set({ nombre: '=cmd|calc!A1' }).where(eq(t.sistemas.id, idDemo('casa-deye')))
    const r = await e.pedir('GET', '/listas/sistemas?formato=csv&porPagina=2&pagina=3&orden=-potenciaKwp', { token: admin })
    expect(r.respuesta.headers['content-type']).toBe('text/csv; charset=utf-8')
    expect(r.respuesta.headers['content-disposition']).toBe('attachment; filename="sistemas-2026-12-26.csv"')
    expect(r.respuesta.headers['cache-control']).toBe('no-store')
    const [titulos, ...filas] = leer(r.respuesta.body)
    expect(filas).toHaveLength(13)
    expect(titulos).toContain('Cliente')
    expect(filas.map((f) => f[0])).toContain("'=cmd|calc!A1")
    for (const f of filas) for (const x of f) expect(x.startsWith('=') || x.startsWith('@')).toBe(false)
    await e.ctx.bd.update(t.sistemas).set({ nombre: 'Casa Deye' }).where(eq(t.sistemas.id, idDemo('casa-deye')))

    for (const nombre of ['clientes', 'visitas', 'alertas', 'equipos', 'cotizaciones', 'facturas'] as const) {
      const enPantalla = await lista(nombre, admin)
      const [cabecera, ...salen] = leer(await texto(`/listas/${nombre}?formato=csv`, admin))
      expect(salen, nombre).toHaveLength(enPantalla.totalFilas)
      expect(salen.every((f) => f.length === cabecera!.length), nombre).toBe(true)
    }
    const [sinImportes] = leer(await texto('/listas/sistemas?formato=csv', cliente))
    expect(sinImportes).not.toContain('Cliente')
  })

  it('cualquier serie sale como CSV; al técnico, sin un importe', async () => {
    const series = ['historia?periodo=dia', 'historia?periodo=mes', 'salud?', 'clima?', 'clima?tramo=dias', 'pronostico?', 'pronostico?tramo=dias', 'rendimiento?periodo=anio',
      'ahorro?periodo=mes', 'bateria?periodo=semana', 'calle?periodo=mes', 'calor?', 'series?']
    for (const [quien, token] of [['cliente', cliente], ['tecnico', tecnico]] as const) {
      for (const ruta of series) {
        const x = await texto(`/sistemas/${casa}/${ruta}&formato=csv`, token)
        const [titulos, ...filas] = leer(x)
        expect(filas.every((f) => f.length === titulos!.length), `${quien} ${ruta}`).toBe(true)
        if (quien === 'tecnico') expect(x, ruta).not.toMatch(/RD\$|tarifa|ahorro \(/i)
      }
    }
    expect(leer(await texto(`/sistemas/${casa}/ahorro?periodo=mes&formato=csv`, cliente))[0]).toContain('Ahorro (RD$, estimado)')
    const [titulos, ...filas] = leer(await texto(`/sistemas/${casa}/series?claves=pv.potencia,bateria.soc&formato=csv`, cliente))
    expect(titulos).toHaveLength(3)
    expect(filas.length).toBeGreaterThan(10)
    expect(filas[0]![0]).toMatch(/^2026-\d\d-\d\d \d\d:\d\d$/)
    // Lo ajeno sigue sin existir, también como CSV.
    expect((await e.pedir('GET', `/sistemas/${idDemo('casa-deye')}/series?formato=csv`, { token: cliente })).estado).toBe(404)
    expect((await e.pedir('GET', `/sistemas/${casa}/series?formato=xlsx`, { token: cliente })).estado).toBe(400)
  })
})

describe('la tarifa y el costo', () => {
  const poner = (cuerpo: object, token = cliente, sistema = casa) => e.pedir<Api.Dinero>('PUT', `/sistemas/${sistema}/dinero`, { token, cuerpo })
  const ahorroDe = async () => (await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=mes`, { token: cliente }))

  it('los pone el cliente o la oficina; el técnico no, y lo ajeno no existe', async () => {
    expect((await poner({ tarifaKwh: 12 }, tecnico)).estado).toBe(403)
    expect((await poner({ tarifaKwh: 12 }, cliente, idDemo('casa-deye'))).estado).toBe(404)
    expect((await poner({ tarifaKwh: 12 }, admin)).estado).toBe(200)
    for (const mal of [{}, { tarifaKwh: -1 }, { tarifaKwh: 0 }, { costoInstalacion: 0 }, { tarifaKwh: '12' }, { tarifaKwh: 12, nombre: 'x' }]) {
      expect((await poner(mal)).estado, JSON.stringify(mal)).toBe(400)
    }
  })

  it('sin costo, el retorno no se estima; sin tarifa, tampoco el ahorro', async () => {
    const sinCosto = (await poner({ tarifaKwh: 12, costoInstalacion: null })).cuerpo
    expect(sinCosto.tarifaKwh).toEqual({ valor: 12, tipo: 'medido' })
    for (const x of [sinCosto.costo, sinCosto.retorno, sinCosto.recuperacionAnios]) expect(x).toEqual({ valor: null, motivo: 'sin_costo' })
    expect(sinCosto.recuperacion).toEqual({ fecha: null, motivo: 'sin_costo' })
    expect(sinCosto.ahorroAcumulado.valor).toBeGreaterThan(0)
    expect(sinCosto.porMes.length).toBeGreaterThan(1)
    expect(sinCosto.porMes.at(-1)!.acumulado).toBeCloseTo(sinCosto.ahorroAcumulado.valor!, 0)
    expect(sinCosto.porMes.reduce((a, m) => a + m.ahorro, 0)).toBeCloseTo(sinCosto.ahorroAcumulado.valor!, 0)

    const sinTarifa = (await poner({ tarifaKwh: null, costoInstalacion: 400_000 })).cuerpo
    expect(sinTarifa.ahorroAcumulado).toEqual({ valor: null, motivo: 'sin_tarifa' })
    expect(sinTarifa).toMatchObject({ porMes: [], recuperacion: { fecha: null, motivo: 'sin_tarifa' }, costo: { valor: 400_000 } })
    const a = await ahorroDe()
    expect(a.puntos.every((p) => p.ahorro?.valor === null)).toBe(true)
    expect(a.puntos.some((p) => p.generacionKwh.valor! > 0)).toBe(true)
  })

  it('dice cuándo se recupera, o cuándo se recuperó', async () => {
    const pendiente = (await poner({ tarifaKwh: 12, costoInstalacion: 400_000 })).cuerpo
    expect(pendiente.recuperacion).toMatchObject({ yaRecuperado: false })
    expect(pendiente.recuperacion.fecha! > '2026-12-26').toBe(true)
    expect(pendiente.retorno.valor!).toBeLessThan(1)
    // La fecha sale de lo que falta al ritmo de lo ahorrado.
    const dias = (Date.parse(pendiente.recuperacion.fecha!) - Date.parse('2026-12-26')) / 86_400_000
    expect(dias).toBeCloseTo((400_000 - pendiente.ahorroAcumulado.valor!) / (pendiente.ahorroAnual.valor! / 365.25), -1)

    const barato = (await poner({ costoInstalacion: 100 })).cuerpo
    expect(barato.recuperacion).toMatchObject({ yaRecuperado: true })
    expect(barato.recuperacion.fecha! >= barato.desde!).toBe(true)
    expect(barato.recuperacion.fecha! <= '2026-12-26').toBe(true)
    expect(barato.retorno.valor!).toBeGreaterThan(1)
    // Lo que se guarda es lo que luego se lee, y solo cambia lo enviado.
    expect((await ahorroDe()).dinero).toMatchObject({ tarifaKwh: { valor: 12 }, costo: { valor: 100 } })
  })

  it('el periodo trae sus puntos; el técnico, sin importes', async () => {
    const semana = await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=semana`, { token: cliente })
    expect(semana.puntos.length).toBeGreaterThan(0)
    expect(semana.puntos.length).toBeLessThanOrEqual(7)
    const suma = semana.puntos.reduce((a, p) => a + (p.generacionKwh.valor ?? 0), 0)
    expect(suma).toBeCloseTo(semana.actual.generacionKwh.valor!, 0)
    expect((await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=anio`, { token: cliente })).puntos).toHaveLength(12)
    const delTecnico = await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=semana`, { token: tecnico })
    expect(delTecnico.dinero).toBeNull()
    expect(delTecnico.puntos.every((p) => p.ahorro === null)).toBe(true)
  })
})

describe('el cliente ve su sistema a fondo', () => {
  it('todas las medidas menos la tensión del bus y las que siguen por confirmar', async () => {
    const vetadas = METRICAS.filter((m) => !m.cliente).map((m) => m.clave)
    expect(vetadas).toEqual(['crudo.bateria.celda.temperaturaMax', 'crudo.bateria.celda.temperaturaMin', 'inversor.bus.tension'])
    // Una lectura con todo lo que se sabe medir, y además registros crudos y de configuración.
    const claves = METRICAS.map((m) => m.clave.replace('*', '1'))
    const valores = Object.fromEntries([...claves, 'crudo.0x0100', 'config.modo'].map((c) => [c, [1, e.reloj.t] as [number, number]]))
    await e.ctx.bd.update(t.ultimos).set({ ts: e.ctx.ahora(), valores }).where(eq(t.ultimos.sistemaId, casa))
    const mias = Object.keys((await e.ok<Api.Lectura>('GET', `/sistemas/${casa}/ahora`, { token: cliente })).valores).sort()
    const delTecnico = Object.keys((await e.ok<Api.Lectura>('GET', `/sistemas/${casa}/ahora`, { token: tecnico })).valores)
    expect(mias).toEqual(claves.filter((c) => !vetadas.includes(c)).sort())
    expect(delTecnico).toContain('inversor.bus.tension')
    const series = await e.ok<Api.Series>('GET', `/sistemas/${casa}/series`, { token: cliente })
    const pedibles = series.disponibles.map((x) => x.clave)
    expect(pedibles).toContain('inversor.potencia')
    expect(pedibles).not.toContain('inversor.bus.tension')
    const [vetada] = (await e.ok<Api.Series>('GET', `/sistemas/${casa}/series?claves=inversor.bus.tension`, { token: cliente })).series
    expect(vetada).toMatchObject({ motivo: 'sin_permiso', min: null, max: null, media: null })
    expect(vetada!.valores.every((v) => v === null)).toBe(true)
  })

  it('en nada de lo que puede pedir sale una serie entera ni algo de otro', async () => {
    const series = (await e.ctx.bd.select({ serie: t.equipos.serie }).from(t.equipos)).flatMap((x) => (x.serie && x.serie.length >= 8 ? [x.serie] : []))
    const ajenos = await e.ctx.bd.select().from(t.sistemas).where(ne(t.sistemas.id, casa))
    const otros = await e.ctx.bd.select().from(t.clientes).where(inArray(t.clientes.id, ajenos.map((s) => s.clienteId)))
    const prohibido = [SERIE_DEL_CAMBIO, ...series, ...ajenos.flatMap((s) => [s.id, s.nombre]), ...otros.flatMap((c) => [c.nombre, c.correo!])]

    const idsDe = async (tabla: typeof t.equipos | typeof t.visitas) => (await e.ctx.bd.select({ id: tabla.id }).from(tabla).where(eq(tabla.sistemaId, casa))).map((x) => x.id)
    const [deEquipos, deVisitas] = [await idsDe(t.equipos), await idsDe(t.visitas)]
    const suyas = (await e.ctx.bd.select({ id: t.alertas.id }).from(t.alertas).where(eq(t.alertas.sistemaId, casa))).map((x) => x.id)
    expect(suyas.length).toBeGreaterThan(0)
    const rutas: string[] = []
    for (const [nombre, r] of Object.entries(RUTAS) as [NombreApi, Ruta][]) {
      if (r.metodo !== 'GET' || r.roles === 'publica' || !r.roles.includes('cliente')) continue
      const tipo = r.ruta.split('/')[1]
      const ids = !r.ruta.includes(':id') ? [''] : tipo === 'sistemas' ? [casa] : tipo === 'equipos' ? deEquipos : tipo === 'visitas' ? deVisitas : []
      if (r.ruta.includes(':id') && !['sistemas', 'equipos', 'visitas'].includes(tipo!)) continue
      const base = ids.flatMap((i) => (r.ruta.includes(':alerta') ? suyas : ['']).map((a) => r.ruta.replace(':id', i).replace(':vista', 'inicio-cliente').replace(':alerta', a)))
      for (const ruta of base) {
        const consultas = nombre === 'historia' ? ['periodo=dia', 'periodo=anio'] : nombre === 'buscar' ? ['q=demo&limite=20', 'q=de&limite=20'] : nombre === 'detalleSeries' ? [`claves=pv.potencia,carga.potencia&desde=${new Date(e.ctx.ahora().getTime() - 3_600_000).toISOString()}`]
          : nombre === 'eventos' ? [`desde=${new Date(e.ctx.ahora().getTime() - 399 * 86_400_000).toISOString()}&hasta=${e.ctx.ahora().toISOString()}&papeles=true`] : nombre === 'diasEventos' ? ['papeles=true'] : r.ruta.startsWith('/listas') ? ['porPagina=200'] : ['']
        for (const q of consultas) {
          rutas.push(q ? `${ruta}?${q}` : ruta)
          if (r.consulta && 'formato' in (r.consulta as { shape?: object }).shape!) rutas.push(`${ruta}?${q ? `${q}&` : ''}formato=csv`)
        }
      }
    }
    expect(rutas.length).toBeGreaterThan(40)
    let vistas = 0
    for (const ruta of rutas) {
      const r = await e.pedir('GET', ruta, { token: cliente })
      // Las visitas sin cerrar y lo que no existe para el cliente contestan 404.
      if (r.estado === 404) continue
      expect(r.estado, ruta).toBe(200)
      vistas++
      for (const x of prohibido) expect(r.respuesta.body.includes(x), `${ruta} enseña ${x}`).toBe(false)
    }
    expect(vistas).toBeGreaterThan(40)
    // Y el cambio sí está: enmascarado.
    const informe = await e.ok<Api.Visita>('GET', `/visitas/${idDemo('a:preventiva')}`, { token: cliente })
    expect(informe.cambios[0]!.serie).toBe(`••••${SERIE_DEL_CAMBIO.slice(-4)}`)
    expect((await e.ok<Api.Visita>('GET', `/visitas/${idDemo('a:preventiva')}`, { token: tecnico })).cambios[0]!.serie).toBe(SERIE_DEL_CAMBIO)
  })
})
