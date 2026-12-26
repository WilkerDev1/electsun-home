/** Dónde poner lo que va encima del diagrama sin tapar nada: ni una pieza, ni una cifra, ni otra marca. Puro: medidas del plano adentro, centros afuera. */
export type Punto = [number, number]
export interface Caja { x: number; y: number; w: number; h: number }
/** `ancla`: lo que señala. `cable`: el suyo, el único que puede tapar. */
export interface Pide { id: string; ancla: Punto; /** Otros puntos que valen igual: cualquier string es «los paneles». */ otras?: Punto[]; w: number; h: number; cable?: string; /** La pieza de la que habla: si otra le queda más cerca, parecería de esa. */ suya?: Caja }
export const chocan = (a: Caja, b: Caja, aire = 0) => a.x < b.x + b.w + aire && b.x < a.x + a.w + aire && a.y < b.y + b.h + aire && b.y < a.y + a.h + aire
export const dentroDe = (p: Punto, c: Caja) => p[0] >= c.x && p[0] <= c.x + c.w && p[1] >= c.y && p[1] <= c.y + c.h
const hueco = (a: Caja, b: Caja) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h))
/** Cuánto de un tramo pasa por dentro de una caja. */
function corta(a: Punto, b: Punto, c: Caja) { let t0 = 0, t1 = 1; for (const i of [0, 1] as const) { const d = b[i] - a[i], lo = i ? c.y : c.x, hi = lo + (i ? c.h : c.w); if (Math.abs(d) < 1e-6) { if (a[i] < lo || a[i] > hi) return 0; continue } const u = (lo - a[i]) / d, v = (hi - a[i]) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)) } return t1 > t0 ? (t1 - t0) * Math.hypot(b[0] - a[0], b[1] - a[1]) : 0 }
/** De una en una, en el orden que llegan: cada marca busca el hueco más cercano a lo que señala. Tapar un cable ajeno cuesta, y también apretarse o que su hilo pase por encima de otra cosa; tapar una pieza no se permite mientras quede sitio. */
export function coloca(L: Pide[], piezas: Caja[], cables: { id: string; pts: Punto[] }[], W: number, H: number, aire = 8, /** Lo que sobra a cada lado del plano en su marco. */ borde = 0): Record<string, { at: Punto; ancla: Punto }> {
  const puestas: Caja[] = [], r: Record<string, { at: Punto; ancla: Punto }> = {}, paso = Math.max(10, Math.min(W, H) / 70)
  for (const q of L) {
    let mejor = { at: q.ancla, ancla: q.ancla }, menos = Infinity
    for (const [holgura, aprieto, salto] of [[aire, 0, paso], [aire / 5, aire * 5, paso / 2.5]] as const) {
      for (const ancla of [q.ancla, ...(q.otras ?? [])]) for (let d = 0; d < Math.max(W, H) * 0.6 && d + aprieto < menos; d += salto) for (let i = 0, n = d ? Math.max(12, Math.round((d * 6.3) / (salto * 1.5))) : 1; i < n; i++) {
        const a = (i / n) * 2 * Math.PI, c: Punto = [ancla[0] + Math.cos(a) * d, ancla[1] + Math.sin(a) * d], z = { x: c[0] - q.w / 2, y: c[1] - q.h / 2, w: q.w, h: q.h }
        if (z.x < -borde || z.y < 0 || z.x + z.w > W + borde || z.y + z.h > H) continue
        const encima = [...piezas, ...puestas].reduce((s, p) => s + (chocan(z, p, holgura) ? 1 : 0), 0), pisa = cables.reduce((s, k) => (k.id === q.cable ? s : s + k.pts.reduce((v, p, j) => (j ? v + corta(k.pts[j - 1]!, p, z) : 0), 0)), 0), hilo = piezas.reduce((s, p) => (dentroDe(ancla, p) ? s : s + corta(ancla, c, p)), 0), peso = d + aprieto + encima * 1e5 + pisa * 0.8 + hilo * 1.2 + (q.suya && piezas.some((p) => hueco(z, p) < hueco(z, q.suya!) - 0.5) ? q.w * 1.5 : 0)
        if (peso < menos) { menos = peso; mejor = { at: c, ancla } }
      }
    }
    r[q.id] = mejor; puestas.push({ x: mejor.at[0] - q.w / 2, y: mejor.at[1] - q.h / 2, w: q.w, h: q.h })
  }
  // Dos marcas iguales se cambian el sitio si así cada una queda más cerca de lo suyo: los hilos no se cruzan.
  const lejos = (a: string, b: string) => Math.hypot(r[a]!.at[0] - r[b]!.ancla[0], r[a]!.at[1] - r[b]!.ancla[1])
  for (let v = 0, toco = true; toco && v < 6; v++) { toco = false; L.forEach((a, i) => L.slice(0, i).forEach((b) => { if (a.w === b.w && a.h === b.h && lejos(a.id, b.id) + lejos(b.id, a.id) < lejos(a.id, a.id) + lejos(b.id, b.id) - 1) { const t = r[a.id]!.at; r[a.id]!.at = r[b.id]!.at; r[b.id]!.at = t; toco = true } })) }
  return r
}
/** Un rótulo que mide siempre lo mismo en la pantalla y, por eso, ocupa más o menos plano según lo cerca que se mire. */
export interface Rotulo { id: string; w: number; h: number; /** Dónde vale ponerlo, del mejor al último. */ sitios: Punto[]; /** Si no cabe en ninguno, mejor no sale. Los demás se quedan donde menos tapan. */ sobra?: boolean }
/** De uno en uno, el más importante primero: ninguno se pone encima de otro ni de lo que ya está. */
export function rotula(L: Rotulo[], ocupado: Caja[], aire = 0): Record<string, Punto | null> {
  const puestos = [...ocupado], r: Record<string, Punto | null> = {}, caja = (q: Rotulo, [x, y]: Punto): Caja => ({ x: x - q.w / 2, y: y - q.h / 2, w: q.w, h: q.h })
  const pisa = (a: Caja) => puestos.reduce((s, b) => s + (chocan(a, b, aire) ? Math.max(1, (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) : 0), 0)
  for (const q of L) {
    let mejor: Punto | null = null, menos = Infinity
    for (const s of q.sitios) { const m = pisa(caja(q, s)); if (m < menos) { menos = m; mejor = s } if (!m) break }
    r[q.id] = menos && q.sobra ? null : mejor; if (r[q.id]) puestos.push(caja(q, r[q.id]!))
  }
  return r
}
