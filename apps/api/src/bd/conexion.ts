import { mkdirSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle as enPglite } from 'drizzle-orm/pglite'
import { migrate as migrarPglite } from 'drizzle-orm/pglite/migrator'
import { drizzle as enPg } from 'drizzle-orm/node-postgres'
import { migrate as migrarPg } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { tomarTurno } from './turno.ts'

export type Bd = PgDatabase<PgQueryResultHKT>
export const migrationsFolder = fileURLToPath(new URL('../../migraciones', import.meta.url))

/** PostgreSQL si hay `url`; si no, PGlite en `carpeta` (en memoria si no se da). Aplica las migraciones. */
export async function abrirBd(o: { url?: string; carpeta?: string }): Promise<{ bd: Bd; cerrar(): Promise<void> }> {
  if (o.url) {
    const pool = new pg.Pool({ connectionString: o.url, max: 5, connectionTimeoutMillis: 5000 })
    // Si la base se reinicia, las conexiones caídas se anotan y se reemplazan: sin estos avisos el proceso muere.
    pool.on('error', (e) => console.error('base:', e.message))
    pool.on('connect', (c) => c.on('error', () => {}))
    const bd = enPg(pool, { casing: 'snake_case' })
    await migrarPg(bd, { migrationsFolder }).catch(async (e: Error & { cause?: { code?: string } }) => {
      await pool.end()
      if (e.cause?.code !== 'ECONNREFUSED') throw e
      throw new Error('PostgreSQL no responde. Levántalo con `pnpm base` (o quita BD_CLAVE y DATABASE_URL del .env para usar PGlite).')
    })
    return { bd, cerrar: () => pool.end() }
  }
  const { cliente, soltar } = await abrirPglite(o.carpeta)
  try {
    const bd = enPglite(cliente, { casing: 'snake_case' })
    await migrarPglite(bd, { migrationsFolder })
    return { bd, cerrar: async () => { await cliente.close(); soltar() } }
  } catch (e) {
    soltar()
    throw e
  }
}

/** El turno de la base embebida de `carpeta`: quien lo tiene es el único que puede abrirla. */
export function turnoDeBd(carpeta: string): () => void {
  mkdirSync(carpeta, { recursive: true })
  // Al lado y no dentro: PGlite solo crea la base en una carpeta vacía.
  const turno = tomarTurno(`${realpathSync(carpeta)}.turno`)
  if (!turno) throw new Error(`Otro proceso tiene abierta la base de ${carpeta}. Ciérralo antes: dos a la vez pierden datos.`)
  return turno
}

/** PGlite con su turno, sin migrar. `desde` crea la base con lo que sacó `dumpDataDir`. */
export async function abrirPglite(carpeta?: string, desde?: Blob): Promise<{ cliente: PGlite; soltar(): void }> {
  const soltar = carpeta ? turnoDeBd(carpeta) : () => {}
  try {
    // Ajustes de memoria: la demo cabe de sobra en 8 MB de caché.
    const cliente = await PGlite.create(carpeta, {
      startParams: [...PGlite.defaultStartParams, '-c', 'shared_buffers=8MB', '-c', 'work_mem=2MB'],
      ...(desde && { loadDataDir: desde }),
    })
    return { cliente, soltar }
  } catch (e) {
    soltar()
    throw e
  }
}
