/** Un servidor completo por archivo de pruebas, con su base y su carpeta temporales. */
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import mqtt, { type MqttClient } from 'mqtt'
import pg from 'pg'
import { tema, type Api } from '@electsun/contratos'
import { eq } from 'drizzle-orm'
import * as t from '../src/bd/esquema.ts'
import type { Mensajero } from '../src/avisos/mensajero.ts'
import { leerConfig } from '../src/config.ts'
import type { OpcionesFlota } from '../src/datos/flota-demo.ts'
import { sembrar } from '../src/datos/sembrar.ts'
import { crearServidor } from '../src/servidor.ts'

export const CLAVE = 'clave-de-prueba-123'
export const ALTA = 'alta-de-prueba'

/** Con `PRUEBAS_PG` se crea una base por archivo en ese servidor; sin ella, PGlite en memoria. */
export async function baseTemporal() {
  const admin = process.env.PRUEBAS_PG
  if (!admin) return { url: undefined, borrar: async () => {} }
  const nombre = `prueba_${randomBytes(6).toString('hex')}`
  const ejecutar = async (sql: string) => {
    const c = new pg.Client({ connectionString: admin })
    await c.connect()
    await c.query(sql).finally(() => c.end())
  }
  await ejecutar(`create database ${nombre}`)
  const url = new URL(admin)
  url.pathname = `/${nombre}`
  return { url: url.href, borrar: () => ejecutar(`drop database ${nombre} with (force)`) }
}

export async function crearEntorno(o: { sembrar?: boolean; env?: Record<string, string>; ahora?: string; flota?: boolean | OpcionesFlota; mensajero?: Mensajero } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), 'electsun-'))
  const base = await baseTemporal()
  const config = {
    // Sin emulador: una demostración que esté en marcha en la máquina no se mezcla con las pruebas.
    ...leerConfig({ FUNCIONES: 'todas', DATOS_DIR: carpeta, MQTT_PUERTO: '0', MODO_DEMO: '1', CLAVE_ALTA: ALTA, WHATSAPP_SOPORTE: '1 (809) 000-0000', ESPERA_ESCANEO_MS: '3000', EMULADOR_URL: 'http://127.0.0.1:9', SOL_REAL: '0', ...o.env }),
    databaseUrl: base.url,
  }
  // El reloj arranca donde se diga y avanza solo si la prueba lo pide.
  const reloj = { t: Date.parse(o.ahora ?? '2026-12-26T16:00:00Z') }
  const s = await crearServidor(config, { ahora: () => new Date(reloj.t), bdEnMemoria: true, tareas: false, mensajero: o.mensajero })
  if (o.sembrar ?? true) await sembrar(s.ctx, { claveDemo: CLAVE, dias: 26, flota: o.flota })

  async function pedir<T = any>(metodo: 'GET' | 'POST' | 'PUT' | 'DELETE', ruta: string, x: { token?: string; cuerpo?: unknown; cabeceras?: Record<string, string> } = {}) {
    const esFormulario = x.cuerpo instanceof FormData
    const formulario = esFormulario ? new Request('http://x', { method: 'POST', body: x.cuerpo as FormData }) : null
    const r = await s.app.inject({
      method: metodo, url: `/api${ruta}`,
      headers: {
        ...(x.token ? { authorization: `Bearer ${x.token}` } : {}),
        ...(formulario ? { 'content-type': formulario.headers.get('content-type')! } : x.cuerpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...x.cabeceras,
      },
      payload: formulario ? Buffer.from(await formulario.arrayBuffer()) : x.cuerpo === undefined ? undefined : JSON.stringify(x.cuerpo),
    })
    const json = String(r.headers['content-type']).includes('json')
    return { estado: r.statusCode, cuerpo: (json ? r.json() : null) as T, respuesta: r }
  }
  /** Como `pedir`, pero falla si la respuesta no es un 200. */
  async function ok<T = any>(...a: Parameters<typeof pedir>): Promise<T> {
    const r = await pedir<T>(...a)
    if (r.estado !== 200) throw new Error(`${a[0]} ${a[1]} → ${r.estado} ${JSON.stringify(r.cuerpo)}`)
    return r.cuerpo
  }
  const entrar = async (rol: Api.Rol) => (await ok<Api.Sesion>('POST', '/sesion/demo', { cuerpo: { rol } })).token

  return {
    ...s, config, carpeta, reloj, pedir, ok, entrar,
    async cerrar() {
      await s.cerrar()
      await base.borrar()
      await rm(carpeta, { recursive: true, force: true })
    },
  }
}
export type Entorno = Awaited<ReturnType<typeof crearEntorno>>

/** Hora local de Santo Domingo (UTC-4, sin cambio de horario). */
export const local = (dia: string, hora: string) => new Date(`${dia}T${hora.length === 5 ? `${hora}:00` : hora}-04:00`)

/** Deja un sistema sin historia ni avisos, para contar desde cero. */
export async function vaciar(e: Entorno, sistema: string) {
  for (const x of [t.diarios, t.cubos, t.crudo, t.ultimos, t.alertas, t.saludes]) await e.ctx.bd.delete(x).where(eq(x.sistemaId, sistema))
}

/** Cuántas consultas hace algo. En PostgreSQL cuentan también las de abrir y cerrar cada transacción; en PGlite, no. */
export async function consultas(e: Entorno, hacer: () => Promise<unknown>): Promise<number> {
  const espia = vi.spyOn(Object.getPrototypeOf(e.ctx.bd.select().from(t.clientes).prepare('')) as { execute: () => unknown }, 'execute')
  try {
    await hacer()
    return espia.mock.calls.length
  } finally { espia.mockRestore() }
}

/** Un Electsun Link de prueba contra el broker real: se da de alta, se conecta y publica. */
export async function linkDePrueba(e: Entorno, linkId: string, o: { codigo?: string; clave?: string; clientId?: string } = {}) {
  const clave = o.clave ?? `clave-${linkId}`, codigo = o.codigo ?? '123456'
  const alta = await e.pedir('POST', '/links/alta', { cuerpo: { linkId, clave, codigo }, cabeceras: { 'x-clave-alta': ALTA } })
  if (alta.estado !== 200) throw new Error(`alta ${alta.estado} ${JSON.stringify(alta.cuerpo)}`)
  const conectar = () => mqtt.connectAsync(`mqtt://127.0.0.1:${e.broker.puerto}`, { username: linkId, password: clave, clientId: o.clientId ?? linkId, reconnectPeriod: 0 })
  let c: MqttClient = await conectar()
  let seq = 0
  const enVuelo: Promise<void>[] = []
  const enviar = async (canal: Parameters<typeof tema>[1], cuerpo: object) => {
    await c.publishAsync(tema(linkId, canal), JSON.stringify({ v: 1, ts: new Date(e.reloj.t).toISOString(), ...cuerpo }), { qos: 1 })
    await e.broker.vaciar()
  }
  const publicar = (canal: Parameters<typeof tema>[1], cuerpo: object) => {
    const p = enviar(canal, cuerpo)
    enVuelo.push(p)
    return p
  }
  return {
    linkId, codigo,
    get cliente() { return c },
    publicar,
    telemetria: (valores: Record<string, number | string>, fallidas: string[] = []) => publicar('telemetria', { seq: seq++, origen: 'emulado', valores, fallidas }),
    evento: (x: { tipo: string; codigo: string; activo: boolean; gravedad?: string; texto?: string; clase?: string; asunto?: string }) =>
      publicar('evento', { gravedad: 'aviso', texto: x.codigo, ...x }),
    vincular: async (sistema: string) => e.ok('POST', `/sistemas/${sistema}/vinculo`, { token: await e.entrar('administrador'), cuerpo: { linkId, codigo, metodo: 'manual' } }),
    async reconectar() { c.end(true); c = await conectar() },
    /** Espera el acuse de lo que se contestó sin esperar: cerrar antes lo rechaza. */
    async cerrar() { await Promise.allSettled(enVuelo); await c.endAsync(true) },
  }
}
