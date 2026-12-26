import { describe, expect, it } from 'vitest'
import { local } from './ayuda.ts'
import { MANANA, avisos, banco, comparar, detalle, e, hay, leerDos, momento, puestas, resumen } from './banco-emulador.ts'

describe.skipIf(!hay)('emulador → Link → API, de noche', () => {
  banco()

  it('de noche: las híbridas siguen; la de inyección duerme y no se da por averiada', async () => {
    await momento(local(MANANA, '21:00'))
    for (const casa of ['casa-hibrida', 'casa-deye'] as const) {
      expect(await leerDos(casa), casa).toBe(true)
      await comparar(casa)
      expect((await resumen(casa)).situacion, casa).toMatchObject({ calle: 'con_luz', casa: 'encendida' })
    }
    expect((await detalle('casa-inyeccion')).inversor.encendido).toBe(false)
    expect(await puestas.get('casa-inyeccion')!.leer()).toBe(false)
    await puestas.get('casa-inyeccion')!.link.publicar('estado', { enLinea: true, inversorDormido: true })
    e.reloj.t += 15 * 60_000
    await e.vigilar()
    expect((await resumen('casa-inyeccion')).situacion).toMatchObject({ frase: 'Es de noche. El inversor descansa', tono: 'sin_datos' })
    expect(await avisos('casa-inyeccion')).toEqual([])
  }, 60_000)
})
