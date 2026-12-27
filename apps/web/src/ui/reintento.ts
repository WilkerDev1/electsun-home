/** Cuando no se llega: quién falla y cada cuánto se vuelve a probar. Sin React ni datos: lo usan la entrada, la tienda y las colas. */

/** `internet`: el teléfono no sale. `servidor`: hay internet y es Electsun quien no contesta. */
export type Corte = 'internet' | 'servidor'

/** El mismo plazo, recortado hasta un tercio al azar: que cien teléfonos no llamen a la vez a un servidor que acaba de volver. */
export const conAzar = (ms: number, azar: () => number = Math.random) => Math.round(ms * (1 - azar() / 3))
/** Cuánto se espera tras el fallo número `n`, desde 1: 6 s, 12, 24… hasta un minuto. */
export const esperaDe = (n: number, azar?: () => number) => conAzar(Math.min(60_000, 6000 * 2 ** (Math.max(1, n) - 1)), azar)

export interface EstadoReintento { corte: Corte | null; /** Cuándo se prueba otra vez. */ hasta: number; /** Se está probando ahora mismo. */ va: boolean }
export const QUIETO: EstadoReintento = { corte: null, hasta: 0, va: false }
/** Prueba algo hasta que sale. `prueba` dice quién falla, o nulo si ya se llegó. */
export function crearReintento(prueba: () => Promise<Corte | null>, pon: (e: EstadoReintento) => void, azar?: () => number) {
  let E = QUIETO, n = 0, reloj: ReturnType<typeof setTimeout> | undefined, turno = 0, parado = false
  const di = (e: Partial<EstadoReintento>) => { if (!parado) pon((E = { ...E, ...e })) }
  const falla = (corte: Corte) => { if (parado) return; clearTimeout(reloj); const ms = esperaDe(++n, azar); reloj = setTimeout(() => void ya(), ms); di({ corte, hasta: Date.now() + ms, va: false }) }
  const bien = () => { clearTimeout(reloj); n = 0; di(QUIETO) }
  /** Ahora mismo, sin esperar. La espera siguiente no se acorta por eso. */
  async function ya(): Promise<void> { if (E.va || parado) return; clearTimeout(reloj); const mio = ++turno; di({ va: true }); const c = await prueba(); if (mio !== turno || parado) return; if (c) falla(c); else bien() }
  return {
    ya, falla, bien,
    /** Lo que venga de una prueba a medias ya no cuenta. */
    corta() { turno++; clearTimeout(reloj); di({ va: false }) },
    para() { parado = true; turno++; clearTimeout(reloj) },
  }
}
