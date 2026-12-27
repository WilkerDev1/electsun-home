/** Los dibujos que hacen falta donde no hay señal: la casa de cada visita y los equipos. Pedirlos basta: el trabajador de servicio los deja guardados. Unos 5 MB, una vez. */
const RAIZ = `${import.meta.env.BASE_URL}escenas/`, ya = new Set<string>()
/** Los del giro vienen como patrón, con un hueco para el número: no es un archivo. */
const nombres = (x: unknown): string[] => (typeof x === 'string' ? (x.endsWith('.webp') && !x.includes('{') ? [x] : []) : x && typeof x === 'object' ? Object.values(x).flatMap(nombres) : [])
let fila: Promise<void> = Promise.resolve()
/** De uno en uno y detrás de lo demás, para no quitarle la señal a lo que se está mirando. */
const trae = (clave: string, lista: () => Promise<string[]>) => {
  if (ya.has(clave)) return; ya.add(clave)
  fila = fila.then(async () => { let falta = false; for (const u of await lista()) await fetch(u, { priority: 'low' } as RequestInit).then((r) => { if (r.status >= 500) falta = true; return r.blob() }).catch(() => { falta = true }); if (falta) ya.delete(clave) }).catch(() => { ya.delete(clave) })
}
const json = (u: string) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json() })
export function traeDibujos(casas: readonly { escena: string; tipo: string }[]) {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller || !navigator.onLine) return
  trae('equipos', async () => { const j = await json(`${RAIZ}equipos/equipos.json`) as { piezas: Record<string, unknown> }; return Object.entries(j.piezas).flatMap(([k, p]) => [...new Set(nombres(p))].map((a) => `${RAIZ}equipos/${k}/480/${a}`)) })
  for (const { escena: e, tipo } of casas) trae(`${e}|${tipo}`, async () => { const j = await json(`${RAIZ}${e}/escena.json`) as { capas: unknown; alfa: unknown; variantes: Record<string, unknown> }; return [...new Set([...nombres([j.capas, j.alfa, j.variantes[tipo]]), 'respaldo-dia.webp', 'respaldo-noche.webp'])].map((a) => `${RAIZ}${e}/${a}`) })
}
