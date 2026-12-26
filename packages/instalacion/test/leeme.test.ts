/** Lo que enseña el LEEME es lo que da el código. */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('los ejemplos del LEEME están al día', () => {
  const r = spawnSync(process.execPath, [join(import.meta.dirname, 'ejemplos.ts'), '--comprobar'], { encoding: 'utf8' })
  expect(r.stderr.trim()).toBe('')
  expect(r.status).toBe(0)
})
