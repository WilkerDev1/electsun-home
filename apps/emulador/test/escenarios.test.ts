import { describe, expect, it } from 'vitest'
import { Planta, type Foto } from '../src/planta.ts'
import { deFecha } from '../src/tiempo.ts'
import { config, NOMBRES, plantaEn } from './util.ts'

const correr = (p: Planta, segundos: number, dt = 1): Foto[] => Array.from({ length: segundos / dt }, () => p.paso(dt))

describe('día y noche', () => {
  it.each(NOMBRES)('%s: un día despejado da entre 4 y 6 kWh por kWp en marzo', (n) => {
    const p = plantaEn(n, '2026-03-15', 23)
    expect(p.estado.hoy.pv / p.kwp).toBeGreaterThan(4)
    expect(p.estado.hoy.pv / p.kwp).toBeLessThan(6)
  })
  it.each(NOMBRES)('%s: de noche no produce', (n) => {
    const p = plantaEn(n, '2026-03-15', 22)
    for (const f of correr(p, 600, 10)) { expect(f.pvW).toBe(0); expect(f.pv.every((s) => s.i === 0)).toBe(true) }
  })
  it('a medianoche el contador de hoy vuelve a cero y el total sigue', () => {
    const p = plantaEn('casa-hibrida', '2026-03-15', 23.99)
    const total = p.estado.total.pv
    expect(p.estado.hoy.pv).toBeGreaterThan(20)
    correr(p, 60)
    expect(p.estado.hoy.pv).toBe(0)
    expect(p.estado.total.pv).toBe(total)
    expect(p.estado.pvPasada.ayer).toBeGreaterThan(20)
  })
  it('la misma semilla repite el mismo día y otra no', () => {
    const dia = (semilla: number) => { const p = plantaEn('casa-deye', '2026-06-03', 20, { nubes: null, semilla }); return [p.estado.total.pv, p.estado.total.carga] }
    expect(dia(5)).toEqual(dia(5))
    expect(dia(5)).not.toEqual(dia(6))
  })
  it('con la batería llena y sin red, los paneles se recortan subiendo la tensión', () => {
    const p = plantaEn('casa-hibrida', '2026-03-15', 13)
    const antes = p.foto
    expect(p.estado.bateria!.soc).toBeGreaterThan(0.99)
    p.control.redCortada = true
    const f = correr(p, 5).at(-1)!
    expect(f.pvW).toBeLessThan(antes.pvW / 2)
    expect(f.pv[0]!.v).toBeGreaterThan(antes.pv[0]!.v + 10)
    expect(p.explicar(0).perdidas.some((x) => x.motivo === 'sin_destino' && x.w > 500)).toBe(true)
  })
})

describe('apagón', () => {
  it('el híbrido pasa a respaldo sin que la casa lo note y comprueba la red al volver', () => {
    const p = plantaEn('casa-hibrida', '2026-03-15', 21)
    expect(p.foto.estado).toBe('descargando')
    p.control.redCortada = true
    const f = p.paso(1)
    expect(f.estado).toBe('respaldo')
    expect(f.red.tension).toBe(0)
    expect(f.redW).toBe(0)
    expect(f.cargaW).toBeCloseTo(f.demandaW, 3)
    expect(f.pila!.p).toBeGreaterThan(f.cargaW)
    expect(f.alarmas.has('red_ausente')).toBe(true)
    p.control.redCortada = false
    const vuelta = correr(p, 320)
    const espera = vuelta.findIndex((x) => p.config.bateria && x.estado !== 'comprobando')
    expect(espera).toBeGreaterThanOrEqual(260)
    expect(espera).toBeLessThanOrEqual(300)
    expect(vuelta.every((x) => x.cargaW > 0)).toBe(true)
  })
  it('el híbrido se agota si el apagón dura demasiado y revive con el sol', () => {
    const p = plantaEn('casa-deye', '2026-03-15', 19)
    p.control.redCortada = true
    const noche = correr(p, 11 * 3600, 60)
    expect(noche.at(-1)).toMatchObject({ estado: 'espera', cargaW: 0, encendido: false })
    expect(p.estado.bateria!.soc).toBeGreaterThanOrEqual(p.config.bateria!.minimo - 1e-6)
    p.control.nubes = 0; p.control.diaNubes = p.estado.dia
    expect(correr(p, 4 * 3600, 60).at(-1)).toMatchObject({ estado: 'respaldo', encendido: true })
  })
  it('solo queda servido lo que cuelga del respaldo', () => {
    const p = plantaEn('casa-deye', '2026-03-15', 21)
    p.control.redCortada = true
    const f = p.paso(1)
    expect(f.cargaW / f.demandaW).toBeCloseTo(p.config.bateria!.respaldada, 3)
  })
  it('el de inyección se apaga y vuelve a comprobar la red', () => {
    const p = plantaEn('casa-inyeccion', '2026-03-15', 12)
    expect(p.foto).toMatchObject({ estado: 'en_red' })
    p.control.redCortada = true
    const f = p.paso(1)
    expect(f).toMatchObject({ estado: 'espera', inversorW: 0, cargaW: 0, redW: 0, encendido: true })
    expect(f.pv[0]!.v).toBeGreaterThan(200)
    p.control.redCortada = false
    const vuelta = correr(p, 90)
    const conecta = vuelta.findIndex((x) => x.estado === 'en_red')
    expect(vuelta[0]!.estado).toBe('comprobando')
    expect(conecta).toBeGreaterThan(50)
    expect(conecta).toBeLessThanOrEqual(60)
  })
  it('quedan anotados con su inicio y su fin', () => {
    const p = new Planta(config('casa-deye', { instalada: '2026-05-01' }))
    p.avanzar(deFecha('2026-05-15'), 60)
    expect(p.estado.cortes.length).toBeGreaterThan(5)
    for (const c of p.estado.cortes) if (c.fin !== null) expect(c.fin).toBeGreaterThan(c.ini)
  })
})

describe('fallas a pedido', () => {
  const sano = (n: string) => plantaEn(n, '2026-03-15', 12).foto
  it('string caído: uno sin corriente ni tensión, los demás igual', () => {
    const f = plantaEn('casa-hibrida', '2026-03-15', 12, { fallas: ['string_caido'] }).foto
    const s = sano('casa-hibrida')
    expect(f.pv[2]).toMatchObject({ v: 0, i: 0, p: 0 })
    expect(f.pv[0]!.p).toBeCloseTo(s.pv[0]!.p, 0)
  })
  it('panel sucio: ese string baja su corriente cerca de un 28 %, con casi la misma tensión', () => {
    const f = plantaEn('casa-hibrida', '2026-03-15', 12, { fallas: ['panel_sucio'] }).foto
    const s = sano('casa-hibrida')
    expect(f.pv[0]!.i / s.pv[0]!.i).toBeGreaterThan(0.69)
    expect(f.pv[0]!.i / s.pv[0]!.i).toBeLessThan(0.75)
    expect(Math.abs(f.pv[0]!.v / s.pv[0]!.v - 1)).toBeLessThan(0.04)
    expect(f.pv[1]!.p).toBeCloseTo(s.pv[1]!.p, 0)
  })
  it.each(NOMBRES)('aislamiento en %s: el inversor se detiene en falla y la casa sigue con la red', (n) => {
    const f = plantaEn(n, '2026-03-15', 12, { fallas: ['aislamiento'] }).foto
    expect(f).toMatchObject({ estado: 'falla', pvW: 0, inversorW: 0 })
    expect(f.cargaW).toBeCloseTo(f.demandaW)
    expect(f.pv[0]!.v).toBeGreaterThan(200)
  })
  it.each(NOMBRES)('sobretemperatura en %s: se calienta en minutos y limita su potencia', (n) => {
    const p = plantaEn(n, '2026-03-15', 12)
    p.control.fallas = new Set(['sobretemperatura'])
    correr(p, 600)
    expect(p.estado.disipador).toBeGreaterThan(85)
    expect(p.foto.topeW).toBeLessThan(p.nominal * 0.85)
  })
  it('BMS sin comunicación: la batería se detiene y la casa sigue con sol y red', () => {
    const p = plantaEn('casa-deye', '2026-03-15', 21, { fallas: ['bms_sin_comunicacion'] })
    expect(p.foto.pila!.i).toBe(0)
    expect(p.foto.pila!.v).toBeGreaterThan(48)
    expect(p.foto.cargaW).toBeCloseTo(p.foto.demandaW)
    expect(p.foto.redW).toBeGreaterThan(p.foto.cargaW)
  })
})
