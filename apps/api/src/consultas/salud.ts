/** La salud del sistema, calculada en un solo sitio. */
import { and, asc, between, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { alertas, hallazgos, saludes, sistemas, ultimos, visitas } from '../bd/esquema.ts'
import { episodiosDe, sinVerDe } from '../alertas.ts'
import { porRehacer, type Ctx } from '../contexto.ts'
import { DE_CAMPO } from '../dominio/entradas.ts'
import * as i from '../dominio/indice.ts'
import { esperadoDia, supuestosDe, type SolReal } from '../dominio/produccion.ts'
import { solReal } from '../clima/nasa.ts'
import { aLas, diaLocal, inicioDia, sumarDias, sumarMeses, ZONA } from '../dominio/tiempo.ts'
import { diasParados } from './averias.ts'
import { cubosEntre, diasEntre, diasLlenos, origenActual } from './historia.ts'
import { deAhora, type DeAhora } from './situacion.ts'
import { fraseDe } from '../dominio/situacion.ts'
import { armarPerfil, gruposDe, perfilDe, type Perfil } from './equipos.ts'
import { contextoDe } from './visitas.ts'
import { sinRevisar } from '@electsun/contratos/visita'
import { veCampo } from './para-cliente.ts'

type Sistema = typeof sistemas.$inferSelect

/** Recién instalado no hay con qué puntuar: ni días de producción ni historia de fallas. */
export const DIAS_PARA_SALUD = 7

/**
 * Los días de los últimos 30 que sirven para juzgar la producción, y cuántos no por tener la batería llena. `leido`: el
 * sol ya leído, para quien mira muchos sistemas seguidos.
 */
export async function diasComparables(ctx: Ctx, s: Sistema, p: Perfil, hoy: string, leido?: () => Promise<SolReal>) {
  const desde = sumarDias(hoy, -30), hasta = sumarDias(hoy, -1)
  const paneles = { grupos: gruposDe(p, await sinVerDe(ctx, s.id)), zona: s }
  if (!paneles.grupos.length) return { dias: [], llenos: 0, supuesto: [] }
  // Lo emulado no sirve para juzgar lo real.
  const origen = await origenActual(ctx, s.id)
  const filas = (await diasEntre(ctx, s.id, desde, hasta)).filter((d) => d.origen === origen && d.pv !== null && d.cobertura >= 0.8)

  const inicio = inicioDia(desde, s.zonaHoraria), fin = inicioDia(hoy, s.zonaHoraria)
  let excluidos = new Set<string>()
  // Batería llena sin poder entregar: el inversor frena los paneles y parecería una falla.
  if (p.conBateria) excluidos = (await diasLlenos(ctx, [s.id], inicio, fin)).get(s.id) ?? excluidos
  else {
    // Sin batería, un apagón largo detiene la producción.
    const cortes = await ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, s.id), eq(alertas.asunto, 'apagon'), between(alertas.desde, inicio, fin)))
    for (const c of cortes.flatMap(episodiosDe)) if (!c.hasta || c.hasta.getTime() - c.desde.getTime() >= 3_600_000) excluidos.add(diaLocal(c.desde, s.zonaHoraria))
  }
  // Solo lo real se mide con el sol que hubo: lo emulado tiene su propio cielo.
  const sol = origen === 'real' ? await (leido?.() ?? solReal(ctx, desde, hasta)) : null
  // Averiado tampoco dice cómo rinde: estaba parado con motivo.
  const parados = (await diasParados(ctx, [s], inicio, fin)).get(s.id) ?? new Set<string>()
  return {
    dias: filas.filter((d) => !excluidos.has(d.dia) && !parados.has(d.dia)).map((d) => ({ dia: d.dia, real: d.pv!, esperado: esperadoDia(d.dia, paneles, sol), sol: !!sol && sol(s.latitud, s.longitud, d.dia) !== null })),
    llenos: p.conBateria ? filas.filter((d) => excluidos.has(d.dia)).length : 0,
    supuesto: supuestosDe(paneles.grupos),
  }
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
async function mantenimientoDe(ctx: Ctx, s: Sistema, momento = ctx.ahora()) {
  const [ultima] = await ctx.bd.select().from(visitas)
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), lte(visitas.cerrada, momento))).orderBy(desc(visitas.cerrada)).limit(1)
  // El calendario de mantenimiento lo marcan la instalación y las periódicas: una reparación no lo mueve.
  const [periodica] = await ctx.bd.select().from(visitas)
    .where(and(eq(visitas.sistemaId, s.id), eq(visitas.estado, 'cerrada'), ne(visitas.tipo, 'correctiva'), lte(visitas.cerrada, momento))).orderBy(desc(visitas.cerrada)).limit(1)
  const cuenta = periodica ?? ultima
  const vence = cuenta ? (cuenta.proxima ?? sumarMeses(diaLocal(cuenta.cerrada!, s.zonaHoraria), 6)) : null
  return { ultima, vence }
}

interface DeSalud {
  /** Otro momento, para reconstruir la gráfica hacia atrás. */ momento?: Date
  /** A quién se le habla en el resumen. */ rol?: Api.Rol
  /** Lo de ahora, si ya está leído. */ ahora?: DeAhora
  /** El sol que hubo, para quien calcula muchas. */ sol?: () => Promise<SolReal>
}
export async function calcularSalud(ctx: Ctx, s: Sistema, { momento = ctx.ahora(), rol = 'cliente', ahora, sol }: DeSalud = {}): Promise<Api.Salud> {
  const hoy = diaLocal(momento, s.zonaHoraria)
  const actual = Math.abs(ctx.ahora().getTime() - momento.getTime()) < 60_000
  const a = actual ? ahora ?? await deAhora(ctx, s) : null, p = a?.perfil ?? await perfilDe(ctx, s.id)

  const activas = await ctx.bd.select().from(alertas).where(and(
    eq(alertas.sistemaId, s.id), lte(alertas.desde, momento), or(isNull(alertas.hasta), gt(alertas.hasta, momento))))
  // La calle, el internet y la poca carga no son averías del equipo.
  const fallas = activas.filter((a) => a.gravedad !== 'info' && a.clase !== 'red' && a.clase !== 'comunicacion' && a.asunto !== 'bateria_baja' && !DE_CAMPO.has(a.codigo))
  const deEquipo = fallas.filter((a) => a.clase !== 'bateria')
  const peor = deEquipo.some((a) => a.gravedad === 'critica') ? 'critica' : deEquipo.length ? 'aviso' : null

  const [u] = await ctx.bd.select().from(ultimos).where(eq(ultimos.sistemaId, s.id))
  const visto = a
    ? Math.max(u?.ts.getTime() ?? 0, a.link?.ultimaLectura?.getTime() ?? 0)
    : (await cubosEntre(ctx, s.id, new Date(momento.getTime() - 86_400_000), momento)).at(-1)?.ts.getTime() ?? 0
  const hayDatos = momento.getTime() - visto <= 86_400_000

  const { ultima, vence } = await mantenimientoDe(ctx, s, momento)

  const comparables = await diasComparables(ctx, s, p, hoy, sol)
  const componentes = [i.produccion(comparables.dias, comparables.llenos, comparables.supuesto), i.equipos(hayDatos, peor)]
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
  if (a) total = segunAhora(total, s, a.situacion, rol, u ?? null)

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
          sinRevisar: sinRevisar(ultima.plantilla, contextoDe(s.tipo, ultima.sistemaInicial ? armarPerfil(ultima.sistemaInicial) : p), ultima.respuestas)
            .filter((q) => rol !== 'cliente' || veCampo(ultima.plantilla.id, q.clave)).map((q) => q.campo),
        }
      : null,
    historial,
  }
}

/** La de hoy, ya guardada. Solo si hoy nadie la ha calculado, se calcula ahora. */
export async function saludesDelDia(ctx: Ctx, lista: Sistema[], ahora?: DeAhora): Promise<Map<string, number | null>> {
  const hoy = (s: Sistema) => diaLocal(ctx.ahora(), s.zonaHoraria)
  const filas = lista.length ? await ctx.bd.select().from(saludes).where(and(inArray(saludes.sistemaId, lista.map((s) => s.id)), inArray(saludes.dia, [...new Set(lista.map(hoy))]))) : []
  const de = new Map(filas.map((f) => [`${f.sistemaId}|${f.dia}`, f.puntaje])), m = new Map<string, number | null>()
  for (const s of lista) { const k = `${s.id}|${hoy(s)}`; m.set(s.id, de.has(k) ? de.get(k)! : (await calcularSalud(ctx, s, { ahora })).puntaje) }
  return m
}

/** La ronda periódica: todas, o solo las que tuvieron un aviso desde la última. */
export async function rehacerSaludes(ctx: Ctx, todas = false): Promise<void> {
  const cola = porRehacer(ctx)
  if (!todas && !cola.size) return
  // El sol se lee una vez para toda la ronda, y solo si algún sistema es real. Con un día de margen por las zonas horarias.
  let leido: Promise<SolReal> | undefined
  const hoy = diaLocal(ctx.ahora(), ZONA)
  const sol = () => (leido ??= solReal(ctx, sumarDias(hoy, -31), hoy))
  for (const s of await ctx.bd.select().from(sistemas)) {
    if (!todas && !cola.has(s.id)) continue
    cola.delete(s.id)
    await calcularSalud(ctx, s, { sol })
  }
}
