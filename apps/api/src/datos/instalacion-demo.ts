/** La casa híbrida de la demostración con su instalación anotada y dos lecturas del medidor. Todo inventado. */
import { randomUUID } from 'node:crypto'
import { and, asc, eq, gte } from 'drizzle-orm'
import { cambiosInstalacion, diarios, equipos, lecturasMedidor } from '../bd/esquema.ts'
import type { Ctx } from '../contexto.ts'
import type { Que } from '../dominio/instalacion.ts'
import { diaLocal, inicioDia, sumarDias, ZONA } from '../dominio/tiempo.ts'

export async function sembrarInstalacion(ctx: Ctx, x: { sistemaId: string; tecnicoId: string; quien: string; anotada: Date }): Promise<void> {
  const { sistemaId, tecnicoId: usuarioId, quien } = x, [inversor] = await ctx.bd.select().from(equipos).where(and(eq(equipos.sistemaId, sistemaId), eq(equipos.tipo, 'inversor')))
  const lista: Que[] = [
    { que: 'como', datos: { casa: 'toda', generador: 'no', bypass: false, pinza: 'inversor' } },
    { que: 'servicio', datos: { amperios: 100, medicionNeta: true } },
    { que: 'pieza', pieza: 'medidor', datos: { registros: 'dos', directo: true } },
    ...['principal', 'salida', 'breaker-bateria'].map((pieza): Que => ({ que: 'pieza', pieza, datos: { polos: 2 } })),
    { que: 'cable', cable: 'medidor>principal', datos: { material: 'cobre', largoM: 9, va: 'tubo' } },
    { que: 'cable', cable: `breaker-bateria>inversor:${inversor?.id}`, datos: { material: 'cobre', largoM: 2 } },
    { que: 'pieza', pieza: 'protector', datos: { visto: { estado: 'bien', fecha: diaLocal(x.anotada, ZONA) } } },
    // Un circuito que alguien separó de «la casa».
    { que: 'armar', piezas: [{ id: 'breaker-aire', clase: 'breaker', nombre: 'Aire del cuarto', amperios: 20, polos: 2 }, { id: 'aire', clase: 'carga', nombre: 'Aire del cuarto', motor: true }],
      cables: [{ id: 'tablero-casa>breaker-aire', de: 'tablero-casa', a: 'breaker-aire' }, { id: 'breaker-aire>aire', de: 'breaker-aire', a: 'aire', calibre: '12 AWG', material: 'cobre', va: 'tubo' }], quita: [] },
  ]
  await ctx.bd.insert(cambiosInstalacion).values(lista.map((cambio, i) => ({ id: randomUUID(), sistemaId, cambio, cuando: new Date(x.anotada.getTime() + i * 1000), recibido: x.anotada, usuarioId, quien })))

  // La segunda marca lo que contó el inversor y un poco más, que se fue por donde él no ve.
  const hoy = diaLocal(ctx.ahora(), ZONA), [a, b] = [sumarDias(hoy, -20), sumarDias(hoy, -3)] as const
  const dias = (await ctx.bd.select({ dia: diarios.dia, i: diarios.importada, e: diarios.exportada }).from(diarios).where(and(eq(diarios.sistemaId, sistemaId), gte(diarios.dia, a))).orderBy(asc(diarios.dia))).filter((d) => d.dia < b)
  if (dias.length < 17) return
  const suma = (k: 'i' | 'e') => Math.round(dias.reduce((s, d) => s + (d[k] ?? 0), 0))
  await ctx.bd.insert(lecturasMedidor).values([[a, 0, 0], [b, suma('i') + 6, suma('e')]].map(([dia, kwh, entregado]) => {
    const ts = inicioDia(dia as string, ZONA)
    return { id: randomUUID(), sistemaId, ts, kwh: 18_400 + (kwh as number), entregado: 2_150 + (entregado as number), recibido: ts, usuarioId, quien }
  }))
}
