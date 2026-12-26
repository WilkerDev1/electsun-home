/** La base en crudo, para copiarla y restaurarla: la misma que abre la API, pero sin aplicar migraciones. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { abrirPglite, migrationsFolder } from './conexion.ts'

export interface Cruda {
  consultar<T = Record<string, unknown>>(sql: string): Promise<T[]>
  /** Solo la embebida: su carpeta entera, en un tar. */
  volcar?(): Promise<Buffer>
  cerrar(): Promise<void>
}

/** PostgreSQL si hay `url`; si no, la PGlite de `carpeta`. Una sola conexión: las transacciones valen. */
export async function abrirCruda(o: { url?: string; carpeta: string; desde?: Buffer }): Promise<Cruda> {
  if (o.url) {
    const c = new pg.Client({ connectionString: o.url, connectionTimeoutMillis: 5000 })
    c.on('error', () => {})
    await c.connect().catch((e: Error) => { throw new Error(`PostgreSQL no responde (${e.message}). Levántalo con \`pnpm base\`.`) })
    return { consultar: async <T>(q: string) => (await c.query(q)).rows as T[], cerrar: () => c.end() }
  }
  const { cliente, soltar } = await abrirPglite(o.carpeta, o.desde && new Blob([new Uint8Array(o.desde)]))
  return {
    consultar: async <T>(q: string) => (await cliente.query(q)).rows as T[],
    volcar: async () => Buffer.from(await (await cliente.dumpDataDir('none')).arrayBuffer()),
    cerrar: async () => { try { await cliente.close() } finally { soltar() } },
  }
}

/** ¿Hay una base embebida en `carpeta`? Abrirla cuando no la hay crearía una vacía. */
export const hayPglite = (carpeta: string) => existsSync(join(carpeta, 'PG_VERSION'))

/** Las migraciones que trae este código, por la marca con la que la base apunta las aplicadas. */
export const migracionesDelCodigo = () => new Map(
  (JSON.parse(readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as { entries: { when: number; tag: string }[] })
    .entries.map((e) => [e.when, e.tag]),
)
