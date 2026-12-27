import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// Drizzle solo aplica lo que lleva fecha posterior a lo último aplicado: una migración con fecha atrasada se salta sin avisar,
// y una con fecha futura hace que se salten las que vengan después.
it('las migraciones van en orden de fecha, y ninguna está en el futuro', () => {
  const { entries } = JSON.parse(readFileSync(new URL('../migraciones/meta/_journal.json', import.meta.url), 'utf8')) as { entries: { tag: string; when: number }[] }
  for (const [i, e] of entries.entries()) if (i) expect(e.when, e.tag).toBeGreaterThan(entries[i - 1]!.when)
  expect(entries.at(-1)!.when).toBeLessThan(Date.now() + 3_600_000)
})
