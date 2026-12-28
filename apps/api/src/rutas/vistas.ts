/** Las vistas personalizadas: lo mío, lo que la oficina ajusta a un sistema y las plantillas. */
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { Api } from '@electsun/contratos'
import { conserva, disponiblesDe, esDeCliente, esDeSistema, excede, limpia, papelDe, recorta, VISTAS_CLIENTE } from '@electsun/vistas'
import { plantillas, plantillasDeSistema, sistemas, vistasSistema } from '../bd/esquema.ts'
import { deLaOficina, deLaPersona, disponiblesEnAlguno, guardaDeSistema, guardaPersonal, papelDeRol, sinApagadas, vistaGuardada } from '../consultas/vistas.ts'
import { ErrorHttp, noExiste } from '../contexto.ts'
import type { Manejadores, Peticion } from './tipos.ts'

const TOPE_PLANTILLAS = 50
type De = 'miVista' | 'guardarMiVista' | 'vistaSistema' | 'guardarMiVistaSistema' | 'guardarVistaSistema' | 'plantillasVista' | 'crearPlantillaVista' | 'editarPlantillaVista' | 'borrarPlantillaVista' | 'asignarPlantillaVista'
type Cualquiera = Peticion<'miVista'>

/** La vista de la dirección. Al cliente, las de Electsun no le existen. */
function pedida(p: Pick<Cualquiera, 'req' | 'u'>): Api.NombreVista {
  const v = Api.NombreVista.safeParse((p.req.params as { vista?: string }).vista)
  if (!v.success || (p.u.rol === 'cliente' && !esDeCliente(v.data))) throw noExiste()
  return v.data
}
const cambiada = (actual: Api.CapaGuardada | Api.PlantillaVista) => new ErrorHttp(409, 'version_vieja', 'Alguien lo cambió mientras tanto.', undefined, { actual })

/** Lo que llega, sin lo que no vale. Lo que no se puede pedir ver, las medidas ajenas y lo que no cabe se dicen. */
function aceptada(c: Api.Cambios, para: Parameters<typeof limpia>[1]): Api.Cambios {
  const x = limpia(c, para)
  if (x.prohibidas.length) throw new ErrorHttp(403, 'tarjeta_no_disponible', 'Esa tarjeta no se puede poner en lo que ve un cliente.')
  if (x.medidas.length) throw new ErrorHttp(400, 'medida_no_vale', 'Una gráfica mide algo que no se puede ver ahí, o no dice qué medir.')
  const mal = excede(x.cambios)
  if (mal) throw new ErrorHttp(400, mal.codigo, mal.mensaje)
  return x.cambios
}

async function guardaMia(p: Pick<Cualquiera, 'ctx' | 'u' | 'req'>, entrada: { cambios: Api.Cambios; version: number }, sistemaId: string | null): Promise<Api.CapaGuardada> {
  const vista = pedida(p), papel = papelDeRol(p.u.rol)
  if (papelDe(vista) !== papel) throw new ErrorHttp(400, 'vista_ajena', 'Esa vista no es tuya: lo que ve un cliente se ajusta aparte.')
  if (sistemaId && !esDeSistema(vista)) throw noExiste()
  const oficina = await deLaOficina(p.ctx, vista, sistemaId)
  const D = papel === 'cliente' && !sistemaId ? await disponiblesEnAlguno(p.ctx, p.u, vista) : disponiblesDe(vista, papel, [oficina.plantilla?.cambios, oficina.sistema?.cambios])
  let cambios = aceptada(entrada.cambios, { vista, papel, disponibles: D })
  if (papel === 'cliente') {
    // Lo que hoy no ve no le llegó, así que no lo manda de vuelta: se le guarda.
    const antes = await deLaPersona(p.ctx, p.u, vista, sistemaId)
    cambios = conserva(cambios, (sistemaId ? antes.mio! : antes.todos).cambios, sinApagadas(p.ctx, D))
  }
  const r = await guardaPersonal(p.ctx, p.u.id, vista, sistemaId, cambios, entrada.version)
  const visto = (c: Api.CapaGuardada): Api.CapaGuardada => (papel === 'cliente' ? { ...c, cambios: recorta(c.cambios, sinApagadas(p.ctx, D)) } : c)
  if ('capa' in r) return visto(r.capa)
  // La respuesta de la vez anterior se perdió y esto es repetirlo: ya está.
  if (JSON.stringify(Api.Cambios.parse(r.hay.cambios)) === JSON.stringify(Api.Cambios.parse(cambios))) return visto(r.hay)
  throw cambiada(visto(r.hay))
}

const delaPlantilla = (f: typeof plantillas.$inferSelect, de: string[]): Api.PlantillaVista => ({ id: f.id, nombre: f.nombre, vistas: f.vistas, version: f.version, quien: f.quien, cuando: f.cuando.toISOString(), sistemas: de })
const vistasAceptadas = (v: Api.VistasDePlantilla): Api.VistasDePlantilla => Object.fromEntries(VISTAS_CLIENTE.flatMap((vista) => {
  const c = v[vista]
  return c ? [[vista, aceptada(c, { vista, papel: 'admin', oficina: true })]] : []
}))
const sistemasCon = async (p: Pick<Cualquiera, 'ctx'>, id: string) => (await p.ctx.bd.select({ id: plantillasDeSistema.sistemaId }).from(plantillasDeSistema).where(eq(plantillasDeSistema.plantillaId, id))).map((x) => x.id)
const laDe = (p: Pick<Cualquiera, 'req'>) => {
  const id = z.uuid().safeParse((p.req.params as { plantilla?: string }).plantilla)
  if (!id.success) throw noExiste()
  return id.data
}

export const vistasRutas: Manejadores<De> = {
  async miVista(p) {
    return vistaGuardada(p.ctx, p.u, pedida(p), null)
  },
  async guardarMiVista(p) {
    return guardaMia(p, p.entrada, null)
  },
  async vistaSistema(p) {
    const vista = pedida(p)
    if (!esDeSistema(vista)) throw noExiste()
    return vistaGuardada(p.ctx, p.u, vista, p.s)
  },
  async guardarMiVistaSistema(p) {
    return guardaMia(p, p.entrada, p.s.id)
  },
  async guardarVistaSistema(p) {
    const vista = pedida(p)
    if (!esDeCliente(vista)) throw new ErrorHttp(400, 'vista_ajena', 'La oficina ajusta lo que ve el cliente.')
    const r = await guardaDeSistema(p.ctx, p.u, p.s.id, vista, aceptada(p.entrada.cambios, { vista, papel: 'admin', oficina: true }), p.entrada.version)
    if ('hay' in r) throw cambiada(r.hay)
    return r.capa
  },
  async plantillasVista({ ctx }) {
    // Tres consultas, sean trescientos sistemas o tres.
    const [todas, puestas, propias] = await Promise.all([
      ctx.bd.select().from(plantillas).orderBy(asc(plantillas.nombre), asc(plantillas.cuando)),
      ctx.bd.select().from(plantillasDeSistema),
      ctx.bd.select({ sistemaId: vistasSistema.sistemaId, vista: vistasSistema.vista }).from(vistasSistema).where(sql`${vistasSistema.cambios} <> '{}'::jsonb`),
    ])
    const usan = Map.groupBy(puestas, (x) => x.plantillaId)
    return {
      plantillas: todas.map((f) => delaPlantilla(f, (usan.get(f.id) ?? []).map((x) => x.sistemaId))),
      ajustados: [...Map.groupBy(propias, (x) => x.sistemaId)].map(([sistemaId, L]) => ({ sistemaId, vistas: L.map((x) => x.vista) })),
    }
  },
  async crearPlantillaVista({ ctx, u, entrada }) {
    const [n] = await ctx.bd.select({ n: count() }).from(plantillas)
    if (Number(n!.n) >= TOPE_PLANTILLAS) throw new ErrorHttp(409, 'demasiadas', `Como mucho ${TOPE_PLANTILLAS} plantillas.`)
    const [f] = await ctx.bd.insert(plantillas).values({ nombre: entrada.nombre, vistas: vistasAceptadas(entrada.vistas), version: 1, usuarioId: u.id, quien: u.nombre, cuando: ctx.ahora() }).returning()
    return delaPlantilla(f!, [])
  },
  async editarPlantillaVista(p) {
    const { ctx, u, entrada } = p, id = laDe(p)
    const [f] = await ctx.bd.update(plantillas).set({ ...(entrada.nombre && { nombre: entrada.nombre }), ...(entrada.vistas && { vistas: vistasAceptadas(entrada.vistas) }), version: sql`${plantillas.version} + 1`, usuarioId: u.id, quien: u.nombre, cuando: ctx.ahora() })
      .where(and(eq(plantillas.id, id), eq(plantillas.version, entrada.version))).returning()
    if (f) return delaPlantilla(f, await sistemasCon(p, id))
    const [hay] = await ctx.bd.select().from(plantillas).where(eq(plantillas.id, id))
    if (!hay) throw noExiste()
    throw cambiada(delaPlantilla(hay, await sistemasCon(p, id)))
  },
  async borrarPlantillaVista(p) {
    const id = laDe(p)
    return p.ctx.bd.transaction(async (tx) => {
      const usaban = await tx.delete(plantillasDeSistema).where(eq(plantillasDeSistema.plantillaId, id)).returning({ id: plantillasDeSistema.sistemaId })
      const [f] = await tx.delete(plantillas).where(eq(plantillas.id, id)).returning({ id: plantillas.id })
      if (!f) throw noExiste()
      return { sistemas: usaban.length }
    })
  },
  async asignarPlantillaVista({ ctx, u, entrada }) {
    const ids = [...new Set(entrada.sistemas)], plantillaId = entrada.plantillaId
    const hay = await ctx.bd.select({ id: sistemas.id }).from(sistemas).where(inArray(sistemas.id, ids))
    if (hay.length !== ids.length) throw noExiste()
    if (plantillaId === null) return { sistemas: (await ctx.bd.delete(plantillasDeSistema).where(inArray(plantillasDeSistema.sistemaId, ids)).returning({ id: plantillasDeSistema.sistemaId })).length }
    if (!(await ctx.bd.select({ id: plantillas.id }).from(plantillas).where(eq(plantillas.id, plantillaId))).length) throw noExiste()
    const de = { plantillaId, quien: u.nombre, cuando: ctx.ahora() }
    await ctx.bd.insert(plantillasDeSistema).values(ids.map((sistemaId) => ({ sistemaId, ...de }))).onConflictDoUpdate({ target: plantillasDeSistema.sistemaId, set: de })
    return { sistemas: ids.length }
  },
}
