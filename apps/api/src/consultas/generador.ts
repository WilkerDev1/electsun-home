/** Lo que hace falta de la instalación anotada para la lectura: por dónde entra la planta eléctrica, si hay pinza en la entrada y si algo cuelga antes. */
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Instalacion } from '@electsun/instalacion'
import { cambiosInstalacion, equipos, sistemas } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import type { Vivo } from '../vivo.ts'
import { leerInstalacion } from './instalacion.ts'

/** `enBorne`: los inversores, por su equipo, a los que llega la planta eléctrica. `suelto`: la casa toma de ella sin pasar por un inversor, y nadie lo mide. */
export interface Generador { enBorne: string[]; suelto: boolean }
/** `pinza`: hay una dibujada, se sepa o no qué inversor la lee. `cuelgaAntes`: algo toma corriente entre el medidor y el inversor, y él no lo ve. */
export interface Anotado extends Generador { pinza: boolean; cuelgaAntes: boolean }

/**
 * Con una transferencia, solo si alguien anotó que está puesta en la planta: sin decirlo se supone que toma de la calle, como hace el
 * paquete. Sin calle, lo que ella dé siempre entra sin medir.
 */
export function porDondeEntra(inst: Pick<Instalacion, 'piezas' | 'cables'>, tipo: 'hibrido' | 'inyeccion' | 'aislado'): Generador {
  const clase = new Map(inst.piezas.map((p) => [p.id, p])), genera = inst.piezas.filter((p) => p.clase === 'generador')
  if (!genera.length) return { enBorne: [], suelto: false }
  /** Hasta dónde se llega desde ahí sin pasar por una transferencia ni por un inversor. */
  const alcanza = (de: string) => {
    const visto = new Set([de])
    for (const x of visto) if (x === de || !['transferencia', 'inversor'].includes(clase.get(x)!.clase)) for (const c of inst.cables) if (c.de === x || c.a === x) visto.add(c.de === x ? c.a : c.de)
    return [...visto].map((x) => clase.get(x)!)
  }
  // En uno de solo inyección lo que saca el inversor es suyo, llegue o no la planta a su borne.
  const alInversor = tipo === 'inyeccion' ? [] : inst.cables.filter((c) => c.puerto === 'generador' && clase.get(c.a)?.clase === 'inversor')
  const enBorne = alInversor.flatMap((c) => clase.get(c.a)!.equipo ?? []), sin = genera.filter((g) => !alInversor.some((c) => alcanza(g.id).some((p) => p.id === c.a)))
  const enElla = inst.piezas.some((t) => t.clase === 'transferencia' && t.posicion && clase.has(t.posicion) && clase.get(t.posicion)!.id !== t.id && desde(inst, t.id, t.posicion).some((x) => clase.get(x)!.clase === 'generador'))
  return { enBorne, suelto: tipo === 'aislado' ? sin.length > 0 : enElla }
}
/** Lo que hay a partir de `a`, sin volver por `t`. */
function desde(inst: Pick<Instalacion, 'cables'>, t: string, a: string): string[] {
  const visto = new Set([t, a])
  for (const x of visto) if (x !== t) for (const c of inst.cables) if (c.de === x || c.a === x) visto.add(c.de === x ? c.a : c.de)
  visto.delete(t)
  return [...visto]
}

const guardados = new WeakMap<Vivo, Map<string, { huella: string; g: Anotado }>>()
/** Nulo: nadie ha anotado nada de esto, que es lo corriente. Rehacer la instalación cuesta, y se pregunta en cada lectura: se guarda hasta que algo cambie. */
export async function anotadoDe(ctx: Ctx, sistemaId: string): Promise<Anotado | null> {
  const [c] = await ctx.bd.select({ n: sql<number>`count(*)::int`, suyos: sql<number>`(count(*) filter (where ${cambiosInstalacion.cambio}::text ~ 'generador|transferencia|pinza|directo'))::int`, ultimo: sql<string | null>`max(${cambiosInstalacion.recibido})::text` })
    .from(cambiosInstalacion).where(eq(cambiosInstalacion.sistemaId, sistemaId))
  if (!c!.suyos) return null
  const E = await ctx.bd.select({ id: equipos.id }).from(equipos).where(and(eq(equipos.sistemaId, sistemaId), isNull(equipos.retirado))).orderBy(equipos.id), [s] = await ctx.bd.select().from(sistemas).where(eq(sistemas.id, sistemaId))
  const huella = [c!.n, c!.ultimo, s!.tipo, ...E.map((e) => e.id)].join('|'), suyos = guardados.get(ctx.vivo) ?? new Map<string, { huella: string; g: Anotado }>()
  guardados.set(ctx.vivo, suyos)
  const ya = suyos.get(sistemaId)
  if (ya?.huella === huella) return ya.g
  const { inst } = await leerInstalacion(ctx, s!), g = { ...porDondeEntra(inst, s!.tipo), pinza: inst.piezas.some((x) => x.clase === 'pinza'), cuelgaAntes: inst.piezas.some((x) => x.clase === 'medidor' && x.directo === false) }
  suyos.set(sistemaId, { huella, g })
  return g
}
