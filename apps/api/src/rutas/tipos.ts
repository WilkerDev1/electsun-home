import type { FastifyRequest } from 'fastify'
import type { z } from 'zod'
import type { NombreRuta, RUTAS, Salida } from '@electsun/contratos'
import type { Ctx } from '../contexto.ts'
import type { Quien, Sistema } from '../consultas/sistemas.ts'

type Sale<N extends NombreRuta, C extends 'entrada' | 'consulta'> =
  (typeof RUTAS)[N] extends Record<C, infer E extends z.ZodType> ? z.output<E> : undefined

export interface Peticion<N extends NombreRuta> {
  ctx: Ctx
  /** Nulo solo en rutas públicas. */
  u: Quien
  /** El sistema al que pertenece `:id`, ya comprobado el acceso. */
  s: Sistema
  id: string
  entrada: Sale<N, 'entrada'>
  consulta: Sale<N, 'consulta'>
  req: FastifyRequest
  token: string
  ponerCookie(token: string | null): void
}
export type Manejadores<N extends NombreRuta> = { [K in N]: (p: Peticion<K>) => Promise<Salida<K>> }
