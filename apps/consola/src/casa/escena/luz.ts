/** Cuánto pesa cada capa de luz a una hora. Misma tabla y mismo revelado que packages/escenas/fuente/revelado.py: si cambia uno, cambia el otro. */
export const SOLES = ['sol0', 'sol1', 'sol2', 'sol3', 'sol4', 'sol5', 'sol6'] as const
export type Capa = (typeof SOLES)[number] | 'cielo' | 'crepusculo' | 'noche' | 'interior' | 'exterior'
export type Pesos = Partial<Record<Capa, number>>
const T_SOL = [0.035, 0.16, 0.33, 0.5, 0.67, 0.84, 0.965]

// d = fracción del día (0 sale el sol, 1 se pone) → sol, cielo, crepúsculo, noche, interior, exterior, exposición
export const CURVA: readonly (readonly number[])[] = [
  [-0.5, 0, 0, 0, 0.85, 1, 1, 1.05],
  [-0.13, 0, 0, 0.03, 0.85, 1, 1, 1.05],
  [-0.06, 0, 0.01, 0.42, 0.55, 0.85, 0.85, 1],
  [-0.015, 0, 0.04, 0.8, 0.1, 0.45, 0.35, 1],
  [0.035, 1.6, 0.1, 0.36, 0, 0.25, 0.08, 1.05],
  [0.1, 1.45, 0.22, 0.08, 0, 0.16, 0.02, 1.02],
  [0.2, 1.3, 0.36, 0, 0, 0.14, 0.02, 1],
  [0.5, 1.2, 0.46, 0, 0, 0.14, 0.02, 0.95],
  [0.8, 1.35, 0.36, 0, 0, 0.14, 0.02, 1],
  [0.9, 1.6, 0.22, 0.1, 0, 0.2, 0.04, 1.02],
  [0.965, 1.75, 0.1, 0.42, 0, 0.38, 0.16, 1.05],
  [1.015, 0, 0.04, 0.85, 0.08, 0.6, 0.5, 1],
  [1.06, 0, 0.01, 0.45, 0.55, 0.9, 0.9, 1],
  [1.13, 0, 0, 0.03, 0.85, 1, 1, 1.05],
  [1.5, 0, 0, 0, 0.85, 1, 1, 1.05],
]

const acotar = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

/**
 * @param d     fracción del día, de `fraccionDia`
 * @param nubes 0 despejado, 1 cubierto: el sol directo se apaga y la luz del cielo lo compensa en parte
 * @param luces 0 a 1: luces de la casa (interiores y exteriores)
 * @param tabla la del paquete; si falta, la de arriba
 */
export function pesosDe(d: number, nubes = 0, luces = 1, tabla = CURVA): { pesos: Pesos; exposicion: number } {
  const x = acotar(d, -0.5, 1.5)
  const i = Math.max(1, tabla.findIndex((f) => f[0]! >= x))
  const a = tabla[i - 1]!, b = tabla[i]!
  const k = (x - a[0]!) / (b[0]! - a[0]!)
  const v = (n: number) => a[n]! + (b[n]! - a[n]!) * k
  const n = acotar(nubes), sol = v(1) * (1 - 0.94 * n)
  const pesos: Pesos = { cielo: v(2) * (1 + 0.35 * n), crepusculo: v(3) * (1 - 0.4 * n), noche: v(4) * (1 - 0.5 * n), interior: v(5) * luces, exterior: v(6) * luces }
  if (sol > 0) {
    const j = acotar(T_SOL.findIndex((t) => t >= x) - 1, 0, T_SOL.length - 2)
    const s = x >= T_SOL.at(-1)! ? T_SOL.length - 2 : j
    const f = acotar((x - T_SOL[s]!) / (T_SOL[s + 1]! - T_SOL[s]!))
    pesos[SOLES[s]!] = sol * (1 - f)
    pesos[SOLES[s + 1]!] = sol * f
  }
  for (const c of Object.keys(pesos) as Capa[]) if (!(pesos[c]! > 1e-4)) delete pesos[c]
  return { pesos, exposicion: v(7) }
}

/** Cuánto de noche tiene la escena, para el respaldo de dos imágenes. */
export const nocturnidad = (d: number) => {
  const { pesos } = pesosDe(d)
  return acotar((pesos.exterior ?? 0) * 0.55 + (pesos.noche ?? 0) * 0.53)
}
