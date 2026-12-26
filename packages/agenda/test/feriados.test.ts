import { describe, expect, it } from 'vitest'
import { feriado, feriados } from '../src/index.ts'

describe('los feriados dominicanos', () => {
  it('coinciden con los calendarios del Ministerio de Trabajo', () => {
    // https://centralnoticias.gob.do/ministerio-de-trabajo-informa-dias-feriados-correspondientes-al-ano-2027/
    expect([...feriados(2027).keys()]).toEqual([
      '2027-01-01', '2027-01-04', '2027-01-21', '2027-01-25', '2027-02-27', '2027-03-26', '2027-05-01', '2027-05-27', '2027-08-16', '2027-09-24', '2027-11-06', '2027-12-25',
    ])
    // https://presidencia.gob.do/noticias/ministerio-de-trabajo-informa-dias-feriados-correspondientes-al-ano-2026
    expect([...feriados(2026).keys()]).toEqual([
      '2026-01-01', '2026-01-05', '2026-01-21', '2026-01-26', '2026-02-27', '2026-04-03', '2026-05-04', '2026-06-04', '2026-08-16', '2026-09-24', '2026-11-09', '2026-12-25',
    ])
    // El de 2024, con cambio de gobierno: el 16 de agosto, viernes, no se movió.
    // https://presidencia.gob.do/noticias/ministerio-de-trabajo-informa-dias-feriados-correspondientes-al-ano-2024
    expect([...feriados(2024).keys()]).toEqual([
      '2024-01-01', '2024-01-06', '2024-01-21', '2024-01-29', '2024-02-27', '2024-03-29', '2024-04-29', '2024-05-30', '2024-08-16', '2024-09-24', '2024-11-04', '2024-12-25',
    ])
  })
  it('el día del trabajo en domingo pasa al lunes', () => {
    expect([feriado('2033-05-01'), feriado('2033-05-02')]).toEqual([null, 'Día del Trabajo'])
  })
})
