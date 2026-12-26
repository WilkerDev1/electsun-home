import { cargarPerfiles } from '@electsun/perfiles'
import { expect, it } from 'vitest'
import { buscar } from '../src/index.ts'
import { Esclavo } from './esclavo.ts'

const reales = cargarPerfiles()
it('la búsqueda rápida sin nadie al otro lado acaba en un tiempo razonable', async () => {
  const t0 = Date.now()
  const { hallazgo, probadas } = await buscar(new Esclavo({ id: 99, registros: {} }).abridor(), { perfiles: reales })
  expect(hallazgo).toBeNull()
  expect(probadas).toBeGreaterThan(3)
  expect(Date.now() - t0).toBeLessThan(60_000)
}, 70_000)
