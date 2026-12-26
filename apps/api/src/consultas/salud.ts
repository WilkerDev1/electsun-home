/** La salud del sistema, calculada en un solo sitio. */
import { and, asc, between, desc, eq, gt, gte, isNotNull, isNull, lt, lte, ne, or } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, cubos, diarios, hallazgos, links, saludes, sistemas, ultimos, visitas } from '../bd/esquema.ts'
import { episodiosDe } from '../alertas.ts'
import { porRehacer, type Ctx } from '../contexto.ts'
import * as i from '../dominio/indice.ts'
import { esperadoDia } from '../dominio/produccion.ts'
import { aLas, diaLocal, horaDelDia, inicioDia, sumarDias, sumarMeses } from '../dominio/tiempo.ts'
import { cubosEntre, diasEntre, origenActual } from './historia.ts'
import { duerme, situacionDe } from './situacion.ts'
import { fraseDe } from '../dominio/situacion.ts'
import { perfilDe, type Perfil } from './equipos.ts'

type Sistema = typeof sistemas.$inferSelect

/** Recién instalado no hay con qué puntuar: ni días de producción ni historia de fallas. */
export const DIAS_PARA_SALUD = 7

/** Días de los últimos 30 que sirven para juzgar la producción. */
export async function diasComparables(ctx: Ctx, s: Sistema, p: Perfil, hoy: string) {
  const desde = sumarDias(hoy, -30), hasta = sumarDias(hoy, -1)
  const grupos = p.strings.length
    ? p.strings.map((x) => ({ kwp: x.wp / 1000, azimut: x.azimut, inclinacion: x.inclinacion }))
    : p.potenciaKwp ? [{ kwp: p.potenciaKwp, azimut: null, inclinacion: null }] : []
  if (!grupos.length) return []
  // Lo emulado no sirve para juzgar lo real.
  const origen = await origenActual(ctx, s.id)
  const filas = (await diasEntre(ctx, s.id, desde, hasta)).filter((d) => d.origen === origen && d.pv !== null && d.cobertura >= 0.8)

  const excluidos = new Set<string>()
  const inicio = inicioDia(desde, s.zonaHoraria), fin = inicioDia(hoy, s.zonaHoraria)
  if (p.conBateria) {
    // Batería llena sin exportar: el inversor recorta los paneles y parecería una falla.
    const recortes = new Map<string, number>()
    // Solo lo que se mira: un mes de tramos con todas sus medidas pesa diez veces más.
    const tramos = await ctx.bd.select({ ts: cubos.ts, soc: cubos.soc, red: cubos.red }).from(cubos)
      .where(and(eq(cubos.sistemaId, s.id), gte(cubos.ts, inicio), lt(cubos.ts, fin))).orderBy(asc(cubos.ts))
    for (const c of tramos) {
      if ((c.soc ?? 0) < 99 || c.red === null || c.red < -50) continue
      const h = horaDelDia(c.ts, s.zonaHoraria)
      if (h < 10 || h >= 16) continue
      const d = diaLocal(c.ts, s.zonaHoraria)
      recortes.set(d, (recortes.get(d) ?? 0) + 1)
    }
    for (const [d, n] of recortes) if (n >= 24) excluidos.add(d)
  } else {
    // Sin batería, un apagón largo detiene la producción.
    const cortes = await ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, s.id), eq(alertas.asunto, 'apagon'), between(alertas.desde, inicio, fin)))
    for (const c of cortes.flatMap(episodiosDe)) if (!c.hasta || c.hasta.getTime() - c.desde.getTime() >= 3_600_000) excluidos.add(diaLocal(c.desde, s.zonaHoraria))
  }
  return filas.filter((d) => !excluidos.has(d.dia)).map((d) => ({ dia: d.dia, real: d.pv!, esperado: esperadoDia(d.dia, grupos) }))
}

/** El resumen no puede decir «todo en orden» mientras la situación de ahora dice otra cosa. */
function segunAhora(
  t: ReturnType<typeof i.indice>, s: Sistema, ahora: Api.Situacion, rol: Api.Rol, u: { ts: Date } | null,
): ReturnType<typeof i.indice> {
  if (s.averia) return { ...t, puntaje: t.puntaje === null ? null : Math.min(t.puntaje, 74), estado: 'averiado', resumen: `Marcado como averiado: ${s.averia.motivo || 'sin motivo anotado'}` }
  const critica = ahora.tono === 'urgente'
  if (critica || ahora.tono === 'aviso') {
    const estado = critica ? 'revisar' : t.estado === 'bien' ? 'atencion' : t.estado
    return { ...t, estado, resumen: fraseDe(ahora, rol) }
  }
  if (u && ahora.tono === 'sin_datos') {
    return { ...t, estado: 'desconocida', resumen: `Con datos hasta ${aLas(u.ts, s.zonaHoraria)}` }
  }
  return t
}

/** La última visita cerrada y cuándo toca la siguiente, según las periódicas. */
export async function mantenimientoDe(ctx: Ctx, s: Sistema, momento = ctx.ahora()) {
  const [ultima] = await ctx.bd.select().from(visitas)
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), lte(visitas.cerrada, momento))).orderBy(desc(visitas.cerrada)).limit(1)
  // El calendario de mantenimiento lo marcan la instalación y las periódicas: una reparación no lo mueve.
  const [periodica] = await ctx.bd.select().from(visitas)
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), ne(visitas.tipo, 'correctiva'), lte(visitas.cerrada, momento))).orderBy(desc(visitas.cerrada)).limit(1)
  const cuenta = periodica ?? ultima
  const vence = cuenta ? (cuenta.proxima ?? sumarMeses(diaLocal(cuenta.cerrada!, s.zonaHoraria), 6)) : null
  return { ultima, vence }
}

/** `momento` permite reconstruir la gráfica hacia atrás; `rol`, a quién se le habla en el resumen. */
export async function calcularSalud(ctx: Ctx, s: Sistema, momento = ctx.ahora(), rol: Api.Rol = 'cliente'): Promise<Api.Salud> {
  const p = await perfilDe(ctx, s.id)
  const hoy = diaLocal(momento, s.zonaHoraria)
  const actual = Math.abs(ctx.ahora().getTime() - momento.getTime()) < 60_000

  const activas = await ctx.bd.select().from(alertas).where(and(
    eq(alertas.sistemaId, s.id), lte(alertas.desde, momento), or(isNull(alertas.hasta), gt(alertas.hasta, momento))))
  // La calle, el internet y la poca carga no son averías del equipo.
  const fallas = activas.filter((a) => a.gravedad !== 'info' && a.clase !== 'red' && a.clase !== 'comunicacion' && a.asunto !== 'bateria_baja')
  const deEquipo = fallas.filter((a) => a.clase !== 'bateria')
  const peor = deEquipo.some((a) => a.gravedad === 'critica') ? 'critica' : deEquipo.length ? 'aviso' : null

  const [link] = await ctx.bd.select().from(links).where(eq(links.sistemaId, s.id))
  const [u] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, s.id))
  const visto = actual
    ? Math.max(u?.ts.getTime() ?? 0, link?.ultimaLectura?.getTime() ?? 0)
    : (await cubosEntre(ctx, s.id, new Date(momento.getTime() - 86_400_000), momento)).at(-1)?.ts.getTime() ?? 0
  const hayDatos = momento.getTime() - visto <= 86_400_000

  const { ultima, vence } = await mantenimientoDe(ctx, s, momento)

  const componentes = [i.produccion(await diasComparables(ctx, s, p, hoy)), i.equipos(hayDatos, peor)]
  if (p.conBateria) {
    const soh = u?.valores['bateria.soh']
    componentes.push(i.bateria(soh && momento.getTime() - soh[1] < 7 * 86_400_000 ? Number(soh[0]) : null, fallas.some((a) => a.clase === 'bateria')))
  }
  componentes.push(i.mantenimiento(vence, hoy))

  const graves = await ctx.bd.select({ id: hallazgos.id }).from(hallazgos).innerJoin(visitas, eq(hallazgos.visitaId, visitas.id))
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), eq(hallazgos.severidad, 'alta'), or(eq(hallazgos.estado, 'abierto'), eq(hallazgos.estado, 'en_cotizacion'))))
    .limit(1)
  let total = i.indice(componentes, fallas.some((a) => a.gravedad === 'critica') || graves.length > 0)
  if (s.instalado && hoy < sumarDias(s.instalado, DIAS_PARA_SALUD)) {
    total = { ...total, puntaje: null, estado: 'desconocida', resumen: 'Recién instalado: el puntaje sale a los siete días.' }
  }
  if (actual) total = segunAhora(total, s, await situacionDe(ctx, s, p), rol, u ?? null)

  // La de hoy se guarda aunque sea «sin número»: la lista la lee de aquí.
  if (actual || total.puntaje !== null) {
    const fila = { sistemaId: s.id, dia: hoy, puntaje: total.puntaje }
    await ctx.bd.insert(saludes).values(fila).onConflictDoUpdate({ target: [saludes.sistemaId, saludes.dia], set: fila })
  }
  const historial = (await ctx.bd.select().from(saludes).where(and(eq(saludes.sistemaId, s.id), lte(saludes.dia, hoy), isNotNull(saludes.puntaje))).orderBy(asc(saludes.dia)))
    .map((f) => ({ fecha: f.dia, puntaje: f.puntaje! }))

  return {
    ...total,
    calculada: momento.toISOString(),
    ultimaVisita: ultima
      ? {
          visitaId: ultima.id, fecha: diaLocal(ultima.cerrada!, s.zonaHoraria), puntaje: ultima.salud,
          parcial: ultima.saludCalculada?.parcial ?? true, concluyente: ultima.saludCalculada?.concluyente ?? false,
        }
      : null,
    historial,
  }
}

/** La de hoy, ya guardada. Solo si hoy nadie la ha calculado, se calcula ahora. */
export async function saludDelDia(ctx: Ctx, s: Sistema): Promise<number | null> {
  const [f] = await ctx.bd.select().from(saludes).where(and(eq(saludes.sistemaId, s.id), eq(saludes.dia, diaLocal(ctx.ahora(), s.zonaHoraria))))
  return f ? f.puntaje : (await calcularSalud(ctx, s)).puntaje
}

/** La ronda periódica: todas, o solo las que tuvieron un aviso desde la última. */
export async function rehacerSaludes(ctx: Ctx, todas = false): Promise<void> {
  const cola = porRehacer(ctx)
  if (!todas && !cola.size) return
  for (const s of await ctx.bd.select().from(sistemas)) {
    if (!todas && !cola.has(s.id)) continue
    cola.delete(s.id)
    await calcularSalud(ctx, s)
  }
}
