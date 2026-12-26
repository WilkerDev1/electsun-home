/**
 * El inversor que contesta. Si pasa a ser otro, los contadores dejan de seguir a los de antes y lo que aquel tenía
 * abierto se cierra; si no es el de la ficha, se avisa hasta que coincidan.
 */
import { and, eq, isNull, like, or } from 'drizzle-orm'
import type { MsgEquipo } from '@electsun/contratos'
import { alertas, links, relevos, sistemas, type IdentidadInversor } from '../bd/esquema.ts'
import { abrirAlerta, cerrarAlerta } from '../alertas.ts'
import type { Ctx } from '../contexto.ts'
import { perfilDe } from './equipos.ts'
import { esElInstalado, posibles } from './escaneo.ts'
import { marcarDia } from './historia.ts'
import { nombreEquipo, perfilDeRegistros } from './vivo.ts'

export const EQUIPO_DISTINTO = 'equipo.distinto'

const plano = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** Lo que no se leyó no cuenta como diferencia; el texto del modelo cambia entre lecturas y no basta. */
const esOtro = (a: IdentidadInversor, b: IdentidadInversor) =>
  (!!a.perfil && !!b.perfil && a.perfil !== b.perfil) || (!!a.serie && !!b.serie && a.serie !== b.serie) || (!!a.marca && !!b.marca && plano(a.marca) !== plano(b.marca))

export async function anotarInversor(ctx: Ctx, sistemaId: string, dice: MsgEquipo, ts: Date): Promise<void> {
  const nuevo: IdentidadInversor = { perfil: dice.perfil, marca: dice.marca, modelo: dice.modelo, serie: dice.serie }
  if (!Object.values(nuevo).some(Boolean)) return
  const [s] = await ctx.bd.select({ visto: sistemas.inversorVisto }).from(sistemas).where(eq(sistemas.id, sistemaId))
  const antes = s?.visto ?? null
  if (antes && esOtro(antes, nuevo)) {
    await ctx.bd.insert(relevos).values({ sistemaId, ts, antes, despues: nuevo })
    await ctx.bd.update(sistemas).set({ inversorVisto: nuevo }).where(eq(sistemas.id, sistemaId))
    // Las alarmas de códigos del aparato que se fue no las va a cerrar nadie; las del nuevo llegarán solas.
    const abiertas = await ctx.bd.select({ codigo: alertas.codigo }).from(alertas).where(and(
      eq(alertas.sistemaId, sistemaId), isNull(alertas.hasta), or(like(alertas.codigo, 'alarma.%'), like(alertas.codigo, 'falla.%'), like(alertas.codigo, 'sistema.%'))))
    for (const a of abiertas) await cerrarAlerta(ctx, sistemaId, a.codigo, ts)
    await marcarDia(ctx, sistemaId, ts)
  } else {
    const junto = Object.fromEntries(Object.entries(nuevo).map(([k, v]) => [k, v ?? antes?.[k as keyof IdentidadInversor] ?? null])) as unknown as IdentidadInversor
    await ctx.bd.update(sistemas).set({ inversorVisto: junto }).where(eq(sistemas.id, sistemaId))
  }
}

/** Abre o cierra el aviso de «el equipo detectado no es el registrado» según la ficha de ahora. */
export async function revisarEquipoDetectado(ctx: Ctx, sistemaId: string): Promise<void> {
  const [l] = await ctx.bd.select({ equipo: links.equipo }).from(links).where(eq(links.sistemaId, sistemaId))
  const dice = l?.equipo
  const inversores = (await perfilDe(ctx, sistemaId)).equipos.filter((e) => e.tipo === 'inversor')
  const candidatos = dice ? posibles(dice, perfilDeRegistros(dice.perfil), {}) : []
  const coincide = !dice || (!dice.marca && !dice.modelo && !dice.serie) || !inversores.length
    || inversores.some((i) => esElInstalado(dice, i, candidatos) !== false && !(i.serie && dice.serie && i.serie !== dice.serie))
  if (coincide) return cerrarAlerta(ctx, sistemaId, EQUIPO_DISTINTO, ctx.ahora())
  const de = (nombre: string | null, serie: string | null) => [nombre, serie && `serie ${serie}`].filter(Boolean).join(', ') || 'sin identificar'
  const tecnico = `Contesta: ${de(nombreEquipo(dice), dice!.serie)}. En la ficha: ${inversores.map((i) => de(`${i.marca} ${i.modelo}`, i.serie)).join(' / ')}.`
  await abrirAlerta(ctx, sistemaId, { codigo: EQUIPO_DISTINTO, clase: 'equipo', gravedad: 'info', asunto: 'aviso_equipo', tecnico }, ctx.ahora())
  // Si ya estaba abierto y ahora contesta otro más, el detalle se pone al día.
  await ctx.bd.update(alertas).set({ tecnico }).where(and(eq(alertas.sistemaId, sistemaId), eq(alertas.codigo, EQUIPO_DISTINTO), isNull(alertas.hasta)))
}
