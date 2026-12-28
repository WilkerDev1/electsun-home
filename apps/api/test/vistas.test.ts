/** Las vistas personalizadas: quién puede qué, lo que no se le nombra al cliente, que nadie pise a nadie y lo ya ordenado. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { eq } from 'drizzle-orm'
import { compone, type Hay } from '@electsun/vistas'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const casa = idDemo('casa-hibrida'), ajena = idDemo('casa-deye')
const HAY: Hay = { dias: 345, clima: true, bateria: true, calle: true, link: true, tarifa: true, plan: true, visita: true, papeles: 5 }
const GRAFICA = { medidas: ['pv.potencia', 'carga.potencia'], periodo: 'semana' as const, forma: 'barras' as const }

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente'); tecnico = await e.entrar('tecnico'); admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())
beforeEach(async () => {
  for (const tabla of [t.vistasPersonales, t.vistasSistema, t.plantillasDeSistema, t.plantillas, t.preferencias]) await e.ctx.bd.delete(tabla)
})

const ver = (token: string, vista: Api.NombreVista, sistema: string | null = casa) => e.ok<Api.VistaGuardada>('GET', sistema ? `/sistemas/${sistema}/vistas/${vista}` : `/yo/vistas/${vista}`, { token })
const guardaMia = (token: string, vista: string, cambios: Api.Cambios, version = 0, sistema: string | null = casa) =>
  e.pedir<any>('PUT', sistema ? `/sistemas/${sistema}/vistas/${vista}/mia` : `/yo/vistas/${vista}`, { token, cuerpo: { cambios, version } })
const guardaOficina = (cambios: Api.Cambios, vista = 'energia-cliente', version = 0, token = admin, sistema = casa) => e.pedir<any>('PUT', `/sistemas/${sistema}/vistas/${vista}`, { token, cuerpo: { cambios, version } })
const compuesta = (v: Api.VistaGuardada) => compone({ vista: v.vista, forma: 'ancho', papel: 'cliente', hay: HAY, disponibles: v.disponibles, capas: { plantilla: v.plantilla?.cambios, sistema: v.sistema?.cambios, todos: v.todos.cambios, mio: v.mio?.cambios } }).cartas.map((q) => q.id)

describe('quién puede qué', () => {
  it('el cliente, lo suyo y solo de sus sistemas', async () => {
    expect((await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] })).estado).toBe(200)
    expect((await guardaMia(cliente, 'energia-cliente', {}, 0, ajena)).estado).toBe(404)
    expect((await e.pedir('GET', `/sistemas/${ajena}/vistas/energia-cliente`, { token: cliente })).estado).toBe(404)
    expect((await guardaOficina({}, 'energia-cliente', 0, cliente)).estado).toBe(403)
    expect((await guardaOficina({}, 'energia-cliente', 0, tecnico)).estado).toBe(403)
    for (const token of [cliente, tecnico]) for (const [metodo, ruta] of [['GET', '/plantillas-vista'], ['POST', '/plantillas-vista'], ['POST', '/plantillas-vista/asignar']] as const) {
      expect((await e.pedir(metodo, ruta, { token, cuerpo: metodo === 'GET' ? undefined : {} })).estado, ruta).toBe(403)
    }
  })

  it('las vistas de Electsun no le existen al cliente, ni las de cliente son de nadie más', async () => {
    for (const ruta of ['/yo/vistas/inicio-tecnico', '/yo/vistas/inicio-admin', `/sistemas/${casa}/vistas/sistema-admin`, '/yo/vistas/inventada']) expect((await e.pedir('GET', ruta, { token: cliente })).estado, ruta).toBe(404)
    expect((await guardaMia(cliente, 'sistema-admin', {})).estado).toBe(404)
    for (const token of [tecnico, admin]) expect((await guardaMia(token, 'energia-cliente', {})).cuerpo.codigo).toBe('vista_ajena')
    expect((await guardaMia(tecnico, 'sistema-admin', {})).cuerpo.codigo).toBe('vista_ajena')
    expect((await guardaOficina({}, 'sistema-admin')).cuerpo.codigo).toBe('vista_ajena')
    expect((await guardaMia(tecnico, 'sistema-tecnico', { recogidas: ['equipos'] })).estado).toBe(200)
    expect((await guardaMia(tecnico, 'inicio-tecnico', { quitadas: ['mapa'] }, 0, null)).estado).toBe(200)
  })

  it('una interna no entra en lo del cliente, ni puesta por la oficina', async () => {
    expect((await guardaMia(cliente, 'inicio-cliente', { puestas: [{ id: 'diagnostico' }] })).estado).toBe(200)
    // `diagnostico` no cabe en el inicio: se cae sin más. En una vista donde cabe una interna, se dice.
    expect((await ver(cliente, 'inicio-cliente')).mio!.cambios).toEqual({})
    const sospecha = await guardaOficina({ puestas: [{ id: 'huella' }], ocultas: ['mes'] })
    expect(sospecha.estado).toBe(200)
    // Metida a mano en la base: tampoco sale.
    await e.ctx.bd.update(t.vistasSistema).set({ cambios: { puestas: [{ id: 'diagnostico' }, { id: 'cliente' }], orden: { movil: ['cotizaciones'] } } })
    const v = await ver(cliente, 'energia-cliente')
    expect(JSON.stringify(v)).not.toMatch(/diagnostico|cotizaciones|"cliente"\}/)
    expect(compuesta(v)).not.toContain('diagnostico')
  })

  it('las medidas de una gráfica son las que la API ya le contesta a cada quien', async () => {
    const vetada = { puestas: [{ id: 'grafica:a', config: { ...GRAFICA, medidas: ['inversor.bus.tension'] } }] }
    expect((await guardaMia(cliente, 'energia-cliente', vetada)).cuerpo.codigo).toBe('medida_no_vale')
    expect((await guardaOficina(vetada)).cuerpo.codigo).toBe('medida_no_vale')
    expect((await guardaMia(tecnico, 'sistema-tecnico', vetada)).estado).toBe(200)
    const series = await e.ok<Api.Series>('GET', `/sistemas/${casa}/series`, { token: cliente })
    const suyas = series.disponibles.slice(0, 3).map((x) => x.clave)
    expect((await guardaMia(cliente, 'energia-cliente', { puestas: [{ id: 'grafica:a', config: { ...GRAFICA, medidas: suyas } }] })).estado).toBe(200)
  })

  it('tiene topes, con su mensaje', async () => {
    const muchas = { puestas: Array.from({ length: 9 }, (_, i) => ({ id: `grafica:${i}`, config: GRAFICA })) }
    const r = await guardaMia(cliente, 'energia-cliente', muchas)
    expect([r.estado, r.cuerpo.codigo, r.cuerpo.mensaje]).toEqual([400, 'demasiadas_graficas', 'Como mucho 8 gráficas propias en una vista.'])
  })

  it('mirando como el cliente no se guarda nada, y se ve lo que la oficina le dejó', async () => {
    await guardaOficina({ puestas: [{ id: 'huella' }], fijas: ['huella'] })
    await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] })
    for (const [token, como] of [[admin, 'cliente'], [tecnico, 'cliente']] as const) {
      const cabeceras = { 'ver-como': `${como}:${casa}` }
      expect((await e.pedir('PUT', `/sistemas/${casa}/vistas/energia-cliente/mia`, { token, cabeceras, cuerpo: { cambios: {}, version: 0 } })).estado).toBe(409)
      const v = await e.ok<Api.VistaGuardada>('GET', `/sistemas/${casa}/vistas/energia-cliente`, { token, cabeceras })
      expect(v.sistema!.cambios).toEqual({ puestas: [{ id: 'huella' }], fijas: ['huella'] })
      expect([v.sistema!.quien, v.delCliente, v.mio!.cambios]).toEqual([null, null, {}])
    }
  })
})

describe('lo que se le manda a cada quien', () => {
  it('al cliente no se le nombra lo oculto, ni quién, ni la plantilla', async () => {
    const p = await e.ok<Api.PlantillaVista>('POST', '/plantillas-vista', { token: admin, cuerpo: { nombre: 'Negocio secreto', vistas: { 'energia-cliente': { ocultas: ['calor'], ofrecidas: ['analisis'], puestas: [{ id: 'huella' }] } } } })
    await e.ok('POST', '/plantillas-vista/asignar', { token: admin, cuerpo: { plantillaId: p.id, sistemas: [casa] } })
    await guardaOficina({ ocultas: ['picos'], quitadas: ['calor'] })
    const v = await ver(cliente, 'energia-cliente'), texto = JSON.stringify(v)
    expect(texto).not.toMatch(/calor|picos|ocultas|secreto|Administra/)
    expect(v.plantilla).toMatchObject({ id: null, nombre: null, quien: null })
    expect(v.disponibles).toContain('analisis')
    expect(v.disponibles).not.toContain('strings')
    expect(compuesta(v)).toEqual(['energia', 'balance', 'historico', 'propia', 'huella'])
    // La oficina sí lo ve todo, y lo que el cliente cambió.
    await guardaMia(cliente, 'energia-cliente', { quitadas: ['huella'] })
    const o = await ver(admin, 'energia-cliente')
    expect(o.plantilla).toMatchObject({ id: p.id, nombre: 'Negocio secreto' })
    expect(o.sistema!.cambios.ocultas).toEqual(['picos'])
    expect(o.sistema!.quien).toBeTruthy()
    expect(o.delCliente).toEqual([{ quien: expect.any(String), todos: {}, mio: { quitadas: ['huella'] } }])
    expect((await ver(tecnico, 'energia-cliente')).delCliente).toBeNull()
  })

  it('lo que hoy se le oculta se le guarda, y vuelve cuando se le vuelve a abrir', async () => {
    await guardaMia(cliente, 'energia-cliente', { orden: { ancho: [{ id: 'picos', t: 0 }, { id: 'energia', t: 0 }] } })
    await guardaOficina({ ocultas: ['picos'] })
    const v = await ver(cliente, 'energia-cliente')
    expect(v.mio!.cambios.orden!.ancho).toEqual([{ id: 'energia', t: 0 }])
    expect((await guardaMia(cliente, 'energia-cliente', { orden: { ancho: [{ id: 'balance', t: 0 }, { id: 'energia', t: 0 }] } }, v.mio!.version)).estado).toBe(200)
    await guardaOficina({}, 'energia-cliente', 1)
    expect(compuesta(await ver(cliente, 'energia-cliente'))[0]).toBe('picos')
  })

  it('lo mío para todos y lo de una casa van cada uno por su lado', async () => {
    await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] }, 0, null)
    await guardaMia(cliente, 'energia-cliente', { quitadas: ['picos'] })
    const v = await ver(cliente, 'energia-cliente')
    expect([v.todos.cambios, v.mio!.cambios]).toEqual([{ quitadas: ['calor'] }, { quitadas: ['picos'] }])
    expect((await ver(cliente, 'energia-cliente', null)).mio).toBeNull()
  })
})

describe('un cliente con dos casas', () => {
  // La oficina le ofrece «Análisis» solo en la segunda, y en la primera le oculta «Este mes».
  const otra = idDemo('casa-deye')
  let duena: string
  beforeAll(async () => {
    const [antes] = await e.ctx.bd.select({ de: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, otra)); duena = antes!.de
    const [mia] = await e.ctx.bd.select({ de: t.sistemas.clienteId }).from(t.sistemas).where(eq(t.sistemas.id, casa))
    await e.ctx.bd.update(t.sistemas).set({ clienteId: mia!.de }).where(eq(t.sistemas.id, otra))
  })
  afterAll(async () => { await e.ctx.bd.update(t.sistemas).set({ clienteId: duena }).where(eq(t.sistemas.id, otra)) })

  it('lo que solo se le ofrece en una se guarda para todas y sale solo en esa', async () => {
    await guardaOficina({ ofrecidas: ['analisis'] }, 'energia-cliente', 0, admin, otra)
    await guardaOficina({ ocultas: ['mes'] })
    const r = await guardaMia(cliente, 'energia-cliente', { puestas: [{ id: 'analisis' }], recogidas: ['mes'] }, 0, null)
    expect(r.cuerpo.cambios).toEqual({ puestas: [{ id: 'analisis' }], recogidas: ['mes'] })
    const [aqui, alli, general] = [await ver(cliente, 'energia-cliente'), await ver(cliente, 'energia-cliente', otra), await ver(cliente, 'energia-cliente', null)]
    expect(compuesta(alli)).toContain('analisis'); expect(compuesta(aqui)).not.toContain('analisis')
    expect(aqui.disponibles).not.toContain('analisis'); expect(aqui.disponibles).not.toContain('mes')
    expect(general.disponibles).toEqual(expect.arrayContaining(['analisis', 'mes']))
    // Desde la casa donde no sale, otro cambio para todas no la borra.
    expect((await guardaMia(cliente, 'energia-cliente', { ...aqui.todos.cambios, quitadas: ['calor'] }, aqui.todos.version, null)).estado).toBe(200)
    expect(compuesta(await ver(cliente, 'energia-cliente', otra))).toContain('analisis')
    // Si la oficina la retira, deja de nombrarse; si vuelve a ofrecerla, está donde estaba.
    await guardaOficina({}, 'energia-cliente', 1, admin, otra)
    const sin = await ver(cliente, 'energia-cliente', null)
    expect(JSON.stringify(sin)).not.toContain('analisis')
    await guardaMia(cliente, 'energia-cliente', { ...sin.todos.cambios, quitadas: [] }, sin.todos.version, null)
    await guardaOficina({ ofrecidas: ['analisis'] }, 'energia-cliente', 2, admin, otra)
    expect(compuesta(await ver(cliente, 'energia-cliente', otra))).toContain('analisis')
  })

  it('para una casa solo vale lo de esa casa, y lo que no se le ofrece en ninguna no entra', async () => {
    await guardaOficina({ ofrecidas: ['analisis'] }, 'energia-cliente', 0, admin, otra)
    expect((await guardaMia(cliente, 'energia-cliente', { puestas: [{ id: 'analisis' }] })).cuerpo.cambios).toEqual({})
    expect((await guardaMia(cliente, 'energia-cliente', { puestas: [{ id: 'strings' }] }, 0, null)).cuerpo.cambios).toEqual({})
  })
})

describe('nadie pisa a nadie', () => {
  it('dos de la oficina: la segunda recibe 409 con lo de la primera', async () => {
    expect((await guardaOficina({ quitadas: ['calor'] })).cuerpo.version).toBe(1)
    const tarde = await guardaOficina({ quitadas: ['picos'] })
    expect([tarde.estado, tarde.cuerpo.codigo]).toEqual([409, 'version_vieja'])
    expect(tarde.cuerpo.actual).toMatchObject({ version: 1, cambios: { quitadas: ['calor'] } })
    expect(tarde.cuerpo.actual.quien).toBeTruthy()
    expect((await guardaOficina({ quitadas: ['picos'] }, 'energia-cliente', 1)).cuerpo.version).toBe(2)
    expect((await guardaOficina({}, 'energia-cliente', 1)).estado).toBe(409)
  })

  it('lo mío desde dos aparatos, y repetir lo que ya llegó', async () => {
    expect((await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] })).estado).toBe(200)
    // La respuesta se perdió y se repite: ya está.
    expect((await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] })).cuerpo.version).toBe(1)
    const otro = await guardaMia(cliente, 'energia-cliente', { quitadas: ['picos'] })
    expect([otro.estado, otro.cuerpo.actual.cambios]).toEqual([409, { quitadas: ['calor'] }])
  })

  it('dos a la vez sobre lo que no había: entra una', async () => {
    const R = await Promise.all([guardaOficina({ quitadas: ['calor'] }), guardaOficina({ quitadas: ['picos'] })])
    expect(R.map((r) => r.estado).sort()).toEqual([200, 409])
  })
})

describe('plantillas', () => {
  const crear = (vistas: Api.VistasDePlantilla, nombre = 'Casa con batería') => e.ok<Api.PlantillaVista>('POST', '/plantillas-vista', { token: admin, cuerpo: { nombre, vistas } })
  const asignar = (plantillaId: string | null, sistemas: string[]) => e.pedir<any>('POST', '/plantillas-vista/asignar', { token: admin, cuerpo: { plantillaId, sistemas } })
  const lista = () => e.ok<Api.PlantillasVista>('GET', '/plantillas-vista', { token: admin })

  it('se corrige y cambia en todos; al borrarla vuelven a fábrica y conservan lo suyo', async () => {
    const p = await crear({ 'energia-cliente': { puestas: [{ id: 'huella' }] } })
    expect((await asignar(p.id, [casa, ajena, casa])).cuerpo).toEqual({ sistemas: 2 })
    await guardaOficina({ puestas: [{ id: 'records' }] })
    await guardaMia(cliente, 'energia-cliente', { quitadas: ['calor'] })
    const L = await lista()
    expect(L.plantillas.map((x) => [x.nombre, x.sistemas.sort()])).toEqual([['Casa con batería', [casa, ajena].sort()]])
    expect(L.ajustados).toEqual([{ sistemaId: casa, vistas: ['energia-cliente'] }])

    const editada = await e.ok<Api.PlantillaVista>('PUT', `/plantillas-vista/${p.id}`, { token: admin, cuerpo: { vistas: { 'energia-cliente': { puestas: [{ id: 'comparar' }] } }, version: p.version } })
    expect(compuesta(await ver(cliente, 'energia-cliente'))).toContain('comparar')
    const tarde = await e.pedir<any>('PUT', `/plantillas-vista/${p.id}`, { token: admin, cuerpo: { nombre: 'Otra', version: p.version } })
    expect([tarde.estado, tarde.cuerpo.actual.version]).toEqual([409, editada.version])

    expect(await e.ok('DELETE', `/plantillas-vista/${p.id}`, { token: admin })).toEqual({ sistemas: 2 })
    const despues = compuesta(await ver(cliente, 'energia-cliente'))
    expect(despues).not.toContain('comparar')
    expect(despues).toContain('records')
    expect(despues).not.toContain('calor')
    expect((await e.pedir('DELETE', `/plantillas-vista/${p.id}`, { token: admin })).estado).toBe(404)
  })

  it('quitar la plantilla a un sistema, y lo que no existe', async () => {
    const p = await crear({})
    await asignar(p.id, [casa])
    expect((await asignar(null, [casa, ajena])).cuerpo).toEqual({ sistemas: 1 })
    expect((await asignar(p.id, [idDemo('no-hay')])).estado).toBe(404)
    expect((await asignar(idDemo('no-hay'), [casa])).estado).toBe(404)
    expect((await e.pedir('PUT', `/plantillas-vista/${idDemo('no-hay')}`, { token: admin, cuerpo: { nombre: 'x', version: 1 } })).estado).toBe(404)
    expect((await e.pedir('POST', '/plantillas-vista', { token: admin, cuerpo: { nombre: 'Mala', vistas: { 'sistema-admin': {} } } })).estado).toBe(400)
  })
})

describe('lo que ya estaba ordenado', () => {
  const viejo = (orden: { id: string; t: number }[] | null, token = cliente) => e.ok('PUT', '/yo/preferencias/inicio-cliente', { token, cuerpo: { orden } })
  const inicio = async () => compuesta(await ver(cliente, 'inicio-cliente'))

  it('el inicio de la app de antes pasa a la forma nueva, y la app de antes sigue leyendo y guardando donde siempre', async () => {
    await viejo([{ id: 'mes', t: 1 }, { id: 'casa', t: 2 }, { id: 'calor', t: 0 }])
    expect(await inicio()).toEqual(['mes', 'casa', 'calor'])
    expect((await ver(cliente, 'inicio-cliente', null)).todos.cambios.orden!.ancho!.map((q) => q.id)).toEqual(['mes', 'casa', 'calor'])
    expect((await e.ok<any>('GET', '/yo/preferencias', { token: cliente }))['inicio-cliente'].orden).toHaveLength(3)

    // Ordena en la app nueva: es lo último y manda, aunque la preferencia siga ahí.
    e.reloj.t += 60_000
    const v = await ver(cliente, 'inicio-cliente', null)
    expect((await guardaMia(cliente, 'inicio-cliente', { ...v.todos.cambios, orden: { ancho: [{ id: 'casa', t: 0 }, { id: 'mes', t: 0 }, { id: 'calor', t: 0 }] } }, 0, null)).estado).toBe(200)
    expect(await inicio()).toEqual(['casa', 'mes', 'calor'])
    // Y si vuelve a ordenar con la de antes, vuelve a ser lo último.
    e.reloj.t += 60_000
    await viejo([{ id: 'calor', t: 0 }, { id: 'mes', t: 0 }])
    expect(await inicio()).toEqual(['calor', 'mes'])
    // «Original» en la de antes.
    e.reloj.t += 60_000
    await viejo(null)
    expect(await inicio()).toEqual(['ahora', 'casa', 'bateria', 'dia', 'mes', 'semana', 'balance', 'pendiente'])
  })

  it('a quien ordenó antes le llega lo que la oficina añada, como nuevo', async () => {
    await viejo([{ id: 'mes', t: 0 }])
    await guardaOficina({ puestas: [{ id: 'records' }] }, 'inicio-cliente')
    const v = await ver(cliente, 'inicio-cliente')
    const r = compone({ vista: 'inicio-cliente', forma: 'ancho', papel: 'cliente', hay: HAY, disponibles: v.disponibles, capas: { sistema: v.sistema!.cambios, todos: v.todos.cambios } })
    expect(r.cartas.map((q) => [q.id, q.nueva])).toEqual([['mes', false], ['records', true]])
  })

  it('el de la oficina, igual', async () => {
    await e.ok('PUT', '/yo/preferencias/inicio-admin', { token: admin, cuerpo: { orden: [{ id: 'hitos', t: 1 }] } })
    expect((await ver(admin, 'inicio-admin', null)).todos.cambios.orden!.ancho).toEqual([{ id: 'hitos', t: 1 }])
  })

  it('lo mío queda a mi nombre', async () => {
    await guardaMia(tecnico, 'sistema-tecnico', { recogidas: ['equipos'] })
    const [u] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.rol, 'tecnico'))
    expect((await e.ctx.bd.select().from(t.vistasPersonales)).map((f) => f.usuarioId)).toEqual([u!.id])
  })
})
