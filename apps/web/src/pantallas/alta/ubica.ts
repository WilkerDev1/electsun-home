/** De lo que se pega a un punto del mapa, y en qué provincia cae. */
import { enMapa, PROVINCIAS } from '../../datos/mapa.ts'

/** Lo que se pega de WhatsApp o de Google Maps. `corto`: un enlace de Maps que no trae las coordenadas dentro; lo abre el servidor. */
export function leeUbicacion(t: string): { lat: number; lon: number } | 'corto' | 'fuera' | null {
  const s = descifra(t.trim()), m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? s.match(/[@=:/\s,]?(-?\d{1,2}\.\d{2,})\s*[,;\s]\s*(-?\d{1,3}\.\d{2,})/)
  if (!m) return /goo\.gl|maps\.app|maps\.google\.|google\.com(\.do)?\/maps/.test(s) ? 'corto' : null
  const lat = +m[1]!, lon = +m[2]!; return enElPais(lat, lon) ? { lat, lon } : 'fuera'
}
export const enElPais = (lat: number, lon: number) => lat > 17.4 && lat < 20 && lon > -72.1 && lon < -68.2
const descifra = (t: string) => { try { return decodeURIComponent(t) } catch { return t } }
const ANILLOS = PROVINCIAS.map((p) => ({ nombre: p.nombre, anillos: p.trazo.split('Z').filter(Boolean).map((a) => { const n = [...a.matchAll(/-?\d+(?:\.\d+)?/g)].map((q) => +q[0]); return Array.from({ length: n.length >> 1 }, (_, i) => [n[i * 2]!, n[i * 2 + 1]!] as const) }) }))
export function provinciaDe(lat: number, lon: number): string | null {
  const { x, y } = enMapa(lat, lon); let cerca: [number, string] = [Infinity, '']
  for (const p of ANILLOS) {
    let dentro = false
    for (const P of p.anillos) for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i]!, b = P[j]!; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) dentro = !dentro; const d = Math.hypot(a[0] - x, a[1] - y); if (d < cerca[0]) cerca = [d, p.nombre] }
    if (dentro) return p.nombre
  }
  // El mapa está simplificado: a la orilla del mar un punto puede quedar justo fuera.
  return cerca[0] < 30 ? cerca[1] : null
}
