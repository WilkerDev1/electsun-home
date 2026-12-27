/**
 * La cifra que alguien escribió, o nulo si no se entiende: vacío nunca es cero. Como en República Dominicana, la coma separa miles
 * («1,500.50»); «1,5» no se adivina.
 */
export function cifraEscrita(t: string): number | null {
  const s = t.trim().replace(/\s/g, '')
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$|^\.\d+$/.test(s) ? Number(s.replaceAll(',', '')) : null
}

/** La salud que alguien escribió: de 0 a 100, sin decimales. Vacía, nula; mal escrita, sin definir: «850» no es 100. */
export const saludEscrita = (t: string): number | null | undefined => { const s = t.trim(); return !s ? null : /^\d{1,3}$/.test(s) && +s <= 100 ? +s : undefined }
