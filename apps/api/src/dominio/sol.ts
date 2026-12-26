/** Dónde está el sol y cuánto daría un cielo despejado. Puro. */
const G = Math.PI / 180

export interface Sol { altura: number; azimut: number }

/** Grados; azimut desde el norte hacia el este (Meeus, precisión reducida). Las mismas fórmulas que el reloj solar de la app. */
export function posicionSol(t: Date, latitud: number, longitud: number): Sol {
  const d = t.getTime() / 86_400_000 + 2440587.5 - 2451545
  const M = (357.5291 + 0.98560028 * d) * G
  const L = (280.4665 + 0.98564736 * d + 1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * G
  const e = (23.4393 - 3.563e-7 * d) * G
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const H = (280.46061837 + 360.98564736629 * d + longitud) * G - ra
  const f = latitud * G
  const altura = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H))
  const azimut = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H))
  return { altura: altura / G, azimut: (azimut / G + 360) % 360 }
}

/** W/m² sobre un panel con cielo despejado: Haurwitz en horizontal, repartido en directa (85 %) y difusa. */
export function irradianciaClara(sol: Sol, azimut: number | null, inclinacion: number | null): number {
  if (sol.altura <= 0) return 0
  const cosZ = Math.sin(sol.altura * G)
  const plano = 1098 * cosZ * Math.exp(-0.057 / cosZ)
  if (inclinacion === null) return plano
  const b = inclinacion * G
  const coseno = Math.sin(sol.altura * G) * Math.cos(b) + Math.cos(sol.altura * G) * Math.sin(b) * Math.cos((sol.azimut - (azimut ?? 180)) * G)
  return plano * ((0.85 * Math.max(coseno, 0)) / Math.max(cosZ, 0.1) + 0.15 * ((1 + Math.cos(b)) / 2))
}
