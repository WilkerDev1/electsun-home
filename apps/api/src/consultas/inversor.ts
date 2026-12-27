/**
 * El inversor que contesta. Si pasa a ser otro, los contadores dejan de seguir a los de antes y lo que aquel tenía
 * abierto se cierra; si no es el de la ficha, se avisa hasta que coincidan.
 */
import { and, eq, isNull, like, ne, or } from 'drizzle-orm'
import type { MsgEquipo } from '@electsun/contratos'
import { alertas, linkInversores, links, relevos, sistemas, type IdentidadInversor } from '../bd/esquema.ts'
import { abrirAlerta, cerrarAlerta } from '../alertas.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { inversoresDe, nombreDe, perfilDe } from './equipos.ts'
import { esElInstalado, posibles } from './escaneo.ts'
import { marcarDia } from './historia.ts'
import { adoptar, plantaDe, revisarPlanta } from './planta.ts'
import { nombreEquipo, perfilDeRegistros } from './vivo.ts'

export const EQUIPO_DISTINTO = 'equipo.distinto'

const plano = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Lo que no se leyó no cuenta como diferencia; el texto del modelo cambia entre lecturas y no basta. */
const esOtro = (a: IdentidadInversor, b: IdentidadInversor) =>
  (!!a.perfil && !!b.perfil && a.perfil !== b.perfil) || (!!a.serie && !!b.serie && a.serie !== b.serie) || (!!a.marca && !!b.marca && plano(a.marca) !== plano(b.marca))

export async function anotarInversor(ctx: Ctx, sistemaId: string, dice: MsgEquipo, ts: Date, linkId: string): Promise<void> {
  const canal = dice.idModbus ?? 0
  const nuevo: IdentidadInversor = { perfil: dice.perfil, marca: dice.marca, modelo: dice.modelo, serie: dice.serie }
  if (!Object.values(nuevo).some(Boolean)) return
  const junto = (antes: IdentidadInversor | null) => Object.fromEntries(Object.entries(nuevo).map(([k, v]) => [k, v ?? antes?.[k as keyof IdentidadInversor] ?? null])) as unknown as IdentidadInversor
  const p = await plantaDe(ctx, sistemaId)
  if (p.inversores.length > 1) {
    // Cada Link, con el suyo. Mientras no se sepa cuál es, no hay con qué compararlo.
    const l = p.links.find((x) => x.link.linkId === linkId && x.canal === canal)
    if (!l?.inversorId) return
    const suya = and(eq(linkInversores.linkId, linkId), eq(linkInversores.canal, canal))
    const [fila] = await ctx.bd.select({ visto: linkInversores.visto }).from(linkInversores).where(suya), previo = fila?.visto ?? null, otro = !!previo && esOtro(previo, nuevo)
    await ctx.bd.update(linkInversores).set({ visto: otro ? nuevo : junto(previo) }).where(suya)
    if (!otro) return
    await ctx.bd.insert(relevos).values({ sistemaId, ts, antes: previo, despues: nuevo, puesto: l.puesto })
    return marcarDia(ctx, sistemaId, ts)
  }
  // En la ficha hay uno y en el cable varios: el de la ficha es el que se cuenta. Turnar las series sería ver un cambio a cada rato.
  const contado = p.links.find((x) => x.inversorId) ?? p.links[0]
  if (canal && contado && (contado.link.linkId !== linkId || contado.canal !== canal)) return
  const [s] = await ctx.bd.select({ visto: sistemas.inversorVisto }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const antes = s?.visto ?? null
  if (antes && esOtro(antes, nuevo)) {
    await ctx.bd.insert(relevos).values({ sistemaId, ts, antes, despues: nuevo })
    await ctx.bd.update(sistemas).set({ inversorVisto: nuevo }).where(eq(sistemas.id, sistemaId))
    // Las alarmas de códigos del aparato que se fue no las va a cerrar nadie; las del nuevo llegarán solas.
    const abiertas = await ctx.bd.select({ codigo: alertas.codigo }).from(alertas).where(and(
      eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta), or(like(alertas.codigo, 'alarma.%'), like(alertas.codigo, 'falla.%'), like(alertas.codigo, 'sistema.%'))))
    for (const a of abiertas) await cerrarAlerta(ctx, sistemaId, a.codigo, ts)
    marcarDia(ctx, sistemaId, ts)
  } else {
    await ctx.bd.update(sistemas).set({ inversorVisto: junto(antes) }).where(eq(sistemas.id, sistemaId))
  }
}

type Link = typeof links.$inferSelect
/** El inversor que va a leer: el que se dijo, el único, o el que tiene la serie que contesta. Nulo: hay varios y no se sabe. */
export async function inversorQueLee(ctx: Ctx, sistemaId: string, l: Pick<Link, 'linkId' | 'equipo'>, dicho?: string, canal = 0): Promise<string | null> {
  const hay = inversoresDe(await perfilDe(ctx, sistemaId))
  if (dicho && !hay.some((i) => i.id === dicho)) throw new ErrorHttp(400, 'inversor_desconocido', 'Ese inversor no es de este sistema.')
  const suyo = dicho ?? (hay.length === 1 ? hay[0]!.id : hay.find((i) => i.serie && i.serie === l.equipo?.serie)?.id) ?? null
  const [otro] = suyo ? await ctx.bd.select().from(linkInversores).where(and(eq(linkInversores.inversorId, suyo), or(ne(linkInversores.linkId, l.linkId), ne(linkInversores.canal, canal)))) : []
  if (!otro) return suyo
  if (dicho) throw new ErrorHttp(409, 'inversor_con_link', 'Ese inversor ya lo lee otro equipo. Quítalo primero.')
  return null
}
/** Sin saber cuál, se queda como estuviera si sigue siendo de este sistema. */
export async function ponerInversor(ctx: Ctx, linkId: string, inversorId: string | null, canal = 0): Promise<void> {
  if (!inversorId) return
  const [antes] = await ctx.bd.select({ id: linkInversores.inversorId }).from(linkInversores).where(and(eq(linkInversores.linkId, linkId), eq(linkInversores.canal, canal)))
  if (antes?.id === inversorId) return
  await ctx.bd.insert(linkInversores).values({ linkId, canal, inversorId }).onConflictDoUpdate({ target: [linkInversores.linkId, linkInversores.canal], set: { inversorId, visto: null } })
  const [l] = await ctx.bd.select({ sistemaId: links.sistemaId }).from(links).where(eq(links.linkId, linkId))
  if (!l?.sistemaId) return
  if (!antes) await adoptar(ctx, l.sistemaId, linkId, canal)
  await revisarPlanta(ctx, l.sistemaId)
}

/** Abre o cierra el aviso de «el equipo detectado no es el registrado» según la ficha de ahora. */
export async function revisarEquipoDetectado(ctx: Ctx, sistemaId: string): Promise<void> {
  const todos = (await perfilDe(ctx, sistemaId)).equipos.filter((e) => e.tipo === 'inversor')
  const de = (nombre: string | null, serie: string | null) => [nombre, serie && `serie ${serie}`].filter(Boolean).join(', ') || 'sin identificar'
  // Cada Link frente a su inversor; si no se sabe cuál lee, basta con que sea alguno.
  const distintos = (await plantaDe(ctx, sistemaId)).links.flatMap(({ link: { equipo: dice }, inversorId }) => {
    const suyo = todos.length > 1 ? todos.find((i) => i.id === inversorId) : undefined, inversores = suyo ? [suyo] : todos
    const candidatos = dice ? posibles(dice, perfilDeRegistros(dice.perfil), {}) : []
    const coincide = !dice || (!dice.marca && !dice.modelo && !dice.serie) || !inversores.length
      || inversores.some((i) => esElInstalado(dice, i, candidatos) !== false && !(i.serie && dice.serie && i.serie !== dice.serie))
    return coincide ? [] : [`Detectado: ${de(nombreEquipo(dice), dice!.serie)}. En la ficha: ${inversores.map((i) => de(nombreDe(i), i.serie)).join(' / ')}.`]
  })
  if (!distintos.length) return cerrarAlerta(ctx, sistemaId, EQUIPO_DISTINTO, ctx.ahora())
  const tecnico = distintos.join(' ')
  await abrirAlerta(ctx, sistemaId, { codigo: EQUIPO_DISTINTO, clase: 'equipo', gravedad: 'info', asunto: 'aviso_equipo', tecnico }, ctx.ahora())
  // Si ya estaba abierto y ahora contesta otro más, el detalle se pone al día.
  await ctx.bd.update(alertas).set({ tecnico }).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, EQUIPO_DISTINTO), isNull(alertas.hasta)))
}
