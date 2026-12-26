import { createHash } from 'node:crypto'

/** Ids estables: los enlaces de la app siguen valiendo tras volver a sembrar. */
export function idDemo(nombre: string): string {
  const h = createHash('sha256').update(`demo:${nombre}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}
