/** Alertas: eventos del Link y reglas propias. Una abierta por código, con inicio y fin. */
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Api, MsgEvento } from '@electsun/contratos'
import { alertas, equipos, sistemas, strings, ultimos } from './bd/esquema.ts'
import { porRehacer, type Ctx } from './contexto.ts'
import { calleSegun, textoAlerta } from './dominio/situacion.ts'
import { diaLocal } from './dominio/tiempo.ts'
import { momentoDe } from './consultas/situacion.ts'

export type Alerta = typeof alertas.$inferSelect
type Nueva = Pick<Alerta, 'codigo' | 'clase' | 'gravedad' | 'asunto' | 'tecnico'> & Partial<Pick<Alerta, 'titulo' | 'detalle' | 'accion'>>

/** Cada corte de un apagón por separado; el que sigue abierto termina cuando termine la alerta. */
export const episodiosDe = (a: Pick<Alerta, 'episodios' | 'desde' | 'hasta'>): { desde: Date; hasta: Date | null }[] =>
  (a.episodios ?? [[a.desde.toISOString(), null]]).map(([d, h]) => ({ desde: new Date(d), hasta: h ? new Date(h) : a.hasta }))

/** El instante desde el que se cuenta una alerta: las abiertas hablan de lo que pasa ahora. */
export interface Momento { s: Api.Situacion; zona: string; momento: Date; escena: Api.Escena }

/** Un calentamiento es un solo aviso, lo diga la temperatura medida o el inversor con sus propios códigos. */
const CALOR: Partial<Record<Api.Asunto, 'equipo' | 'bateria'>> = { inversor_caliente: 'equipo', bateria_caliente: 'bateria' }
const PESO = { info: 1, aviso: 2, critica: 3 } as const
const SIN_CORRIENTE = ' · Sin corriente: '

/** Lo que ve cada rol: el cliente nunca recibe el texto del fabricante. */
export function alertaApi(a: Alerta, rol: Api.Rol, ahora: Momento): Api.Alerta {
  // Se escribe al leerla, también la pasada: el edificio se puede cambiar después.
  const t = textoAlerta(a, ahora.escena, a.hasta ? undefined : ahora, rol !== 'cliente') ?? a
  // El del contrato no pasa por los textos de la situación: a Electsun no se le dice «tu contrato».
  const titulo = a.asunto === 'contrato' && rol !== 'cliente' ? 'Contrato por vencer' : t.titulo
  // Las fechas solo se miran si se repitió: con miles de alertas en una tabla, formatearlas es lo que más pesa.
  const veces = a.veces > 1 ? ` ${a.veces} veces${diaLocal(a.desde, ahora.zona) === diaLocal(ahora.momento, ahora.zona) ? ' hoy' : ''}` : ''
  // Con un consejo que seguir, no se puede decir además «no tienes que hacer nada».
  const accion = !(a.asunto in CALOR) ? t.accion : a.gravedad === 'critica' ? 'contactar' : 'esperar'
  return {
    id: a.id, codigo: a.codigo, asunto: a.asunto, gravedad: a.gravedad, titulo: titulo + veces, detalle: t.detalle, accion,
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
    const cambios: Partial<Alerta> = {}
    if (fuente && !ultima.fuentes.includes(fuente)) cambios.fuentes = [...ultima.fuentes, fuente]
    // Al calentamiento ya abierto se le suma lo que añada el otro que lo cuenta, y manda el más grave.
    if (ultima.asunto in CALOR && nueva.tecnico && !ultima.tecnico?.includes(nueva.tecnico) && cambios.fuentes) cambios.tecnico = [ultima.tecnico, nueva.tecnico].filter(Boolean).join(' · ')
    if (ultima.asunto in CALOR && PESO[nueva.gravedad] > PESO[ultima.gravedad]) cambios.gravedad = nueva.gravedad
    // Qué string es puede saberse una lectura más tarde.
    if (nueva.tecnico?.includes(SIN_CORRIENTE) && !ultima.tecnico?.includes(SIN_CORRIENTE)) cambios.tecnico = nueva.tecnico
    if (!Object.keys(cambios).length) return
    const [a] = await ctx.bd.update(alertas).set(cambios).where(eq(alertas.id, ultima.id)).returning()
    if (cambios.tecnico || cambios.gravedad) await emitir(ctx, a!)
    return
  }
  // Se dio por resuelto y sigue, contado desde la misma hora: es el mismo aviso, que vuelve a estar abierto.
  if (ultima && nueva.clase !== 'red' && desde.getTime() === ultima.desde.getTime()) {
    const [a] = await ctx.bd.update(alertas).set({ hasta: null, fuentes }).where(eq(alertas.id, ultima.id)).returning()
    return emitir(ctx, a!)
  }
  // Los cortes de la red que se repiten en el día se agrupan en una sola alerta.
  if (ultima && nueva.clase === 'red') {
    const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
    if (diaLocal(ultima.desde, s!.zona) === diaLocal(desde, s!.zona)) {
      // Un evento reenviado que ya se contó no suma.
      if (desde <= ultima.hasta!) return
      const episodios: [string, string | null][] | null = nueva.asunto !== 'apagon' ? null
        : [...episodiosDe(ultima).map((e): [string, string | null] => [e.desde.toISOString(), e.hasta?.toISOString() ?? null]), [desde.toISOString(), null]]
      const [a] = await ctx.bd.update(alertas).set({ hasta: null, veces: ultima.veces + 1, fuentes, episodios }).where(eq(alertas.id, ultima.id)).returning()
      return emitir(ctx, a!)
    }
  }
  const texto = textoAlerta({ ...nueva, asunto: nueva.asunto }) ?? { titulo: nueva.titulo!, detalle: nueva.detalle!, accion: nueva.accion ?? 'contactar' as const }
  const episodios: [string, string | null][] | null = nueva.asunto === 'apagon' ? [[desde.toISOString(), null]] : null
  const [a] = await ctx.bd.insert(alertas).values({ ...nueva, ...texto, sistemaId, desde, fuentes, episodios }).onConflictDoNothing().returning()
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
  if (e.asunto !== 'otro') return e.asunto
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

/** Qué strings no dan corriente mientras otros sí. Con todos a cero es de noche y no se señala a ninguno. */
async function stringsSinCorriente(ctx: Ctx, sistemaId: string, ts: Date): Promise<string> {
  const [u] = await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const corrientes = Object.entries(u?.v ?? {}).flatMap(([clave, [v, t]]) => {
    const mppt = /^pv\.mppt\.(\d+)\.corriente$/.exec(clave)?.[1]
    return mppt && typeof v === 'number' && Math.abs(t - ts.getTime()) < 10 * 60_000 ? [{ mppt: Number(mppt), v }] : []
  })
  const muertos = corrientes.filter((c) => c.v < 0.1).map((c) => c.mppt)
  if (!muertos.length || !corrientes.some((c) => c.v >= 1)) return ''
  const cadenas = await ctx.bd.select({ mppt: strings.mppt, nombre: strings.nombre }).from(strings).where(eq(strings.sistemaId, sistemaId))
  const nombres = muertos.sort((a, b) => a - b).flatMap((m) => {
    const suyos = cadenas.filter((c) => c.mppt === m).map((c) => c.nombre)
    return suyos.length ? suyos : [`MPPT ${m}`]
  })
  return SIN_CORRIENTE + nombres.join(', ')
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
  const calor = CALOR[asunto]
  if (calor) {
    // Mismo código que la regla de temperatura: se juntan, y solo se cierra cuando ninguno lo sostiene.
    if (!e.activo) return cerrarAlerta(ctx, sistemaId, asunto, ts, origen)
    return abrirAlerta(ctx, sistemaId, { codigo: asunto, clase: calor, gravedad: e.gravedad === 'info' ? 'aviso' : e.gravedad, asunto, tecnico }, ts, origen)
  }
  if (!e.activo) return cerrarAlerta(ctx, sistemaId, origen, ts)
  const clase = asunto === 'sin_conexion' ? 'comunicacion' : e.clase === 'bateria' || asunto === 'bateria_sin_lectura' ? 'bateria' : 'equipo'
  const cual = clase === 'equipo' ? await stringsSinCorriente(ctx, sistemaId, ts) : ''
  await abrirAlerta(ctx, sistemaId, { codigo: origen, clase, gravedad: asunto === 'sin_conexion' ? 'aviso' : e.gravedad, asunto, tecnico: tecnico + cual }, ts)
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
    if (v >= r.abre) await abrirAlerta(ctx, sistemaId, { codigo: r.codigo, clase: r.clase, gravedad: 'aviso', asunto: r.codigo, tecnico: `${r.clave} = ${v} (umbral ${r.abre})` }, ts, 'lectura')
    else if (v <= r.cierra) await cerrarAlerta(ctx, sistemaId, r.codigo, ts, 'lectura')
  }
}

export const SIN_COMUNICACION = 'sin_comunicacion'
export const MINUTOS_SIN_COMUNICACION = 10

export const abrirSinComunicacion = (ctx: Ctx, sistemaId: string, desde: Date) =>
  abrirAlerta(ctx, sistemaId, {
    codigo: SIN_COMUNICACION, clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', tecnico: `Sin telemetría desde ${desde.toISOString()}`,
  }, desde)
