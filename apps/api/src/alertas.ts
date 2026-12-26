/** Alertas: eventos del Link y reglas propias. Una abierta por código, con inicio y fin. */
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Api, MsgEvento } from '@electsun/contratos'
import { alertas, equipos, sistemas, ultimos } from './bd/esquema.ts'
import { porRehacer, type Ctx } from './contexto.ts'
import { calleSegun, textoAlerta } from './dominio/situacion.ts'
import { diaLocal } from './dominio/tiempo.ts'
import { momentoDe } from './consultas/situacion.ts'

export type Alerta = typeof alertas.$inferSelect
type Nueva = Pick<Alerta, 'codigo' | 'clase' | 'gravedad' | 'asunto' | 'tecnico'> & Partial<Pick<Alerta, 'titulo' | 'detalle' | 'accion'>>

/** El instante desde el que se cuenta una alerta: las abiertas hablan de lo que pasa ahora. */
export interface Momento { s: Api.Situacion; zona: string; momento: Date; escena: Api.Escena }

/** Lo que ve cada rol: el cliente nunca recibe el texto del fabricante. */
export function alertaApi(a: Alerta, rol: Api.Rol, ahora: Momento): Api.Alerta {
  // Se escribe al leerla, también la pasada: el edificio se puede cambiar después.
  const t = textoAlerta(a, ahora.escena, a.hasta ? undefined : ahora, rol !== 'cliente') ?? a
  const hoy = diaLocal(a.desde, ahora.zona) === diaLocal(ahora.momento, ahora.zona)
  const veces = a.veces > 1 ? ` ${a.veces} veces${hoy ? ' hoy' : ''}` : ''
  return {
    id: a.id, codigo: a.codigo, asunto: a.asunto, gravedad: a.gravedad, titulo: t.titulo + veces, detalle: t.detalle, accion: t.accion,
    tecnico: rol === 'cliente' ? null : a.tecnico,
    desde: a.desde.toISOString(), hasta: a.hasta?.toISOString() ?? null,
  }
}

export const alertasActivas = (ctx: Ctx, sistemaId: string) =>
  ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta))).orderBy(desc(alertas.desde))

async function emitir(ctx: Ctx, a: Alerta) {
  porRehacer(ctx).add(a.sistemaId)
  if (ctx.vivo.escuchado(a.sistemaId)) ctx.vivo.emitir(a.sistemaId, { event: 'alerta', data: alertaApi(a, 'tecnico', await momentoDe(ctx, a.sistemaId)) })
}

/** `fuente` distingue quién sostiene una alerta que puede venir por varios caminos. */
export async function abrirAlerta(ctx: Ctx, sistemaId: string, nueva: Nueva, desde: Date, fuente?: string): Promise<void> {
  const [ultima] = await ctx.bd.select().from(alertas)
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, nueva.codigo))).orderBy(desc(alertas.desde)).limit(1)
  const fuentes = fuente ? [fuente] : []
  if (ultima && !ultima.hasta) {
    if (fuente && !ultima.fuentes.includes(fuente)) await ctx.bd.update(alertas).set({ fuentes: [...ultima.fuentes, fuente] }).where(eq(alertas.id, ultima.id))
    return
  }
  // Los cortes de la red que se repiten en el día se agrupan en una sola alerta.
  if (ultima && nueva.clase === 'red') {
    const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
    if (diaLocal(ultima.desde, s!.zona) === diaLocal(desde, s!.zona)) {
      // Un evento reenviado que ya se contó no suma.
      if (desde <= ultima.hasta!) return
      const [a] = await ctx.bd.update(alertas).set({ hasta: null, veces: ultima.veces + 1, fuentes }).where(eq(alertas.id, ultima.id)).returning()
      return emitir(ctx, a!)
    }
  }
  const texto = textoAlerta({ ...nueva, asunto: nueva.asunto }) ?? { titulo: nueva.titulo!, detalle: nueva.detalle!, accion: nueva.accion ?? 'contactar' as const }
  const [a] = await ctx.bd.insert(alertas).values({ ...nueva, ...texto, sistemaId, desde, fuentes }).onConflictDoNothing().returning()
  if (a) await emitir(ctx, a)
}

/** Con `fuente`, solo se cierra cuando ya no la sostiene nadie más. */
export async function cerrarAlerta(ctx: Ctx, sistemaId: string, codigo: string, hasta: Date, fuente?: string): Promise<void> {
  const abierta = and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, codigo), isNull(alertas.hasta))
  if (fuente) {
    const [a] = await ctx.bd.select().from(alertas).where(abierta)
    if (!a) return
    const fuentes = a.fuentes.filter((f) => f !== fuente)
    if (fuentes.length) return void (await ctx.bd.update(alertas).set({ fuentes }).where(eq(alertas.id, a.id)))
  }
  for (const a of await ctx.bd.update(alertas).set({ hasta }).where(abierta).returning()) await emitir(ctx, a)
}

/** El inversor contestó, o se sabe que duerme: lo de la comunicación ya pasó. */
export async function cerrarComunicacion(ctx: Ctx, sistemaId: string, hasta: Date): Promise<void> {
  const abiertas = await ctx.bd.update(alertas).set({ hasta })
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.clase, 'comunicacion'), isNull(alertas.hasta))).returning()
  for (const a of abiertas) await emitir(ctx, a)
}

function asuntoDe(e: MsgEvento): Api.Asunto {
  if (e.asunto === 'apagon' || e.asunto === 'voltaje_calle' || e.asunto === 'bateria_sin_lectura') return e.asunto
  if (e.tipo === 'red' || e.clase === 'red') return e.codigo === 'sin_red' ? 'apagon' : 'voltaje_calle'
  if (e.tipo === 'comunicacion' || e.clase === 'comunicacion') return 'sin_conexion'
  return e.gravedad === 'critica' ? 'falla_equipo' : 'aviso_equipo'
}

/** ¿Las medidas de ese momento decían que sí había luz de la calle? */
async function habiaCalle(ctx: Ctx, sistemaId: string, ts: Date): Promise<boolean> {
  const [u] = await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const cerca = Object.entries(u?.v ?? {}).filter(([, [, t]]) => Math.abs(t - ts.getTime()) < 60_000)
  return calleSegun(Object.fromEntries(cerca.map(([k, [v]]) => [k, v]))) === true
}

export async function deEvento(ctx: Ctx, sistemaId: string, e: MsgEvento): Promise<void> {
  const origen = `${e.tipo}.${e.codigo}`
  const ts = new Date(e.ts)
  const asunto = asuntoDe(e)
  const tecnico = `${e.codigo}: ${e.texto}`
  // El inversor, el Link y la lectura cuentan lo mismo de la calle: una sola alerta.
  if (asunto === 'apagon' || asunto === 'voltaje_calle') {
    const codigo = asunto === 'apagon' ? 'red.apagon' : 'red.voltaje'
    if (!e.activo) return cerrarAlerta(ctx, sistemaId, codigo, ts, origen)
    if (asunto === 'apagon' && (await habiaCalle(ctx, sistemaId, ts))) return
    return abrirAlerta(ctx, sistemaId, { codigo, clase: 'red', gravedad: 'info', asunto, tecnico }, ts, origen)
  }
  if (!e.activo) return cerrarAlerta(ctx, sistemaId, origen, ts)
  const clase = asunto === 'sin_conexion' ? 'comunicacion' : e.clase === 'bateria' || asunto === 'bateria_sin_lectura' ? 'bateria' : 'equipo'
  await abrirAlerta(ctx, sistemaId, { codigo: origen, clase, gravedad: asunto === 'sin_conexion' ? 'aviso' : e.gravedad, asunto, tecnico }, ts)
}

/** Las temperaturas, con histéresis: se abren en un umbral y se cierran en otro. */
export const REGLAS = [
  { clave: 'bateria.temperatura', abre: 45, cierra: 40, codigo: 'bateria_caliente', clase: 'bateria' },
  { clave: 'inversor.temperatura', abre: 75, cierra: 68, codigo: 'inversor_caliente', clase: 'equipo' },
] as const

/** Lo que dicen las medidas, sin esperar a que el Link lo cuente. `yaFaltaba`: la lectura anterior tampoco tenía calle. */
export async function evaluarReglas(
  ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date, yaFaltaba = false,
): Promise<void> {
  const [s] = await ctx.bd.select({ tipo: sistemas.tipo }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const aislado = s!.tipo === 'aislado'
  const calle = calleSegun(valores)
  const conCalle = !aislado && calle === true
  const sinCalle = aislado || calle === false

  if (conCalle) await cerrarAlerta(ctx, sistemaId, 'red.apagon', ts)
  // Dos lecturas seguidas: una sola en cero puede ser ruido.
  else if (!aislado && calle === false && yaFaltaba) {
    await abrirAlerta(ctx, sistemaId, { codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', tecnico: `red.tension = ${valores['red.tension']}` }, ts, 'lectura')
    await cerrarAlerta(ctx, sistemaId, 'red.voltaje', ts)
  }

  // Con la calle puesta, una batería baja no le quita nada a la casa.
  const soc = valores['bateria.soc']
  if (typeof soc === 'number') {
    const { socBajo } = ctx.config
    if (conCalle || soc >= socBajo + 10) await cerrarAlerta(ctx, sistemaId, 'bateria_baja', ts)
    else if (sinCalle && soc <= socBajo) {
      const [hay] = await ctx.bd.select({ id: equipos.id }).from(equipos).where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'bateria'), isNull(equipos.retirado))).limit(1)
      if (hay) await abrirAlerta(ctx, sistemaId, { codigo: 'bateria_baja', clase: 'bateria', gravedad: 'aviso', asunto: 'bateria_baja', tecnico: `bateria.soc = ${soc} (umbral ${socBajo})` }, ts)
    }
  }

  for (const r of REGLAS) {
    const v = valores[r.clave]
    if (typeof v !== 'number') continue
    if (v >= r.abre) await abrirAlerta(ctx, sistemaId, { codigo: r.codigo, clase: r.clase, gravedad: 'aviso', asunto: r.codigo, tecnico: `${r.clave} = ${v} (umbral ${r.abre})` }, ts)
    else if (v <= r.cierra) await cerrarAlerta(ctx, sistemaId, r.codigo, ts)
  }
}

export const SIN_COMUNICACION = 'sin_comunicacion'
export const MINUTOS_SIN_COMUNICACION = 10

export const abrirSinComunicacion = (ctx: Ctx, sistemaId: string, desde: Date) =>
  abrirAlerta(ctx, sistemaId, {
    codigo: SIN_COMUNICACION, clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', tecnico: `Sin telemetría desde ${desde.toISOString()}`,
  }, desde)
