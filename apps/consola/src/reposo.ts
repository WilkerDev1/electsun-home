/**
 * Lo que corre por adorno descansa cuando nadie toca nada: pasado este rato, el agua y los pulsos se quedan quietos
 * y solo se vuelve a dibujar si llega un dato distinto. Al tocar, siguen por donde iban.
 */
export const REPOSO = 120_000
const TOQUES = ['pointermove', 'pointerdown', 'wheel', 'scroll', 'keydown', 'focus'] as const
let ultimo = 0, reposaba = false
const despiertan = new Set<() => void>()

export const reposa = (): boolean => (reposaba = performance.now() - ultimo > REPOSO)
function tocar(): void {
  ultimo = performance.now()
  if (!reposaba) return
  reposaba = false
  for (const f of despiertan) f()
}
/** Avisa cuando se vuelve a tocar después de un reposo. Devuelve cómo dejar de oírlo. */
export function alDespertar(f: () => void): () => void {
  if (!despiertan.size) { ultimo = performance.now(); reposaba = false; for (const x of TOQUES) window.addEventListener(x, tocar, { passive: true, capture: true }) }
  despiertan.add(f)
  return () => { if (despiertan.delete(f) && !despiertan.size) for (const x of TOQUES) window.removeEventListener(x, tocar, { capture: true }) }
}
