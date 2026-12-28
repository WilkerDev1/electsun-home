/** Uno de cada. Lo largo llega en varios bloques, pedidos a horas distintas: si uno ya lo da por terminado, ese es el que sabe más. */
export function unicos<T extends { id: string; abierto: boolean }>(L: T[]): T[] {
  const M = new Map<string, T>()
  for (const e of L) if (!M.has(e.id) || !e.abierto) M.set(e.id, e)
  return [...M.values()]
}
