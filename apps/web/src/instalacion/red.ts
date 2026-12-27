import type { Ahora, Pasa, Valor } from './motor.ts'

const callada: Valor = { valor: null, motivo: 'sin_medida', porque: 'no_lo_ve' }
const calla = (v: Valor): Valor => (v.valor !== null && v.supone?.includes('servicio_120_240') ? callada : v)
/** Sin la red de la casa anotada, una corriente deducida sale de suponer que es de 120/240 V: puede ser el doble. No se enseña, ni lo que sale de ella. */
export function sinRedSupuesta(a: Ahora): Ahora {
  const de = <T extends Pasa>(R: Record<string, T>, k: readonly (keyof T)[]): Record<string, T> => Object.fromEntries(Object.entries(R).map(([id, p]) => [id, { ...p, ...Object.fromEntries(k.map((q) => [q, calla(p[q] as Valor)])), fases: p.fases?.map(calla) ?? null }]))
  return { piezas: de(a.piezas, ['corriente', 'uso']), cables: de(a.cables, ['corriente', 'uso', 'caidaV', 'caida']) }
}
