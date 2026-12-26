/** Alertas: eventos del Link y reglas propias. Una abierta por código, con inicio y fin. */
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Api, MsgEvento } from '@electsun/contratos'
import { alertas, equipos, sistemas, strings, ultimos } from './bd/esquema.ts'
import { porRehacer, type Ctx } from './contexto.ts'
import { calleSegun, textoAlerta, vaPorSuCuenta } from './dominio/situacion.ts'
import { corriente, daAlgo, entradasDe, GRUPO_SIN_VER, muertas, textoGrupos } from './dominio/entradas.ts'
import { diaLocal } from './dominio/tiempo.ts'
import { nuncaVistas, stringsCaidos } from './consultas/caidos.ts'
import { esSuModo, sueltoDesde } from './consultas/suelto.ts'
import { perfilDe } from './consultas/equipos.ts'
import { momentoDe } from './consultas/situacion.ts'

export type Alerta = typeof alertas.$inferSelect
type Nueva = Pick<Alerta, 'codigo' | 'clase' | 'gravedad' | 'asunto' | 'tecnico'> & Partial<Pick<Alerta, 'titulo' | 'detalle' | 'accion' | 'strings'>>

/** Cada corte de un apagón por separado; el que sigue abierto termina cuando termine la alerta. */
export const episodiosDe = (a: Pick<Alerta, 'episodios' | 'desde' | 'hasta'>): { desde: Date; hasta: Date | null }[] =>
  (a.episodios ?? [[a.desde.toISOString(), null]]).map(([d, h]) => ({ desde: new Date(d), hasta: h ? new Date(h) : a.hasta }))

/** El instante desde el que se cuenta una alerta: las abiertas hablan de lo que pasa ahora. */
export interface Momento { s: Api.Situacion; zona: string; momento: Date; escena: Api.Escena }

/** Un calentamiento es un solo aviso, lo diga la temperatura medida o el inversor con sus propios códigos. */
const CALOR: Partial<Record<Api.Asunto, 'equipo' | 'bateria'>> = { inversor_caliente: 'equipo', bateria_caliente: 'bateria' }
const PESO = { info: 1, aviso: 2, critica: 3 } as const
const SIN_CORRIENTE = ' · Sin corriente: '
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

/** Los strings anotados de los que nunca ha llegado nada, según los avisos abiertos. */
export const sinVer = (activas: Pick<Alerta, 'codigo' | 'hasta' | 'strings'>[]): string[] => activas.filter((a) => a.codigo === GRUPO_SIN_VER && !a.hasta).flatMap((a) => a.strings ?? [])
export const sinVerDe = async (ctx: Ctx, sistemaId: string): Promise<string[]> => sinVer(await alertasActivas(ctx, sistemaId))
/** Lo que está por confirmar no se le enseña al cliente. */
export const leToca = (a: { codigo: string }, rol: Api.Rol): boolean => rol !== 'cliente' || a.codigo !== GRUPO_SIN_VER

export const alertasActivas = (ctx: Ctx, sistemaId: string) =>
  ctx.bd.select().from(alertas).where(and(eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta))).orderBy(desc(alertas.desde))

async function emitir(ctx: Ctx, a: Alerta) {
  porRehacer(ctx).add(a.sistemaId)
  if (!ctx.vivo.escuchado(a.sistemaId)) return
  const momento = await momentoDe(ctx, a.sistemaId), para = (rol: Api.Rol) => alertaApi(a, rol, momento)
  ctx.vivo.emitir(a.sistemaId, { event: 'alerta', data: para('tecnico'), para })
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
    if (suma(ultima) && nueva.tecnico && !ultima.tecnico?.includes(nueva.tecnico) && cambios.fuentes) cambios.tecnico = [ultima.tecnico, nueva.tecnico].filter(Boolean).join(' · ')
    if (ultima.asunto in CALOR && PESO[nueva.gravedad] > PESO[ultima.gravedad]) cambios.gravedad = nueva.gravedad
    // Qué string es puede saberse una lectura más tarde, y puede caer otro.
    if (nueva.strings?.length && (nueva.codigo === STRING_CAIDO ? !iguales(nueva.strings, ultima.strings) : !ultima.strings?.length)) {
      cambios.strings = nueva.strings
      cambios.tecnico = nueva.tecnico
    }
    if (!Object.keys(cambios).length) return
    const [a] = await ctx.bd.update(alertas).set(cambios).where(eq(alertas.id, ultima.id)).returning()
    if (cambios.tecnico || cambios.gravedad || cambios.strings) await emitir(ctx, a!)
    return
  }
  // Se dio por resuelto y sigue, contado desde la misma hora: es el mismo aviso, que vuelve a estar abierto.
  if (ultima && nueva.clase !== 'red' && desde.getTime() === ultima.desde.getTime()) {
    const [a] = await ctx.bd.update(alertas).set({ hasta: null, fuentes, reabierta: ultima.reabierta + 1 }).where(eq(alertas.id, ultima.id)).returning()
    return emitir(ctx, a!)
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
      const ahora: Partial<Alerta> = nueva.clase === 'red' ? {} : { asunto: nueva.asunto, gravedad: nueva.gravedad, tecnico: nueva.tecnico, strings: nueva.strings ?? null }
      const [a] = await ctx.bd.update(alertas).set({ ...ahora, hasta: null, veces: ultima.veces + 1, reabierta: ultima.reabierta + 1, fuentes, episodios }).where(eq(alertas.id, ultima.id)).returning()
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
  ctx.bd.select({ mppt: strings.mppt, nombre: strings.nombre }).from(strings).where(eq(strings.sistemaId, sistemaId)).orderBy(strings.mppt, strings.nombre)
/** Solo las entradas con strings: una libre marca cero sin que le pase nada. */
const mpptsDe = (cadenas: { mppt: number }[]) => [...new Set(cadenas.map((c) => c.mppt))].sort((a, b) => a - b)
const nombresDe = (cadenas: { mppt: number; nombre: string }[], mppts: number[]) => mppts.flatMap((m) => cadenas.filter((c) => c.mppt === m).map((c) => c.nombre))

/** Qué strings no dan corriente en lo que el equipo midió junto a su aviso. */
async function stringsSinCorriente(ctx: Ctx, sistemaId: string, ts: Date): Promise<string[]> {
  const [u] = await ctx.bd.select({ v: ultimos.valores }).from(ultimos).where(eq(ultimos.sistemaId, sistemaId))
  const cerca = Object.fromEntries(Object.entries(u?.v ?? {}).filter(([, [, t]]) => Math.abs(t - ts.getTime()) < 10 * 60_000).map(([k, [v]]) => [k, v]))
  const cadenas = await cadenasDe(ctx, sistemaId)
  // Del que nunca se ha visto ya habla su propio aviso: el inversor no se queja de él.
  const nunca = await sinVerDe(ctx, sistemaId)
  return nombresDe(cadenas, muertas(cerca, mpptsDe(cadenas))).filter((n) => !nunca.includes(n))
}

/**
 * Lo anotado frente a lo que se lee: un grupo de paneles del que no ha llegado nada desde el primer día no se ha caído, o no
 * está conectado o no existe. Se cierra al corregir lo anotado o cuando aparece. Una entrada libre no es de nadie.
 */
export async function revisarGrupos(ctx: Ctx, sistemaId: string, ts = ctx.ahora()): Promise<void> {
  const entradas = entradasDe(await perfilDe(ctx, sistemaId))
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
  await emitir(ctx, x!)
}

export async function deEvento(ctx: Ctx, sistemaId: string, e: MsgEvento): Promise<void> {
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
    if (!e.activo) return cerrarAlerta(ctx, sistemaId, asunto, ts, origen)
    return abrirAlerta(ctx, sistemaId, { codigo: asunto, clase: calor, gravedad: e.gravedad === 'info' ? 'aviso' : e.gravedad, asunto, tecnico }, ts, origen)
  }
  if (!e.activo) return cerrarAlerta(ctx, sistemaId, origen, ts)
  const clase = asunto === 'sin_conexion' ? 'comunicacion' : e.clase === 'bateria' || asunto === 'bateria_sin_lectura' ? 'bateria' : 'equipo'
  const cuales = clase === 'equipo' ? await stringsSinCorriente(ctx, sistemaId, ts) : []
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
  await emitir(ctx, a!)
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

/** Lo que dicen las medidas, sin esperar a que el Link lo cuente. `yaFaltaba`: la lectura anterior tampoco tenía calle. */
export async function evaluarReglas(
  ctx: Ctx, sistemaId: string, valores: Record<string, number | string>, ts: Date, yaFaltaba = false,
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
    codigo: SIN_COMUNICACION, clase: 'comunicacion', gravedad: 'aviso', asunto: 'sin_conexion', tecnico: `Sin telemetría desde ${desde.toISOString()}`,
  }, desde)
