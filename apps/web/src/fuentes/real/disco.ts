/** El almacén del navegador con la forma asíncrona que esperan la sesión, la cola y las copias. Mirando como otro no se escribe en él. */
import { mirando } from '../../ui/mirar.ts'

const L = () => globalThis.localStorage
export const disco = {
  getItem: async (k: string): Promise<string | null> => L().getItem(k),
  setItem: async (k: string, v: string): Promise<void> => { if (!mirando) L().setItem(k, v) },
  removeItem: async (k: string): Promise<void> => { if (!mirando) L().removeItem(k) },
  getAllKeys: async (): Promise<string[]> => Array.from({ length: L().length }, (_, i) => L().key(i)!),
}
