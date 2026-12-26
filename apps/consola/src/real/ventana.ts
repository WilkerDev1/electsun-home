import type { Rato } from './leido'

/** El tramo del día que se está viendo, en horas. Las cuentas son las de `docs/rediseno/prototipo/src/graficas/ventana.ts`: sirven igual para el dedo, la rueda y el teclado. */
export type Ventana = [number, number]
export const DIA: Ventana = [0, 24]
/** Lo más cerca que se llega. Lo guardado son medias de cinco minutos: en una hora caben doce. */
export const MINIMO = 1
export const esDia = (v: Ventana) => v[0] <= 0.01 && v[1] >= 23.99
/** Dentro del día y nunca más corta que el mínimo; si se sale por un lado, se corre, no se encoge. */
export function sujeta([a, b]: Ventana): Ventana { const t = Math.min(24, Math.max(MINIMO, b - a)), i = Math.min(24 - t, Math.max(0, (a + b) / 2 - t / 2)); return [i, i + t] }
/** Acerca (`f` > 1) o aleja sin mover la hora `en`, que es la que hay debajo del dedo o del ratón. */
export function acerca([a, b]: Ventana, f: number, en: number): Ventana { const t = Math.min(24, Math.max(MINIMO, (b - a) / f)), i = Math.min(24 - t, Math.max(0, en - ((en - a) / (b - a || 1)) * t)); return [i, i + t] }
export const corre = ([a, b]: Ventana, d: number): Ventana => { const t = b - a, i = Math.min(24 - t, Math.max(0, a + d)); return [i, i + t] }
/** Con dos dedos: cada hora se queda debajo del dedo que la tocó. `u`: dónde está cada dedo ahora, de 0 a 1 a lo ancho. */
export function pellizca([h1, h2]: [number, number], [u1, u2]: [number, number]): Ventana {
  const d = Math.abs(u2 - u1) < 0.02 ? 0.02 * Math.sign(u2 - u1 || h2 - h1 || 1) : u2 - u1, t = Math.min(24, Math.max(MINIMO, Math.abs((h2 - h1) / d))), i = Math.min(24 - t, Math.max(0, (h1 + h2) / 2 - ((u1 + u2) / 2) * t))
  return [i, i + t]
}
/** Cada cuánto se escribe una hora para que no se toquen. */
export const cadaHora = (v: Ventana, ancho: number) => [0.25, 0.5, 1, 2, 3, 6].find((q) => (q / (v[1] - v[0])) * ancho >= (q % 1 ? 66 : 46)) ?? 6
/**
 * Con qué se abre: el día entero, o el tramo leído si es corto y no viene de la medianoche, que es lo que pasa el día en que se pone el
 * sistema. `inicio`: la medianoche, en milisegundos.
 */
export function inicial(p: readonly Rato[], inicio: number): Ventana {
  const hora = (q: Rato | undefined) => (q ? (q.t * 1000 - inicio) / 3_600_000 : 0), con = p.filter((q) => q.pv !== null || q.carga !== null || q.red !== null), a = hora(con[0]), z = hora(con.at(-1))
  if (a < 0.5 || z - a > 6) return DIA
  const aire = Math.max(0.12, (z - a) * 0.07)
  return sujeta([Math.floor((a - aire) * 4) / 4, Math.min(24, Math.ceil((z + aire) * 4) / 4)])
}
