/** Un equipo y unas casas de mentira, y verbos para contar un día como lo contaría una persona. */
import { expect } from 'vitest'
import { aplicar, instante, jornada, type Agenda, type Casa, type Decision, type Dia, type Hecho, type Motivo, type Semana, type Visita } from '../src/index.ts'

export const ZONA = 'America/Santo_Domingo'
/** De lunes a sábado, de 8 a 6. */
export const SEMANA: Semana = [null, ...Array.from({ length: 6 }, () => ({ desde: 480, hasta: 1080 }))]
/** «10:30» del 12 de enero de 2027, martes, si no se dice otro día. */
export const HOY = '2027-01-12'
export const h = (hora: string) => { const [a, b] = hora.split(':').map(Number) as [number, number]; return a * 60 + b }
export const a = (hora: string, dia: Dia = HOY) => instante(dia, h(hora), ZONA)

export const TECNICOS: Agenda['tecnicos'] = [
  { id: 'rafael', nombre: 'Rafael', base: { latitud: 18.486, longitud: -69.931 }, semana: null },
  { id: 'ramona', nombre: 'Ramona', base: { latitud: 18.45, longitud: -69.98 }, semana: null },
  { id: 'yeison', nombre: 'Yeison', base: { latitud: 18.5, longitud: -69.86 }, semana: null },
]
const casa = (id: string, latitud: number, longitud: number, instalo: string | null = null): Casa => ({ id, nombre: `Casa ${id}`, lugar: { latitud, longitud }, instalo })
export const CASAS = [
  casa('Naco', 18.478, -69.932), casa('Gazcue', 18.468, -69.897), casa('Haina', 18.42, -70.03, 'ramona'), casa('Prados', 18.476, -69.956),
  casa('Ozama', 18.49, -69.87), casa('Herrera', 18.47, -69.98), casa('Mella', 18.56, -69.905), casa('Arroyo', 18.5, -69.99, 'rafael'), casa('Yamasa', 18.63, -69.9),
]
export const motivo = (id: string, casa: string, algo: Partial<Motivo> = {}): Motivo =>
  ({ id, casa, tipo: 'solicitud', texto: `Motivo ${id}`, desde: a('9:00', '2027-01-08'), grave: false, minutos: 90, techo: false, resuelto: false, ...algo })
export const visita = (casa: string, tecnico: string, dia: Dia, orden: number, algo: Partial<Visita> = {}): Visita =>
  ({ id: `v-${casa}`, casa, tecnico, dia, orden, dicho: null, confirmada: null, cancelada: null, motivos: [`m-${casa}`], minutos: null, sigue: null, ...algo })

/** Una agenda a esa hora, con un motivo por cada visita si no se dan otros. */
export function agenda(hora: string, visitas: Visita[] = [], algo: Partial<Agenda> = {}): Agenda {
  return {
    ahora: a(hora), zona: ZONA, semana: SEMANA, tecnicos: TECNICOS, ausencias: [], casas: CASAS, visitas, descartes: [], hechos: [], lluvia: [], ...algo,
    motivos: [...visitas.map((v) => motivo(`m-${v.casa}`, v.casa)), ...(algo.motivos ?? [])],
  }
}
let n = 0
export const hecho = (que: Hecho['que'], casa: string, hora: string, tecnico = 'rafael', algo: Partial<Hecho> = {}): Hecho =>
  ({ id: `h${++n}`, visita: `v-${casa}`, tecnico, que, cuando: a(hora), ...(que === 'termine' ? { resueltos: [`m-${casa}`] } : {}), ...algo })
export const alas = (x: Agenda, hora: string, ...hechos: Hecho[]): Agenda => ({ ...x, ahora: a(hora), hechos: [...x.hechos, ...hechos] })

export function acepta(x: Agenda, d: Decision) {
  const r = aplicar(x, d)
  if (!r.ok) expect.fail(`No se pudo aplicar: ${r.porque}`)
  return r
}
/** «Naco 8:30, Gazcue 10:15»: el día en una línea. */
export const enLinea = (x: Agenda, tecnico: string, dia: Dia = HOY) =>
  jornada(x, tecnico, dia).paradas.map((p) => `${p.casa} ${Math.floor(p.llega / 60)}:${String(p.llega % 60).padStart(2, '0')}`).join(', ')
export const avisos = (x: Agenda, tecnico: string, dia: Dia = HOY) => jornada(x, tecnico, dia).avisos.map((y) => `${y.que} ${y.visita.slice(2)}`)
