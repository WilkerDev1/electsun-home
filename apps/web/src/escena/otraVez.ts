/**
 * Los dibujos que no llegaron porque falló la señal o el servidor se vuelven a pedir solos, sin recargar la página: al volver la señal,
 * al volver a la pestaña y, mientras se mira, cada vez más espaciado. El que no existe no se vuelve a pedir.
 */
export class SinDibujo extends Error { url: string; constructor(url: string) { super(url); this.url = url } }
const faltan = new Map<string, Set<() => void>>(), entregas = new Map<string, { n: number; ts: number }>()
/** Uno que llega y aun así no se puede pintar vuelve a faltar enseguida: a las tantas seguidas se deja. Las de cortes distintos no se suman. */
const BASTA = 5, SEGUIDAS = 60_000
const seguidas = (url: string) => { const e = entregas.get(url); return e && Date.now() - e.ts < SEGUIDAS ? e.n : 0 }
let fallos = 0, reloj: ReturnType<typeof setTimeout> | undefined, probando = false, oye = false

async function probar() {
  clearTimeout(reloj); reloj = undefined
  // Con la pestaña detrás no se pide nada: al volver se prueba.
  if (probando || !faltan.size || document.hidden) return
  probando = true
  let bien = true
  // De uno en uno: el primero ya dice si el servidor volvió, y uno que vuelve no recibe cien peticiones de golpe.
  for (const url of [...faltan.keys()]) {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }).then(async (x) => { await x.blob(); return x }).catch(() => null)
    const quienes = faltan.get(url); faltan.delete(url)
    // Pasa al final: si el que falla es solo ese archivo, la próxima vez se empieza por otro y los demás no lo esperan.
    if (!r || r.status >= 500) { if (quienes?.size) faltan.set(url, quienes); bien = false; break }
    if (r.ok) { entregas.set(url, { n: seguidas(url) + 1, ts: Date.now() }); quienes?.forEach((f) => f()) }
  }
  probando = false; fallos = bien ? 0 : fallos + 1
  if (faltan.size) programar()
}
const programar = () => { reloj ??= setTimeout(() => void probar(), Math.min(60_000, 3000 * 2 ** fallos) * (0.8 + Math.random() * 0.4)) }
const ya = () => { if (!document.hidden) { fallos = 0; void probar() } }

/** Llama a `cuando` en el momento en que `url` ya se puede pedir. Devuelve cómo dejar de esperarla. */
export function esperaDibujo(url: string, cuando: () => void): () => void {
  if (seguidas(url) >= BASTA) return () => {}
  if (!oye) { oye = true; addEventListener('online', ya); document.addEventListener('visibilitychange', ya) }
  const quienes = faltan.get(url) ?? new Set(); quienes.add(cuando); faltan.set(url, quienes)
  if (!probando) programar()
  return () => { quienes.delete(cuando); if (!quienes.size && faltan.get(url) === quienes) faltan.delete(url) }
}
