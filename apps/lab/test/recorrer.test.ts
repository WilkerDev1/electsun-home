import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ErrorModbus, type Rango } from '@electsun/modbus'
import { describe, expect, it } from 'vitest'
import { enTexto } from '../src/lectura.ts'
import { guardarJson, nuevoVolcado, type Opciones } from '../src/conexion.ts'
import { FUERA, leerZona, ordenRecorrer, recorrer, VISTO } from '../src/recorrer.ts'
import { MaestroLab } from '../src/vedados.ts'
import { Muda, XTS } from './xts.ts'

const { vivas, huecos } = VISTO['weco-xts']!
const dentro = (z: Rango, d: number) => d >= z.desde && d <= z.hasta
/** Un XTS de memoria: contesta donde se vio que contesta, y tarda lo que tardaba el de verdad. */
function equipo(extra: string[] = [], alPedir: (n: number, mapa: Map<number, number>) => void = () => {}) {
  const mapa = new Map<number, number>()
  for (const z of [...vivas, ...extra].map(leerZona)) for (let d = z.desde; d <= z.hasta; d++) mapa.set(d, 0)
  mapa.set(0x101d, 3)
  const preguntas: [number, number][] = []
  const reloj = { t: 0 }
  const m = {
    ajenas: 0,
    leer: async ({ direccion: d, cantidad: n }: { direccion: number; cantidad: number }) => {
      reloj.t += 340
      preguntas.push([d, n])
      alPedir(preguntas.length, mapa)
      const w = Array.from({ length: n }, (_, i) => mapa.get(d + i))
      if (w.includes(undefined)) throw new ErrorModbus('excepcion', 'dirección que no existe', 2)
      return w as number[]
    },
  }
  return { m, mapa, reloj, preguntas, tocadas: () => preguntas.flatMap(([d, n]) => Array.from({ length: n }, (_, i) => d + i)) }
}
const volcado = () => nuevoVolcado({ ajustes: { baudios: 9600, paridad: 'N', bitsParada: 1 }, id: 1, dialecto: 'rtu', destino: 'bluetooth', perfil: XTS })
const correr = async (e: ReturnType<typeof equipo>, zonas: string[], topeMs = 55_000, fino = false) => {
  const v = volcado()
  return { v, ...await recorrer(e.m, v, zonas.map(leerZona), { perfil: XTS, topeMs, fino, ahora: () => e.reloj.t }) }
}

describe('recorrer zonas', () => {
  it('todo lo conocido del XTS cabe en una pasada corta, sin pisar un hueco', async () => {
    const e = equipo(), r = await correr(e, vivas)
    expect([r.parada, r.pendiente, r.v.huecos, r.v.completo]).toEqual([null, [], [], true])
    expect(Object.keys(r.v.registros[3]!)).toHaveLength(e.mapa.size)
    expect(e.reloj.t).toBeLessThan(15_000)
    for (const h of huecos.map(leerZona)) expect(vivas.map(leerZona).filter((x) => x.desde <= h.hasta && x.hasta >= h.desde)).toEqual([])
  })

  it('la clave del Wi-Fi, la serie y las órdenes no se preguntan ni pidiendo la zona entera', async () => {
    const e = equipo(['1A00-1AFF', '2F00-32FF', '5F00-61FF']), r = await correr(e, ['1A00-1AFF', '2F00-32FF', '5F00-61FF'])
    expect(r.parada).toBeNull()
    expect(FUERA.map(({ desde, hasta }) => [desde, hasta])).toEqual([[0x1a10, 0x1a17], [0x3000, 0x31ff], [0x6000, 0x60ff]])
    for (const z of FUERA) expect(e.tocadas().filter((d) => dentro({ ...z, funcion: 3 }, d))).toEqual([])
    for (const d of [0x1a0f, 0x1a18, 0x2fff, 0x3200, 0x5fff, 0x6100]) expect([d, r.v.registros[3]![d]]).toEqual([d, 0])
    // Y aunque un fallo del recorrido lo pidiera, el Maestro se niega antes de que salga nada.
    const cable = { dialectos: ['rtu'], alRecibir: () => () => {}, escribir: () => { throw new Error('salió') } } as never
    for (const z of FUERA) await expect(new MaestroLab(cable, XTS, {}, FUERA).leer({ id: 1, funcion: 3, direccion: z.desde - 1, cantidad: 2 })).rejects.toThrow(/no se lee/)
  })

  it('una zona vacía cuesta poco, y en el borde de lo que contesta no se pierde ni un registro', async () => {
    const vacia = equipo(), a = await correr(vacia, ['7000-70FF'])
    expect(a.v.huecos).toEqual([{ funcion: 3, desde: 0x7000, hasta: 0x70ff, motivo: 'dirección que no existe' }])
    expect(vacia.preguntas.length).toBeLessThan(100)
    const borde = equipo(['7001-7023', '7046-705F', '70A0-70A3']), b = await correr(borde, ['7000-70FF'])
    expect(b.v.huecos.map((x) => [x.desde, x.hasta])).toEqual([[0x7000, 0x7000], [0x7024, 0x7045], [0x7060, 0x709f], [0x70a4, 0x70ff]])
    // Algo suelto que no empieza donde se mira solo sale buscando uno a uno.
    const isla = ['70CD-70CE'], [normal, fino] = [await correr(equipo(isla), ['70C0-70DF']), await correr(equipo(isla), ['70C0-70DF'], 55_000, true)]
    expect([normal, fino].map((x) => Object.keys(x.v.registros[3]!).length)).toEqual([0, 2])
  })

  it('al acabarse el tiempo para, y dice por dónde seguir', async () => {
    const e = equipo(['7000-72FF']), r = await correr(e, ['7000-72FF'], 5000)
    expect(e.reloj.t).toBeLessThan(5500)
    expect([r.parada, r.v.completo]).toEqual([expect.stringMatching(/tiempo/), false])
    const sigue = equipo(['7000-72FF']), s = await correr(sigue, r.pendiente)
    expect(Object.keys({ ...r.v.registros[3], ...s.v.registros[3] })).toHaveLength(0x300)
  })

  it.each<[string, (n: number, mapa: Map<number, number>) => void, RegExp, number]>([
    ['ya hay una falla', (_, x) => x.set(0x101e, 1), /falla encendida/, 2],
    ['sale una falla a mitad', (n, x) => { if (n === 30) x.set(0x2013, 1) }, /falla encendida/, 62],
    ['cambia el estado', (n, x) => { if (n === 30) x.set(0x101d, 4) }, /Ha cambiado/, 62],
    ['deja de contestar', (n) => { if (n === 9) throw new ErrorModbus('silencio', 'Sin respuesta') }, /Sin respuesta en 70[\dA-F]{2}\. No insisto/, 9],
  ])('si %s, para', async (_, alPedir, dice, tope) => {
    const e = equipo(['7000-7FFF'], alPedir), r = await correr(e, ['7000-7FFF'])
    expect(r.parada).toMatch(dice)
    expect(e.preguntas.length).toBeLessThanOrEqual(tope)
    expect([r.v.completo, r.pendiente.length]).toEqual([false, 1])
  })

  it('con una trama ajena en medio, para sin guardar lo último', async () => {
    const e = equipo([], (n) => { if (n === 4) e.m.ajenas = 1 }), r = await correr(e, vivas)
    expect(r.parada).toMatch(/no es nuestra/)
    expect(Object.keys(r.v.registros[3]!)).toHaveLength(0x101f - 0x1001 + 1)
  })
})

describe('la orden', () => {
  const opciones = (carpeta: string, extra: Partial<Opciones> = {}): Opciones => ({ carpeta, senal: new AbortController().signal, c: new Muda(), puerto: 'ble', perfilElegido: XTS, ...extra })
  it('sin permiso no conecta; los huecos de otra pasada no se repiten, y una zona no se escribe de cualquier manera', async () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'electsun-rec-')), no = async () => false
    try {
      const o = opciones(carpeta)
      guardarJson(join(carpeta, 'sueltas', '2026-01-01_000000-recorrido-volcado.json'), { ...volcado(), huecos: [{ funcion: 3, desde: 0x5000, hasta: 0x50ff, motivo: 'dirección que no existe' }] })
      expect(await ordenRecorrer(o, ['5000-511F', '1060-10FF'], 55, no)).toBe(2)
      expect((o.c as Muda).texto).toMatch(/32 registros[^]*5100-511F\n[^]*No se ha preguntado nada/)
      for (const [z, x] of [[['5000-50FF'], /no queda nada/], [['3000-31FF'], /no queda nada/], [['511F-5000'], /no es una zona/], [['zz'], /no es una zona/]] as const) await expect(ordenRecorrer(o, [...z], 55, no)).rejects.toThrow(x)
      const { puerto: _, ...porCable } = o
      await expect(ordenRecorrer(porCable, [], 55, no)).rejects.toThrow(/solo por Bluetooth/)
      expect(readdirSync(join(carpeta, 'sueltas'))).toHaveLength(1)
      expect(readFileSync(new URL('../src/recorrer.ts', import.meta.url), 'utf8')).not.toMatch(/WriteValue|escribir\(/)
    } finally { rmSync(carpeta, { recursive: true, force: true }) }
  })
})

it('las horas de los ajustes se enseñan como horas', () => {
  expect([0, 0x0705, 0x173b].map((x) => enTexto('config.horario.1.carga.desde', x, XTS))).toEqual(['0:00', '7:05', '23:59'])
})
