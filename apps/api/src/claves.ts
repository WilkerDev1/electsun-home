import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const derivar = (clave: string, sal: Buffer) =>
  new Promise<Buffer>((ok, mal) => scrypt(clave, sal, 32, { N: 16384 }, (e, k) => (e ? mal(e) : ok(k))))

export async function cifrar(clave: string): Promise<string> {
  const sal = randomBytes(16)
  return `scrypt$${sal.toString('base64url')}$${(await derivar(clave, sal)).toString('base64url')}`
}

export async function comprobar(clave: string, guardada: string): Promise<boolean> {
  const [, sal, hash] = guardada.split('$')
  if (!sal || !hash) return false
  return timingSafeEqual(await derivar(clave, Buffer.from(sal, 'base64url')), Buffer.from(hash, 'base64url'))
}

export const huella = (texto: string) => createHash('sha256').update(texto).digest('hex')
export const iguales = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

/** Cuenta intentos por clave dentro de una ventana, en memoria. */
export function limitador(maximo: number, ventanaMs: number, ahora: () => Date) {
  const marcas = new Map<string, number[]>()
  const recientes = (k: string) => (marcas.get(k) ?? []).filter((t) => ahora().getTime() - t < ventanaMs)
  return {
    agotado: (k: string) => recientes(k).length >= maximo,
    /** Segundos hasta que vuelva a caber uno. */
    faltan(k: string) { const r = recientes(k); return r.length < maximo ? 0 : Math.max(1, Math.ceil((r[r.length - maximo]! + ventanaMs - ahora().getTime()) / 1000)) },
    anotar(k: string) {
      if (marcas.size > 10_000) marcas.clear()
      marcas.set(k, [...recientes(k), ahora().getTime()])
    },
    /** Quita el último anotado: un intento que resultó bueno no gasta cupo. */
    descontar: (k: string) => void marcas.set(k, recientes(k).slice(0, -1)),
    limpiar: (k: string) => void marcas.delete(k),
  }
}
