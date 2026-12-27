/** La instalación de un sistema: verla, cambiarla, dónde va cada pieza, sus fotos y lo que marca el medidor. */
import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, count, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { Api } from '@electsun/contratos'
import { revisar, type Cable, type Pieza } from '@electsun/instalacion'
import { cambiosInstalacion, dibujos, fotos, lecturasMedidor, sistemas } from '../bd/esquema.ts'
import { revisarGrupos } from '../alertas.ts'
import { ErrorHttp, noExiste, type Ctx } from '../contexto.ts'
import { revisarPlanta } from '../consultas/planta.ts'
import { fijarInversorDelLink, revisarVencimientos } from '../consultas/equipos.ts'
import { apuntar, cuandoPuede, dibujoDe, fotoPiezaApi, instalacionDe, leerInstalacion, medidorDe, tomarSistema, versionDe } from '../consultas/instalacion.ts'
import { revisarEquipoDetectado } from '../consultas/inversor.ts'
import { calcularSalud } from '../consultas/salud.ts'
import type { Quien, Sistema } from '../consultas/sistemas.ts'
import { emitirSituacion } from '../consultas/situacion.ts'
import { diferencia } from '../dominio/instalacion.ts'
import { guardarFoto, leerSubida } from '../fotos.ts'
import type { Manejadores } from './tipos.ts'

/** La hora que dice el aparato. Si va adelantado, ahora. */
const horaDe = (ctx: Ctx, dicha: string | undefined) => new Date(Math.min(ctx.ahora().getTime(), Date.parse(dicha ?? '') || Infinity))
const NO_FUISTE = () => new ErrorHttp(403, 'no_es_tu_visita', 'Ya no atiendes esta casa, y eso no es del día en que estuviste.')
const sistemaDe = async (ctx: Ctx, id: string): Promise<Sistema> => (await ctx.bd.select().from(sistemas).where(eq(sistemas.id, id)))[0]!

/** Cambió un equipo, un string, el tipo o la red: lo que se deduce de la ficha se vuelve a mirar. */
export async function trasCambiarLaFicha(ctx: Ctx, sistemaId: string): Promise<void> {
  await fijarInversorDelLink(ctx, sistemaId)
  await revisarPlanta(ctx, sistemaId)
  await revisarVencimientos(ctx, sistemaId)
  await revisarEquipoDetectado(ctx, sistemaId)
  await revisarGrupos(ctx, sistemaId)
  await calcularSalud(ctx, await sistemaDe(ctx, sistemaId))
  await emitirSituacion(ctx, sistemaId)
}

const TOPE_FOTOS = 300
const DatosFoto = z.object({
  pieza: z.string().trim().min(1).max(200), que: Api.QueFoto, rotulo: z.string().trim().max(120).default(''),
  tomada: z.string().optional(), lecturaId: z.uuid().optional(), clienteId: z.uuid().optional(),
})

/** Quitar la foto de una pieza. Falso: no es de ninguna. Queda apuntado, para que repetirlo no sea un error ni la devuelva un reintento. */
export async function quitarFotoPieza(ctx: Ctx, u: Quien, id: string): Promise<boolean> {
  const [f] = await ctx.bd.select().from(fotos).where(and(eq(fotos.id, id), isNull(fotos.visitaId)))
  if (!f) return (await ctx.bd.select({ id: cambiosInstalacion.id }).from(cambiosInstalacion).where(eq(cambiosInstalacion.id, id))).length > 0
  const ahora = ctx.ahora()
  await ctx.bd.transaction(async (tx) => {
    await tx.insert(cambiosInstalacion).values({ id, sistemaId: f.sistemaId!, cambio: { que: 'foto_quitada', foto: fotoPiezaApi(f), clienteId: f.clienteId }, cuando: ahora, recibido: ahora, usuarioId: u.id, quien: u.nombre }).onConflictDoNothing()
    await tx.delete(fotos).where(eq(fotos.id, id))
  })
  await rm(join(ctx.config.datos, 'fotos', f.archivo), { force: true })
  return true
}

export const instalacionRutas: Manejadores<'instalacion' | 'guardarInstalacion' | 'cambiarInstalacion' | 'cambiosInstalacion' | 'guardarDibujo' | 'subirFotoPieza' | 'anotarLectura'> = {
  async instalacion({ ctx, u, s }) {
    return instalacionDe(ctx, u, s)
  },
  async cambiarInstalacion({ ctx, u, s, entrada }) {
    const { suyo, vale } = await cuandoPuede(ctx, u, s.id), entran = entrada.cambios.filter((c) => vale(horaDe(ctx, c.cuando)))
    const r = await ctx.bd.transaction(async (bd) => { const tx = { ...ctx, bd }; return entran.length ? apuntar(tx, await tomarSistema(tx, s.id), u, entran) : { rechazados: [], ficha: false } })
    if (r.ficha) await trasCambiarLaFicha(ctx, s.id)
    const fuera = entrada.cambios.filter((c) => !entran.includes(c)).map((c) => ({ id: c.id, codigo: NO_FUISTE().codigo, mensaje: NO_FUISTE().message }))
    return { instalacion: suyo ? await instalacionDe(ctx, u, await sistemaDe(ctx, s.id)) : null, rechazados: [...r.rechazados, ...fuera] }
  },
  async guardarInstalacion({ ctx, u, s, entrada }) {
    const ficha = await ctx.bd.transaction(async (bd) => {
      const tx = { ...ctx, bd }, como = await tomarSistema(tx, s.id), ahora = ctx.ahora()
      const [ya] = await bd.select().from(cambiosInstalacion).where(eq(cambiosInstalacion.id, entrada.id))
      if (ya) { if (ya.sistemaId !== s.id) throw new ErrorHttp(409, 'ya_existe', 'Ese identificador ya es de otro cambio.'); return false }
      const r = await leerInstalacion(tx, como)
      if (versionDe(r) !== entrada.version) throw new ErrorHttp(409, 'cambio', 'Alguien la cambió mientras tanto. Mira cómo quedó.')
      const piezas = entrada.piezas as Pieza[], cables = entrada.cables as Cable[], P = new Map(r.inst.piezas.map((p) => [p.id, p])), quedan = new Set(piezas.map((p) => p.id))
      const mal = (texto: string) => new ErrorHttp(400, 'instalacion_mal', texto)
      if (piezas.some((p) => { const y = P.get(p.id); return y ? y.clase !== p.clase || y.equipo !== p.equipo || y.string !== p.string : p.equipo || p.string })) throw mal('Qué equipo o string es cada pieza lo dice la ficha.')
      if (r.inst.piezas.some((p) => (p.equipo || p.string || p.clase === 'monitoreo') && !quedan.has(p.id))) throw mal('Lo de la ficha se quita en la ficha.')
      const [error] = revisar({ ...r.inst, piezas, cables })
      if (error) throw mal(`${error.donde}: ${error.que}`)
      const lista = diferencia(r.inst, { piezas, cables, servicio: entrada.servicio }).map((c) => ({ ...c, id: randomUUID(), cuando: ahora.toISOString() }) as Api.CambioInstalacion)
      await bd.insert(cambiosInstalacion).values({ id: entrada.id, sistemaId: s.id, cambio: { que: 'entera' }, cuando: ahora, recibido: ahora, usuarioId: u.id, quien: u.nombre })
      if (!lista.length) return false
      const { rechazados, ficha } = await apuntar(tx, como, u, lista)
      if (rechazados[0]) throw mal(rechazados[0].mensaje)
      return ficha
    })
    if (ficha) await trasCambiarLaFicha(ctx, s.id)
    return instalacionDe(ctx, u, await sistemaDe(ctx, s.id))
  },
  async cambiosInstalacion({ ctx, s }) {
    const r = await leerInstalacion(ctx, s)
    return r.filas.flatMap((f): Api.CambioAnotado[] => (f.cambio.que === 'foto_quitada' || f.cambio.que === 'entera' ? [] : [{
      cambio: { ...f.cambio, id: f.id, cuando: f.cuando.toISOString() } as Api.CambioInstalacion, quien: f.quien, recibido: f.recibido.toISOString(), deshecho: r.deshechos.has(f.id), antes: r.antes.get(f.id) ?? null,
    }])).reverse().slice(0, 500)
  },
  async guardarDibujo({ ctx, u, s, entrada: { forma, sitios, cuando } }) {
    const suyo = u.rol === 'cliente' ? u.id : null, hora = horaDe(ctx, cuando)
    await ctx.bd.transaction(async (bd) => {
      await tomarSistema({ ...ctx, bd }, s.id)
      const donde = and(eq(dibujos.sistemaId, s.id), suyo ? eq(dibujos.usuarioId, suyo) : isNull(dibujos.usuarioId), eq(dibujos.forma, forma)), [hay] = await bd.select().from(dibujos).where(donde)
      if (!hay) await bd.insert(dibujos).values({ sistemaId: s.id, usuarioId: suyo, forma, sitios, cuando: hora })
      else if (hay.cuando <= hora) await bd.update(dibujos).set({ sitios, cuando: hora }).where(donde)
    })
    return dibujoDe(ctx, u, s.id)
  },
  async subirFotoPieza({ ctx, u, s, req }) {
    const { datos, textos } = await leerSubida(req), leido = DatosFoto.safeParse(Object.fromEntries(Object.entries(textos).filter(([, v]) => v !== '')))
    if (!leido.success) throw new ErrorHttp(400, 'datos_invalidos', leido.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
    const { clienteId = null, lecturaId = null, tomada: dicha, ...x } = leido.data, tomada = horaDe(ctx, dicha)
    if (!(await cuandoPuede(ctx, u, s.id)).vale(tomada)) throw NO_FUISTE()
    const repetida = async (): Promise<Api.FotoPieza | undefined> => {
      if (!clienteId) return undefined
      const [f] = await ctx.bd.select().from(fotos).where(and(eq(fotos.sistemaId, s.id), eq(fotos.clienteId, clienteId)))
      if (f) return fotoPiezaApi(f)
      // Se subió y se quitó: un reintento viejo no la devuelve.
      const quitadas = await ctx.bd.select({ c: cambiosInstalacion.cambio }).from(cambiosInstalacion).where(eq(cambiosInstalacion.sistemaId, s.id))
      return quitadas.flatMap(({ c }) => (c.que === 'foto_quitada' && c.clienteId === clienteId ? [c.foto] : []))[0]
    }
    const previa = await repetida()
    if (previa) return previa
    const [{ n }] = (await ctx.bd.select({ n: count() }).from(fotos).where(eq(fotos.sistemaId, s.id))) as [{ n: number }]
    if (n >= TOPE_FOTOS) throw new ErrorHttp(409, 'demasiados', `Este sistema ya tiene ${TOPE_FOTOS} fotos de sus piezas.`)
    if (lecturaId) {
      const [l] = await ctx.bd.select({ s: lecturasMedidor.sistemaId }).from(lecturasMedidor).where(eq(lecturasMedidor.id, lecturaId))
      if (l?.s !== s.id) throw new ErrorHttp(409, 'falta_lectura', 'Esa lectura no está en este sistema: primero va la lectura y después su foto.')
    }
    const guardada = await guardarFoto(ctx.config.datos, datos)
    const [f] = await ctx.bd.insert(fotos).values({ sistemaId: s.id, ...x, lecturaId, clienteId, tipo: 'otro', tomada, recibida: ctx.ahora(), quien: u.nombre, ...guardada }).onConflictDoNothing().returning()
    if (f) return fotoPiezaApi(f)
    // Dos a la vez: gana la primera y el archivo de sobra se borra.
    await rm(join(ctx.config.datos, 'fotos', guardada.archivo), { force: true })
    return (await repetida())!
  },
  async anotarLectura({ ctx, u, s, entrada: { ts, ...x } }) {
    const cuando = horaDe(ctx, ts), { suyo, vale } = await cuandoPuede(ctx, u, s.id)
    if (!vale(cuando)) throw NO_FUISTE()
    const [hay] = await ctx.bd.insert(lecturasMedidor).values({ ...x, sistemaId: s.id, ts: cuando, recibido: ctx.ahora(), usuarioId: u.id, quien: u.nombre }).onConflictDoNothing().returning()
    if (!hay && !(await ctx.bd.select({ id: lecturasMedidor.id }).from(lecturasMedidor).where(and(eq(lecturasMedidor.id, x.id), eq(lecturasMedidor.sistemaId, s.id)))).length) throw noExiste()
    if (!suyo) return { lecturas: [], marca: null, comparaciones: [] }
    const suyas = await ctx.bd.select({ id: fotos.id, de: fotos.lecturaId }).from(fotos).where(eq(fotos.sistemaId, s.id))
    return medidorDe(ctx, s, (await leerInstalacion(ctx, s)).inst, new Map(suyas.flatMap((f) => (f.de ? [[f.de, `/api/fotos/${f.id}`] as const] : []))))
  },
}
