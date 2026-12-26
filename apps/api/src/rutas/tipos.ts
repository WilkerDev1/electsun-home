import type { FastifyRequest } from 'fastify'
import type { z } from 'zod'
import type { NombreApi, RUTAS, Salida } from '@electsun/contratos'
import type { Ctx } from '../contexto.ts'
import type { Cliente, Quien, Sistema } from '../consultas/sistemas.ts'

type Sale<N extends NombreApi, C extends 'entrada' | 'consulta'> =
  (typeof RUTAS)[N] extends Record<C, infer E extends z.ZodType> ? z.output<E> : undefined

export interface Peticion<N extends NombreApi> {
  ctx: Ctx
  /** Nulo solo en rutas públicas. */
  u: Quien
  /** El sistema al que pertenece `:id`, ya comprobado el acceso. */
  s: Sistema
  /** El cliente, en `/clientes/:id` y en la cotización de quien aún no tiene sistema: entonces no hay `s`. */
  c: Cliente
  id: string
  entrada: Sale<N, 'entrada'>
  consulta: Sale<N, 'consulta'>
  req: FastifyRequest
  token: string
  ponerCookie(token: string | null): void
}
export type Manejadores<N extends NombreApi> = { [K in N]: (p: Peticion<K>) => Promise<Salida<K>> }
