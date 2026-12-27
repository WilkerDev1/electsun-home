/** Guarda las fotos en IndexedDB hasta que se envía la visita: sobreviven a cerrar la pestaña y a quedarse sin batería. */
import { mirando } from '../../ui/mirar.ts'
const abrir = () => new Promise<IDBDatabase>((si, no) => { const r = indexedDB.open('electsun', 1); r.onupgradeneeded = () => r.result.createObjectStore('fotos'); r.onsuccess = () => si(r.result); r.onerror = () => no(r.error) })
let base: Promise<IDBDatabase> | undefined
const con = async <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
  const b = await (base ??= abrir())
  return new Promise<T>((si, no) => { const r = f(b.transaction('fotos', modo).objectStore('fotos')); r.onsuccess = () => si(r.result); r.onerror = () => no(r.error) })
}
export const almacen = {
  async guardar(id: string, uri: string): Promise<string> { if (mirando) return uri; const b = await (await fetch(uri)).blob(); await con('readwrite', (s) => s.put(b, id)); return uri },
  /** Tras recargar, la dirección anterior ya no vale: se hace otra. */
  async leer(id: string, uri: string): Promise<string> { const b = await con<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>).catch(() => undefined); return b ? URL.createObjectURL(b) : uri },
  /** Ya subió: se queda bajo su nombre del servidor. */
  async pasar(de: string, a: string): Promise<void> {
    const b = await con<Blob | undefined>('readonly', (s) => s.get(de) as IDBRequest<Blob | undefined>).catch(() => undefined)
    if (!b || de === a) return
    await con('readwrite', (s) => s.put(b, a)).then(() => con('readwrite', (s) => s.delete(de))).catch(() => {})
  },
  async borrar(id: string): Promise<void> { await con('readwrite', (s) => s.delete(id)).catch(() => {}) },
  /** Al cambiar de cuenta: fuera todas las fotos menos las que aún esperan para subir. */
  async vaciar(conservar: ReadonlySet<string>): Promise<void> {
    const ids = await con<IDBValidKey[]>('readonly', (s) => s.getAllKeys()).catch(() => [] as IDBValidKey[])
    for (const id of ids) if (!conservar.has(String(id))) await con('readwrite', (s) => s.delete(id)).catch(() => {})
  },
}
