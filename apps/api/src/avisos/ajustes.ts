/** Lo que ha elegido cada quien, leído de la base: las mismas consultas para uno que para cientos. Decide `decidir.ts`. */
import { inArray } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { asignaciones, avisosAjustes, avisosGrupos, avisosGruposSistemas, avisosSistemas, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { decidir, SIN_ELEGIR, type Decision, type DeUnSistema, type Grupo, type Suyas } from './decidir.ts'

export async function cargarSuyas(ctx: Ctx, usuarios: string[]): Promise<Map<string, Suyas>> {
  if (!usuarios.length) return new Map()
  const ajustes = await ctx.bd.select().from(avisosAjustes).where(inArray(avisosAjustes.usuarioId, usuarios))
  const propias = await ctx.bd.select().from(avisosSistemas).where(inArray(avisosSistemas.usuarioId, usuarios))
  const grupos = await ctx.bd.select().from(avisosGrupos).where(inArray(avisosGrupos.usuarioId, usuarios)).orderBy(avisosGrupos.creado, avisosGrupos.id)
  const listas = grupos.filter((g) => g.de === 'lista').map((g) => g.id)
  const miembros = Map.groupBy(listas.length ? await ctx.bd.select().from(avisosGruposSistemas).where(inArray(avisosGruposSistemas.grupoId, listas)) : [], (x) => x.grupoId)

  const porUsuario = <T extends { usuarioId: string }>(L: T[]) => Map.groupBy(L, (x) => x.usuarioId)
  const A = new Map(ajustes.map((x) => [x.usuarioId, x])), P = porUsuario(propias), G = porUsuario(grupos)
  return new Map(usuarios.map((u) => {
    const a = A.get(u)
    return [u, {
      general: a?.general ?? null, mios: a?.mios ?? null, noche: a ? a.noche : SIN_ELEGIR.noche, pausa: a?.pausa ?? null,
      sistemas: new Map((P.get(u) ?? []).map((x) => [x.sistemaId, { regla: x.regla, mio: x.mio }])),
      grupos: (G.get(u) ?? []).map((g): Grupo => ({
        id: g.id, nombre: g.nombre, regla: g.regla,
        criterio: g.de === 'lista' ? { de: 'lista', sistemas: (miembros.get(g.id) ?? []).map((x) => x.sistemaId) }
          : { de: 'filtro', ...(g.tipo && { tipo: g.tipo }), ...(g.provincia && { provincia: g.provincia }), ...(g.tecnicoId && { tecnicoId: g.tecnicoId }) },
      })),
    }]
  }))
}

/** Lo que miran los filtros, de todos los sistemas: dos consultas. */
async function cargarSistemas(ctx: Ctx): Promise<Map<string, DeUnSistema>> {
  const filas = await ctx.bd.select({ id: sistemas.id, tipo: sistemas.tipo, provincia: sistemas.provincia }).from(sistemas)
  const atienden = Map.groupBy(await ctx.bd.select().from(asignaciones), (x) => x.sistemaId)
  return new Map(filas.map((s) => [s.id, { ...s, tecnicos: (atienden.get(s.id) ?? []).map((x) => x.tecnicoId) }]))
}

export interface Decisor {
  /** Si es de la gente con la que se cargó: de los demás no se sabe el papel. */
  conoce(usuarioId: string): boolean
  de(usuarioId: string, sistemaId: string | null): Decision
  suyas(usuarioId: string): Suyas
}

/** Carga de una vez lo de toda `gente`; preguntar después no cuesta consultas. */
export async function decisor(ctx: Ctx, gente: { id: string; rol: Api.Rol }[]): Promise<Decisor> {
  const elegido = await cargarSuyas(ctx, gente.map((u) => u.id))
  const conFiltro = [...elegido.values()].some((s) => s.grupos.some((g) => g.criterio.de === 'filtro'))
  const S = conFiltro ? await cargarSistemas(ctx) : new Map<string, DeUnSistema>()
  const rol = new Map(gente.map((u) => [u.id, u.rol])), hechas = new Map<string, Decision>()
  const suyas = (usuarioId: string) => elegido.get(usuarioId) ?? SIN_ELEGIR
  return {
    suyas,
    conoce: (usuarioId) => rol.has(usuarioId),
    de(usuarioId, sistemaId) {
      const k = `${usuarioId}|${sistemaId}`
      let d = hechas.get(k)
      if (!d) hechas.set(k, (d = decidir(rol.get(usuarioId)!, suyas(usuarioId), sistemaId ? S.get(sistemaId) ?? { id: sistemaId } : null)))
      return d
    },
  }
}
