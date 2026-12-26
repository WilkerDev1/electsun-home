/**
 * Lo que dice el emulador (/detalle) contra lo que devuelve la API, pasando por el Link: sus puertos serie, su lectura
 * Modbus, sus avisos y el broker. El reloj de la planta manda en todo, así que un día entero cabe en unos segundos.
 * Este es el banco que comparten emulador-dia, emulador-noche y emulador-totales: archivos aparte para que corran a la vez.
 */
import { mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect } from 'vitest'
import type { Api } from '@electsun/contratos'
import { cargarPerfiles } from '@electsun/perfiles'
import { cargarPlantas } from '../../emulador/src/config.ts'
import type { Detalle } from '../../emulador/src/detalle.ts'
import { arrancar, type Emulador } from '../../emulador/src/emulador.ts'
import { Alarmas, Inversor, VigiaRed } from '../../link/src/inversor.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { diaLocal, sumarDias } from '../src/dominio/tiempo.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

export const hay = spawnSync('socat', ['-V'], { stdio: 'ignore' }).status === 0
const ZONA = 'America/Santo_Domingo'
export const CASAS = ['casa-hibrida', 'casa-inyeccion', 'casa-deye'] as const
export type Casa = (typeof CASAS)[number]
/** Mañana, para que los contadores de la planta solo puedan subir. */
export const MANANA = sumarDias(diaLocal(new Date(), ZONA), 1)
export const PASADO = sumarDias(MANANA, 1)
/** El día que se cuenta entero; su víspera es `PASADO`. */
export const DIA = sumarDias(PASADO, 1)

/** Sin las pausas entre consultas de cada equipo: aquí no hay bus que respetar. Las del emulador, las mismas. */
const PERFILES = cargarPerfiles().map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2 } }))
export let e: Entorno
let emulador: Emulador, datos: string
export let token: string
export const puestas = new Map<Casa, Awaited<ReturnType<typeof poner>>>()

/** Un Electsun Link mínimo: lee como él y avisa con sus mismas reglas. */
async function poner(casa: Casa, n: number) {
  // Solo su perfil: la identificación ya la prueban packages/modbus y apps/link.
  const puesto = emulador.puestos.get(casa)!
  const perfiles = PERFILES.filter((p) => p.id === puesto.perfil.id)
  const inversor = await Inversor.conectar(puesto.puerto!.opciones.ruta, perfiles, null, AbortSignal.timeout(60_000), {})
  if (!inversor) throw new Error(`${casa}: el inversor no contesta`)
  const link = await linkDePrueba(e, `EL-EMUL-000${n}`)
  await link.vincular(idDemo(casa))
  await link.publicar('estado', { enLinea: true })
  const alarmas = new Alarmas(), red = new VigiaRed()
  return {
    inversor, link,
    /** Lee una vez y lo cuenta. Falso si el inversor no contesta. */
    async leer(): Promise<boolean> {
      const v = await inversor.leer('rapida', 'lenta')
      if (!v.huboRespuesta) return false
      await link.telemetria(v.valores, v.fallidas)
      for (const a of [...alarmas.revisar(v, inversor.perfil!), red.revisar(v.valores['red.tension'])]) if (a) await link.evento(a)
      return true
    },
  }
}

/** Deja las tres plantas quietas en ese momento. */
export async function momento(t: Date, ajustes: { redPresente?: boolean; nubes?: number } = {}) {
  for (const casa of CASAS) emulador.puestos.get(casa)!.operacion.ajustar({ pausado: true, velocidad: 10, hora: t.getTime() / 1000, ...ajustes })
  e.reloj.t = t.getTime()
  token = await e.entrar('administrador')
}
export const detalle = async (casa: Casa) => (await (await fetch(`http://127.0.0.1:${emulador.puerto}/plantas/${casa}/detalle`)).json()) as Detalle
const ahora = async (casa: Casa) => (await e.ok<Api.Lectura>('GET', `/sistemas/${idDemo(casa)}/ahora`, { token }))
export const resumen = async (casa: Casa) => (await e.ok<Api.Sistema>('GET', `/sistemas/${idDemo(casa)}`, { token }))
export const avisos = async (casa: Casa) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${idDemo(casa)}/alertas?activas=true`, { token })).filter((a) => !['garantia', 'contrato'].includes(a.asunto))

/** Dos lecturas seguidas, como las que hace falta para dar por ido o vuelto el apagón. */
export async function leerDos(casa: Casa) {
  const p = puestas.get(casa)!
  const contesta = await p.leer()
  e.reloj.t += 5000
  return contesta && (await p.leer())
}

function cerca(valor: unknown, esperado: number, que: string) {
  expect(typeof valor, que).toBe('number')
  expect(Math.abs((valor as number) - esperado), `${que}: ${valor} ≠ ${esperado}`).toBeLessThanOrEqual(Math.max(20, Math.abs(esperado) * 0.02))
}

export async function comparar(casa: Casa) {
  const d = await detalle(casa), v = (await ahora(casa)).valores
  cerca(v['pv.potencia'], d.strings.reduce((s, x) => s + x.potencia, 0), `${casa} pv`)
  // Sin luz, algún medidor deja de contestar: entonces el dato falta, no vale cero.
  if (d.red.presente || v['red.potencia'] !== undefined) cerca(v['red.potencia'], d.red.potencia, `${casa} red`)
  if (d.red.presente || v['carga.potencia'] !== undefined) cerca(v['carga.potencia'], d.casa.recibe, `${casa} carga`)
  else expect(d.casa.recibe, `${casa} sin dato de consumo`).toBe(0)
  if (d.bateria) {
    cerca(v['bateria.potencia'], d.bateria.potencia, `${casa} batería`)
    expect(Math.abs((v['bateria.soc'] as number) - d.bateria.soc), `${casa} soc`).toBeLessThanOrEqual(1)
  }
  return d
}

/** Las tres plantas encendidas mañana a las 11, cada una con su Link vinculado. */
export function banco() {
  beforeAll(async () => {
    datos = mkdtempSync(join(tmpdir(), 'electsun-emu-'))
    // Instaladas hace poco: así no hay que simular meses para arrancar.
    const instalada = sumarDias(diaLocal(new Date(), ZONA), -3)
    emulador = await arrancar({ plantas: cargarPlantas().map((p) => ({ ...p, instalada, apagonesPorDia: 0 })), datos, puerto: 0, perfiles: PERFILES })
    e = await crearEntorno({ ahora: new Date().toISOString() })
    for (const casa of CASAS) await vaciar(e, idDemo(casa))
    // De día: de noche el de inyección no contestaría.
    await momento(local(MANANA, '11:00'))
    for (const [i, casa] of CASAS.entries()) puestas.set(casa, await poner(casa, i + 1))
  }, 120_000)
  afterAll(async () => {
    for (const p of puestas.values()) { await p.link.cerrar(); await p.inversor.cerrar() }
    await e?.cerrar()
    await emulador?.parar()
    await rm(datos, { recursive: true, force: true })
  })
}
