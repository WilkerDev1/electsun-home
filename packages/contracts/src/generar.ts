/** Escribe en `generado/` (fuera de git) los esquemas JSON y el OpenAPI, para quien los quiera en otro lenguaje. `pnpm contratos` */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { METRICAS } from './metricas.ts'
import { TramaLink, VistaLink } from './link.ts'
import * as msg from './mensajes.ts'
import { Perfil } from './perfil.ts'
import * as api from './api.ts'
import { RUTAS, type Ruta } from './rutas.ts'

const carpeta = fileURLToPath(new URL('../generado/', import.meta.url))
mkdirSync(carpeta, { recursive: true })
const escribe = (nombre: string, dato: unknown) => writeFileSync(`${carpeta}${nombre}`, JSON.stringify(dato, null, 2) + '\n')

escribe('metricas.json', METRICAS)
escribe('perfil.schema.json', z.toJSONSchema(Perfil, { io: 'input' }))
escribe('mensajes.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $defs: Object.fromEntries(
    (['MsgEstado', 'MsgEquipo', 'MsgTelemetria', 'MsgEvento', 'MsgOrden', 'MsgRespuesta'] as const).map((n) => [n, z.toJSONSchema(msg[n], { io: 'input' })]),
  ),
})
escribe('link.schema.json', {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $defs: { VistaLink: z.toJSONSchema(VistaLink, { io: 'input' }), TramaLink: z.toJSONSchema(TramaLink, { io: 'input' }) },
})

const esquema = (s: z.ZodType, io: 'input' | 'output') => {
  const { $schema: _, ...resto } = z.toJSONSchema(s, { io }) as Record<string, unknown>
  return resto
}
const paths: Record<string, Record<string, unknown>> = {}
for (const [nombre, r] of Object.entries(RUTAS) as [string, Ruta][]) {
  const camino = r.ruta.replace(/:(\w+)/g, '{$1}')
  const params = [...r.ruta.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: m[1] === 'vista' ? { type: 'string' } : { type: 'string', format: 'uuid' } }))
  const consulta = r.consulta ? (esquema(r.consulta, 'input') as { properties?: Record<string, unknown>; required?: string[] }) : undefined
  ;(paths[camino] ??= {})[r.metodo.toLowerCase()] = {
    operationId: nombre,
    summary: r.resumen,
    description: r.roles === 'publica' ? 'Pública' : `Roles: ${r.roles.join(', ')}`,
    ...(r.roles === 'publica' ? { security: [] } : {}),
    parameters: [...params, ...Object.entries(consulta?.properties ?? {}).map(([n, s]) => ({ name: n, in: 'query', required: consulta?.required?.includes(n) ?? false, schema: s }))],
    ...(r.entrada ? { requestBody: { required: true, content: { 'application/json': { schema: esquema(r.entrada, 'input') } } } } : {}),
    responses: {
      200: { description: 'Bien', content: { 'application/json': { schema: esquema(r.salida, 'output') } } },
      default: { description: 'Error', content: { 'application/json': { schema: esquema(api.ErrorApi, 'output') } } },
    },
  }
}
escribe('openapi.json', {
  openapi: '3.1.0',
  info: { title: 'Electsun Home', version: '0.1.0' },
  servers: [{ url: '/api' }],
  security: [{ sesion: [] }],
  components: { securitySchemes: { sesion: { type: 'http', scheme: 'bearer' } } },
  paths,
})
console.log('Contratos generados en packages/contracts/generado')
