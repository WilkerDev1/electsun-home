import { describe, expect, it } from 'vitest'
import { comparar, dinero, energia, enTexto, fechaLarga, hace, horaDe, moverPeriodo, nombrePeriodo, porciento, potencia } from '../src/formato.ts'

describe('cifras', () => {
  it('lo que no se leyó es una raya, nunca cero', () => {
    for (const f of [potencia, energia, porciento]) for (const v of [null, undefined, NaN]) expect(f(v)).toEqual({ valor: '—', unidad: '' })
    expect(potencia(0)).toEqual({ valor: '0', unidad: 'W' })
    expect(dinero(null)).toBe('—')
    expect(enTexto(potencia(null))).toBe('sin lectura')
  })
  it('potencia en W o kW, sin signo', () => {
    expect(potencia(643)).toEqual({ valor: '640', unidad: 'W' })
    expect(potencia(-1840)).toEqual({ valor: '1.8', unidad: 'kW' })
    expect(potencia(949)).toEqual({ valor: '950', unidad: 'W' })
    expect(potencia(120_400)).toEqual({ valor: '120', unidad: 'kW' })
  })
  it('energía en kWh, con miles', () => {
    expect(energia(18.44)).toEqual({ valor: '18.4', unidad: 'kWh' })
    expect(energia(1234)).toEqual({ valor: '1,234', unidad: 'kWh' })
    expect(energia(12_345)).toEqual({ valor: '12,345', unidad: 'kWh' })
  })
  it('dinero', () => { expect(dinero(12500)).toBe('RD$12,500'); expect(dinero(99.5, 'USD')).toBe('US$99.50') })
})
describe('horas y fechas', () => {
  it('doce horas', () => { expect([0, 390, 720, 1100, 1440].map(horaDe)).toEqual(['12:00 am', '6:30 am', '12:00 pm', '6:20 pm', '12:00 am']) })
  it('fecha larga', () => {
    expect(fechaLarga('2026-12-24', '2026-12-20')).toBe('jueves 24 de diciembre')
    expect(fechaLarga('2027-01-14', '2026-12-26')).toBe('14 de enero de 2027')
  })
  it('hace', () => { expect([10_000, 240_000, 3 * 3_600_000, 26 * 3_600_000, 50 * 3_600_000].map(hace)).toEqual(['ahora', 'hace 4 min', 'hace 3 h', 'hace 1 día', 'hace 2 días']) })
})
describe('periodos', () => {
  const hoy = '2026-12-26'
  it('nombres', () => {
    expect((['dia', 'semana', 'mes', 'anio'] as const).map((p) => nombrePeriodo(p, hoy, hoy))).toEqual(['Hoy', 'Esta semana', 'Este mes', 'Este año'])
    expect(nombrePeriodo('dia', '2026-12-25', hoy)).toBe('Ayer'); expect(nombrePeriodo('semana', '2026-12-02', hoy)).toBe('30 nov al 6 dic'); expect(nombrePeriodo('mes', '2025-11-10', hoy)).toBe('Noviembre 2025')
  })
  it('moverse no se salta meses cortos', () => { expect(moverPeriodo('mes', '2026-01-31', 1)).toBe('2026-02-01'); expect(moverPeriodo('semana', hoy, -1)).toBe('2026-12-14'); expect(moverPeriodo('anio', hoy, -1)).toBe('2025-01-01') })
  it('comparar no exagera ni inventa', () => { expect(comparar(112, 100)).toEqual({ sentido: 1, texto: '12% más' }); expect(comparar(101, 100)!.sentido).toBe(0); expect(comparar(null, 100)).toBeNull(); expect(comparar(5, 0)).toBeNull() })
})
