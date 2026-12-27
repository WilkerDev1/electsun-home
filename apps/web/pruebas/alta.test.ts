import { Api } from '@electsun/contratos'
import { describe, expect, it } from 'vitest'
import { borradorDe, entradaDe, guardaBorrador, olvidaBorrador, type Borrador } from '../src/datos/alta.ts'
import { leeUbicacion, provinciaDe } from '../src/pantallas/alta/ubica.ts'

const EntradaSistema = Api.EntradaSistema
const CLIENTE = '11111111-1111-4111-8111-111111111111', CUANDO = '2026-05-31T14:00:00.000Z'
const con = (q: Partial<Borrador>): Borrador => ({ ...borradorDe(CLIENTE), plantilla: 'toda', lat: 18.48, lon: -69.93, ...q }), manda = (q: Partial<Borrador>) => entradaDe(con(q), 'Cliente Inventado', CUANDO)
const como = (e: ReturnType<typeof manda>) => e.cambios!.find((c) => c.que === 'como')!.datos

describe('lo que se manda al crear un sistema', () => {
  it('con lo mínimo vale, y lo que no se sabe no se inventa', () => {
    const e = manda({}); expect(EntradaSistema.safeParse(e).error?.issues).toBeUndefined()
    expect(e).toMatchObject({ nombre: 'Cliente Inventado', tipo: 'hibrido', equipos: [], instalado: null, direccion: null, clienteId: CLIENTE }); expect(e).not.toHaveProperty('usoBateria'); expect(e).not.toHaveProperty('tecnicoId')
    expect(como(e)).toEqual({ tipo: 'hibrido', casa: 'toda' })
  })
  it('el generador entra por donde toca, y el bypass solo en un híbrido', () => {
    expect(como(manda({ plantilla: 'inyeccion', generador: true, bypass: true }))).toEqual({ tipo: 'inyeccion', generador: 'transferencia' })
    expect(como(manda({ plantilla: 'respaldo', generador: true, bypass: true }))).toEqual({ tipo: 'hibrido', casa: 'respaldo', generador: 'inversor', bypass: true })
    expect(como(manda({ plantilla: 'aislado', bypass: true }))).toEqual({ tipo: 'aislado' })
  })
  it('nace sin equipos: se ponen en su taller', () => { const e = manda({ desde: '2026-01-15' }); expect(EntradaSistema.safeParse(e).error?.issues).toBeUndefined(); expect(e).toMatchObject({ equipos: [], strings: [], instalado: '2026-01-15' }); expect(e.cambios!.map((c) => c.que)).toEqual(['como']) })
  it('repetir manda el mismo sistema; otro nuevo, otro', () => { const a = borradorDe('c'); guardaBorrador({ ...a, sector: 'Uno' }); expect(borradorDe('c')).toMatchObject({ id: a.id, sector: 'Uno' }); olvidaBorrador('c'); expect(borradorDe('c').id).not.toBe(a.id) })
})
describe('dónde queda', () => {
  it('lee coordenadas y enlaces', () => {
    for (const t of ['18.4861, -69.9312', '18.4861 -69.9312', 'https://www.google.com/maps/@18.4861,-69.9312,17z', 'https://maps.google.com/?q=18.4861%2C-69.9312', 'https://www.google.com/maps/place/X/@18.1,-69.1,17z/data=!3d18.4861!4d-69.9312']) expect(leeUbicacion(t), t).toEqual({ lat: 18.4861, lon: -69.9312 })
    expect(leeUbicacion('https://maps.app.goo.gl/abc')).toBe('corto'); expect(leeUbicacion('https://www.google.com/maps/place/Casa/')).toBe('corto'); expect(leeUbicacion('40.4168, -3.7038')).toBe('fuera'); expect(leeUbicacion('casa azul 100%')).toBeNull()
  })
  it('sabe la provincia', () => { expect(provinciaDe(18.4861, -69.9312)).toMatch(/Distrito Nacional|Santo Domingo/); expect(provinciaDe(19.4517, -70.697)).toBe('Santiago') })
})
