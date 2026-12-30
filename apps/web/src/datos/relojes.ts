/** Los relojes que entran en mi cuenta: verlos, emparejar uno con el código de su pantalla y quitarlo. Sin señal no se puede, y se dice. */
import { useSyncExternalStore } from 'react'
import { conHora, deTs } from '../fuentes/real/adaptar/tiempo.ts'
import { porque } from '../fuentes/real/fuente.ts'
import { leeReloj, oyeReloj } from '../fuentes/real/relojes.ts'
import { ahoraMs, caduca, falloDe, hora, leer, mandar } from '../fuentes/real/tienda.ts'
import { mirando, negar } from '../ui/mirar.ts'

export { ponReloj, type PedidoReloj } from '../fuentes/real/relojes.ts'
export const usePedidoReloj = () => useSyncExternalStore(oyeReloj, leeReloj)

export interface MiReloj { id: string; nombre: string; /** Cuándo se usó por última vez. */ visto: string }
/** Nulo: aún no llega. Un texto: por qué no va a llegar. */
export function misRelojes(): MiReloj[] | string | null {
  const L = leer('misRelojes', {}, 60_000); if (!L) return falloDe('misRelojes')?.message ?? null
  return L.map((r) => ({ id: r.id, nombre: r.nombre, visto: !r.visto ? 'Sin usar todavía' : ahoraMs() - Date.parse(r.visto) < 7_200_000 ? 'En uso' : conHora(deTs(r.visto), hora.dia) }))
}
/** Vuelve a pedir los de la cuenta. */
export const refrescaRelojes = () => caduca('misRelojes')
/** De qué reloj es ese código, sin gastarlo. */
export async function miraReloj(codigo: string): Promise<{ nombre: string } | { mal: string }> {
  try { return { nombre: (await mandar('mirarReloj', { entrada: { codigo } })).nombre } } catch (e) { return { mal: porque(e) } }
}
/** Nulo: entró. */
export async function emparejaReloj(codigo: string): Promise<string | null> {
  if (mirando) { negar(); return null }
  try { await mandar('vincularReloj', { entrada: { codigo } }); caduca('misRelojes'); return null } catch (e) { return porque(e) }
}
export async function quitaReloj(id: string): Promise<string | null> {
  if (mirando) { negar(); return null }
  try { await mandar('quitarReloj', { id }); caduca('misRelojes'); return null } catch (e) { return porque(e) }
}
