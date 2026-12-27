/**
 * Lo guardado en el teléfono para verlo sin señal. Son copias de lo que hay en el servidor: se borran al salir y,
 * las viejas, solas. Lo que aún no subió no pasa por aquí: lo lleva la cola.
 */
import { mirando } from '../../ui/mirar.ts'
import { disco } from './disco.ts'

export const COPIA_VISITA = 'electsun.visita.', COPIA_DATO = 'electsun.copia.'
export const DIAS_COPIA = 14
const esCopia = (k: string) => k.startsWith(COPIA_VISITA) || k.startsWith(COPIA_DATO)

interface Guardada { guardada: number; dato: unknown }
const es = (x: unknown): x is Guardada => !!x && typeof x === 'object' && 'guardada' in x && 'dato' in x
/** `undefined`: ilegible. Las de antes no llevaban fecha. */
const abrir = (t: string | null): Guardada | { guardada: null; dato: unknown } | undefined => {
  if (!t) return undefined
  try { const x = JSON.parse(t) as unknown; return es(x) ? x : { guardada: null, dato: x } } catch { return undefined }
}

const copias = async () => (await disco.getAllKeys()).filter(esCopia)
/** De la más vieja a la más nueva. */
async function porEdad(): Promise<string[]> {
  const l = await Promise.all((await copias()).map(async (k) => ({ k, t: abrir(await disco.getItem(k))?.guardada ?? 0 })))
  return l.sort((a, b) => a.t - b.t).map((x) => x.k)
}

/** Escribe algo que no se puede perder: si no cabe, tira copias, las más viejas primero. Si ni así, falla. */
export async function escribir(clave: string, texto: string): Promise<void> {
  try { return await disco.setItem(clave, texto) } catch (e) {
    for (const k of await porEdad()) {
      if (k === clave) continue
      await disco.removeItem(k)
      try { return await disco.setItem(clave, texto) } catch { /* se tira la siguiente */ }
    }
    throw e
  }
}

/** Lo guardado es de quien está dentro: mirando como otro ni se lee ni se escribe (escribir ya lo frena `disco`). */
const leido = async (clave: string) => (mirando ? undefined : abrir(await disco.getItem(clave).catch(() => null)))

/** Una copia que no cabe no es un error: se vuelve a pedir cuando haya señal. */
export const guardarCopia = (clave: string, dato: unknown): Promise<void> => escribir(clave, JSON.stringify({ guardada: Date.now(), dato } satisfies Guardada)).catch(() => {})
export async function leerCopia<T>(clave: string): Promise<T | null> {
  const x = await leido(clave)
  return x ? (x.dato as T) : null
}

/** Con su fecha, para poder decir de cuándo es lo que se ve. */
export async function leerCopiaFechada(clave: string): Promise<{ guardada: number; dato: unknown } | null> {
  const x = await leido(clave)
  return x && x.guardada !== null ? { guardada: x.guardada, dato: x.dato } : null
}

/** Al abrir la app: fuera las de más de dos semanas y las ilegibles. */
export async function purgarCopias(ahora = Date.now(), dias = DIAS_COPIA): Promise<void> {
  for (const k of await copias()) {
    const x = abrir(await disco.getItem(k))
    if (!x || (x.guardada !== null && ahora - x.guardada > dias * 86_400_000)) await disco.removeItem(k)
    // Sin fecha no se sabe su edad: empieza a contar hoy.
    else if (x.guardada === null) await disco.setItem(k, JSON.stringify({ guardada: ahora, dato: x.dato })).catch(() => {})
  }
}

/** Al salir, o al entrar otra persona: nada de clientes, sistemas ni visitas se queda. */
export async function borrarCopias(): Promise<void> {
  for (const k of [...(await copias()), 'electsun.sistema']) await disco.removeItem(k)
}
