/** La línea de puntos del mapa grande: la ruta de un técnico, nunca las visitas de todos unidas. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import '../src/datos/flota.ts'
import type { Grupo } from '../src/graficas/grupos.ts'
import { seguidos, traza } from '../src/graficas/ruta.ts'
import { rutaDelDia } from '../src/graficas/rutaDelDia.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const FLOTA = Api.Flota.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', 'tecnico-flota.json'), 'utf8')))
const A = FLOTA.agenda[0]!.tecnicoId!, B = '00000000-0000-4000-8000-00000000000b', muda = { pedir: () => new Promise(() => {}), escuchar: () => () => {} } as unknown as Fuente
/** El lunes 28: A, B, A, B, una cada dos horas desde las 8. */
const con = (deQuien: string[], estados: string[] = [], dia = '2026-12-28') => ({ ...FLOTA, agenda: deQuien.map((tecnicoId, i) => ({ ...FLOTA.agenda[i]!, tecnicoId, dia, estado: estados[i] ?? 'programada', programada: `${dia}T${String(12 + i * 2).padStart(2, '0')}:00:00.000Z` })) }) as typeof FLOTA
const entra = (id: string, rol: 'tecnico' | 'administrador', F: typeof FLOTA) => { arrancar(muda, { id, nombre: 'Persona', correo: 'p@example.com', rol }); poner('flota', {}, F); ponerAhora(Date.parse('2026-12-28T11:00:00Z')) }
const casas = (...i: number[]) => i.map((q) => FLOTA.agenda[q]!.sistemaId), vista = (r: ReturnType<typeof rutaDelDia>) => r?.pasos.map((p) => p.id)
afterEach(() => parar())

describe('la ruta del día', () => {
  it('con dos técnicos el mismo día, cada uno ve solo la suya y administración ninguna', () => {
    const F = con([A, B, A, B])
    entra(A, 'tecnico', F); expect(vista(rutaDelDia('tecnico', 7))).toEqual(casas(0, 2)); expect(rutaDelDia('tecnico', 7)!.pasos.map((p) => p.n)).toEqual([1, 2]); expect(rutaDelDia('tecnico', 7)!.cuando).toBe('de hoy'); parar()
    entra(B, 'tecnico', F); expect(vista(rutaDelDia('tecnico', 7))).toEqual(casas(1, 3)); parar()
    entra('00000000-0000-4000-8000-00000000000c', 'administrador', F); expect(rutaDelDia('admin', 7)).toBeNull()
  })
  it('con una sola parada sale su número, sin línea; sin ninguna, nada', () => {
    entra(A, 'tecnico', con([A, B, B])); const r = rutaDelDia('tecnico', 7)!; expect(vista(r)).toEqual(casas(0)); const g = { x: 0, y: 0 } as unknown as Grupo, z = traza(r.pasos, () => g); expect([z.T, z.N.map((q) => q.t)]).toEqual([[], ['1']]); parar()
    entra(A, 'tecnico', con([B, B])); expect(rutaDelDia('tecnico', 7)).toBeNull()
  })
  it('sabe qué queda atrás, y qué día es si no es hoy', () => {
    entra(A, 'tecnico', con([A, A, A], ['cerrada', 'en_curso'])); expect(rutaDelDia('tecnico', 11)!.pasos.map((p) => [p.hecha, p.pasada])).toEqual([[true, true], [false, true], [false, false]]); parar()
    entra(A, 'tecnico', con([A, A], [], '2026-12-29')); expect(rutaDelDia('tecnico', 7)!.cuando).toBe('de mañana'); parar()
    entra(A, 'tecnico', con([A, A], [], '2026-12-31')); expect(rutaDelDia('tecnico', 7)!.cuando).toBe('del jueves')
  })
})

describe('la ruta sobre los puntos', () => {
  const g = (...de: number[]): Grupo => ({ x: 0, y: 0, de }), X = g(0, 1), Y = g(2), en = (id: string) => ({ a: X, b: X, c: Y })[id]
  it('dos paradas en el mismo punto van sin línea y con sus dos números', () => { const { T, N } = traza([{ id: 'a', n: 1, hecha: true, pasada: true }, { id: 'b', n: 2 }, { id: 'c', n: 3 }], en); expect(T).toEqual([{ a: X, b: Y, pasada: false }]); expect(N).toMatchObject([{ g: X, t: '1,2', hecha: false }, { g: Y, t: '3', hecha: false }]) })
  it('una que no se ve no corta la línea, y sin número va solo la línea', () => { const { T, N } = traza([{ id: 'a' }, { id: 'no' }, { id: 'c' }], en); expect(T).toHaveLength(1); expect(N).toEqual([]) })
  it('sin ruta no pinta nada', () => expect(traza(null, en)).toEqual({ T: [], N: [] }))
  it('los números seguidos se resumen', () => expect([[1], [1, 2], [1, 2, 3], [1, 2, 3, 5]].map(seguidos)).toEqual(['1', '1,2', '1–3', '1–3,5']))
})
