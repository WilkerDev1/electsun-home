import { N } from '../datos/modelo.ts'
/**
 * El tramo que se está viendo, en horas. Puro: sirve igual para el dedo, la rueda, el teclado y, en nativo, dentro del gesto.
 * `T`: cuántas horas mide lo entero. Un día son 24; una semana o un mes, los días seguidos desde la medianoche del primero, y en barras cada una ocupa 24 aunque sea un mes.
 */
export type Ventana = [number, number]
export const DIA: Ventana = [0, 24]
/** Lo más cerca que se llega: un cuarto de hora son 180 lecturas de cinco segundos. */
export const MINIMO = 0.25
/** Donde solo quedan las medias de cinco minutos: más cerca serían cuatro puntos y una recta. */
export const MINIMO_TRAMOS = 1
/** Lo entero, sin acercar. */
export const todo = (T: number): Ventana => (T === 24 ? DIA : [0, T])
export const esDia = (v: Ventana, T = 24) => v[0] <= 0.01 && v[1] >= T - 0.01
/** Dentro del día y nunca más corta que el mínimo; si se sale por un lado, se corre, no se encoge. */
export function sujeta([a, b]: Ventana, min = MINIMO, T = 24): Ventana { const t = Math.min(T, Math.max(min, b - a)), m = (a + b) / 2, i = Math.min(T - t, Math.max(0, m - t / 2)); return [i, i + t] }
/** Acerca (`f` > 1) o aleja sin mover la hora `en`, que es la que hay debajo del dedo o del ratón. */
export function acerca([a, b]: Ventana, f: number, en: number, min = MINIMO, T = 24): Ventana { const t = Math.min(T, Math.max(min, (b - a) / f)), u = (en - a) / (b - a || 1), i = Math.min(T - t, Math.max(0, en - u * t)); return [i, i + t] }
export const corre = ([a, b]: Ventana, d: number, T = 24): Ventana => { const t = b - a, i = Math.min(T - t, Math.max(0, a + d)); return [i, i + t] }
/** Con dos dedos: cada hora se queda debajo del dedo que la tocó. `u`: dónde está cada dedo ahora, de 0 a 1 a lo ancho. */
export function pellizca([h1, h2]: [number, number], [u1, u2]: [number, number], min = MINIMO, T = 24): Ventana {
  const d = Math.abs(u2 - u1) < 0.02 ? 0.02 * Math.sign(u2 - u1 || h2 - h1 || 1) : u2 - u1, t = Math.min(T, Math.max(min, Math.abs((h2 - h1) / d))), i = Math.min(T - t, Math.max(0, (h1 + h2) / 2 - ((u1 + u2) / 2) * t)); return [i, i + t]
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
/**
 * Una serie con más puntos que la del día, entre `desde` y `hasta` (horas). Sin `t` van cada `paso`; con `t`, cada punto trae su hora, porque no todo se lee al mismo ritmo.
 * `min` y `max`: entre qué valores se movió cada punto, cuando junta varias lecturas. `tramos`: solo quedan medias de cinco minutos. Sin puntos: de esa serie no hay más que la del día.
 */
export interface Fina { desde: number; paso: number; v: (number | null)[]; hasta?: number; t?: number[]; min?: (number | null)[]; max?: (number | null)[]; tramos?: boolean }
export const horaFina = (f: Fina, i: number) => f.t?.[i] ?? f.desde + i * f.paso
export const hastaFina = (f: Fina) => f.hasta ?? f.desde + (f.v.length - 1) * f.paso
/** El detalle, si lo hay: una serie puede haber contestado que no tiene más. */
export const conPuntos = (f: Fina | undefined) => (f && f.v.length ? f : undefined)
/** Lo más cerca que se llega con lo que hay guardado. */
export const minimoDe = (F: (Fina | undefined)[]) => { const Q = F.filter((f): f is Fina => !!f); return Q.length && Q.every((f) => f.tramos) ? MINIMO_TRAMOS : MINIMO }
/** Qué paso hace falta para lo que se ve: el que da unos cientos de puntos, ni uno por píxel ni cuatro. Nulo: basta lo del día. */
export const pasoFino = ([a, b]: Ventana) => { const t = b - a; return t > 7 ? null : t > 2.5 ? 1 / 60 : t > 0.8 ? 15 / 3600 : 5 / 3600 }
/** El trozo que se pide: algo más de lo que se ve, en cortes fijos, para que moverse un poco no pida nada y dos personas pidan lo mismo. */
export const trozo = ([a, b]: Ventana): Ventana => { const c = b - a > 2.5 ? 2 : b - a > 0.8 ? 1 : 0.5; return [Math.max(0, Math.floor((a - c * 0.2) / c) * c), Math.min(24, Math.ceil((b + c * 0.2) / c) * c)] }
/** El valor a una hora de una curva que lleva la hora de cada punto. Entre dos lecturas, la recta que las une; donde empieza un hueco, y fuera de lo leído, nada. */
/** Lo último que se leyó, si es de ahora: la media del rato en curso aún no ha llegado. De más atrás no se dice, que parecería de este momento. */
export function valorFinal(f: Fina, h: number): number | null {
  const v = valorSuelto(f, h); if (v !== null) return v
  const i = f.v.findLastIndex((x) => x !== null); return i >= 0 && h - horaFina(f, i) <= Math.max(3, 2 * f.paso) ? f.v[i]! : null
}
export function valorSuelto(f: Fina, h: number): number | null {
  const T = f.t ?? f.v.map((_, i) => horaFina(f, i)); let i = 0, z = T.length; while (i < z) { const m = (i + z) >> 1; if (T[m]! <= h + 1e-6) i = m + 1; else z = m } i--
  if (h < f.desde - 1e-6 || h > hastaFina(f) + 1e-6) return null
  // Cada media va en la mitad de su rato: la primera vale también antes de esa mitad.
  if (i < 0) return T.length && T[0]! - h <= f.paso / 2 + 1e-6 ? f.v[0] ?? null : null
  const a = f.v[i]; if (a === null || a === undefined) return null
  if (i + 1 < T.length) { const b = f.v[i + 1]; return b === null || b === undefined ? a : a + (b - a) * ((h - T[i]!) / (T[i + 1]! - T[i]! || 1)) }
  return h - T[i]! <= 2 * f.paso + 1e-6 ? a : null
}
/** El valor a una hora del día: del detalle si lo hay, o de la serie de cada diez minutos. */
export function valorEn(v: (number | null)[], fina: Fina | undefined, h: number): number | null {
  const f = conPuntos(fina)
  const lee = (L: (number | null)[], i: number) => { const a = L[Math.floor(i)], b = L[Math.min(L.length - 1, Math.ceil(i))]; return a === null || a === undefined ? null : b === null || b === undefined ? a : a + (b - a) * (i % 1) }
  if (f?.t) {
    const T = f.t; let i = 0, z = T.length; while (i < z) { const m = (i + z) >> 1; if (T[m]! <= h + 1e-6) i = m + 1; else z = m } i--
    // Entre dos lecturas, la recta que las une; donde empieza un hueco, y pasada la última, nada.
    if (h >= f.desde - 1e-6 && h <= hastaFina(f) + 1e-6 && i >= 0) { const a = f.v[i]; if (a === null || a === undefined) return null; if (i + 1 < T.length) { const b = f.v[i + 1]; return b === null || b === undefined ? a : a + (b - a) * ((h - T[i]!) / (T[i + 1]! - T[i]! || 1)) } if (h - T[i]! <= 2 * f.paso + 1e-6) return a }
  } else if (f && h >= f.desde - 1e-6 && h <= f.desde + (f.v.length - 1) * f.paso + 1e-6) return lee(f.v, Math.max(0, (h - f.desde) / f.paso))
  return lee(v, Math.min(N - 1, Math.max(0, h * 6)))
}

// ── Varios días seguidos, y barras ──
/** Lo que ocupa una barra en el eje, sea de un día o de un mes: así las barras y la línea comparten el tramo que se ve. */
export const BARRA = 24
/** En qué barra cae una hora del eje. */
export const barraEn = (h: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(h / BARRA)))
/** Menos de tres barras ya no se comparan. */
/** De `n` barras, `caben` seguidas que acaban en `fin`. Con sitio para todas, todas. */
export const trozoBarras = (n: number, caben: number, fin: number): Ventana => { if (caben >= n) return [0, n * BARRA]; const c = Math.max(Math.min(3, n), Math.floor(caben)), b = Math.min(n, Math.max(c, Math.round(fin))); return [(b - c) * BARRA, b * BARRA] }
export const minimoBarras = (n: number) => Math.min(3, n) * BARRA
/** Las que se ven, contando la que asoma por la mitad o más. */
export const barrasDe = ([a, b]: Ventana, n: number): [number, number] => { const i = Math.min(n - 1, Math.max(0, Math.round(a / BARRA))); return [i, Math.max(i, Math.min(n - 1, Math.round(b / BARRA) - 1))] }
/** Cada cuántas barras cabe un rótulo de ese ancho. */
export const cadaBarra = (paso: number, rotulo: number) => Math.max(1, Math.ceil(rotulo / paso))
/** Lo más cerca que se ve una línea de varios días. */
export const MINIMO_DIAS = 3
/**
 * Qué se pide para lo que se ve de varios días. Nulo: basta lo del periodo entero. `lecturas`: el detalle, que solo da 48 h; si no, medias de lo que quepa en 800 puntos.
 * Va en cortes fijos, para que moverse un poco no pida nada. Los topes no son redondos por eso: hasta 66 h el servidor da medias de 5 min, y hasta 200, de 15.
 */
export function trozoDias([a, b]: Ventana, T: number): { de: Ventana; lecturas: boolean } | null {
  const t = b - a, corta = (c: number, aire: number): Ventana => [Math.max(0, Math.floor((a - aire) / c) * c), Math.min(T, Math.ceil((b + aire) / c) * c)]
  if (t <= 1.5) return { de: corta(1, 0.1), lecturas: true }
  if (t <= 12) return { de: corta(6, 1), lecturas: true }
  if (T <= 36) return null
  if (t <= 36) return { de: corta(12, 2), lecturas: false }
  return t <= 130 && T > 200 ? { de: corta(24, 5), lecturas: false } : null
}
/** Lo que falta en un borde del detalle a partir de aquí ya es un hueco: cinco minutos, o dos pasos si son más largos. */
const CALLADO = 1 / 12
/** El periodo entero y, donde lo haya, el trozo con más puntos. El hueco de uno o de otro sigue siendo hueco, también en los bordes: la línea no salta de la última lectura del detalle a la siguiente de fuera. */
export function junta(base: Fina, cerca: Fina | undefined): Fina {
  const f = conPuntos(cerca); if (!f) return base
  const z = hastaFina(f), t: number[] = [], v: (number | null)[] = [], pon = (q: Fina, si: (h: number) => boolean) => q.v.forEach((x, i) => { const h = horaFina(q, i); if (si(h)) { t.push(h); v.push(x) } })
  const calla = Math.max(2 * f.paso, CALLADO), a = horaFina(f, 0), b = horaFina(f, f.v.length - 1), hueco = (h: number) => { t.push(h); v.push(null) }
  pon(base, (h) => h < f.desde); if (a - f.desde > calla) hueco(f.desde); pon(f, () => true); if (z - b > calla) hueco(b + f.paso); pon(base, (h) => h > z)
  return { desde: base.desde, hasta: hastaFina(base), paso: Math.min(base.paso, f.paso), t, v }
}

// ── Las noches ──
/** Con los días más estrechos, una franja por noche ya es ruido. En píxeles. */
export const DIA_ANCHO = 20
/** Las noches que asoman en lo que se ve, en horas del eje. `sol`: cuándo sale y se pone el del día `i`. `ancho`: los píxeles de un día. De la puesta de un día a la salida del siguiente es una sola. */
export function nochesDe([a, b]: Ventana, n: number, sol: (i: number) => [number, number], ancho: number): Ventana[] {
  if (ancho < DIA_ANCHO) return []
  return Array.from({ length: n + 1 }, (_, i): Ventana => [i ? (i - 1) * 24 + sol(i - 1)[1] : 0, i < n ? i * 24 + sol(i)[0] : n * 24]).filter(([x, z]) => z > x && z > a && x < b)
}
