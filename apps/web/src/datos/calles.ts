/** El mapa con calles que sirve la API (`docs/mapa.md`). El nombre lleva su fecha: aquí se pregunta cuál hay, no se adivina. */
const SERVIDOR = (import.meta.env.VITE_API ?? '/api').replace(/\/api$/, '')
/** Su dirección completa. Nulo: no hay, o no hay señal, y queda la silueta. */
export async function callesDe(): Promise<string | null> {
  try {
    const r = await fetch(`${SERVIDOR}/mapa/actual.json`, { cache: 'no-cache' }), { archivo } = r.ok ? ((await r.json()) as { archivo?: string | null }) : { archivo: null }
    return archivo ? new URL(`${SERVIDOR}/mapa/${archivo}`, location.href).href : null
  } catch { return null }
}
