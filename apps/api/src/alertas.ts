/** Alertas: eventos del Link y reglas propias. Una abierta por código, con inicio y fin. */
import { and, eq, isNull, desc } from 'drizzle-orm'
import type { Api, MsgEvento } from '@electsun/contratos'
import { alertas, equipos, sistemas } from './bd/esquema.ts'
import type { Ctx } from './contexto.ts'
import { diaLocal } from './dominio/tiempo.ts'

export type Alerta = typeof alertas.$inferSelect
type Nueva = Pick<Alerta, 'codigo' | 'clase' | 'gravedad' | 'titulo' | 'detalle' | 'accion' | 'tecnico'>

/** Lo que ve cada rol: el cliente nunca recibe el texto del fabricante. */
export function alertaApi(a: Alerta, rol: Api.Rol): Api.Alerta {
  const veces = a.veces > 1 ? ` ${a.veces} veces hoy` : ''
  return {
    id: a.id, codigo: a.codigo, gravedad: a.gravedad, titulo: a.titulo + veces, detalle: a.detalle, accion: a.accion,
    tecnico: rol === 'cliente' ? null : a.tecnico,
    desde: a.desde.toISOString(), hasta: a.hasta?.toISOString() ?? null,
  }
}

const emitir = (ctx: Ctx, a: Alerta) => ctx.vivo.emitir(a.sistemaId, { event: 'alerta', data: alertaApi(a, 'tecnico') })

export async function abrirAlerta(ctx: Ctx, sistemaId: string, nueva: Nueva, desde: Date): Promise<void> {
  const [ultima] = await ctx.bd.select().from(alertas)
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, nueva.codigo))).orderBy(desc(alertas.desde)).limit(1)
  if (ultima && !ultima.hasta) return
  // Los cortes de la red que se repiten en el día se agrupan en una sola alerta.
  if (ultima && nueva.clase === 'red') {
    const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
    if (diaLocal(ultima.desde, s!.zona) === diaLocal(desde, s!.zona)) {
      // Un evento reenviado que ya se contó no suma.
      if (desde <= ultima.hasta!) return
      const [a] = await ctx.bd.update(alertas).set({ hasta: null, veces: ultima.veces + 1 }).where(eq(alertas.id, ultima.id)).returning()
      return emitir(ctx, a!)
    }
  }
  const [a] = await ctx.bd.insert(alertas).values({ ...nueva, sistemaId, desde }).onConflictDoNothing().returning()
  if (a) emitir(ctx, a)
}

export async function cerrarAlerta(ctx: Ctx, sistemaId: string, codigo: string, hasta: Date): Promise<void> {
  const cerradas = await ctx.bd.update(alertas).set({ hasta })
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, codigo), isNull(alertas.hasta))).returning()
  cerradas.forEach((a) => emitir(ctx, a))
}

export async function deEvento(ctx: Ctx, sistemaId: string, e: MsgEvento): Promise<void> {
  const codigo = `${e.tipo}.${e.codigo}`
  const ts = new Date(e.ts)
  if (!e.activo) return cerrarAlerta(ctx, sistemaId, codigo, ts)
  const conBateria = (await ctx.bd.select({ id: equipos.id }).from(equipos)
    .where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'bateria'))).limit(1)).length > 0
  const [clase, titulo, detalle, accion] = texto(e, conBateria)
  const gravedad = clase === 'red' ? 'info' : e.gravedad
  await abrirAlerta(ctx, sistemaId, { codigo, clase, gravedad, titulo, detalle, accion, tecnico: `${e.codigo}: ${e.texto}` }, ts)
}

function texto(e: MsgEvento, conBateria: boolean): [Alerta['clase'], string, string, Alerta['accion']] {
  const pista = `${e.codigo} ${e.texto}`
  if (e.tipo === 'red') {
    return /volt|tensi|frecuen|frequen|rango|range|alt[ao]|baj[ao]/i.test(pista)
      ? ['red', 'Voltaje de la calle fuera de rango', 'El voltaje de la calle está fuera de rango.', 'ninguna']
      : ['red', 'Se fue la luz de la calle', conBateria ? 'Estás con respaldo de la batería.' : 'Los paneles esperan a que vuelva la luz.', 'ninguna']
  }
  const bateria = /bms|bater|battery/i.test(pista)
  if (bateria && e.tipo === 'comunicacion') return ['bateria', 'El inversor no está leyendo la batería', 'Si sigue así, escríbenos.', 'contactar']
  if (e.tipo === 'comunicacion') return ['comunicacion', 'Problema de comunicación con el inversor', 'Suele resolverse solo.', 'esperar']
  const clase = bateria ? 'bateria' : 'equipo'
  if (e.gravedad === 'critica') return [clase, 'El inversor reporta una falla', 'Escríbenos para revisarlo.', 'contactar']
  if (e.gravedad === 'aviso') return [clase, 'El inversor reporta un aviso', 'Lo estamos vigilando. Si sigue, escríbenos.', 'contactar']
  return [clase, 'Aviso del inversor', 'No tienes que hacer nada.', 'ninguna']
}

/** Reglas propias con histéresis: se abren en un umbral y se cierran en otro. */
export const REGLAS = [
  { clave: 'bateria.soc', sentido: -1, abre: 15, cierra: 25, codigo: 'bateria_baja', clase: 'bateria', titulo: 'Batería baja', detalle: 'Queda poca carga. Reduce el consumo si no hay luz de la calle.' },
  { clave: 'bateria.temperatura', sentido: 1, abre: 45, cierra: 40, codigo: 'bateria_caliente', clase: 'bateria', titulo: 'Batería caliente', detalle: 'Revisa que tenga ventilación y no le dé el sol.' },
  { clave: 'inversor.temperatura', sentido: 1, abre: 75, cierra: 68, codigo: 'inversor_caliente', clase: 'equipo', titulo: 'Inversor caliente', detalle: 'Revisa que tenga ventilación libre.' },
] as const

export async function evaluarReglas(ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date): Promise<void> {
  for (const r of REGLAS) {
    const v = valores[r.clave]
    if (typeof v !== 'number') continue
    if ((v - r.abre) * r.sentido >= 0) {
      await abrirAlerta(ctx, sistemaId, {
        codigo: r.codigo, clase: r.clase, gravedad: 'aviso', titulo: r.titulo, detalle: r.detalle, accion: 'ninguna',
        tecnico: `${r.clave} = ${v} (umbral ${r.abre})`,
      }, ts)
    } else if ((r.cierra - v) * r.sentido >= 0) await cerrarAlerta(ctx, sistemaId, r.codigo, ts)
  }
}

export const SIN_COMUNICACION = 'sin_comunicacion'
export const MINUTOS_SIN_COMUNICACION = 10

export const abrirSinComunicacion = (ctx: Ctx, sistemaId: string, desde: Date) =>
  abrirAlerta(ctx, sistemaId, {
    codigo: SIN_COMUNICACION, clase: 'comunicacion', gravedad: 'aviso', titulo: 'Sin conexión con tu sistema',
    detalle: 'No estamos recibiendo datos. Revisa el internet de la casa.', accion: 'revisar_breaker',
    tecnico: `Sin telemetría desde ${desde.toISOString()}`,
  }, desde)
