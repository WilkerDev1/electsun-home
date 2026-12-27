/** Lo que de una visita le llega al cliente: por lista de lo permitido, por todas las rutas. */
import { eq } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { campos, PLANTILLA } from '@electsun/contratos/visita'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida')
const TODOS = PLANTILLA.pasos.flatMap((p) => p.campos)
const PERMITIDOS = new Set(TODOS.filter((c) => c.cliente).map((c) => c.id))
/** Ningún texto del cliente puede traerlo: con él se marca todo lo que no le toca. */
const DENTRO = 'SOLOCASA'
let e: Entorno, admin: string, tecnico: string, cliente: string, visita: string
const fotos = {} as Record<'visible' | 'pantalla' | 'bateria' | 'nueva' | 'descartada' | 'deOculto' | 'deVisible', string>

async function subir(campo: string) {
  const f = new FormData()
  for (const [k, x] of Object.entries({ tipo: 'despues', campo })) f.set(k, x)
  f.set('archivo', new Blob([new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer())]), 'foto.jpg')
  return (await e.ok<Api.Foto>('POST', `/visitas/${visita}/fotos`, { token: tecnico, cuerpo: f })).id
}

beforeAll(async () => {
  e = await crearEntorno()
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  visita = (await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa}/visitas`, { token: tecnico, cuerpo: { tipo: 'preventiva', programada: new Date(e.reloj.t + 3_600_000).toISOString() } })).id
  await e.ok('POST', `/visitas/${visita}/empezar`, { token: tecnico, cuerpo: {} })

  // La visita como se guardó antes de haber marcas, y con un campo que la plantilla de hoy no tiene.
  const vieja = structuredClone(PLANTILLA) as Api.Plantilla
  for (const p of vieja.pasos) for (const c of p.campos) delete c.cliente
  vieja.pasos[0]!.campos.push(
    { id: 'campo_nuevo', etiqueta: `${DENTRO} etiqueta nueva`, tipo: 'texto', obligatorio: false, siFalla: [] },
    { id: 'foto_nueva', etiqueta: `${DENTRO} foto nueva`, tipo: 'foto', obligatorio: false, siFalla: [] },
  )
  await e.ctx.bd.update(t.visitas).set({ plantilla: vieja }).where(eq(t.visitas.id, visita))

  Object.assign(fotos, {
    visible: await subir('antes_inversor'), pantalla: await subir('foto_pantalla'), bateria: await subir('foto_bateria#' + (await bateria())),
    nueva: await subir('foto_nueva'), descartada: await subir('antes_tablero'), deOculto: await subir('despues_equipos'), deVisible: await subir('despues_paneles'),
  })
  const averia = async (x: Partial<typeof t.hallazgos.$inferInsert> & { titulo: string }) =>
    (await e.ctx.bd.insert(t.hallazgos).values({ visitaId: visita, tipo: 'averia', severidad: 'media', descripcion: x.titulo, ...x }).returning())[0]!.id
  const descartada = await averia({ titulo: `${DENTRO} descartada`, estado: 'descartado', motivoDescarte: `${DENTRO} porque`, campo: 'sin_danos' })
  const deOculto = await averia({ titulo: 'Aislamiento bajo', campo: 'pico_potencia' })
  await averia({ titulo: 'Cables flojos', campo: 'cables_ok' })
  await e.ctx.bd.update(t.fotos).set({ campo: null, hallazgoId: descartada }).where(eq(t.fotos.id, fotos.descartada))
  await e.ctx.bd.update(t.fotos).set({ campo: null, hallazgoId: deOculto }).where(eq(t.fotos.id, fotos.deOculto))

  // Cada campo contestado; lo que no le toca, marcado. Los números no se pueden marcar, así que llevan uno que no sale en otra parte.
  const s = await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: tecnico })
  const r: Record<string, Api.Respuesta> = {}
  for (const { campo: c, clave } of campos(vieja, { tipo: s.tipo, string: s.strings.map((x) => ({ id: x.id, nombre: x.nombre })), bateria: [{ id: await bateria(), nombre: 'Batería' }] })) {
    if (c.tipo === 'foto') continue
    const suyo = PERMITIDOS.has(c.id)
    r[clave] = c.tipo === 'si_no' ? true : c.tipo === 'numero' || c.tipo === 'medicion_inversor' ? (suyo ? 7 : 918273) : suyo ? 'Bien.' : `${DENTRO} ${clave}`
  }
  Object.assign(r, { sin_danos: false, 'sin_danos:nota': `${DENTRO} nota`, ventilacion_libre: { noMedido: `${DENTRO} no se pudo abrir` }, temp_inversor: { noMedido: 'No aplica' }, antes_paneles: { noMedido: `${DENTRO} llovía` } })
  const ahora = e.ctx.ahora()
  const leida = await e.ok<Api.Lectura>('GET', `/sistemas/${casa}/ahora`, { token: admin })
  await e.ctx.bd.update(t.visitas).set({
    estado: 'cerrada', respuestas: r, enviada: ahora, cerrada: ahora, resumen: 'Revisado.', salud: 90,
    llevar: null, lecturasAnteriores: [leida],
  }).where(eq(t.visitas.id, visita))
  await e.ctx.bd.insert(t.campoVisita).values([
    { clave: `marcas.${fotos.visible}`, valor: ['M1 1L2 2'] }, { clave: `marcas.${fotos.pantalla}`, valor: ['M3 3L4 4'] },
    { clave: 'piezas.mc4', valor: 2 }, { clave: 'piezas.cable-solar', valor: 1 }, { clave: 'piezas.0f9a-desconocida', valor: 1 },
    { clave: `propuestas.${descartada}`, valor: { tipo: 'mejora', que: `${DENTRO} propuesta`, n: 1, por: '' } },
    { clave: 'propuestas.a1', valor: { tipo: 'mejora', que: 'Protector', n: 1, por: '' } },
  ].map((f) => ({ ...f, visitaId: visita, cuando: ahora, ocupa: 10 })))
}, 120_000)
afterAll(() => e.cerrar())

async function bateria() {
  return (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })).equipos.find((x) => x.tipo === 'bateria')!.id
}

describe('el informe del cliente', () => {
  it('trae solo los campos que la plantilla de hoy le enseña', async () => {
    const v = await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token: cliente })
    const ids = v.plantilla.pasos.flatMap((p) => p.campos.map((c) => c.id))
    expect(ids.length).toBeGreaterThan(20)
    expect(ids.filter((id) => !PERMITIDOS.has(id))).toEqual([])
    expect(Object.keys(v.respuestas).filter((k) => !PERMITIDOS.has(k.split('#')[0]!) || k.includes(':'))).toEqual([])
    for (const p of v.plantilla.pasos) { expect(p.ayuda).toBeUndefined(); for (const c of p.campos) expect(c).not.toHaveProperty('hallazgo') }
    // Que no se pudo, sí; por qué, no. La respuesta que dio pie a lo descartado se va con ello.
    expect(v.respuestas).toMatchObject({ ventilacion_libre: { noMedido: 'No se pudo' }, temp_inversor: { noMedido: 'No aplica' }, antes_paneles: { noMedido: 'No se pudo' }, resumen_cliente: 'Bien.' })
    expect(v.respuestas).not.toHaveProperty('sin_danos')
    expect(JSON.stringify(v)).not.toMatch(new RegExp(`${DENTRO}|918273`))
  })

  it('las fotos y las averías, igual: nada descartado ni de un campo que no ve', async () => {
    const v = await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token: cliente })
    expect(v.fotos.map((f) => f.id).sort()).toEqual([fotos.visible, fotos.deOculto, fotos.deVisible].sort())
    expect(v.hallazgos.map((h) => [h.titulo, h.campo]).sort()).toEqual([['Aislamiento bajo', null], ['Cables flojos', 'cables_ok']])
    const oculto = v.hallazgos.find((h) => h.titulo === 'Aislamiento bajo')!
    expect(oculto.fotos.map((f) => f.campo)).toEqual([`hallazgo:${oculto.id}`])
    expect(v.portada).toContain(fotos.visible)
  })

  it('la ruta de cada foto comprueba lo mismo', async () => {
    for (const [nombre, id] of Object.entries(fotos)) {
      const suya = ['visible', 'deOculto', 'deVisible'].includes(nombre)
      expect((await e.pedir('GET', `/fotos/${id}`, { token: cliente })).estado, nombre).toBe(suya ? 200 : 404)
      expect((await e.pedir('GET', `/fotos/${id}`, { token: tecnico })).estado, nombre).toBe(200)
    }
  })

  it('lo anotado fuera de la hoja: las piezas con su nombre, sin lo descartado ni marcas de fotos que no ve', async () => {
    const c = await e.ok<Api.CampoVisita>('GET', `/visitas/${visita}/campo`, { token: cliente })
    expect(c.piezasNombres).toEqual({ mc4: 'Conector MC4', 'cable-solar': 'Cable solar', '0f9a-desconocida': 'Otra pieza' })
    expect(Object.keys(c.marcas)).toEqual([fotos.visible])
    expect(Object.keys(c.propuestas)).toEqual(['a1'])
    expect((await e.ok<Api.CampoVisita>('GET', `/visitas/${visita}/campo`, { token: tecnico })).piezasNombres).toBeUndefined()
  })

  it('ni el historial, ni las fotos, ni la ficha, ni la salud, ni la lista lo sacan por otro lado', async () => {
    const vetadas = [fotos.pantalla, fotos.bateria, fotos.nueva, fotos.descartada]
    for (const ruta of ['', '/ficha', '/historial?porPagina=100', '/fotos?porPagina=100', '/salud', '/visitas', '/visita', '/alertas', '/solicitudes', '/documentos', '/instalacion']) {
      const r = await e.pedir('GET', `/sistemas/${casa}${ruta}`, { token: cliente })
      expect(r.estado, ruta).toBe(200)
      expect(JSON.stringify(r.cuerpo), ruta).not.toMatch(new RegExp([DENTRO, '918273', ...vetadas].join('|')))
    }
    const galeria = await e.ok<Api.PaginaFotos>('GET', `/sistemas/${casa}/fotos?porPagina=100`, { token: cliente })
    const deEsta = galeria.filas.filter((f) => f.visitaId === visita)
    expect(deEsta).toHaveLength(3)
    const de = await e.ok<Api.PaginaHistorial>('GET', `/sistemas/${casa}/historial?porPagina=100&tipos=visita`, { token: cliente })
    expect(de.filas.find((f) => f.visitaId === visita)!.visita).toMatchObject({ fotos: 3, hallazgos: 2 })
    // La cuenta de la galería es la de lo que ve, y las páginas la respetan.
    const una = await e.ok<Api.PaginaFotos>('GET', `/sistemas/${casa}/fotos?porPagina=1&pagina=2`, { token: cliente })
    expect(una).toMatchObject({ totalFilas: galeria.totalFilas, filas: [{ id: galeria.filas[1]!.id }] })
  })

  it('el técnico y la oficina ven lo de siempre', async () => {
    for (const token of [tecnico, admin]) {
      const v = await e.ok<Api.Visita>('GET', `/visitas/${visita}`, { token })
      expect(v.fotos).toHaveLength(7)
      expect(v.hallazgos).toHaveLength(3)
      expect(v.respuestas).toHaveProperty('sin_danos:nota')
      expect(v.plantilla.pasos[0]!.campos.some((c) => c.id === 'campo_nuevo')).toBe(true)
      expect(v.lecturasAnteriores).toHaveLength(1)
    }
  })
})
