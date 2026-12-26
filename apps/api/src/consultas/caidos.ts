/** Las entradas de paneles que han dejado de dar corriente. Lo usan la regla que abre el aviso y la ficha que lo prueba. */
import { muertas, corriente } from '../dominio/entradas.ts'
import type { Ctx } from '../contexto.ts'
import { cubosEntre, origenActual } from './historia.ts'

const DIA = 86_400_000

/** Sin mezclar: lo emulado no dice nada de lo real. */
export async function delOrigen(ctx: Ctx, sistemaId: string, desde: Date, hasta: Date) {
  const origen = await origenActual(ctx, sistemaId)
  return (await cubosEntre(ctx, sistemaId, desde, hasta)).filter((c) => c.origen === origen)
}

/**
 * Las que llevan al menos media hora de sol sin dar corriente mientras otras sí, y siguen así en lo último que se pudo
 * comparar. Los tramos de noche no dicen nada y se saltan.
 */
export async function stringsCaidos(ctx: Ctx, sistemaId: string, mppts: number[], ahora: Date) {
  if (mppts.length < 2) return null
  const conSol = async (ms: number) => (await delOrigen(ctx, sistemaId, new Date(ahora.getTime() - ms), ahora))
    .filter((c) => mppts.some((m) => (corriente(c.medidas, m) ?? 0) >= 2))
  // Más de un día sin nada que comparar: ya no se sabe cómo está. Y casi siempre no hay ninguna caída: no se mira más atrás.
  const ultimo = (await conSol(DIA)).at(-1)
  if (!ultimo || !muertas(ultimo.medidas, mppts).length) return null
  const semana = await conSol(7 * DIA)
  const caidas: number[] = []
  let desde = ultimo.ts
  for (const m of muertas(ultimo.medidas, mppts)) {
    let n = 0, primero = ultimo.ts
    for (let i = semana.length - 1; i >= 0 && muertas(semana[i]!.medidas, mppts).includes(m); i--) { n++; primero = semana[i]!.ts }
    if (n < 6) continue
    caidas.push(m)
    if (primero < desde) desde = primero
  }
  return caidas.length ? { mppts: caidas, desde, ts: ultimo.ts, medidas: ultimo.medidas as Record<string, number> } : null
}
