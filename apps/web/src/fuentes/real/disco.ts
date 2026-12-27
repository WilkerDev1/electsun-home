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

type Secreto = { lee(k: string): Promise<string | null>; guarda(k: string, v: string): Promise<unknown>; borra(k: string): Promise<unknown> }
const nativo = () => (globalThis as { electsunNativo?: { secreto: Secreto } }).electsunNativo?.secreto
/** Lo que abre la cuenta. En la app de Android, cifrado con una llave que no sale del teléfono; en el navegador, donde siempre. */
export const cofre = {
  propio: () => !!nativo(),
  getItem: async (k: string): Promise<string | null> => { const n = nativo(); return n ? n.lee(k) : disco.getItem(k) },
  setItem: async (k: string, v: string): Promise<void> => { const n = nativo(); if (!n) return disco.setItem(k, v); if (!mirando) await n.guarda(k, v) },
  removeItem: async (k: string): Promise<void> => { const n = nativo(); if (!n) return disco.removeItem(k); if (!mirando) await n.borra(k) },
}
