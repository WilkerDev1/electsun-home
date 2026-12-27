/** Lo que ve la oficina antes de publicar una visita: qué no quedó, la nota y si ya estaba cancelada o era de otro. */
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Api } from '@electsun/contratos'
import { porValidar, publicaVisita, validacionDe } from '../src/datos/validar.ts'
import type { Fuente } from '../src/fuentes/real/fuente.ts'
import { arrancar, parar, poner, ponerAhora } from '../src/fuentes/real/tienda.ts'

const VISITA = Api.Visita.parse(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'respuestas', 'gazcue-visita.json'), 'utf8'))), ID = VISITA.id, M = (n: number) => ({ id: `visita:${n}`, texto: `Motivo ${n}` })
let salio: unknown[] = []
const fuente = { pedir: (ruta: string, o: unknown) => (ruta === 'cerrarVisita' ? (salio.push(o), Promise.resolve(VISITA)) : new Promise(() => {})), escuchar: () => () => {} } as unknown as Fuente
const entra = (rol: 'administrador' | 'tecnico') => arrancar(fuente, { id: VISITA.tecnicoId!, nombre: 'Persona', correo: 'p@example.com', rol }), con = (x: Partial<Api.Visita>) => poner('visita', { id: ID }, { ...VISITA, ...x })
beforeEach(() => { salio = []; entra('administrador'); ponerAhora(Date.parse('2026-12-28T20:00:00Z')) })
afterEach(() => parar())

it('enseña lo que no quedó y la nota del técnico', () => {
  con({ cierre: { dicho: true, quien: 'Rafael Demo', cuando: '2026-12-28T19:00:00.000Z', pendientes: [M(1)], resueltos: [M(2)], nota: 'Falta una pieza' } })
  expect(validacionDe(ID)).toMatchObject({ pendientes: [M(1)], resueltos: [M(2)], nota: 'Falta una pieza', dicho: true, tarde: null, faltan: [] })
})
it('si fueron dos, se ve lo que dijo cada uno y a qué hora', () => {
  con({ cierre: { dicho: true, quien: 'Daniela Demo', cuando: '2026-12-28T19:00:00.000Z', pendientes: [], resueltos: [M(1)], nota: null, otros: [{ quien: 'Rafael Demo', cuando: '2026-12-28T17:30:00.000Z', pendientes: [M(1)], resueltos: [], nota: 'Falta una pieza' }] } })
  expect(validacionDe(ID)).toMatchObject({ quien: 'Daniela Demo', resueltos: [M(1)], otros: [{ quien: 'Rafael Demo', hora: 13.5, pendientes: [M(1)], nota: 'Falta una pieza' }] })
  con({ cierre: { dicho: true, quien: 'Daniela Demo', cuando: '2026-12-28T19:00:00.000Z', pendientes: [], resueltos: [M(1)], nota: null } }); expect(validacionDe(ID)).toMatchObject({ quien: null, otros: [] })
})
it('sin cierre no inventa que quedó todo resuelto', () => { con({ cierre: null }); expect(validacionDe(ID)).toMatchObject({ dicho: null, pendientes: [], resueltos: [], nota: null }) })
it('dice si llegó de una cancelada, con su motivo, o de una que ya era de otro', () => {
  const llego = { porque: 'cancelada' as const, motivo: 'No puede', fecha: '2026-12-28T18:00:00.000Z', visitaId: null }
  con({ tecnico: 'Rafael Demo', llego, faltan: ['Llegada: Cielo'] }); expect(validacionDe(ID)).toMatchObject({ tarde: 'Rafael Demo la hizo sin señal, después de cancelarla (No puede).', faltan: ['Llegada: Cielo'] })
  con({ tecnico: 'Rafael Demo', llego: { ...llego, porque: 'reasignada', motivo: null }, aparte: [{ id: ID, tecnico: 'Daniela Demo', estado: 'programada' }] }); expect(validacionDe(ID)!.tarde).toBe('Rafael Demo la hizo sin señal cuando ya era de Daniela Demo.')
})
it('publica sin `resueltos` si la oficina no cambió nada: vale lo del técnico', async () => {
  expect(await publicaVisita(ID, { resumen: ' Listo ', salud: 90 })).toBeNull(); await publicaVisita(ID, { resumen: 'Listo', salud: 90, resueltos: [] })
  expect(JSON.stringify(salio[0])).not.toContain('resueltos'); expect(JSON.stringify(salio[0])).toContain('"resumen":"Listo"'); expect(JSON.stringify(salio[1])).toContain('"resueltos":[]')
})
it('el técnico no pide la lista de la oficina', () => { parar(); entra('tecnico'); expect(porValidar()).toEqual([]) })
