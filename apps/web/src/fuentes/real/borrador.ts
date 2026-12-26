/** Algo a medio escribir (el alta de un cliente). Es de quien lo escribe: otra cuenta ni lo ve ni lo pisa. */
import { escribir } from './copias.ts'
import { disco } from './disco.ts'

export function borradorDe(nombre: string, usuarioId: string) {
  const clave = `electsun.${nombre}.${usuarioId}`, antigua = `electsun.${nombre}`
  return {
    async leer<T>(): Promise<T | null> {
      try {
        let t = await disco.getItem(clave)
        // El de una versión anterior no llevaba dueño: es de quien está.
        if (!t && (t = await disco.getItem(antigua))) { await escribir(clave, t); await disco.removeItem(antigua) }
        return t ? (JSON.parse(t) as T) : null
      } catch { return null }
    },
    /** Si no cabe, falla: quien lo llama lo dice. */
    guardar: (x: unknown) => escribir(clave, JSON.stringify(x)),
    borrar: () => disco.removeItem(clave).catch(() => {}),
  }
}
