import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Vista } from '../../link/src/ventana.ts'
import { Diario, reservaDe } from '../src/enlace.ts'

const carpeta = mkdtempSync(join(tmpdir(), 'real-'))
afterAll(() => rmSync(carpeta, { recursive: true }))
/** Un minuto cualquiera del 5 de enero, en hora de Santo Domingo. */
const a = (hora: string, dia = '2026-01-05') => Date.parse(`${dia}T${hora}:00-04:00`) / 1000
const vista = (ts: number, valores: Record<string, number | string>, modelo = 'X-1') => ({ equipo: { perfil: 'weco-xts', modelo }, valores: Object.fromEntries(Object.entries(valores).map(([k, valor]) => [k, { valor, ts: new Date(ts * 1000).toISOString() }])) }) as unknown as Vista

describe('el día del inversor real', () => {
  it('junta lo leído en medias de cinco minutos, y lo que falta queda en hueco', () => {
    const d = new Diario(null)
    d.apuntar(vista(a('10:01'), { 'pv.potencia': 1000, 'carga.potencia': 400, 'red.potencia': -500 }))
    d.apuntar(vista(a('10:01'), { 'pv.potencia': 1000, 'carga.potencia': 400, 'red.potencia': -500 })) // la misma, vista otra vez
    d.apuntar(vista(a('10:03'), { 'pv.potencia': 2000, 'pv.1.potencia': 0, 'pv.2.potencia': 2000, 'pv.3.tension': 0, 'pv.3.potencia': 150 }))
    d.apuntar(vista(a('10:21'), { 'pv.potencia': 0, 'carga.potencia': 300, 'inversor.estado': 'en_red' }))
    expect(d.dia(a('10:30'))).toEqual({
      fecha: '2026-01-05', tramoSegundos: 300, mayor: 2000, entradas: [2], puntos: [
        { t: a('10:00'), pv: 1500, carga: 400, red: -500, bateria: null, soc: null },
        { t: a('10:20'), pv: 0, carga: 300, red: null, bateria: null, soc: null },
      ],
    })
  })

  it('a medianoche empieza otro, y el de ayer no se enseña como de hoy', () => {
    const d = new Diario(null)
    d.apuntar(vista(a('23:58'), { 'pv.potencia': 0, 'carga.potencia': 250 }))
    expect(d.dia(a('00:01', '2026-01-06'))).toMatchObject({ fecha: '2026-01-06', puntos: [] })
    d.apuntar(vista(a('00:02', '2026-01-06'), { 'carga.potencia': 260 }))
    d.apuntar(vista(a('23:59'), { 'carga.potencia': 9000 })) // una de ayer que llega tarde
    expect(d.dia(a('00:03', '2026-01-06')).puntos.map((p) => p.carga)).toEqual([260])
  })

  it('sobrevive a un reinicio, y no mezcla dos inversores', () => {
    const archivo = join(carpeta, 'datos', 'dia.json'), d = new Diario(archivo)
    d.apuntar(vista(a('09:30'), { 'pv.potencia': 700 }))
    d.apuntar(vista(a('09:36'), { 'pv.potencia': 900 }))
    d.guardar()
    const otra = new Diario(archivo)
    expect(otra.dia(a('09:40')).puntos.map((p) => p.pv)).toEqual([700, 900])
    otra.apuntar(vista(a('09:41'), { 'pv.potencia': 50 }, 'X-2'))
    expect(otra.dia(a('09:42'))).toMatchObject({ mayor: 50, puntos: [{ pv: 50 }] })
    expect(new Diario(join(carpeta, 'no-esta.json')).dia(a('09:42')).puntos).toEqual([])
  })
})

it('la reserva del `.env`: vacía no es cero', () => {
  expect([undefined, '', ' ', 'diez', '-5', '100'].map(reservaDe)).toEqual([null, null, null, null, null, null])
  expect(['10', '0', ' 12.5 '].map(reservaDe)).toEqual([10, 0, 12.5])
})
