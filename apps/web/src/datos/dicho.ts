import { reloj } from './modelo.ts'

/**
 * Lo que se le dice al cliente además del día, igual que en `packages/agenda` (`tiempo.ts`): un tramo de ese día. Aquí en horas; allí, en minutos.
 * Lo normal es no decir nada más que el día: entonces es nulo.
 */
export interface Tramo { desde: number; hasta: number }
export const MANANA: Tramo = { desde: 0, hasta: 12 }, TARDE: Tramo = { desde: 12, hasta: 24 }
/** «≈ 10 am» vale de 9 a 11. */
export const alrededor = (h: number): Tramo => { const m = Math.round(h * 2) / 2; return { desde: m - 1, hasta: m + 1 } }
/** Cuando el cliente exige una hora: ese cuarto de hora. */
export const enPunto = (h: number): Tramo => ({ desde: h, hasta: h + 0.25 })
/** «por la mañana», «≈ 10 am», «a las 10 am», «de 8 am a 11 am». */
export const enPalabras = (t: Tramo) => {
  const es = (q: Tramo) => t.desde === q.desde && t.hasta === q.hasta, largo = t.hasta - t.desde, h = (x: number) => reloj(x, false)
  return es(MANANA) ? 'por la mañana' : es(TARDE) ? 'por la tarde' : largo === 2 ? `≈ ${h(t.desde + 1)}` : largo === 0.25 ? `a la${/^1\D/.test(h(t.desde)) ? '' : 's'} ${h(t.desde)}` : `de ${h(t.desde)} a ${h(t.hasta)}`
}
