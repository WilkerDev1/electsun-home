/**
 * Dónde está el sol y cuánto daría. La única cuenta del proyecto: puro y sin dependencias, para que la usen la API,
 * los contratos, la app y el emulador. Instantes en milisegundos desde 1970; ángulos en grados.
 */
const G = Math.PI / 180
const DIA = 86_400_000

export interface Sol {
  /** Altura geométrica sobre el horizonte. */
  altura: number
  /** Altura aparente: con la refracción de la atmósfera. */
  elevacion: number
  /** Desde el norte hacia el este. */
  azimut: number
  /** Seno de la altura aparente (coseno del ángulo con la vertical). */
  cosZ: number
  /** Irradiancia fuera de la atmósfera ese día, W/m². */
  extra: number
}

/** Posición del sol (Meeus, precisión reducida: error menor de 0,02°). */
export function posicionSol(ms: number, latitud: number, longitud: number): Sol {
  const jd = ms / DIA + 2440587.5
  const T = (jd + 69 / 86400 - 2451545) / 36525
  const L = 280.46646 + T * (36000.76983 + T * 0.0003032)
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * G
  const e = 0.016708634 - T * 0.000042037
  const C = Math.sin(M) * (1.914602 - T * 0.004817) + Math.sin(2 * M) * 0.019993 + Math.sin(3 * M) * 0.000289
  const omega = (125.04 - 1934.136 * T) * G
  const lambda = (L + C - 0.00569 - 0.00478 * Math.sin(omega)) * G
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * G
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda))
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda))
  const H = (280.46061837 + 360.98564736629 * (jd - 2451545) + longitud) * G - ra
  const f = latitud * G
  const cosZ = Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)
  const altura = Math.asin(Math.min(1, Math.max(-1, cosZ))) / G
  const azimut = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H)) / G
  const elevacion = altura + (altura > -1 ? 0.0167 / Math.tan((altura + 10.3 / (altura + 5.11)) * G) : 0)
  const r = (1.000001018 * (1 - e * e)) / (1 + e * Math.cos(M + C * G))
  return { altura, elevacion, azimut: (azimut + 360) % 360, cosZ: Math.sin(elevacion * G), extra: 1366.1 / (r * r) }
}

/**
 * Salida y puesta (borde superior del disco, con refracción: -0,833°) del día que empieza en `inicioDia`,
 * que es la medianoche local en milisegundos. Más al norte del trópico puede no haberlas: nulo.
 */
export function salidaYPuesta(inicioDia: number, latitud: number, longitud: number): { sale: number | null; pone: number | null } {
  const alt = (m: number) => posicionSol(inicioDia + m * 60_000, latitud, longitud).altura + 0.833
  let alto = 0
  for (let m = 0; m < 1440; m += 10) if (alt(m) > alt(alto)) alto = m
  const cruce = (a: number, b: number, sube: boolean) => {
    if ((alt(a) > 0) === sube || (alt(b) > 0) !== sube) return null
    for (let i = 0; i < 20; i++) {
      const m = (a + b) / 2
      if ((alt(m) > 0) === sube) b = m
      else a = m
    }
    return Math.round(inicioDia + ((a + b) / 2) * 60_000)
  }
  return { sale: cruce(Math.max(0, alto - 720), alto, true), pone: cruce(alto, Math.min(1440, alto + 720), false) }
}

/**
 * W/m² con cielo despejado: Haurwitz en horizontal (sin `inclinacion`) o sobre un panel, repartido en directa (85 %)
 * y difusa. `azimut` nulo: al sur.
 */
export function irradianciaClara(sol: Sol, azimut: number | null = null, inclinacion: number | null = null): number {
  if (sol.altura <= 0) return 0
  const cosZ = Math.sin(sol.altura * G)
  const plano = 1098 * cosZ * Math.exp(-0.057 / cosZ)
  if (inclinacion === null) return plano
  return sobrePlano(sol, plano, 0.85, azimut ?? 180, inclinacion)
}

function sobrePlano(sol: Sol, horizontal: number, directa: number, azimut: number, inclinacion: number): number {
  const b = inclinacion * G
  const coseno = Math.sin(sol.altura * G) * Math.cos(b) + Math.cos(sol.altura * G) * Math.sin(b) * Math.cos((sol.azimut - azimut) * G)
  return horizontal * ((directa * Math.max(coseno, 0)) / Math.max(Math.sin(sol.altura * G), 0.1) + (1 - directa) * ((1 + Math.cos(b)) / 2))
}

/** Lo que deja pasar un cielo con esa nubosidad, de 0 (despejado) a 1 (cubierto): Kasten y Czeplak (1980). */
export const bajoNubes = (claro: number, nubes: number): number => claro * (1 - 0.75 * Math.min(1, Math.max(0, nubes)) ** 3.4)

/**
 * W/m² sobre un panel cuando en horizontal llegan `horizontal` W/m². Cuanto más tapa el cielo, menos luz llega de una
 * sola dirección. Con cielo despejado da lo mismo que `irradianciaClara`.
 */
export function enPanel(sol: Sol, horizontal: number, azimut: number | null, inclinacion: number | null): number {
  if (sol.altura <= 0 || horizontal <= 0) return 0
  if (inclinacion === null) return horizontal
  const claro = irradianciaClara(sol)
  const directa = 0.85 * Math.min(1, Math.max(0, ((claro > 0 ? horizontal / claro : 0) - 0.25) / 0.75))
  return sobrePlano(sol, horizontal, directa, azimut ?? 180, inclinacion)
}

/** Cómo se ve la luna: qué parte del disco está iluminada, de 0 a 1, y si va a más. Términos mayores del ángulo de fase (Meeus, cap. 48): error de menos de un punto. */
export function faseLuna(ms: number): { luz: number; crece: boolean } {
  const T = (ms / DIA + 2440587.5 - 2451545) / 36525
  const D = (297.8501921 + 445267.1114034 * T) * G, M = (357.5291092 + 35999.0502909 * T) * G, L = (134.9633964 + 477198.8675055 * T) * G
  const i = 180 - D / G - 6.289 * Math.sin(L) + 2.1 * Math.sin(M) - 1.274 * Math.sin(2 * D - L) - 0.658 * Math.sin(2 * D) - 0.214 * Math.sin(2 * L) - 0.11 * Math.sin(D)
  return { luz: (1 + Math.cos(i * G)) / 2, crece: Math.sin(i * G) > 0 }
}
