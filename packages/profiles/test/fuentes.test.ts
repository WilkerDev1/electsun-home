import { expect, it } from 'vitest'
import { cargarPerfiles, FUENTES, fuenteDe, HISTORIA } from '../src/index.ts'

const perfiles = cargarPerfiles()
it('cada fuente que cita un perfil dice qué es y con qué licencia', () => {
  const citadas = new Set(perfiles.flatMap((p) => p.registros.flatMap((r) => r.fuentes)))
  expect([...citadas].filter((f) => !fuenteDe(f))).toEqual([])
  expect(FUENTES.filter((x) => ![...citadas].some((f) => f.startsWith(x.empieza))).map((x) => x.nombre)).toEqual([])
  // Una dirección no puede caer en dos.
  expect([...citadas].filter((f) => FUENTES.filter((x) => f.startsWith(x.empieza)).length > 1)).toEqual([])
})
it('la versión de cada perfil está apuntada: si falta, `node packages/profiles/historia.ts`', () => {
  expect(Object.fromEntries(perfiles.map((p) => [p.id, HISTORIA[p.id]?.[0]?.version]))).toEqual(Object.fromEntries(perfiles.map((p) => [p.id, p.version])))
  for (const p of perfiles) expect(HISTORIA[p.id]![0]!.registros).toBe(p.registros.length)
})
