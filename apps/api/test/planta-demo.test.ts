/** La planta ficticia de 630 paneles y 5 inversores: con un string flojo y un inversor que a ratos no contesta. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { compararIguales } from '../src/consultas/iguales.ts'
import { alimentarFlota, idSitio, SITIOS } from '../src/datos/flota-demo.ts'
import { crearEntorno, local, type Entorno } from './ayuda.ts'

const norte = idSitio(SITIOS.find((s) => s.clave === 'norte')!)
let e: Entorno, admin: string
beforeAll(async () => { e = await crearEntorno({ flota: { detalle: 8, historia: 20 } }); admin = await e.entrar('administrador') }, 300_000)
afterAll(() => e.cerrar())
const pide = <T>(ruta: string) => e.ok<T>('GET', `/sistemas/${norte}${ruta}`, { token: admin })

describe('la planta de la demostración', () => {
  it('630 paneles en 45 strings, nueve por inversor, y un Link en cada uno', async () => {
    const s = await pide<Api.Sistema>(''), I = s.equipos.filter((x) => x.tipo === 'inversor')
    expect([I.length, s.equipos.find((x) => x.tipo === 'panel')!.cantidad, s.strings.length]).toEqual([5, 630, 45])
    expect(I.map((i) => s.strings.filter((x) => x.inversorId === i.id).map((x) => x.mppt))).toEqual(I.map(() => [1, 1, 2, 2, 3, 4, 5, 6, 7]))
    expect(s.monitoreo!.links!.map((l) => l.inversorId)).toEqual(I.map((i) => i.id))
    expect((await pide<Api.InstalacionSistema>('/instalacion')).como.pinzaDe).toBe(I[0]!.id)
  })
  it('a lo largo de una mañana se ve entera y «4 de 5», y cada total cuadra con sus partes', async () => {
    const vistos = new Set<number>()
    e.reloj.t = local('2026-12-27', '09:00').getTime()
    for (let k = 0; k < 14; k++, e.reloj.t += 15 * 60_000) {
      await alimentarFlota(e.ctx)
      const l = await pide<Api.Lectura>('/ahora'), partes = Object.values(l.porInversor!).filter((x) => !x.antigua), pv = partes.reduce((a, x) => a + (x.valores['pv.potencia'] as number), 0)
      vistos.add(l.inversores!.leidos)
      expect(l.inversores).toEqual({ leidos: partes.length, de: 5 })
      if (partes.length === 5) {
        expect(l.valores['pv.potencia']).toBe(pv)
        const calle = l.valores['red.potencia'] as number, salen = partes.reduce((a, x) => a + (x.valores['inversor.potencia'] as number), 0)
        expect(l.valores['carga.potencia']).toBe(Math.max(0, Math.round(salen + calle)))
      } else expect([l.valores['pv.potencia'], l.ausentes!['pv.potencia']!.van]).toEqual([undefined, { valor: pv, leidos: 4, de: 5 }])
      expect(l).not.toHaveProperty('pvEstimado')
    }
    expect([...vistos].sort()).toEqual([4, 5])
  })
  it('el string flojo da de menos con la misma tensión', async () => {
    const l = await pide<Api.Lectura>('/ahora'), I = (await pide<Api.Sistema>('')).equipos.filter((x) => x.tipo === 'inversor'), v = l.porInversor![I[1]!.id]!.valores as Record<string, number>
    expect(v['pv.5.potencia']! / v['pv.4.potencia']!).toBeCloseTo(0.62, 1)
    expect(Math.abs(v['pv.5.tension']! / v['pv.4.tension']! - 1)).toBeLessThan(0.1)
  })
  it('los días de antes siguen, y lo de cada uno empieza cuando se separó', async () => {
    const mes = await pide<Api.Historia>('/historia?periodo=mes&fecha=2026-12-26'), D = await e.ctx.bd.select().from(t.diariosInversor).where(eq(t.diariosInversor.sistemaId, norte))
    expect(mes.puntos.filter((p) => p.pv !== null || p.van).length).toBeGreaterThan(18)
    expect(new Set(D.map((d) => d.dia)).size).toBeGreaterThanOrEqual(6)
    // Un día cualquiera de un parque de 384 kWp, leído por separado o de antes.
    for (const p of mes.puntos.slice(6, 25)) expect(p.pv ?? p.van!.pv!.valor).toBeGreaterThan(500)
    for (const dia of new Set(D.map((d) => d.dia))) {
      const suyos = D.filter((d) => d.dia === dia), [p] = (await e.ctx.bd.select().from(t.diarios).where(eq(t.diarios.sistemaId, norte))).filter((x) => x.dia === dia)
      expect(p!.pv ?? p!.van!.pv!.valor).toBeCloseTo(suyos.reduce((a, d) => a + (d.pv ?? 0), 0), 1)
    }
    // El string flojo se ve frente a los suyos, y la oficina lo ve en su lista.
    await compararIguales(e.ctx, norte)
    const [, flojo] = (await pide<Api.Sistema>('')).inversores!
    expect((await pide<Api.Sistema>('')).inversores!.map((i) => [i.nombre, i.strings, i.flojos, i.conPinza])).toEqual([1, 2, 3, 4, 5].map((k) => [`Inversor ${k}`, 9, k === 2 ? 1 : 0, k === 1]))
    expect((await pide<Api.DetalleInversor>(`/inversores/${flojo!.id}`)).alertas.map((a) => a.titulo)).toEqual([expect.stringMatching(/^Inversor 2 · String 14 da un 3\d % menos que los iguales$/)])
    await alimentarFlota(e.ctx)
    const f = (await e.ok<Api.Flota>('GET', '/flota', { token: admin })).sistemas.find((x) => x.id === norte)!
    expect(f).toMatchObject({ estado: 'aviso', situacion: { tono: 'bien' }, inversores: { de: 5 }, potenciaKwp: 384.3 })
  })
})
