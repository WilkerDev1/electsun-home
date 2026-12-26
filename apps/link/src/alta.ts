import type { Identidad } from './identidad.ts'

/** Presenta este Link a la API. Repetirlo es inocuo: la API actualiza el mismo registro. */
export async function darDeAlta(api: string, claveAlta: string, i: Identidad, senal: AbortSignal): Promise<{ ok: boolean; definitivo: boolean; motivo: string }> {
  try {
    const r = await fetch(`${api}/links/alta`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-clave-alta': claveAlta }, body: JSON.stringify(i), signal: AbortSignal.any([senal, AbortSignal.timeout(10_000)]),
    })
    if (r.ok) return { ok: true, definitivo: true, motivo: '' }
    const { mensaje } = (await r.json().catch(() => ({}))) as { mensaje?: string }
    return { ok: false, definitivo: [400, 401, 403, 409].includes(r.status), motivo: mensaje ?? `HTTP ${r.status}` }
  } catch (e) { return { ok: false, definitivo: false, motivo: (e as Error).message } }
}
