import { describe, expect, it } from 'vitest'
import type { Agenda, Motivo } from '@electsun/agenda'
import type { Parada } from '../src/datos/flota.ts'
import { jornadaDe } from '../src/datos/jornada.ts'
import { kmRuta } from '../src/pantallas/tecnico.tsx'

const motivo = (id: string, texto: string): Motivo => ({ id, casa: 'c', tipo: 'averia', texto, desde: 0, grave: false, minutos: 60, techo: false, resuelto: false })
const agenda: Agenda = {
  ahora: Date.parse('2026-03-02T12:00:00Z'), zona: 'America/Santo_Domingo', semana: [null, ...Array.from({ length: 5 }, () => ({ desde: 480, hasta: 1020 })), null],
  tecnicos: [{ id: 't', nombre: 'Técnico Demo', base: null, semana: null }], ausencias: [], casas: [{ id: 'c', nombre: 'Casa Demo', lugar: { latitud: 18.47, longitud: -69.9 }, instalo: null }],
  motivos: [motivo('a', 'Protector quemado'), motivo('b', 'Cable suelto')],
  visitas: [{ id: 'v', casa: 'c', tecnico: 't', dia: '2026-03-02', orden: 0, dicho: null, confirmada: null, cancelada: null, motivos: ['a'], minutos: null, sigue: null }], descartes: [], hechos: [], lluvia: [],
}

describe('el día del técnico', () => {
  it('dice también el motivo que se sumó después de ponerle la visita', () => {
    const [p] = jornadaDe(agenda, 't', '2026-03-02', (id) => ({ id, motivo: 'Protector quemado' }) as never)
    expect(p!.motivo).toBe('Protector quemado. Cable suelto')
    expect(p!.dura).toBe(2)
  })
  it('los kilómetros de la ruta son estimados y lo dicen; si no se sabe ninguno, no se ponen', () => {
    const paradas = (...km: (number | null)[]) => km.map((x) => ({ km: x }) as Parada)
    expect(kmRuta(paradas(12.4, null, 8))).toBe('≈ 20 km')
    expect(kmRuta(paradas(null, null))).toBe('')
  })
})
