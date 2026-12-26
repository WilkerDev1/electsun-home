/** La demostración completa y la flota vista por técnicos y administrador. */
import { readFileSync } from 'node:fs'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { cifrar } from '../src/claves.ts'
import { alimentarFlota, idSitio, SITIOS } from '../src/datos/flota-demo.ts'
import { idDemo, sembrar } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let admin: string, rafael: string, daniela: string, sinNada: string, cliente: string
const acceder = async (correo: string) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo, clave: CLAVE } })).token
const flota = (token: string) => e.ok<Api.Flota>('GET', '/flota', { token })
const sitio = (clave: string) => idSitio(SITIOS.find((s) => s.clave === clave)!)

beforeAll(async () => {
  e = await crearEntorno({ flota: { detalle: 10, historia: 45 } })
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Sin Asignar', correo: 'libre@demo.electsun.test', rol: 'tecnico', claveHash: await cifrar(CLAVE) })
  ;[admin, rafael, daniela, sinNada, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await acceder('tecnico2@demo.electsun.test'), await acceder('libre@demo.electsun.test'), await e.entrar('cliente')]
}, 120_000)
afterAll(() => e.cerrar())

describe('la demostración', () => {
  it('es variada y toda ficticia', async () => {
    const f = await flota(admin)
    expect(f.sistemas.length).toBeGreaterThanOrEqual(10)
    expect(new Set(f.sistemas.map((s) => s.provincia)).size).toBeGreaterThanOrEqual(9)
    expect(new Set(f.sistemas.map((s) => s.escena)).size).toBeGreaterThanOrEqual(5)
    for (const estado of ['bien', 'aviso', 'falla', 'sin_conexion'] as const) expect(f.estados[estado], estado).toBeGreaterThan(0)
    const series = (await e.ctx.bd.select({ serie: t.equipos.serie }).from(t.equipos)).flatMap((x) => (x.serie ? [x.serie] : []))
    // Las únicas sin «DEMO» son las que imita el emulador, con la forma de cada marca.
    const emuladas = readFileSync(new URL('../../emulador/plantas.json', import.meta.url), 'utf8')
    expect(series.filter((s) => !s.startsWith('DEMO') && !emuladas.includes(`"${s}"`))).toEqual([])
    const clientes = await e.ctx.bd.select().from(t.clientes)
    expect(clientes.every((c) => c.telefono!.includes('-555-') && c.correo!.endsWith('@demo.electsun.test'))).toBe(true)
  })

  it('trae historia de sobra, cortes, agenda, cotizaciones y contratos', async () => {
    const dias = await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, sitio('santiago')))
    expect(dias.length).toBeGreaterThanOrEqual(45)
    expect(new Set(dias.map((d) => d.pv)).size).toBeGreaterThan(20)
    const f = await flota(admin)
    expect(f.agenda.length).toBeGreaterThanOrEqual(5)
    expect(f.cotizaciones!.length).toBeGreaterThanOrEqual(2)
    expect(f.facturas!.map((x) => x.numero)).toContain('FAC-DEMO-0101')
    expect(f.vencimientos.contratos.length).toBeGreaterThan(0)
    expect(f.vencimientos.garantias.length).toBeGreaterThan(0)
    expect(f.vencimientos.mantenimientos.length).toBeGreaterThan(0)
    expect(f.solicitudes.length).toBeGreaterThan(0)
  })

  it('trae pronósticos pasados, así que el pronóstico de hoy ya tiene margen', async () => {
    const p = await e.ok<Api.Pronostico>('GET', `/sistemas/${sitio('santiago')}/pronostico`, { token: admin })
    expect(p.base.diasDeError).toBeGreaterThanOrEqual(7)
    expect(p.margen.valor).toBeGreaterThan(0.02)
    expect(p.margen.valor).toBeLessThan(0.4)
    expect(p.dias[1]!.bajo).toBeLessThan(p.dias[1]!.alto!)
  })

  it('sembrar otra vez no duplica ni borra lo cargado a mano', async () => {
    const contar = async () => [(await e.ctx.bd.select().from(t.sistemas)).length, (await e.ctx.bd.select().from(t.equipos)).length, (await e.ctx.bd.select().from(t.visitas)).length]
    const [cli] = await e.ctx.bd.insert(t.clientes).values({ nombre: 'A mano', correo: null, telefono: null }).returning()
    await e.ctx.bd.insert(t.sistemas).values({ clienteId: cli!.id, nombre: 'Cargado a mano', tipo: 'hibrido', escena: 'casa', sector: 'X', latitud: 18.5, longitud: -69.9 })
    const antes = await contar()
    await sembrar(e.ctx, { claveDemo: CLAVE, dias: 2, flota: { detalle: 1, historia: 45 } })
    expect(await contar()).toEqual(antes)
    // Las sesiones se rehacen con las cuentas: se vuelve a entrar.
    admin = await e.entrar('administrador')
    rafael = await e.entrar('tecnico')
    daniela = await acceder('tecnico2@demo.electsun.test')
    cliente = await e.entrar('cliente')
  }, 120_000)

  it('mantiene al día las lecturas de la flota, menos la del que está sin conexión', async () => {
    e.reloj.t += 20 * 60_000
    await alimentarFlota(e.ctx)
    const f = await flota(admin)
    const de = (clave: string) => f.sistemas.find((s) => s.id === sitio(clave))!
    expect(de('santiago').ultimaLectura).toBe(new Date(e.reloj.t).toISOString())
    expect(de('santiago').estado).toBe('bien')
    expect(de('bavaro').estado).toBe('sin_conexion')
    expect(de('bavaro').produccionW).toEqual({ valor: null, motivo: expect.any(String) })
    expect(de('haina').estado).toBe('falla')
  })
})

describe('la flota', () => {
  it('cuenta cada sistema una vez y suma solo lo que tiene datos', async () => {
    const f = await flota(admin)
    expect(Object.values(f.estados).reduce((a, b) => a + b, 0)).toBe(f.sistemas.length)
    expect(f.resumen.sistemas).toBe(f.sistemas.length)
    const conDatos = f.sistemas.filter((s) => s.produccionW.valor !== null)
    expect(f.resumen.conDatos).toBe(conDatos.length)
    expect(f.resumen.produccionW.valor).toBeCloseTo(conDatos.reduce((a, s) => a + s.produccionW.valor!, 0), -1)
    expect(f.provincias.reduce((a, p) => a + p.sistemas, 0)).toBe(f.sistemas.length)
    expect(f.tecnicos!.filter((x) => x.sistemas > 0)).toHaveLength(2)
  })

  it('dice de cada uno lo mismo que su ficha', async () => {
    const f = await flota(admin)
    for (const s of f.sistemas) {
      const uno = await e.ok<Api.Sistema>('GET', `/sistemas/${s.id}`, { token: admin })
      expect([s.nombre, s.situacion.frase, s.situacion.tono, s.alertas, s.provincia], s.nombre)
        .toEqual([uno.nombre, uno.situacion.frase, uno.situacion.tono, uno.alertasActivas, uno.provincia])
    }
  })

  it('cada técnico ve solo lo que atiende, en todas sus listas', async () => {
    for (const [token, numero] of [[rafael, 1], [daniela, 2]] as const) {
      const f = await flota(token)
      const suyos = new Set([...SITIOS.filter((s) => s.tecnico === numero).map(idSitio), ...(numero === 1 ? ['casa-hibrida', 'casa-inyeccion', 'casa-deye'].map(idDemo) : [])])
      expect(new Set(f.sistemas.map((s) => s.id))).toEqual(suyos)
      const mencionados = [
        ...f.alertas, ...f.solicitudes, ...f.actividad, ...f.vencimientos.garantias, ...f.vencimientos.contratos, ...f.vencimientos.mantenimientos,
      ].map((x) => x.sistemaId).concat(f.agenda.map((v) => v.sistemaId))
      expect(mencionados.filter((id) => !suyos.has(id))).toEqual([])
      // De las cotizaciones, las de sus sistemas y sin importes; las facturas son cosa de la oficina.
      expect(f.cotizaciones!.filter((c) => !suyos.has(c.sistemaId) || c.total !== null || c.moneda !== null)).toEqual([])
      expect(f.facturas).toBeNull()
      expect(f.tecnicos).toBeNull()
      const texto = JSON.stringify(f)
      for (const ajeno of SITIOS.filter((s) => s.tecnico !== numero)) expect(texto).not.toContain(ajeno.cliente)
    }
    const vacia = await flota(sinNada)
    expect([vacia.sistemas, vacia.alertas, vacia.agenda, vacia.actividad, vacia.solicitudes, vacia.cotizaciones]).toEqual([[], [], [], [], [], []])
    expect(vacia.resumen.produccionW).toEqual({ valor: null, motivo: expect.any(String) })
  })

  it('el cliente no la tiene', async () => {
    expect((await e.pedir('GET', '/flota', { token: cliente })).estado).toBe(403)
  })
})

describe('las rutas de cada sistema no cruzan clientes ni técnicos', () => {
  const RUTAS = ['clima', 'pronostico', 'rendimiento', 'ahorro', 'bateria', 'calle', 'calor', 'series']
  it('un cliente o un técnico ajeno reciben 404', async () => {
    const ajeno = sitio('lavega')
    const [equipo] = await e.ctx.bd.select({ id: t.equipos.id }).from(t.equipos).where(eq(t.equipos.sistemaId, ajeno))
    for (const token of [cliente, rafael, sinNada]) {
      for (const r of RUTAS) expect((await e.pedir('GET', `/sistemas/${ajeno}/${r}`, { token })).estado, r).toBe(404)
      expect((await e.pedir('GET', `/equipos/${equipo!.id}`, { token })).estado).toBe(404)
    }
    // Y quien lo atiende sí las tiene.
    for (const r of RUTAS) expect((await e.pedir('GET', `/sistemas/${ajeno}/${r}`, { token: daniela })).estado, r).toBe(200)
    expect((await e.pedir('GET', `/equipos/${equipo!.id}`, { token: daniela })).estado).toBe(200)
  })
})
