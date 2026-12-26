/** El almacén del navegador con la forma asíncrona que esperan la sesión, la cola y las copias. */
const L = () => globalThis.localStorage
export const disco = {
  getItem: async (k: string): Promise<string | null> => L().getItem(k),
  setItem: async (k: string, v: string): Promise<void> => L().setItem(k, v),
  removeItem: async (k: string): Promise<void> => L().removeItem(k),
  getAllKeys: async (): Promise<string[]> => Array.from({ length: L().length }, (_, i) => L().key(i)!),
}
