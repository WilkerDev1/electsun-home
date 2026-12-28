import { claveMomento, type EventoL } from '../../datos/alerta.ts'
export const claveDe = (e: EventoL, sistema: string) => claveMomento(e.desde, sistema, e.alerta ?? e.visita)
/** Lo que pasó en ese momento, y lo de antes y lo de después, aunque caiga en el mismo minuto. `L`, del más antiguo al más reciente. Los cambios van con su visita. */
export function vecinos(L: EventoL[], sistema: string, clave: string | undefined, ms: number): { este?: EventoL; antes?: EventoL; luego?: EventoL } {
  const N = L.filter((e) => e.carril !== 'cambios'), aLaVez = N.filter((e) => Math.floor(e.desde / 1000) * 1000 === ms), este = N.find((e) => claveDe(e, sistema) === clave) ?? aLaVez.find((e) => e.g) ?? aLaVez[0], i = este ? N.indexOf(este) : -1
  return este ? { este, antes: N[i - 1], luego: N[i + 1] } : { antes: N.filter((e) => e.desde < ms).at(-1), luego: N.find((e) => e.desde > ms) }
}
