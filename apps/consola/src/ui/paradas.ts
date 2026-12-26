/** Las alturas de una hoja que sube desde abajo, y a cuál va al soltarla. Son las cuentas de `docs/rediseno/prototipo/src/ui/paradas.ts`. En px; `y` es cuánto está bajada desde su altura entera. */
export interface Paradas { /** Lo que mide entera. */ alto: number; /** Bajada hasta media altura; nula si lo que lleva ya se ve entero. */ media: number | null; /** Bajada del todo: cerrada. */ baja: number }
/** `contenido`: lo que mide lo que lleva, con su asa. Nunca más alta que eso: una hoja no enseña un hueco. */
export function paradasDe({ pantalla, contenido }: { pantalla: number; contenido: number }): Paradas {
  const alto = Math.round(Math.min(contenido, pantalla * 0.94)), mitad = Math.round(Math.max(pantalla * 0.5, Math.min(300, pantalla * 0.8)))
  // Solo se parte la que ocuparía casi toda la pantalla: partir por un botón sería esconderlo.
  return { alto, media: alto > mitad * 1.5 ? alto - mitad : null, baja: alto }
}
/** Un tirón salta a la parada siguiente en su dirección; uno muy fuerte hacia abajo la cierra. Despacio, se queda en la más cercana. `v` en px/s, positiva hacia abajo. */
export function destino(y: number, v: number, p: Paradas): number {
  const S = [0, ...(p.media === null ? [] : [p.media]), p.baja]
  if (v > 2400) return p.baja
  if (v > 420) return S.find((s) => s > y + 1) ?? p.baja
  if (v < -420) return [...S].reverse().find((s) => s < y - 1) ?? 0
  const z = y + v * 0.12
  return S.reduce((a, s) => (Math.abs(s - z) < Math.abs(a - z) ? s : a))
}
