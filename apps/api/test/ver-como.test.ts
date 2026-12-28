/**
 * «Ver como»: alguien mira un sistema como lo vería otro papel. Lo que se comprueba es lo que manda la API: quién puede,
 * que no se pueda cambiar nada, que no asome otro sistema y que un técnico mirando como cliente no reciba dinero.
 * Las rutas se recorren desde la tabla: una nueva sin su paso aquí hace fallar la prueba.
 */
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RUTAS, VER_COMO, type Api, type NombreApi, type Ruta } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { ALTA, crearEntorno, type Entorno } from './ayuda.ts'

const CLAVE_DE_DINERO = /^(precio|subtotal|impuesto|total|moneda|monto|importe|lineas|saldo|retornoAnios|debe|cuota|cobroDelPlan|contrato|costoInstalacion)$|tarifa|ahorro|costo|precio|importe/i
const IMPORTE = /(RD|US)\$|\b(DOP|USD)\b/
/** Dónde hay dinero. Un campo vacío no cuenta, ni las listas vacías, ni los totales de filas de una tabla. */
function dinero(x: unknown, donde: string): string[] {
  if (typeof x === 'string') return IMPORTE.test(x) ? [`${donde}: ${x.slice(0, 80)}`] : []
  if (x === null || typeof x !== 'object') return []
  return Object.entries(x).flatMap(([k, v]) => {
    if (v === null || (Array.isArray(v) && !v.length)) return []
    // Lo que se dice que falta («sin_tarifa») o que se oculta no es un dato de dinero.
    if (typeof v === 'object' && 'falta' in (v as object)) return []
    return CLAVE_DE_DINERO.test(k) && !/^totalFilas$/.test(k) ? [`${donde}.${k} = ${JSON.stringify(v).slice(0, 80)}`] : dinero(v, `${donde}.${k}`)
  })
}

let e: Entorno
let admin: string, tecnico: string, cliente: string
const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion'), dueno = idDemo('cliente:casa-hibrida')
let ajena: string
/** Ids de la casa y de la otra del mismo cliente, para pedirlos por su ruta. */
let de: Record<'casa' | 'otra', Record<string, string>>
const nombres = { casa: '', otra: '', ajena: '' }

const como = (rol: 'cliente' | 'tecnico', sistema = casa) => ({ [VER_COMO]: `${rol}:${sistema}` })

/** La dirección de una ruta de lectura para un sistema, con lo que pida por delante. */
function direccion(nombre: NombreApi, suyo: Record<string, string>): string {
  const r: Ruta = RUTAS[nombre]
  const primero = r.ruta.split('/')[1]!
  const id = { sistemas: suyo.sistema, visitas: suyo.visita, equipos: suyo.equipo, clientes: dueno, hallazgos: suyo.hallazgo, escaneos: suyo.escaneo, cuentas: randomUUID() }[primero]
  const consulta: Partial<Record<NombreApi, string>> = {
    buscar: '?q=casa', historia: '?periodo=mes', detalleSeries: '?claves=pv.potencia&desde=2026-12-26', historial: '?porPagina=100', huecos: '',
  }
  return r.ruta.replace(':id', id ?? '').replace(':clave', 'inicio').replace(':inversor', suyo.inversor!).replace(':cuenta', randomUUID()).replace(':alerta', suyo.alerta!) + (consulta[nombre] ?? '')
}
const lecturas = (rol?: 'cliente' | 'tecnico') => (Object.keys(RUTAS) as NombreApi[]).filter((n) => {
  const r: Ruta = RUTAS[n]
  return r.metodo === 'GET' && (!rol || r.roles === 'publica' || (r.roles as readonly string[]).includes(rol))
})

beforeAll(async () => {
  e = await crearEntorno()
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  // El cliente tiene dos casas: al mirar una, la otra no existe.
  await e.ctx.bd.update(t.sistemas).set({ clienteId: dueno }).where(eq(t.sistemas.id, otra))
  const nuevo = await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', { token: admin, cuerpo: {
    cliente: { nombre: 'Cliente Sin Cuenta', correo: null, telefono: null }, nombre: 'Planta apartada', tipo: 'hibrido', sector: 'Naco',
    latitud: 18.47, longitud: -69.92, equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }],
  } })
  ajena = nuevo.sistema.id
  const suyos = async (sistema: string) => {
    const s = await e.ok<Api.Sistema>('GET', `/sistemas/${sistema}`, { token: admin })
    const inversor = s.equipos.find((q) => q.tipo === 'inversor')!.id
    const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${sistema}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: '2026-12-28T13:00:00Z', motivo: `Prueba en ${s.nombre}` } })
    const h = await e.ok<Api.Hallazgo>('POST', `/visitas/${v.id}/hallazgos`, { token: admin, cuerpo: { tipo: 'aves', severidad: 'baja', titulo: 'Nidos', descripcion: '' } })
    await e.ok('POST', `/clientes/${dueno}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Protector', sistemaId: sistema, lineas: [{ concepto: 'Protector', cantidad: 1, precio: 100 }] } })
    const alerta = randomUUID()
    await e.ctx.bd.insert(t.alertas).values({ id: alerta, sistemaId: sistema, codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', titulo: 'Sin red eléctrica', detalle: '', desde: new Date(e.reloj.t - 7_200_000), hasta: new Date(e.reloj.t - 3_600_000) })
    return { sistema, inversor, alerta, equipo: inversor, visita: v.id, hallazgo: h.id, escaneo: randomUUID(), nombre: s.nombre }
  }
  const [a, b] = [await suyos(casa), await suyos(otra)]
  ;[nombres.casa, nombres.otra, nombres.ajena] = [a.nombre, b.nombre, nuevo.sistema.nombre]
  de = { casa: a, otra: b }
}, 120_000)
afterAll(() => e.cerrar())

describe('quién puede mirar como quién', () => {
  it('el administrador, como cliente o técnico; el técnico, como cliente de lo que atiende; el cliente, como nadie', async () => {
    const yo = (token: string, cabeceras: Record<string, string>) => e.pedir<Api.Usuario>('GET', '/yo', { token, cabeceras })
    expect((await yo(admin, como('cliente'))).cuerpo).toMatchObject({ rol: 'cliente', correo: '' })
    expect((await yo(admin, como('tecnico', ajena))).cuerpo).toMatchObject({ rol: 'tecnico', correo: '' })
    expect((await yo(tecnico, como('cliente'))).cuerpo).toMatchObject({ rol: 'cliente' })
    for (const [token, cabeceras] of [[tecnico, como('tecnico')], [tecnico, como('cliente', ajena)], [cliente, como('cliente')], [cliente, como('tecnico')]] as const) {
      const r = await yo(token, cabeceras)
      expect([r.estado, (r.cuerpo as unknown as Api.ErrorApi).codigo]).toEqual([403, 'no_puedes_ver_asi'])
    }
  })

  it('una cabecera inventada es un 403 en todas partes, también fuera de la tabla: nunca la respuesta normal', async () => {
    const documentos = await e.ok<Api.Documento[]>('GET', `/sistemas/${casa}/documentos`, { token: admin })
    const [foto] = await e.ctx.bd.select({ id: t.fotos.id }).from(t.fotos).limit(1)
    const rutas = ['/yo', '/sistemas', `/sistemas/${casa}`, `/sistemas/${casa}/vivo`, `/fotos/${foto!.id}`, `/documentos/${documentos[0]!.id}`, `/problemas/${randomUUID()}/foto`, '/soporte']
    for (const valor of ['', 'administrador', `administrador:${casa}`, `cliente:`, 'cliente:no-es-un-id', `cliente:${randomUUID()}`, `Cliente:${casa}`, `cliente:${casa} `]) {
      for (const ruta of rutas) expect((await e.pedir('GET', ruta, { token: admin, cabeceras: { [VER_COMO]: valor } })).estado, `${ruta} «${valor}»`).toBe(403)
    }
  })

  it('en la dirección vale lo mismo: fotos y documentos se piden sin cabeceras', async () => {
    const todos = await e.ok<Api.Documento[]>('GET', `/sistemas/${casa}/documentos`, { token: admin })
    const interno = todos.find((d) => d.ve === 'equipo' || d.ve === 'oficina'), importes = todos.find((d) => d.ve === 'con_importes')!
    const abre = (id: string, rol: string, token = admin, sistema = casa) => e.pedir('GET', `/documentos/${id}?${VER_COMO}=${rol}:${sistema}`, { token }).then((r) => r.estado)
    expect(await abre(importes.id, 'cliente')).toBe(200)
    expect(await abre(importes.id, 'tecnico')).toBe(404)
    // El técnico nunca ve dinero, tampoco por aquí.
    expect(await abre(importes.id, 'cliente', tecnico)).toBe(404)
    if (interno) expect(await abre(interno.id, 'cliente')).toBe(404)
    expect(await abre(importes.id, 'cliente', admin, otra)).toBe(404)
  })

  it('el vivo se da con el papel y el sistema que se miran', async () => {
    const vivo = async (token: string, cabeceras: Record<string, string>, sistema: string) => (await e.pedir('GET', `/sistemas/${sistema}/vivo`, { token, cabeceras })).estado
    expect(await vivo(admin, como('cliente'), otra)).toBe(404)
    expect(await vivo(admin, como('tecnico'), otra)).toBe(404)
  })
})

describe('solo se mira', () => {
  it('nada que no sea leer entra, en la tabla ni fuera de ella, y antes de mirar el cuerpo', async () => {
    const cambian = [
      ...(Object.values(RUTAS) as Ruta[]).filter((r) => r.metodo !== 'GET').map((r) => [r.metodo, r.ruta.replace(/:(id|hecho)/, casa).replace(':clave', 'inicio').replace(':cuenta', randomUUID())] as const),
      ['POST', '/links/alta'] as const,
    ]
    for (const token of [admin, tecnico]) for (const [metodo, ruta] of cambian) {
      const r = await e.pedir<Api.ErrorApi>(metodo, ruta, { token, cabeceras: como('cliente'), cuerpo: metodo === 'DELETE' ? undefined : {} })
      expect([r.estado, r.cuerpo?.codigo], `${metodo} ${ruta}`).toEqual([409, 'solo_mirar'])
    }
    expect((await e.pedir('POST', `/links/alta?${VER_COMO}=cliente:${casa}`, { cuerpo: { linkId: 'EL-MIRA-0001', clave: 'x'.repeat(12), codigo: '123456', claveAlta: ALTA } })).estado).toBe(409)
    // La sesión sigue abierta: salir también cambia algo.
    expect((await e.pedir('GET', '/yo', { token: admin })).estado).toBe(200)
  })

  it('mirar no toca nada de nadie: ni entregado, ni última entrada, ni avisos, ni preferencias', async () => {
    const [u] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.clienteId, dueno))
    await e.ctx.bd.update(t.usuarios).set({ ultimaEntrada: null }).where(eq(t.usuarios.id, u!.id))
    await e.ctx.bd.update(t.cotizaciones).set({ entregada: null }).where(eq(t.cotizaciones.sistemaId, casa))
    const foto = async () => ({
      usuario: (await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, u!.id)))[0],
      cotizaciones: await e.ctx.bd.select().from(t.cotizaciones).orderBy(t.cotizaciones.numero),
      preferencias: await e.ctx.bd.select().from(t.preferencias),
      leidos: await e.ctx.bd.select().from(t.avisosLeidos),
    })
    const antes = await foto()
    for (const nombre of lecturas('cliente')) await e.pedir('GET', direccion(nombre, de.casa), { token: admin, cabeceras: como('cliente') })
    expect(await foto()).toEqual(antes)
  }, 60_000)
})

describe('una sola planta', () => {
  it.each(['cliente', 'tecnico'] as const)('como %s no asoma otra: ni por su ruta, ni en listas, ni en la del mismo cliente', async (rol) => {
    const cabeceras = como(rol), otros = [de.otra.sistema!, de.otra.visita!, de.otra.hallazgo!, de.otra.inversor!, ajena, nombres.otra, nombres.ajena]
    for (const nombre of lecturas()) {
      const r: Ruta = RUTAS[nombre]
      const primero = r.ruta.split('/')[1]!
      const propia = await e.pedir('GET', direccion(nombre, de.casa), { token: admin, cabeceras })
      // Lo que se contesta de la suya, sin errores del servidor y sin nada de las otras.
      // El 503 es el del emulador, que en las pruebas no corre.
      if (nombre !== 'emulador') expect(propia.estado, `${rol} ${nombre}`).toBeLessThan(500)
      const texto = propia.respuesta.body
      for (const [i, x] of otros.entries()) expect(texto.includes(x), `${rol} ${nombre} enseña ${['la otra casa', 'su visita', 'su hallazgo', 'su inversor', 'la ajena', 'el nombre de la otra', 'el de la ajena'][i]}: ${texto.slice(Math.max(0, texto.indexOf(x) - 200), texto.indexOf(x) + 60)}`).toBe(false)
      if (['sistemas', 'visitas', 'equipos', 'hallazgos'].includes(primero) && r.ruta.includes(':id')) {
        const ajeno = await e.pedir('GET', direccion(nombre, de.otra), { token: admin, cabeceras })
        expect([403, 404], `${rol} ${nombre} de la otra`).toContain(ajeno.estado)
      }
    }
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: admin, cabeceras })).map((s) => s.id)).toEqual([casa])
  }, 60_000)

  it('un cliente sin cuenta se mira igual', async () => {
    const yo = await e.ok<Api.Usuario>('GET', '/yo', { token: admin, cabeceras: como('cliente', ajena) })
    expect(yo).toMatchObject({ rol: 'cliente', nombre: 'Cliente Sin Cuenta', correo: '' })
    expect((await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: admin, cabeceras: como('cliente', ajena) })).map((s) => s.id)).toEqual([ajena])
  })
})

describe('el técnico mirando como cliente no recibe dinero', () => {
  const recorre = async (token: string) => {
    const vistas: [NombreApi, number, unknown][] = []
    const pide = async (nombre: NombreApi, ruta: string) => {
      const r = await e.pedir('GET', ruta, { token, cabeceras: como('cliente') })
      vistas.push([nombre, r.estado, r.cuerpo])
    }
    for (const nombre of lecturas('cliente')) await pide(nombre, direccion(nombre, de.casa))
    // Y por cada visita y cada equipo de la casa: los informes y las fichas no son todos iguales.
    for (const v of await e.ok<Api.VisitaResumen[]>('GET', `/sistemas/${casa}/visitas`, { token: admin })) for (const n of ['visita', 'campoVisita'] as const) await pide(n, direccion(n, { ...de.casa, visita: v.id }))
    for (const q of (await e.ok<Api.Sistema>('GET', `/sistemas/${casa}`, { token: admin })).equipos) await pide('equipo', direccion('equipo', { ...de.casa, equipo: q.id }))
    return vistas
  }

  it('en ninguna de las rutas de lectura del cliente', async () => {
    // La prueba vale si hay dinero que encontrar: quien puede verlo, mirando lo mismo, sí lo recibe.
    const conDinero = (await recorre(admin)).filter(([, , cuerpo]) => dinero(cuerpo, '').length).map(([n]) => n)
    for (const n of ['sistema', 'cotizaciones', 'facturas', 'ahorro', 'historia', 'flota', 'fichaSistema', 'listaFacturas', 'listaCotizaciones']) expect(conDinero).toContain(n)
    const vistas = await recorre(tecnico)
    expect(vistas.filter(([, estado]) => estado >= 500)).toEqual([])
    expect(vistas.flatMap(([n, estado, cuerpo]) => (estado === 200 ? dinero(cuerpo, n) : []))).toEqual([])
    // Y contestan: no vale pasar la prueba a base de puertas cerradas.
    expect(vistas.filter(([, estado]) => estado === 200).length).toBeGreaterThan(30)
  }, 120_000)

  it('ni en la exportación, ni con otros periodos', async () => {
    for (const ruta of [`/sistemas/${casa}/historia?periodo=anio`, `/sistemas/${casa}/ahorro?periodo=anio`, `/listas/sistemas`, `/sistemas/${casa}/historial?tipo=cotizacion`]) {
      for (const formato of ['', `${ruta.includes('?') ? '&' : '?'}formato=csv`]) {
        const r = await e.pedir('GET', ruta + formato, { token: tecnico, cabeceras: como('cliente') })
        expect(r.estado, ruta + formato).toBeLessThan(500)
        if (r.estado !== 200) continue
        expect(r.respuesta.body, ruta + formato).not.toMatch(IMPORTE)
        if (!formato) expect(dinero(r.cuerpo, ruta)).toEqual([])
      }
    }
  })
})
