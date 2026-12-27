import { describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { idDemo } from '../src/datos/sembrar.ts'
import { sumarDias } from '../src/dominio/tiempo.ts'
import { local } from './ayuda.ts'
import { DIA, PASADO, banco, detalle, e, hay, momento, puestas, token } from './banco-emulador.ts'

describe.skipIf(!hay)('emulador → Link → API, un día contado', () => {
  banco()

  it('un día entero de inyección: los totales de la historia son los de la planta', async () => {
    const casa = 'casa-inyeccion'
    // La víspera a las 5 pm: la última lectura antes de dormirse.
    await momento(local(PASADO, '17:00'), { redPresente: true })
    await puestas.get(casa)!.leer()
    // De día, una lectura cada hora. De noche no contesta: se ve arriba, y cada intento aquí costaría 20 s.
    for (const hora of ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18']) {
      await momento(local(DIA, `${hora}:00`), { redPresente: true })
      await puestas.get(casa)!.leer()
    }
    await momento(local(DIA, '23:55'))
    const { hoy } = (await detalle(casa)).contadores
    // Al amanecer del día siguiente el medidor cuenta lo que pasó mientras el inversor dormía.
    await momento(local(sumarDias(DIA, 1), '08:00'))
    await puestas.get(casa)!.leer()
    const h = await e.ok<Api.Historia>('GET', `/sistemas/${idDemo(casa)}/historia?periodo=dia&fecha=${DIA}`, { token })
    expect(h.origen).toBe('emulado')
    const igual = (dio: number | null, era: number, que: string, margen = 0.03) => {
      expect(dio, que).not.toBeNull()
      expect(Math.abs(dio! - era), `${que}: ${dio} ≠ ${era}`).toBeLessThanOrEqual(Math.max(0.3, era * margen))
    }
    igual(h.totales.pv, hoy.pv, 'producción')
    igual(h.totales.exportada, hoy.exportada, 'exportada')
    // De noche nadie lee el medidor: qué parte de lo importado cae a cada lado de la medianoche se reparte.
    igual(h.totales.importada, hoy.importada, 'importada', 0.12)
    // El consumo sale de restar: lleva lo que se pierde en el inversor, que aquí nadie mide, y el mismo reparto de la noche.
    const conPerdida = hoy.carga + hoy.pv - hoy.inversor
    expect(Math.abs(h.totales.carga! - conPerdida), `consumo: ${h.totales.carga} ≠ ${conPerdida}`).toBeLessThanOrEqual(hoy.importada * 0.12)
    const mediodia = h.puntos.find((p) => p.ts === local(DIA, '12:00').toISOString())!
    expect(mediodia.pv).toBeGreaterThan(1000)
    expect(mediodia.situacion).toMatchObject({ calle: 'con_luz', casa: 'encendida' })
    expect(h.puntos[0]!.pv).toBeNull()
  }, 90_000)
})
