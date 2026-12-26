import { asc, eq } from 'drizzle-orm'
import type { Api } from '@electsun/contratos'
import { fotos, hallazgos, sistemas, usuarios, visitas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import { saludVisita } from '../dominio/salud-visita.ts'
import { avance, type Contexto } from '@electsun/contratos/visita'
import { perfilDe, type Perfil } from './equipos.ts'
import { contactoDe } from './sistemas.ts'
import { lecturaPara } from './vivo.ts'

export type Visita = typeof visitas.$inferSelect

export const contextoDe = (tipo: Api.TipoSistema, p: Perfil): Contexto => ({
  tipo,
  string: p.strings.map((s) => ({ id: s.id, nombre: s.nombre })),
  bateria: p.equipos.filter((e) => e.tipo === 'bateria').map((e) => ({ id: e.id, nombre: `${e.marca} ${e.modelo}` })),
})

export const fotosDe = (ctx: Ctx, visitaId: string) => ctx.bd.select().from(fotos).where(eq(fotos.visitaId, visitaId)).orderBy(asc(fotos.tomada))

export const fotoApi = (f: typeof fotos.$inferSelect): Api.Foto =>
  ({ id: f.id, url: `/api/fotos/${f.id}`, tipo: f.tipo, rotulo: f.rotulo, tomada: f.tomada.toISOString(), sha256: f.sha256, campo: f.campo ?? (f.hallazgoId && `hallazgo:${f.hallazgoId}`) })

export const hallazgoApi = (h: typeof hallazgos.$inferSelect, suyas: (typeof fotos.$inferSelect)[]): Api.Hallazgo => ({
  id: h.id, tipo: h.tipo, severidad: h.severidad, titulo: h.titulo, descripcion: h.descripcion, estado: h.estado,
  fotos: suyas.filter((f) => f.hallazgoId === h.id || (h.campo !== null && f.campo === h.campo)).map(fotoApi),
})

/** La salud de la visita con lo que hay contestado. */
export function calculoDe(p: Perfil, r: Record<string, Api.Respuesta>) {
  const numero = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : null)
  return saludVisita({
    strings: p.strings.map((s) => ({
      clave: `${s.catalogoId}|${s.enSerie}|${s.azimut}|${s.inclinacion}`, wp: s.wp, imp: s.imp, corriente: numero(`string_corriente#${s.id}`),
    })),
    picoKw: numero('pico_potencia'), kwp: p.potenciaKwp, inversorKw: p.inversorKw,
    cielo: typeof r.cielo === 'string' ? r.cielo : null, irradiancia: numero('irradiancia'),
  })
}

/** Lo que se publicará si nadie lo cambia: lo escrito para el cliente y la salud calculada. El cierre usa esto mismo. */
export function propuestaDe(p: Perfil, v: Visita): NonNullable<Api.Visita['propuesta']> {
  const texto = v.respuestas.resumen_cliente
  return { resumen: (typeof texto === 'string' && texto.trim()) || null, salud: (v.saludCalculada ?? calculoDe(p, v.respuestas)).puntaje }
}

/** `rol`: a quién se le cuenta. */
export async function resumenVisita(ctx: Ctx, v: Visita, rol: Api.Rol, perfil?: Perfil): Promise<Api.VisitaResumen> {
  const [s] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, v.sistemaId))
  const [t] = v.tecnicoId ? await ctx.bd.select({ n: usuarios.nombre }).from(usuarios).where(eq(usuarios.id, v.tecnicoId)) : []
  const suyas = await fotosDe(ctx, v.id)
  const portada = suyas.find((f) => f.tipo === 'despues') ?? suyas[0]
  return {
    id: v.id, sistemaId: v.sistemaId, sistema: s!.nombre, sector: s!.sector, tipo: v.tipo, estado: v.estado,
    programada: v.programada.toISOString(), cerrada: v.cerrada?.toISOString() ?? null, tecnico: t?.n ?? null,
    resumen: v.resumen, salud: v.estado === 'cerrada' ? v.salud : (v.saludCalculada?.puntaje ?? null),
    portada: portada ? fotoApi(portada).url : null,
    contacto: await contactoDe(ctx, s!, rol),
    motivo: v.motivo, alertaId: v.alertaId, solicitudId: v.solicitudId, hallazgoId: v.hallazgoId,
    avance: v.estado === 'cerrada' || v.estado === 'pendiente_validacion'
      ? 1
      : avance(v.plantilla, contextoDe(s!.tipo, perfil ?? (await perfilDe(ctx, s!.id))), v.respuestas, suyas.map((f) => f.campo)),
  }
}

export async function detalleVisita(ctx: Ctx, v: Visita, rol: Api.Rol): Promise<Api.Visita> {
  const suyas = await fotosDe(ctx, v.id)
  const encontrados = await ctx.bd.select().from(hallazgos).where(eq(hallazgos.visitaId, v.id))
  return {
    ...(await resumenVisita(ctx, v, rol)),
    plantilla: v.plantilla,
    respuestas: v.respuestas,
    fotos: suyas.map(fotoApi),
    hallazgos: encontrados.map((h) => hallazgoApi(h, suyas)),
    lecturaInversor: v.lectura && lecturaPara(v.lectura, rol),
    cambios: v.cambios,
    proxima: v.proxima,
    propuesta: rol === 'cliente' || v.estado === 'cerrada' || v.estado === 'cancelada' ? null : propuestaDe(await perfilDe(ctx, v.sistemaId), v),
  }
}
