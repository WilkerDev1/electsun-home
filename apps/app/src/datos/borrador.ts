/** Algo a medio escribir (el alta de un cliente). Es de quien lo escribe: otra cuenta ni lo ve ni lo pisa. */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { escribir } from './copias'

export function borradorDe(nombre: string, usuarioId: string) {
  const clave = `electsun.${nombre}.${usuarioId}`, antigua = `electsun.${nombre}`
  return {
    async leer<T>(): Promise<T | null> {
      try {
        let t = await AsyncStorage.getItem(clave)
        // El de una versión anterior no llevaba dueño: es de quien está.
        if (!t && (t = await AsyncStorage.getItem(antigua))) { await escribir(clave, t); await AsyncStorage.removeItem(antigua) }
        return t ? (JSON.parse(t) as T) : null
      } catch { return null }
    },
    /** Si no cabe, falla: quien lo llama lo dice. */
    guardar: (x: unknown) => escribir(clave, JSON.stringify(x)),
    borrar: () => AsyncStorage.removeItem(clave).catch(() => {}),
  }
}
