/** Las alturas de una hoja que sube desde abajo, y a cuál va al soltarla. Puro: en nativo son las mismas cuentas dentro del gesto. Todo en px; `y` es cuánto está bajada desde su altura entera. */
export interface Paradas { /** Lo que mide entera. */ alto: number; /** Bajada hasta media altura; nula si lo que lleva ya se ve entero. */ media: number | null; /** Bajada del todo: cerrada, o asomada si no se cierra. */ baja: number }
/** `contenido`: lo que mide lo que lleva, con su asa. Nunca más alta que eso: una hoja no enseña un hueco. */
export function paradasDe({ pantalla, contenido, asoma = 0, techo }: { pantalla: number; contenido: number; asoma?: number; /** Lo que se deja libre arriba. */ techo?: number }): Paradas {
  const alto = Math.round(Math.min(contenido, techo === undefined ? pantalla * 0.94 : pantalla - techo)), mitad = Math.round(Math.max(pantalla * 0.5, Math.min(300, pantalla * 0.8)))
  // Suelta, solo se parte lo que ocuparía casi toda la pantalla: partir por un botón sería esconderlo. La que deja ver lo de detrás se parte antes.
  return { alto, media: alto > mitad * (asoma ? 1.16 : 1.5) ? alto - mitad : null, baja: Math.max(0, alto - asoma) }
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
