/** El monitoreo visto como un equipo más: su ficha, y las órdenes que se le pueden dar (ninguna toca el inversor). */
import { desc, eq } from 'drizzle-orm'
import type { Api, MsgEquipo } from '@electsun/contratos'
import { links, ordenesLink } from '../bd/esquema.ts'
import { ErrorHttp, type Ctx } from '../contexto.ts'
import { calculado, falta, medido } from '../dominio/dato.ts'
import { disponibilidadDe } from './conexion.ts'
import { enlaceDe, linkElegido } from './enlaces.ts'
import { llegadasPorTramos } from './historia.ts'
import { monitoreoDe, perfilDeRegistros } from './vivo.ts'

/** La pieza del juego de imágenes (`packages/escenas/salida/equipos`). */
const IMAGEN = 'electsun-link'

export async function linkDe(ctx: Ctx, sistemaId: string, linkId?: string) {
  const l = await linkElegido(ctx, sistemaId, linkId)
  if (!l) throw new ErrorHttp(409, 'sin_link', 'El sistema no tiene monitoreo.')
  return l
}

/** Cuánto de lo que se comprueba para reconocer el perfil se cumplió. */
function confianzaDe(e: MsgEquipo): Api.DiagnosticoMonitoreo['confianza'] {
  const perfil = perfilDeRegistros(e.perfil)
  const suyo = e.candidatos.find((c) => c.perfil === e.perfil)
  if (!perfil || !suyo) return null
  const maximo = perfil.identificacion.pruebas.reduce((a, p) => a + Math.max(p.puntos, 0), 0)
  const segundo = e.candidatos.filter((c) => c.perfil !== e.perfil).sort((a, b) => b.puntos - a.puntos)[0]
  return {
    valor: calculado(maximo ? Math.min(1, Math.max(0, suyo.puntos / maximo)) : null, 'sin_datos', 3),
    puntos: suyo.puntos, umbral: perfil.identificacion.umbral, segundo: segundo && segundo.puntos > 0 ? segundo : null,
  }
}

export function diagnosticoDe(l: typeof links.$inferSelect): Api.DiagnosticoMonitoreo {
  const x = l.estado, e = l.equipo
  // Lo que es de este momento no se sabe de un equipo que no contesta.
  const ya = l.enLinea ? x : null
  return {
    fase: ya?.fase ?? null,
    via: x?.via ?? null,
    puerto: x?.adaptador?.puerto ?? null,
    chip: x?.adaptador?.chip ?? null,
    baudios: e?.puerto?.baudios ?? null,
    paridad: e?.puerto?.paridad ?? null,
    direccion: e?.puerto?.idModbus ?? null,
    perfil: e?.perfil ? { id: e.perfil, version: e.perfilVersion, marca: e.marca } : null,
    confianza: e ? confianzaDe(e) : null,
    equipo: e ? { marca: e.marca, modelo: e.modelo, serie: e.serie, firmware: e.firmware } : null,
    ritmoS: x?.ritmoS ?? null,
    enCola: ya?.enCola ?? null,
    lecturas: x?.lecturas ? { ...x.lecturas, desde: x.arrancado ?? null } : null,
    respuestaMs: ya?.respuestaMs ?? null,
    otroEquipo: ya?.otroEquipo ?? null,
    ip: x?.ip ?? null,
  }
}

export const ajusteApi = (o: typeof ordenesLink.$inferSelect): Api.AjusteMonitoreo => ({
  id: o.id, pedido: o.pedido.toISOString(), quien: o.quien, accion: o.accion, segundos: o.segundos,
  estado: o.ok === null ? 'pendiente' : o.ok ? 'hecho' : 'fallido', error: o.error,
})

/** Con varios Links y sin decir cuál, la del primero que esté conectado. */
export async function fichaMonitoreo(ctx: Ctx, sistemaId: string, rol: Api.Rol, linkId?: string): Promise<Api.FichaMonitoreo> {
  // No tener monitoreo es normal: la ficha lo dice vacía. El 409 queda para darle órdenes a lo que no está.
  const l = linkId ? await linkElegido(ctx, sistemaId, linkId) : await enlaceDe(ctx, sistemaId)
  if (!l) return {
    sistemaId, monitoreo: null, imagen: IMAGEN, senalDbm: falta('sin_datos'),
    disponibilidad: { fraccion: falta('sin_historia'), desde: null, dias: 0 }, cortes: [], totalCortes: 0, diagnostico: null, ajustes: null,
    llegadas: { intervaloMin: 30, dias: [] },
  }
  const campo = rol !== 'cliente'
  const senal = l.estado?.senal
  return {
    sistemaId,
    monitoreo: await monitoreoDe(ctx, sistemaId, true, linkId),
    imagen: IMAGEN,
    // Una señal de cuando estaba conectado no dice nada de ahora.
    senalDbm: !l.enLinea ? falta('sin_datos') : medido(senal, 'sin_medida', 0),
    ...(await disponibilidadDe(ctx, l)),
    llegadas: await llegadasPorTramos(ctx, sistemaId, l.vinculado ?? l.registradoDesde),
    diagnostico: campo ? diagnosticoDe(l) : null,
    ajustes: campo ? (await ctx.bd.select().from(ordenesLink).where(eq(ordenesLink.sistemaId, sistemaId)).orderBy(desc(ordenesLink.pedido)).limit(20)).map(ajusteApi) : null,
  }
}
