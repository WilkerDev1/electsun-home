import { N } from '../datos/modelo.ts'
/** El tramo del día que se está viendo, en horas. Puro: sirve igual para el dedo, la rueda, el teclado y, en nativo, dentro del gesto. */
export type Ventana = [number, number]
export const DIA: Ventana = [0, 24]
/** Lo más cerca que se llega: un cuarto de hora son 180 lecturas de cinco segundos. */
export const MINIMO = 0.25
export const esDia = (v: Ventana) => v[0] <= 0.01 && v[1] >= 23.99
/** Dentro del día y nunca más corta que el mínimo; si se sale por un lado, se corre, no se encoge. */
export function sujeta([a, b]: Ventana): Ventana { const t = Math.min(24, Math.max(MINIMO, b - a)), m = (a + b) / 2, i = Math.min(24 - t, Math.max(0, m - t / 2)); return [i, i + t] }
/** Acerca (`f` > 1) o aleja sin mover la hora `en`, que es la que hay debajo del dedo o del ratón. */
export function acerca([a, b]: Ventana, f: number, en: number): Ventana { const t = Math.min(24, Math.max(MINIMO, (b - a) / f)), u = (en - a) / (b - a || 1), i = Math.min(24 - t, Math.max(0, en - u * t)); return [i, i + t] }
export const corre = ([a, b]: Ventana, d: number): Ventana => { const t = b - a, i = Math.min(24 - t, Math.max(0, a + d)); return [i, i + t] }
/** Con dos dedos: cada hora se queda debajo del dedo que la tocó. `u`: dónde está cada dedo ahora, de 0 a 1 a lo ancho. */
export function pellizca([h1, h2]: [number, number], [u1, u2]: [number, number]): Ventana {
  const d = Math.abs(u2 - u1) < 0.02 ? 0.02 * Math.sign(u2 - u1 || h2 - h1 || 1) : u2 - u1, t = Math.min(24, Math.max(MINIMO, Math.abs((h2 - h1) / d))), i = Math.min(24 - t, Math.max(0, (h1 + h2) / 2 - ((u1 + u2) / 2) * t)); return [i, i + t]
}
/** Con qué se abre: el día entero, o el tramo con datos si es corto. Lo de antes de encender no se rellena: simplemente no se empieza por ahí. */
export function inicial(v: (number | null)[], fin: number): Ventana {
  const a = v.findIndex((q) => q !== null) / 6; if (a <= 0 || fin - a > 6 || fin <= a) return DIA
  const aire = Math.max(0.12, (fin - a) * 0.07); return sujeta([Math.floor((a - aire) * 4) / 4, Math.min(24, Math.max(a + 0.75, Math.ceil((fin + aire) * 4) / 4))])
}
/** Cada cuánto se escribe una hora para que no se toquen. */
export const cadaHora = (v: Ventana, ancho: number) => [1 / 12, 1 / 6, 0.25, 0.5, 1, 2, 3, 6].find((q) => (q / (v[1] - v[0])) * ancho >= (q % 1 ? 66 : 46)) ?? 6
/** Los límites del eje para lo que se ve. Con el día entero manda la pista; acercada, el propio dato, sin estirar un ruido de nada hasta parecer un problema. */
export function alcance(Q: number[], total: [number, number], cerca: boolean): [number, number] {
  if (!cerca || !Q.length) return total
  let a = Math.min(...Q), b = Math.max(...Q); const min = (total[1] - total[0]) * 0.1; if (b - a < min) { const m = (a + b) / 2; a = m - min / 2; b = m + min / 2 }
  if (total[0] >= 0 && a < 0) { b -= a; a = 0 } if (a > 0 && a < (b - a) * 0.5) a = 0
  return [a, b]
}

// ── Lecturas finas ──
/** Una serie con su propio paso, en horas. El sistema lee cada 5 s; el día entero se dibuja con una de cada 10 min. */
export interface Fina { desde: number; paso: number; v: (number | null)[] }
/** Qué paso hace falta para lo que se ve: el que da unos cientos de puntos, ni uno por píxel ni cuatro. Nulo: basta lo del día. */
export const pasoFino = ([a, b]: Ventana) => { const t = b - a; return t > 7 ? null : t > 2.5 ? 1 / 60 : t > 0.8 ? 15 / 3600 : 5 / 3600 }
/** El trozo que se pide: algo más de lo que se ve, en cortes fijos, para que moverse un poco no pida nada y dos personas pidan lo mismo. */
export const trozo = ([a, b]: Ventana): Ventana => { const c = b - a > 2.5 ? 2 : b - a > 0.8 ? 1 : 0.5; return [Math.max(0, Math.floor((a - c * 0.2) / c) * c), Math.min(24, Math.ceil((b + c * 0.2) / c) * c)] }
/** El valor a una hora: del detalle si lo hay, o de la serie del día. */
export function valorEn(v: (number | null)[], f: Fina | undefined, h: number): number | null {
  const lee = (L: (number | null)[], i: number) => { const a = L[Math.floor(i)], b = L[Math.min(L.length - 1, Math.ceil(i))]; return a === null || a === undefined ? null : b === null || b === undefined ? a : a + (b - a) * (i % 1) }
  if (f && h >= f.desde - 1e-6 && h <= f.desde + (f.v.length - 1) * f.paso + 1e-6) return lee(f.v, Math.max(0, (h - f.desde) / f.paso))
  return lee(v, Math.min(N - 1, Math.max(0, h * 6)))
}
