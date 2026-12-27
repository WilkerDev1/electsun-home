/** El almacén del navegador con la forma asíncrona que esperan la sesión, la cola y las copias. Mirando como otro no se escribe en él. */
import { esApp, secreto } from '../../nativo/puente.ts'
import { mirando } from '../../ui/mirar.ts'

const L = () => globalThis.localStorage
/** En la app de Android, lo que lleva la sesión va cifrado con la llave del teléfono, y de ahí la toma el binario para bajar documentos. */
const cifrada = (k: string) => esApp && (k === 'electsun.sesion' || k === 'electsun.porCerrar')
export const disco = {
  getItem: async (k: string): Promise<string | null> => (cifrada(k) ? secreto.lee(k) : L().getItem(k)),
  setItem: async (k: string, v: string): Promise<void> => { if (mirando) return; if (cifrada(k)) await secreto.guarda(k, v); else L().setItem(k, v) },
  removeItem: async (k: string): Promise<void> => { if (mirando) return; if (cifrada(k)) await secreto.borra(k); else L().removeItem(k) },
  getAllKeys: async (): Promise<string[]> => Array.from({ length: L().length }, (_, i) => L().key(i)!),
}
