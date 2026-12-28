/** Alertas: eventos del Link y reglas propias. Una abierta por código, con inicio y fin. */
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm'
import { encendida, type Api, type Funcion, type MsgEvento } from '@electsun/contratos'
import { alertas, equipos, sistemas, strings, ultimos, ultimosInversor, type Afectado } from './bd/esquema.ts'
import { porRehacer, type Ctx } from './contexto.ts'
import { calleSegun, DE_INVERSOR, MUCHOS, textoAlerta, vaPorSuCuenta } from './dominio/situacion.ts'
import { corriente, CON_SU_TEXTO, daAlgo, DE_CAMPO, entradasDe, GRUPO_SIN_VER, INVERSOR_CALLADO, INVERSOR_FLOJO, muertas, STRING_FLOJO, textoGrupos } from './dominio/entradas.ts'
import { diaLocal } from './dominio/tiempo.ts'
import { nuncaVistas, stringsCaidos } from './consultas/caidos.ts'
import { esSuModo, sueltoDesde } from './consultas/suelto.ts'
import { perfilDe } from './consultas/equipos.ts'
import { plantaDe, type Planta } from './consultas/planta.ts'
import { momentoDe } from './consultas/situacion.ts'

export type Alerta = typeof alertas.$inferSelect
type Nueva = Pick<Alerta, 'codigo' | 'clase' | 'gravedad' | 'asunto' | 'tecnico'> & Partial<Pick<Alerta, 'titulo' | 'detalle' | 'accion' | 'strings' | 'afectados'>>

/** Cada corte de un apagón por separado; el que sigue abierto termina cuando termine la alerta. */
export const episodiosDe = (a: Pick<Alerta, 'episodios' | 'desde' | 'hasta'>): { desde: Date; hasta: Date | null }[] =>
  (a.episodios ?? [[a.desde.toISOString(), null]]).map(([d, h]) => ({ desde: new Date(d), hasta: h ? new Date(h) : a.hasta }))

/** El instante desde el que se cuenta una alerta: las abiertas hablan de lo que pasa ahora. */
export interface Momento { s: Api.Situacion; zona: string; momento: Date; escena: Api.Escena }

/** Un calentamiento es un solo aviso, lo diga la temperatura medida o el inversor con sus propios códigos. */
const CALOR: Partial<Record<Api.Asunto, 'equipo' | 'bateria'>> = { inversor_caliente: 'equipo', bateria_caliente: 'bateria' }
const PESO = { info: 1, aviso: 2, critica: 3 } as const
export const SIN_CORRIENTE = ' · Sin corriente: '
/** El aviso que sale de las lecturas, sin esperar a que el equipo diga nada. */
export const STRING_CAIDO = 'string_sin_corriente'
/** El inversor va por su cuenta habiendo calle. */
export const SUELTO = 'red.suelto'
/** Lo que el inversor dice de la calle sin decir de qué se trata: no se le pone nombre. */
const DE_LA_CALLE = 'red.aviso'
/** Después de cada apagón el inversor espera unos cinco minutos antes de volver: hasta aquí es lo normal. */
const ESPERA_VOLVER_MS = 10 * 60_000
/** Los que juntan en un solo aviso lo que cuentan varios. */
const suma = (a: { asunto: Api.Asunto; codigo: string }) => a.asunto in CALOR || a.codigo === SUELTO || a.codigo === DE_LA_CALLE
const iguales = (a: string[], b: string[] | null) => !!b && a.length === b.length && a.every((x) => b.includes(x))

/** Lo que ve cada rol: el cliente nunca recibe el texto del fabricante. */
/** Las de antes guardaron la hora en crudo dentro del texto, y ya la dice `desde`. */
export const sinSello = (t: string | null) => t && t.replace(/ desde \d{4}-\d\d-\d\dT[\d:.]+Z$/, '')
export function alertaApi(a: Alerta, rol: Api.Rol, ahora: Momento): Api.Alerta {
  // Se escribe al leerla, también la pasada: el edificio se puede cambiar después.
  const t = textoAlerta(a, ahora.escena, a.hasta ? undefined : ahora, rol !== 'cliente') ?? a
  // El del contrato no pasa por los textos de la situación: a Electsun no se le dice «tu contrato».
  const titulo = a.asunto === 'contrato' && rol !== 'cliente' ? 'Contrato por vencer' : t.titulo
  // Las fechas solo se miran si se repitió: con miles de alertas en una tabla, formatearlas es lo que más pesa.
  const veces = a.veces > 1 ? ` ${a.veces} veces${diaLocal(a.desde, ahora.zona) === diaLocal(ahora.momento, ahora.zona) ? ' hoy' : ''}` : ''
  // Con un consejo que seguir, no se puede decir además «no tienes que hacer nada».
  // De cuáles, si hay varios inversores y el texto no los nombra ya.
  const quienes = !a.afectados || CON_SU_TEXTO.has(a.codigo) || a.strings?.length ? '' : `: ${nombrar((a.hasta ? a.afectados : a.afectados.filter((x) => !x.hasta)).map((x) => x.nombre), 'inversores')}`
  const accion = !(a.asunto in CALOR) ? t.accion : a.gravedad === 'critica' ? 'contactar' : 'esperar'
  return {
    id: a.id, codigo: a.codigo, asunto: a.asunto, gravedad: a.gravedad, titulo: titulo + quienes + veces, detalle: t.detalle, accion,
    tecnico: rol === 'cliente' ? null : sinSello(a.tecnico),
    desde: a.desde.toISOString(), hasta: a.hasta?.toISOString() ?? null,
    ...(a.afectados && { afectados: a.afectados.map(({ tecnico: _, fuentes: __, ...x }) => x) }),
    ...(a.golpe && { golpe: a.golpe }),
  }
}

/** Los que siguen así, de un aviso de varios inversores. */
export const abiertos = (a: Pick<Alerta, 'afectados'>) => a.afectados?.filter((x) => !x.hasta)
/** Los strings anotados de los que nunca ha llegado nada, según los avisos abiertos: por su nombre o, con varios inversores, por su id. */
export const sinVer = (activas: Pick<Alerta, 'codigo' | 'hasta' | 'strings' | 'afectados'>[]): string[] => activas.filter((a) => a.codigo === GRUPO_SIN_VER && !a.hasta).flatMap((a) => abiertos(a)?.flatMap((x) => x.strings.map((s) => s.id)) ?? a.strings ?? [])
export const sinVerDe = async (ctx: Ctx, sistemaId: string): Promise<string[]> => sinVer(await alertasActivas(ctx, sistemaId))
/** Lo que está por confirmar no se le enseña al cliente. */
export const leToca = (a: { codigo: string; asunto?: string }, rol: Api.Rol, apagadas: ReadonlySet<Funcion>): boolean =>
  (a.asunto !== 'contrato' || encendida('planes', apagadas)) && (rol !== 'cliente' || !DE_CAMPO.has(a.codigo))

export const alertasActivas = (ctx: Ctx, sistemaId: string) =>
  ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta))).orderBy(desc(alertas.desde))

export async function emitirAlerta(ctx: Ctx, a: Alerta) {
  porRehacer(ctx).add(a.sistemaId)
  if (!ctx.vivo.escuchado(a.sistemaId)) return
  const momento = await momentoDe(ctx, a.sistemaId), para = (rol: Api.Rol) => alertaApi(a, rol, momento)
  ctx.vivo.emitir(a.sistemaId, { event: 'alerta', data: para('tecnico'), para })
}

/** El que vuelve a estar mal se suma a los que ya hubo ese día, y su texto cambia con él. */
const conOtros = (ultima: Alerta, nueva: Nueva): Partial<Alerta> => (!nueva.afectados ? {} : {
  afectados: porNombre([...(ultima.afectados ?? []).filter((x) => !nueva.afectados!.some((y) => y.inversorId === x.inversorId)), ...nueva.afectados]),
  ...(nueva.titulo && { titulo: nueva.titulo, detalle: nueva.detalle }),
})

/** `fuente` distingue quién sostiene una alerta que puede venir por varios caminos. */
export async function abrirAlerta(ctx: Ctx, sistemaId: string, nueva: Nueva, desde: Date, fuente?: string): Promise<void> {
  const [ultima] = await ctx.bd.select().from(alertas)
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, nueva.codigo))).orderBy(desc(alertas.desde)).limit(1)
  const fuentes = fuente ? [fuente] : []
  if (ultima && !ultima.hasta) {
    const cambios: Partial<Alerta> = {}
    if (fuente && !ultima.fuentes.includes(fuente)) cambios.fuentes = [...ultima.fuentes, fuente]
    // Al calentamiento ya abierto se le suma lo que añada el otro que lo cuenta, y manda el más grave.
    if (suma(ultima) && nueva.tecnico && !ultima.tecnico?.includes(nueva.tecnico) && cambios.fuentes) cambios.tecnico = [ultima.tecnico, nueva.tecnico].filter(Boolean).join(' · ')
    if (ultima.asunto in CALOR && PESO[nueva.gravedad] > PESO[ultima.gravedad]) cambios.gravedad = nueva.gravedad
    // Qué string es puede saberse una lectura más tarde, y puede caer otro.
    if (nueva.strings?.length && (nueva.codigo === STRING_CAIDO ? !iguales(nueva.strings, ultima.strings) : !ultima.strings?.length)) {
      cambios.strings = nueva.strings
      cambios.tecnico = nueva.tecnico
    }
    if (!Object.keys(cambios).length) return
    const [a] = await ctx.bd.update(alertas).set(cambios).where(eq(alertas.id, ultima.id)).returning()
    if (cambios.tecnico || cambios.gravedad || cambios.strings) await emitirAlerta(ctx, a!)
    return
  }
  // Se dio por resuelto y sigue, contado desde la misma hora: es el mismo aviso, que vuelve a estar abierto.
  if (ultima && nueva.clase !== 'red' && desde.getTime() === ultima.desde.getTime()) {
    const [a] = await ctx.bd.update(alertas).set({ hasta: null, fuentes, reabierta: ultima.reabierta + 1, ...conOtros(ultima, nueva) }).where(eq(alertas.id, ultima.id)).returning()
    return emitirAlerta(ctx, a!)
  }
  // Lo que se va y vuelve el mismo día es un solo hecho con su número de veces, no un aviso en cada vuelta.
  if (ultima) {
    const [s] = await ctx.bd.select({ zona: sistemas.zonaHoraria }).from(sistemas).where(eq(sistemas.id, sistemaId))
    if (diaLocal(ultima.desde, s!.zona) === diaLocal(desde, s!.zona)) {
      // Un evento reenviado que ya se contó no suma. Fuera de la calle, un silencio puede empezar justo donde acabó el otro.
      if (desde < ultima.hasta! || (nueva.clase === 'red' && desde.getTime() === ultima.hasta!.getTime())) return
      const episodios: [string, string | null][] = [
        ...episodiosDe(ultima).map((e): [string, string | null] => [e.desde.toISOString(), e.hasta?.toISOString() ?? null]), [desde.toISOString(), null],
      ]
      // De la calle solo cambia la cuenta. De lo demás vale cómo está ahora, no lo más grave que llegó a estar.
      const ahora: Partial<Alerta> = nueva.clase === 'red' ? {} : { asunto: nueva.asunto, gravedad: nueva.gravedad, tecnico: nueva.tecnico, strings: nueva.strings ?? null, ...conOtros(ultima, nueva) }
      const [a] = await ctx.bd.update(alertas).set({ ...ahora, hasta: null, veces: ultima.veces + 1, reabierta: ultima.reabierta + 1, fuentes, episodios }).where(eq(alertas.id, ultima.id)).returning()
      return emitirAlerta(ctx, a!)
    }
  }
  const texto = textoAlerta({ ...nueva, asunto: nueva.asunto }) ?? { titulo: nueva.titulo!, detalle: nueva.detalle!, accion: nueva.accion ?? 'contactar' as const }
  const episodios: [string, string | null][] | null = nueva.asunto === 'apagon' ? [[desde.toISOString(), null]] : null
  const [a] = await ctx.bd.insert(alertas).values({ ...nueva, ...texto, sistemaId, desde, fuentes, episodios }).onConflictDoNothing().returning()
  if (a) await emitirAlerta(ctx, a)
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
  for (const a of await ctx.bd.update(alertas).set({ hasta }).where(abierta).returning()) await emitirAlerta(ctx, a)
}

/** El inversor contestó, o se sabe que duerme: lo de la comunicación ya pasó. */
export async function cerrarComunicacion(ctx: Ctx, sistemaId: string, hasta: Date): Promise<void> {
  const abiertas = await ctx.bd.update(alertas).set({ hasta })
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.clase, 'comunicacion'), ne(alertas.codigo, INVERSOR_CALLADO), isNull(alertas.hasta))).returning()
  for (const a of abiertas) await emitirAlerta(ctx, a)
}

// ── Con varios inversores: un aviso por causa, con la lista de a cuáles les pasa ──
/** De quién se habla. `puesto`, donde está guardado lo suyo. */
export interface Suyo { inversorId: string; nombre: string; puesto: string }
type Deuno = Pick<Afectado, 'strings' | 'diferencia'>

/** Los inversores se llaman como en el dibujo: por su orden en la ficha. */
export const nombresDeInversores = (p: Pick<Planta, 'inversores'>): Suyo[] => p.inversores.map((i, k) => ({ inversorId: i.id, nombre: `Inversor ${k + 1}`, puesto: i.puesto }))
/** Uno o dos, por su nombre; más, cuántos son. */
const nombrar = (nombres: string[], que: string) => (nombres.length > 2 ? `${nombres.length} ${que}` : nombres.join(' y '))
/** El 2 antes que el 10. */
const porNombre = (L: Afectado[]) => L.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
const porciento = (x: number) => `${Math.round(Math.abs(x) * 100)} %`

/** Lo que dice el aviso según a quién le pasa ahora. */
function resumirAfectados(codigo: string, L: Afectado[]): Partial<Alerta> {
  const S = L.flatMap((x) => x.strings.map((s) => ({ nombre: `${x.nombre}${DE_INVERSOR}${s.nombre}`, dif: x.diferencia }))), nombres = S.map((s) => s.nombre), quienes = nombrar(L.map((x) => x.nombre), 'inversores')
  const cuales = nombres.length > MUCHOS ? `${nombres.length} strings` : nombres.join(', ')
  const dif = Math.min(0, ...L.map((x) => x.diferencia ?? 0)), menos = `${L.length > 1 || S.length > 1 ? 'hasta ' : ''}un ${porciento(dif)} menos`, da = (n: number) => (n > 1 ? 'dan' : 'da')
  const propio = codigo === STRING_FLOJO ? { titulo: `${cuales} ${da(S.length)} ${menos} que los iguales`, detalle: `${nombres.length > MUCHOS ? `${nombres.join(', ')}. ` : ''}Puede ser sombra, suciedad o una conexión.` }
    : codigo === INVERSOR_FLOJO ? { titulo: `${quienes} ${da(L.length)} ${menos} que los demás`, detalle: `${L.length > 2 ? `${L.map((x) => x.nombre).join(', ')}. ` : ''}Con los mismos paneles y a las mismas horas.` }
    : codigo === INVERSOR_CALLADO ? { titulo: `${quienes} sin comunicación`, detalle: 'Los demás sí responden. Lo que produzca no está en el total.' }
    : codigo === GRUPO_SIN_VER ? { titulo: `De ${cuales} no se ha leído nada nunca`, detalle: 'Sin tensión ni corriente desde la primera lectura. Comprueba si está conectado o corrige lo anotado.' } : {}
  return { ...propio, strings: nombres.length ? nombres : null, tecnico: L.flatMap((x) => (x.tecnico ? [`${x.nombre}: ${x.tecnico}`] : [])).join(' · ') || null }
}

/** De uno en uno: dos inversores que se calientan a la vez se suman a la misma lista en vez de pisarse, también al abrirla. */
const deUnoEnUno = <T>(ctx: Ctx, sistemaId: string, hacer: (ctx: Ctx) => Promise<T>): Promise<T> => ctx.bd.transaction(async (bd) => {
  await bd.execute(sql`select pg_advisory_xact_lock(hashtext(${`avisos:${sistemaId}`}))`)
  return hacer({ ...ctx, bd })
})

/** Abre el aviso de esa causa, o suma a este inversor al que ya está abierto. */
export async function abrirDeUno(ctx: Ctx, sistemaId: string, quien: Pick<Suyo, 'inversorId' | 'nombre'> & Partial<Deuno>, nueva: Nueva, desde: Date, fuente = 'lectura'): Promise<void> {
  const yo: Afectado = { inversorId: quien.inversorId, nombre: quien.nombre, strings: quien.strings ?? [], tecnico: nueva.tecnico, fuentes: [fuente], desde: desde.toISOString(), hasta: null, ...(quien.diferencia !== undefined && { diferencia: quien.diferencia }) }
  const r = await deUnoEnUno(ctx, sistemaId, async (tx) => {
    const { bd } = tx, [a] = await bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, nueva.codigo), isNull(alertas.hasta))).for('update')
    if (!a) return void (await abrirAlerta(tx, sistemaId, { ...nueva, ...resumirAfectados(nueva.codigo, [yo]), afectados: [yo] }, desde))
    const L = a.afectados ?? [], previo = L.find((x) => x.inversorId === yo.inversorId && !x.hasta)
    const mio = previo ? { ...yo, desde: previo.desde, fuentes: [...new Set([...previo.fuentes, fuente])], strings: yo.strings.length ? yo.strings : previo.strings, tecnico: previo.tecnico && !yo.strings.length ? previo.tecnico : yo.tecnico } : yo
    if (previo && JSON.stringify({ ...previo, tecnico: null }) === JSON.stringify({ ...mio, tecnico: null })) return null
    const lista = previo ? L.map((x) => (x === previo ? mio : x)) : porNombre([...L.filter((x) => x.inversorId !== yo.inversorId), mio])
    const [b] = await bd.update(alertas).set({ afectados: lista, ...resumirAfectados(a.codigo, lista.filter((x) => !x.hasta)), ...(PESO[nueva.gravedad] > PESO[a.gravedad] && { gravedad: nueva.gravedad }) }).where(eq(alertas.id, a.id)).returning()
    return previo && !quien.strings ? null : b!
  })
  if (r) await emitirAlerta(ctx, r)
}

/** A este ya no le pasa. El aviso se cierra cuando no le pasa a ninguno. Con `fuente`, solo si no lo sostiene otra. */
export async function cerrarDeUno(ctx: Ctx, sistemaId: string, inversorId: string, codigo: string, hasta: Date, fuente?: string): Promise<void> {
  const r = await deUnoEnUno(ctx, sistemaId, async ({ bd }) => {
    const [a] = await bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, codigo), isNull(alertas.hasta))).for('update')
    const yo = a?.afectados?.find((x) => x.inversorId === inversorId && !x.hasta)
    if (!a || !yo) return null
    const quedan = fuente ? yo.fuentes.filter((f) => f !== fuente) : [], lista = a.afectados!.map((x) => (x !== yo ? x : quedan.length ? { ...x, fuentes: quedan } : { ...x, hasta: hasta.toISOString() })), siguen = lista.filter((x) => !x.hasta)
    const [b] = await bd.update(alertas).set({ afectados: lista, ...(siguen.length ? resumirAfectados(codigo, siguen) : { hasta }) }).where(eq(alertas.id, a.id)).returning()
    return quedan.length ? null : b!
  })
  if (r) await emitirAlerta(ctx, r)
}

/** Los avisos que se llevan por inversor. Los de la calle, la batería baja y la ficha son del sistema. */
const DEL_SISTEMA = new Set(['bateria_baja', 'equipo.distinto', GRUPO_SIN_VER])
/**
 * Cambió qué inversores hay. Lo que estaba abierto de cuando había uno es de `primero`; lo de uno que ya no está, se cierra.
 */
export async function repartirAvisos(ctx: Ctx, sistemaId: string, p: Planta, primero: string | null): Promise<void> {
  const I = nombresDeInversores(p), suyo = I.find((i) => i.puesto === primero)
  for (const a of await alertasActivas(ctx, sistemaId)) {
    for (const x of abiertos(a) ?? []) if (!I.some((i) => i.inversorId === x.inversorId)) await cerrarDeUno(ctx, sistemaId, x.inversorId, a.codigo, ctx.ahora())
    if (a.afectados || !suyo || I.length < 2 || !['equipo', 'bateria'].includes(a.clase) || DEL_SISTEMA.has(a.codigo)) continue
    const S = a.strings?.length ? (await cadenasDe(ctx, sistemaId)).filter((s) => a.strings!.includes(s.nombre)).map(({ id, nombre }) => ({ id, nombre })) : []
    const yo: Afectado = { inversorId: suyo.inversorId, nombre: suyo.nombre, strings: S, tecnico: a.tecnico, fuentes: a.fuentes.length ? a.fuentes : ['lectura'], desde: a.desde.toISOString(), hasta: null }
    await ctx.bd.update(alertas).set({ afectados: [yo], ...resumirAfectados(a.codigo, [yo]) }).where(eq(alertas.id, a.id))
  }
}

function asuntoDe(e: MsgEvento): Api.Asunto {
  if (e.asunto !== 'otro') return e.asunto
  if (e.tipo === 'red' || e.clase === 'red') return e.codigo === 'sin_red' ? 'apagon' : 'aviso_equipo'
  if (e.tipo === 'comunicacion' || e.clase === 'comunicacion') return 'sin_conexion'
  return e.gravedad === 'critica' ? 'falla_equipo' : 'aviso_equipo'
}

/** ¿Las medidas de ese momento decían que sí había luz de la calle? */
async function habiaCalle(ctx: Ctx, sistemaId: string, ts: Date): Promise<boolean> {
  const [u] = await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const cerca = Object.entries(u?.v ?? {}).filter(([, [, t]]) => Math.abs(t - ts.getTime()) < 60_000)
  return calleSegun(Object.fromEntries(cerca.map(([k, [v]]) => [k, v]))) === true
}

const cadenasDe = (ctx: Ctx, sistemaId: string) =>
  ctx.bd.select({ id: strings.id, inversorId: strings.inversorId, mppt: strings.mppt, nombre: strings.nombre }).from(strings).where(eq(strings.sistemaId, sistemaId)).orderBy(strings.mppt, strings.nombre)
/** Solo las entradas con strings: una libre marca cero sin que le pase nada. */
const mpptsDe = (cadenas: { mppt: number }[]) => [...new Set(cadenas.map((c) => c.mppt))].sort((a, b) => a - b)
const nombresDe = (cadenas: { mppt: number; nombre: string }[], mppts: number[]) => mppts.flatMap((m) => cadenas.filter((c) => c.mppt === m).map((c) => c.nombre))

/** Qué strings no dan corriente en lo que el equipo midió junto a su aviso. De `quien`, si hay varios inversores. */
async function stringsSinCorriente(ctx: Ctx, sistemaId: string, ts: Date, quien?: Suyo): Promise<{ id: string; nombre: string }[]> {
  const [u] = quien ? await ctx.bd.select({ v: ultimosInversor.valores }).from(ultimosInversor).where(and(eq(ultimosInversor.sistemaId, sistemaId), eq(ultimosInversor.puesto, quien.puesto)))
    : await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const cerca = Object.fromEntries(Object.entries(u?.v ?? {}).filter(([, [, t]]) => Math.abs(t - ts.getTime()) < 10 * 60_000).map(([k, [v]]) => [k, v]))
  const cadenas = (await cadenasDe(ctx, sistemaId)).filter((c) => !quien || c.inversorId === quien.inversorId)
  // Del que nunca se ha visto ya habla su propio aviso: el inversor no se queja de él.
  const nunca = await sinVerDe(ctx, sistemaId)
  const caidas = muertas(cerca, mpptsDe(cadenas))
  return cadenas.filter((c) => caidas.includes(c.mppt) && !nunca.includes(c.nombre) && !nunca.includes(c.id))
}

/**
 * Lo anotado frente a lo que se lee: un grupo de paneles del que no ha llegado nada desde el primer día no se ha caído, o no
 * está conectado o no existe. Se cierra al corregir lo anotado o cuando aparece. Una entrada libre no es de nadie.
 */
export async function revisarGrupos(ctx: Ctx, sistemaId: string, ts = ctx.ahora()): Promise<void> {
  const entradas = entradasDe(await perfilDe(ctx, sistemaId)), p = await plantaDe(ctx, sistemaId)
  if (p.inversores.length > 1) {
    for (const i of nombresDeInversores(p)) await revisarGruposDe(ctx, sistemaId, i, ts)
    // De cuando había uno, que hablaba de todos.
    for (const a of await alertasActivas(ctx, sistemaId)) if (a.codigo === GRUPO_SIN_VER && !a.afectados) await cerrarAlerta(ctx, sistemaId, GRUPO_SIN_VER, ts)
    return
  }
  const x = await nuncaVistas(ctx, sistemaId, entradas.map((e) => e.mppt), ts)
  if (!x) return cerrarAlerta(ctx, sistemaId, GRUPO_SIN_VER, ts)
  const cadenas = await cadenasDe(ctx, sistemaId)
  const dice = {
    ...textoGrupos(entradas, x.mppts), strings: nombresDe(cadenas, x.mppts),
    tecnico: x.mppts.map((m) => `Entrada ${m} con ${x.conTension.includes(m) ? '0 V y ' : ''}0 A`).join(' · '),
  }
  await abrirAlerta(ctx, sistemaId, { codigo: GRUPO_SIN_VER, clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', accion: 'ninguna', ...dice }, x.desde)
  // Si ya estaba abierto y lo anotado cambió, se pone al día.
  await ctx.bd.update(alertas).set(dice).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, GRUPO_SIN_VER), isNull(alertas.hasta)))
}

/** Lo mismo, de los strings de un inversor. */
async function revisarGruposDe(ctx: Ctx, sistemaId: string, quien: Suyo, ts: Date): Promise<void> {
  const cadenas = (await cadenasDe(ctx, sistemaId)).filter((c) => c.inversorId === quien.inversorId), x = await nuncaVistas(ctx, sistemaId, mpptsDe(cadenas), ts, quien.puesto)
  if (!x) return cerrarDeUno(ctx, sistemaId, quien.inversorId, GRUPO_SIN_VER, ts)
  const S = cadenas.filter((c) => x.mppts.includes(c.mppt)).map(({ id, nombre }) => ({ id, nombre }))
  await abrirDeUno(ctx, sistemaId, { ...quien, strings: S }, {
    codigo: GRUPO_SIN_VER, clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', accion: 'ninguna', tecnico: x.mppts.map((m) => `Entrada ${m} con ${x.conTension.includes(m) ? '0 V y ' : ''}0 A`).join(' · '),
  }, x.desde)
}

/** Lo de la lectura de un inversor, cuando hay varios: su temperatura, la de su batería y sus strings. */
export async function evaluarInversor(ctx: Ctx, sistemaId: string, quien: Suyo, valores: Record<string, number | string>, ts: Date): Promise<void> {
  const activas = await alertasActivas(ctx, sistemaId), mio = (codigo: string) => abiertos(activas.find((a) => a.codigo === codigo) ?? { afectados: null })?.find((x) => x.inversorId === quien.inversorId)
  if (mio(INVERSOR_CALLADO)) await cerrarDeUno(ctx, sistemaId, quien.inversorId, INVERSOR_CALLADO, ts)
  for (const r of REGLAS) {
    const v = valores[r.clave], yo = mio(r.codigo)
    if (typeof v !== 'number') continue
    if (v >= r.abre && !yo?.fuentes.includes('lectura')) await abrirDeUno(ctx, sistemaId, quien, { codigo: r.codigo, clase: r.clase, gravedad: 'aviso', asunto: r.codigo, tecnico: `${r.clave} = ${v} (umbral ${r.abre})` }, ts)
    else if (v <= r.cierra && yo) await cerrarDeUno(ctx, sistemaId, quien.inversorId, r.codigo, ts, 'lectura')
  }

  // De noche, o sin medidas por entrada, no se sabe nada: lo abierto se queda como está.
  if (!Object.keys(valores).some((k) => /^pv\.\d+\.corriente$/.test(k) && Number(valores[k]) >= 1)) return
  const cadenas = (await cadenasDe(ctx, sistemaId)).filter((c) => c.inversorId === quien.inversorId), mppts = mpptsDe(cadenas)
  if (mio(GRUPO_SIN_VER)?.strings.some((s) => { const c = cadenas.find((x) => x.id === s.id); return !c || daAlgo(valores, c.mppt) })) await revisarGruposDe(ctx, sistemaId, quien, ts)
  const propia = mio(STRING_CAIDO), siguen = cadenas.filter((c) => propia?.strings.some((s) => s.id === c.id) && (corriente(valores, c.mppt) ?? 0) < 0.5)
  if (propia && !siguen.length) return cerrarDeUno(ctx, sistemaId, quien.inversorId, STRING_CAIDO, ts)
  // De los que da por caídos otro aviso, del propio equipo o de los que nunca se vieron, no se abre este. Uno flojo sí puede caerse.
  const dicho = new Set(activas.filter((a) => a.codigo !== STRING_FLOJO).flatMap((a) => abiertos(a)?.flatMap((x) => x.strings.map((s) => s.id)) ?? []))
  const nuevas = muertas(valores, mppts).filter((m) => cadenas.some((c) => c.mppt === m && !dicho.has(c.id)))
  const caidos = nuevas.length ? await stringsCaidos(ctx, sistemaId, mppts, ts, quien.puesto) : null
  const nunca = caidos ? (await nuncaVistas(ctx, sistemaId, mppts, ts, quien.puesto))?.mppts ?? [] : []
  if (nunca.length) await revisarGruposDe(ctx, sistemaId, quien, ts)
  const caidas = caidos?.mppts.filter((m) => nuevas.includes(m) && !nunca.includes(m)) ?? [], S = cadenas.filter((c) => siguen.includes(c) || caidas.includes(c.mppt)).map(({ id, nombre }) => ({ id, nombre }))
  if (!S.length || (propia && iguales(S.map((s) => s.id), propia.strings.map((s) => s.id)))) return
  await abrirDeUno(ctx, sistemaId, { ...quien, strings: S }, { codigo: STRING_CAIDO, clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', tecnico: 'Corriente 0 A' }, await sinRepisar(ctx, sistemaId, STRING_CAIDO, caidos?.desde ?? ts, ts))
}

/** Volvió y se ha vuelto a ir: cuenta desde después de lo ya contado. */
export async function sinRepisar(ctx: Ctx, sistemaId: string, codigo: string, desde: Date, ahora: Date): Promise<Date> {
  const [antes] = await ctx.bd.select({ hasta: alertas.hasta }).from(alertas).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, codigo))).orderBy(desc(alertas.desde)).limit(1)
  return antes?.hasta && desde <= antes.hasta ? ahora : desde
}

/**
 * El string que lleva media hora de sol sin dar corriente: de este aviso salen el caso de la ficha, la lista, la campana y
 * la frase del sistema. Si el equipo ya lo dice con el suyo, no se abre otro.
 */
async function vigilarStrings(ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date): Promise<void> {
  // De noche, o sin medidas por entrada, no se sabe nada: lo abierto se queda como está.
  if (!Object.keys(valores).some((k) => /^pv\.\d+\.corriente$/.test(k) && Number(valores[k]) >= 1)) return
  const cadenas = await cadenasDe(ctx, sistemaId)
  const mppts = mpptsDe(cadenas)
  const abiertas = (await alertasActivas(ctx, sistemaId)).filter((a) => a.strings?.length)
  const propia = abiertas.find((a) => a.codigo === STRING_CAIDO)
  const grupo = abiertas.find((a) => a.codigo === GRUPO_SIN_VER)
  if (grupo?.strings!.some((n) => !cadenas.some((c) => c.nombre === n && !daAlgo(valores, c.mppt)))) await revisarGrupos(ctx, sistemaId, ts)
  const vuelve = (nombre: string) => cadenas.some((c) => c.nombre === nombre && (corriente(valores, c.mppt) ?? 0) >= 0.5)
  // Uno que ya no está en la ficha, por cambiarle el nombre o quitarlo, tampoco lo sostiene.
  const siguen = propia?.strings!.filter((n) => cadenas.some((c) => c.nombre === n) && !vuelve(n)) ?? []
  if (propia && !siguen.length) return cerrarAlerta(ctx, sistemaId, STRING_CAIDO, ts, 'lectura')

  const dicho = new Set(abiertas.flatMap((a) => a.strings!))
  const nuevas = muertas(valores, mppts).filter((m) => nombresDe(cadenas, [m]).some((n) => !dicho.has(n)))
  // Mirar la media hora de atrás cuesta: solo cuando hay algo que aún no dice ningún aviso.
  const caidos = nuevas.length ? await stringsCaidos(ctx, sistemaId, mppts, ts) : null
  // El que nunca estuvo de pie no se ha caído: tiene su propio aviso.
  const nunca = caidos ? (await nuncaVistas(ctx, sistemaId, mppts, ts))?.mppts ?? [] : []
  if (nunca.length) await revisarGrupos(ctx, sistemaId, ts)
  const todos = [...new Set([...siguen, ...nombresDe(cadenas, caidos?.mppts.filter((m) => nuevas.includes(m) && !nunca.includes(m)) ?? [])])]
  if (!todos.length || (propia && iguales(todos, propia.strings))) return
  let desde = propia?.desde ?? caidos!.desde
  if (!propia) {
    const [antes] = await ctx.bd.select({ hasta: alertas.hasta }).from(alertas)
      .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, STRING_CAIDO))).orderBy(desc(alertas.desde)).limit(1)
    // Volvió y se ha vuelto a ir: cuenta desde después de lo ya contado.
    if (antes?.hasta && desde <= antes.hasta) desde = ts
  }
  await abrirAlerta(ctx, sistemaId, {
    codigo: STRING_CAIDO, clase: 'equipo', gravedad: 'aviso', asunto: 'aviso_equipo', strings: todos,
    tecnico: `Corriente 0 A${SIN_CORRIENTE}${todos.join(', ')}`,
  }, desde, 'lectura')
}

/**
 * La luz volvió antes que internet: la primera lectura cerró el apagón con la hora de ella, y después llega de la cola del
 * Link a qué hora volvió de verdad.
 */
async function corregirVuelta(ctx: Ctx, sistemaId: string, ts: Date): Promise<void> {
  const [a] = await ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, 'red.apagon'))).orderBy(desc(alertas.desde)).limit(1)
  if (!a?.hasta || ts >= a.hasta) return
  const episodios = episodiosDe(a), ultimo = episodios.at(-1)!
  // De uno anterior ya se supo cuándo acabó.
  if (ts <= ultimo.desde) return
  const [x] = await ctx.bd.update(alertas).set({
    hasta: ts, episodios: episodios.map((e, i) => [e.desde.toISOString(), i === episodios.length - 1 ? null : e.hasta!.toISOString()]),
  }).where(eq(alertas.id, a.id)).returning()
  await emitirAlerta(ctx, x!)
}

/** `quien`: con varios inversores, el que lo manda. */
export async function deEvento(ctx: Ctx, sistemaId: string, e: MsgEvento, quien?: Suyo): Promise<void> {
  const origen = `${e.tipo}.${e.codigo}`
  const ts = new Date(e.ts)
  const asunto = asuntoDe(e)
  const tecnico = `${e.codigo}: ${e.texto}`
  // El inversor, el Link y la lectura cuentan lo mismo de la calle: una sola alerta.
  if (asunto === 'apagon' || asunto === 'voltaje_calle') {
    const codigo = asunto === 'apagon' ? 'red.apagon' : 'red.voltaje'
    if (!e.activo) {
      if (asunto === 'apagon') await corregirVuelta(ctx, sistemaId, ts)
      return cerrarAlerta(ctx, sistemaId, codigo, ts, origen)
    }
    if (asunto === 'apagon' && (await habiaCalle(ctx, sistemaId, ts))) return
    await abrirAlerta(ctx, sistemaId, { codigo, clase: 'red', gravedad: 'info', asunto, tecnico }, ts, origen)
    if (asunto === 'apagon') await cerrarAlerta(ctx, sistemaId, SUELTO, ts)
    return
  }
  // De la calle, sin decir qué: la frecuencia, las fases o algo sin documentar. No es el voltaje.
  if (asunto === 'aviso_equipo' && (e.tipo === 'red' || e.clase === 'red')) {
    // Antes caía ahí: lo que siga abierto por este aviso se suelta en cuanto el Link lo repite.
    await cerrarAlerta(ctx, sistemaId, 'red.voltaje', ts, origen)
    if (!e.activo) {
      await cerrarAlerta(ctx, sistemaId, SUELTO, ts, origen)
      return cerrarAlerta(ctx, sistemaId, DE_LA_CALLE, ts, origen)
    }
    // Si ya se sabe que va suelto, es lo mismo contado por el inversor: lo sostiene, no abre otro.
    const suelto = (await alertasActivas(ctx, sistemaId)).some((a) => a.codigo === SUELTO)
    return abrirAlerta(ctx, sistemaId, { codigo: suelto ? SUELTO : DE_LA_CALLE, clase: 'red', gravedad: suelto ? 'aviso' : 'info', asunto: suelto ? 'suelto_de_calle' : asunto, tecnico }, ts, origen)
  }
  const calor = CALOR[asunto]
  if (calor) {
    // Mismo código que la regla de temperatura: se juntan, y solo se cierra cuando ninguno lo sostiene.
    const nueva: Nueva = { codigo: asunto, clase: calor, gravedad: e.gravedad === 'info' ? 'aviso' : e.gravedad, asunto, tecnico }
    if (quien) return e.activo ? abrirDeUno(ctx, sistemaId, quien, nueva, ts, origen) : cerrarDeUno(ctx, sistemaId, quien.inversorId, asunto, ts, origen)
    if (!e.activo) return cerrarAlerta(ctx, sistemaId, asunto, ts, origen)
    return abrirAlerta(ctx, sistemaId, nueva, ts, origen)
  }
  if (!e.activo) return quien ? cerrarDeUno(ctx, sistemaId, quien.inversorId, origen, ts) : cerrarAlerta(ctx, sistemaId, origen, ts)
  const clase = asunto === 'sin_conexion' ? 'comunicacion' : e.clase === 'bateria' || asunto === 'bateria_sin_lectura' ? 'bateria' : 'equipo'
  const caidos = clase === 'equipo' ? await stringsSinCorriente(ctx, sistemaId, ts, quien) : [], cuales = caidos.map((c) => c.nombre)
  if (quien) {
    await abrirDeUno(ctx, sistemaId, { ...quien, ...(caidos.length && { strings: caidos.map(({ id, nombre }) => ({ id, nombre })) }) }, { codigo: origen, clase, gravedad: asunto === 'sin_conexion' ? 'aviso' : e.gravedad, asunto, tecnico }, ts, origen)
    // Lo que ya decían las lecturas pasa a ser este aviso del equipo.
    if (caidos.length) await cerrarDeUno(ctx, sistemaId, quien.inversorId, STRING_CAIDO, ctx.ahora())
    return
  }
  const nueva: Nueva = {
    codigo: origen, clase, gravedad: asunto === 'sin_conexion' ? 'aviso' : e.gravedad, asunto,
    tecnico: cuales.length ? tecnico + SIN_CORRIENTE + cuales.join(', ') : tecnico, strings: cuales.length ? cuales : null,
  }
  if (cuales.length && (await absorber(ctx, sistemaId, nueva))) return
  await abrirAlerta(ctx, sistemaId, nueva, ts)
}

/** Lo que ya decían las lecturas pasa a ser este aviso del equipo: una situación, un aviso. */
async function absorber(ctx: Ctx, sistemaId: string, nueva: Nueva): Promise<boolean> {
  const abiertas = await alertasActivas(ctx, sistemaId)
  const propia = abiertas.find((a) => a.codigo === STRING_CAIDO && a.strings?.some((n) => nueva.strings!.includes(n)))
  if (!propia) return false
  // El equipo ya tenía el suyo abierto: el de las lecturas sobra.
  if (abiertas.some((a) => a.codigo === nueva.codigo)) {
    await cerrarAlerta(ctx, sistemaId, STRING_CAIDO, ctx.ahora())
    return false
  }
  const gravedad = PESO[propia.gravedad] > PESO[nueva.gravedad] ? propia.gravedad : nueva.gravedad
  const [a] = await ctx.bd.update(alertas).set({ ...nueva, gravedad, fuentes: [] }).where(eq(alertas.id, propia.id)).returning()
  await emitirAlerta(ctx, a!)
  return true
}

/** Las temperaturas, con histéresis: se abren en un umbral y se cierran en otro. */
export const REGLAS = [
  { clave: 'bateria.temperatura', abre: 45, cierra: 40, codigo: 'bateria_caliente', clase: 'bateria' },
  { clave: 'inversor.temperatura', abre: 75, cierra: 68, codigo: 'inversor_caliente', clase: 'equipo' },
] as const

/**
 * El inversor que no vuelve a la calle habiéndola. Devuelve si va suelto ahora. Solo habla cuando lleva un rato seguido, y
 * se calla al volver, al irse la luz o cuando deja de poder comprobarse.
 */
async function vigilarSuelto(ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date): Promise<boolean> {
  const va = vaPorSuCuenta(valores)
  if (va === false) {
    // Una sola lectura sin calle puede ser ruido: de eso se ocupa el apagón, que lo cierra.
    if (calleSegun(valores)) await cerrarAlerta(ctx, sistemaId, SUELTO, ts)
    return false
  }
  const abiertas = await alertasActivas(ctx, sistemaId)
  const abierta = abiertas.some((a) => a.codigo === SUELTO)
  if (va === null) {
    if (!abierta || (await sueltoDesde(ctx, sistemaId, ts, 0))) return abierta
    await cerrarAlerta(ctx, sistemaId, SUELTO, ts)
    return false
  }
  if (abierta) return true
  const yaDura = (d: Date | null) => !!d && ts.getTime() - d.getTime() >= ESPERA_VOLVER_MS
  if (await esSuModo(ctx, sistemaId)) return false
  const [antes] = await ctx.bd.select({ hasta: alertas.hasta }).from(alertas)
    .where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, SUELTO))).orderBy(desc(alertas.desde)).limit(1)
  // Lo cerraron hace nada: aunque siga, contaría desde entonces, y mirar atrás en cada lectura frena la de todos.
  if (antes?.hasta && !yaDura(antes.hasta)) return false
  if (!yaDura(await sueltoDesde(ctx, sistemaId, ts, ESPERA_VOLVER_MS))) return false
  let desde = (await sueltoDesde(ctx, sistemaId, ts))!
  // Alguien lo dio por terminado y sigue: cuenta desde después de lo ya contado.
  if (antes?.hasta && desde <= antes.hasta) desde = new Date(antes.hasta.getTime() + 1)
  if (!yaDura(desde)) return false
  // Lo que el inversor ya decía de la calle pasa a sostener este.
  const dicho = abiertas.find((a) => a.codigo === DE_LA_CALLE)
  const medido = `inversor.estado = ${valores['inversor.estado']}, red.tension = ${valores['red.tension']}`
  const nueva: Nueva = { codigo: SUELTO, clase: 'red', gravedad: 'aviso', asunto: 'suelto_de_calle', tecnico: [medido, dicho?.tecnico].filter(Boolean).join(' · ') }
  await abrirAlerta(ctx, sistemaId, nueva, desde, 'lectura')
  if (dicho) {
    for (const f of dicho.fuentes) await abrirAlerta(ctx, sistemaId, { ...nueva, tecnico: null }, desde, f)
    await cerrarAlerta(ctx, sistemaId, DE_LA_CALLE, ts)
  }
  return true
}

/** Lo que dicen las medidas, sin esperar a que el Link lo cuente. `yaFaltaba`: la lectura anterior tampoco tenía calle. `deVarios`: es la suma de varios inversores. */
export async function evaluarReglas(
  ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date, yaFaltaba = false, deVarios = false,
): Promise<void> {
  const [s] = await ctx.bd.select({ tipo: sistemas.tipo }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const aislado = s!.tipo === 'aislado'
  const calle = calleSegun(valores)
  // Suelto, la calle no le sirve a la batería aunque esté.
  const suelto = !aislado && (await vigilarSuelto(ctx, sistemaId, valores, ts))
  const conCalle = !aislado && calle === true
  const sinCalle = aislado || calle === false || suelto

  if (conCalle) await cerrarAlerta(ctx, sistemaId, 'red.apagon', ts)
  // Dos lecturas seguidas: una sola en cero puede ser ruido.
  else if (!aislado && calle === false && yaFaltaba) {
    await abrirAlerta(ctx, sistemaId, { codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', tecnico: `red.tension = ${valores['red.tension']}` }, ts, 'lectura')
    for (const codigo of ['red.voltaje', DE_LA_CALLE, SUELTO]) await cerrarAlerta(ctx, sistemaId, codigo, ts)
  }

  // Con la calle puesta, una batería baja no le quita nada a la casa.
  const soc = valores['bateria.soc']
  if (typeof soc === 'number') {
    const { socBajo } = ctx.config
    if ((conCalle && !suelto) || soc >= socBajo + 10) await cerrarAlerta(ctx, sistemaId, 'bateria_baja', ts)
    else if (sinCalle && soc <= socBajo) {
      const [hay] = await ctx.bd.select({ id: equipos.id }).from(equipos).where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'bateria'), isNull(equipos.retirado))).limit(1)
      if (hay) await abrirAlerta(ctx, sistemaId, { codigo: 'bateria_baja', clase: 'bateria', gravedad: 'aviso', asunto: 'bateria_baja', tecnico: `bateria.soc = ${soc} (umbral ${socBajo})` }, ts)
    }
  }

  // Con varios, eso lo mira cada uno en lo suyo.
  if (deVarios) return
  for (const r of REGLAS) {
    const v = valores[r.clave]
    if (typeof v !== 'number') continue
    if (v >= r.abre) await abrirAlerta(ctx, sistemaId, { codigo: r.codigo, clase: r.clase, gravedad: 'aviso', asunto: r.codigo, tecnico: `${r.clave} = ${v} (umbral ${r.abre})` }, ts, 'lectura')
    else if (v <= r.cierra) await cerrarAlerta(ctx, sistemaId, r.codigo, ts, 'lectura')
  }
  await vigilarStrings(ctx, sistemaId, valores, ts)
}

export const SIN_COMUNICACION = 'sin_comunicacion'
export const MINUTOS_SIN_COMUNICACION = 10

export const abrirSinComunicacion = (ctx: Ctx, sistemaId: string, desde: Date) =>
  abrirAlerta(ctx, sistemaId, {
    codigo: SIN_COMUNICACION, clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', tecnico: 'Sin telemetría',
  }, desde)

/** De varios inversores, a uno no se le oye y a los demás sí. */
export async function abrirCallado(ctx: Ctx, sistemaId: string, linkId: string, desde: Date, canal = 0): Promise<void> {
  const p = await plantaDe(ctx, sistemaId), suyo = p.links.find((l) => l.link.linkId === linkId && l.canal === canal)?.inversorId, quien = nombresDeInversores(p).find((i) => i.inversorId === suyo)
  if (p.inversores.length < 2 || !quien) return
  await abrirDeUno(ctx, sistemaId, quien, { codigo: INVERSOR_CALLADO, clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', accion: 'esperar', tecnico: 'Sin lecturas' }, desde)
}
