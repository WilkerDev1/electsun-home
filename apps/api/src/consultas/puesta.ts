/** Los pasos que le faltan a un sistema recién instalado. Cada uno sale de algo anotado o medido. */
import { and, asc, desc, eq, gte, isNull, lt, ne, sql } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { crudo, cubos, diarios, links, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { diaLocal, inicioDia, sumarDias } from '../dominio/tiempo.ts'
import { CUBO_MS } from '../dominio/energia.ts'
import type { Perfil } from './equipos.ts'
import { DIAS_PARA_SALUD } from './salud.ts'
import type { Sistema } from './sistemas.ts'

/** Cuánto tiempo se sigue enseñando tras instalar. */
const DIAS_RECIEN = 14
/** O recién instalado, o con la puesta en marcha todavía sin cerrar. `suyas`: sus visitas. */
export const enPuestaEnMarcha = (instalado: string | null, hoy: string, suyas: { tipo: string; estado: string }[]) =>
  (!!instalado && hoy < sumarDias(instalado, DIAS_RECIEN)) || suyas.some((v) => v.tipo === 'puesta_en_marcha' && v.estado !== 'cerrada' && v.estado !== 'cancelada')
const aislamientoMinimo = PLANTILLA.pasos.flatMap((p) => p.campos).find((c) => c.id === 'string_aislamiento')?.min ?? 1
const si = (v: unknown) => v === true || v === 'si'

export async function puestaDe(ctx: Ctx, s: Sistema, p: Perfil, link: typeof links.$inferSelect | undefined, rol: Api.Rol): Promise<Api.PuestaEnMarcha | null> {
  const hoy = diaLocal(ctx.ahora(), s.zonaHoraria)
  const suyas = await ctx.bd.select().from(visitas)
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.tipo, 'puesta_en_marcha'), ne(visitas.estado, 'cancelada'))).orderBy(desc(sql`coalesce(${visitas.empezada}, ${visitas.programada})`), desc(visitas.dia))
  if (!enPuestaEnMarcha(s.instalado, hoy, suyas)) return null

  // El cliente, solo lo publicado.
  const r = suyas.find((v) => (rol === 'cliente' ? v.estado === 'cerrada' : v.estado !== 'programada'))?.respuestas ?? {}
  const desde = s.instalado ? inicioDia(s.instalado, s.zonaHoraria) : new Date(0)
  const [primera] = await ctx.bd.select({ ts: cubos.ts }).from(cubos).where(and(eq(cubos.sistemaId, s.id), gte(cubos.ts, desde))).orderBy(asc(cubos.ts)).limit(1)
  // El cubo empieza en su múltiplo de cinco minutos; la hora exacta está en lo crudo mientras se conserve.
  const [exacta] = primera ? await ctx.bd.select({ ts: crudo.ts }).from(crudo)
    .where(and(eq(crudo.sistemaId, s.id), gte(crudo.ts, primera.ts), lt(crudo.ts, new Date(primera.ts.getTime() + CUBO_MS)))).orderBy(asc(crudo.ts)).limit(1) : []

  const pasos: Api.PuestaEnMarcha['pasos'] = []
  const paso = (clave: Api.PuestaEnMarcha['pasos'][number]['clave'], titulo: string, hecho: boolean | null, detalle: string | null = null) =>
    pasos.push({ clave, titulo, hecho, detalle })
  paso('link_en_linea', 'Link en línea', !!link?.enLinea, link ? null : 'Sin Electsun Link')

  const strings = p.strings.map((x) => x.id)
  const medidos = strings.filter((id) => typeof r[`string_corriente#${id}`] === 'number').length
  paso('strings_medidos', 'Strings medidos', strings.length ? medidos === strings.length : null, strings.length ? `${medidos} de ${strings.length}` : null)
  const aislados = strings.map((id) => r[`string_aislamiento#${id}`]).filter((v): v is number => typeof v === 'number')
  paso('aislamiento', 'Aislamiento de los strings', !strings.length ? null : aislados.length === strings.length && aislados.every((v) => v >= aislamientoMinimo),
    aislados.length && rol !== 'cliente' ? `El menor: ${Math.min(...aislados)} MΩ` : null)

  if (p.conBateria) {
    paso('respaldo_probado', 'Respaldo probado', si(r.prueba_hecha))
    const [llena] = await ctx.bd.select({ ts: cubos.ts }).from(cubos).where(and(eq(cubos.sistemaId, s.id), gte(cubos.ts, desde), gte(cubos.soc, 99))).limit(1)
    paso('carga_completa', 'Primera carga completa', !!llena)
  }
  // Entero: el de la instalación, que empezó a medias, no cuenta.
  const [entero] = await ctx.bd.select({ dia: diarios.dia }).from(diarios)
    .where(and(eq(diarios.sistemaId, s.id), gte(diarios.dia, s.instalado ? sumarDias(s.instalado, 1) : '1970-01-01'), lt(diarios.dia, hoy), gte(diarios.cobertura, 0.8), isNull(diarios.van))).limit(1)
  paso('primer_dia', 'Primer día entero', !!entero)

  const saludDesde = s.instalado ? sumarDias(s.instalado, DIAS_PARA_SALUD) : null
  const dias = s.instalado ? Math.max(0, Math.round((Date.parse(hoy) - Date.parse(s.instalado)) / 86_400_000)) : null
  paso('siete_dias', 'Siete días para la salud', saludDesde === null ? null : hoy >= saludDesde, dias === null ? null : `${Math.min(dias, DIAS_PARA_SALUD)} de ${DIAS_PARA_SALUD} días`)
  paso('cliente_informado', 'Cliente informado', si(r.cliente_informado))

  return { instalado: s.instalado, primeraLectura: (exacta ?? primera)?.ts.toISOString() ?? null, saludDesde, pasos }
}
