/**
 * El sol de la isla: irradiancia horizontal media de cada mes (kWh/m²·día, enero a diciembre) en los puntos de 1° de la
 * rejilla de NASA POWER que cubren República Dominicana.
 * Fuente: NASA POWER, climatología regional ALLSKY_SFC_SW_DWN 2001–2025, comunidad RE (licencia CC BY 4.0),
 * https://power.larc.nasa.gov/ — caja 17–20 N, 72,5–68 O, consultada el 27-12-2026 y redondeada a dos decimales.
 */

/** La caja que se le pide a NASA: fija, la del país entero. Nunca la posición de nadie. */
export const CAJA = { 'latitude-min': '17', 'latitude-max': '20', 'longitude-min': '-72.5', 'longitude-max': '-68' } as const
export const LATITUDES: readonly number[] = [17.5, 18.5, 19.5]
export const LONGITUDES: readonly number[] = [-72.5, -71.5, -70.5, -69.5, -68.5]

/** Por latitud, por longitud y por mes, en el orden de las dos listas. */
const MEDIA: readonly (readonly (readonly number[])[])[] = [
  // 17.5 N, de 72.5 a 68.5 O
  [
    [4.98, 5.74, 6.36, 6.66, 6.41, 6.46, 6.67, 6.45, 6.09, 5.25, 4.81, 4.68],
    [4.85, 5.6, 6.3, 6.61, 6.32, 6.28, 6.41, 6.22, 5.94, 5.1, 4.72, 4.57],
    [4.84, 5.62, 6.35, 6.56, 6.22, 6.15, 6.21, 6.05, 5.76, 5.04, 4.69, 4.52],
    [4.82, 5.64, 6.34, 6.58, 6.26, 6.2, 6.27, 6.13, 5.77, 5.11, 4.65, 4.52],
    [4.9, 5.7, 6.37, 6.63, 6.28, 6.31, 6.38, 6.28, 5.91, 5.27, 4.73, 4.61],
  ],
  // 18.5 N, de 72.5 a 68.5 O
  [
    [4.86, 5.46, 6.07, 6.39, 6.18, 6.51, 6.67, 6.44, 6.03, 5.26, 4.77, 4.65],
    [4.78, 5.46, 5.92, 6.03, 5.85, 6.16, 6.42, 6.19, 5.73, 5.01, 4.62, 4.55],
    [4.64, 5.31, 5.95, 6.12, 5.87, 6.05, 6.17, 6.06, 5.76, 5.03, 4.58, 4.38],
    [4.62, 5.43, 6, 6.22, 6.02, 5.97, 6.06, 5.82, 5.63, 5.05, 4.62, 4.4],
    [4.56, 5.32, 5.93, 6.27, 6.05, 6.13, 6.28, 6.12, 5.67, 5.04, 4.47, 4.29],
  ],
  // 19.5 N, de 72.5 a 68.5 O
  [
    [4.55, 5.24, 5.74, 6.08, 5.95, 6.4, 6.51, 6.29, 5.82, 5.04, 4.43, 4.37],
    [4.49, 5.13, 5.66, 5.99, 5.86, 6.21, 6.38, 6.07, 5.76, 4.96, 4.36, 4.28],
    [4.15, 4.88, 5.48, 5.86, 5.74, 6.07, 6.11, 6.01, 5.65, 4.95, 4.13, 3.93],
    [4.26, 5.11, 5.77, 6.2, 5.97, 6.09, 6.12, 5.91, 5.67, 4.98, 4.22, 4.03],
    [4.58, 5.45, 6.16, 6.57, 6.32, 6.45, 6.54, 6.41, 5.95, 5.25, 4.48, 4.35],
  ],
]

/** Los dos puntos de una lista entre los que cae `x`, y a qué parte del camino. Fuera de ella, el borde. */
function entre(lista: readonly number[], x: number): [number, number, number] {
  const dentro = Math.min(Math.max(x, lista[0]!), lista.at(-1)!)
  let i = 0
  while (i < lista.length - 2 && dentro > lista[i + 1]!) i++
  return [i, i + 1, (dentro - lista[i]!) / (lista[i + 1]! - lista[i]!)]
}

/**
 * Lo de un sitio, interpolando entre los cuatro puntos que lo rodean: al cruzar una raya de la rejilla no hay salto.
 * `en` da lo de un punto; si falta alguno de los que pesan, no se sabe.
 */
export function bilineal(latitud: number, longitud: number, en: (latitud: number, longitud: number, i: number, j: number) => number | null): number | null {
  const [a, b, t] = entre(LATITUDES, latitud), [c, d, u] = entre(LONGITUDES, longitud)
  let suma = 0
  for (const [i, j, peso] of [[a, c, (1 - t) * (1 - u)], [a, d, (1 - t) * u], [b, c, t * (1 - u)], [b, d, t * u]] as const) {
    if (!peso) continue
    const v = en(LATITUDES[i]!, LONGITUDES[j]!, i, j)
    if (v === null) return null
    suma += peso * v
  }
  return suma
}

/** El promedio de ese mes (1 a 12) en ese sitio. */
export const irradianciaMedia = (mes: number, latitud: number, longitud: number): number =>
  bilineal(latitud, longitud, (_a, _o, i, j) => MEDIA[i]![j]![mes - 1]!)!
