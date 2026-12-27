import { describe, expect, it } from 'vitest'
import { local } from './ayuda.ts'
import { CASAS, MANANA, avisos, banco, comparar, hay, leerDos, momento, resumen } from './banco-emulador.ts'

describe.skipIf(!hay)('emulador → Link → API, con sol y sin luz de la calle', () => {
  banco()

  it('de día: las mismas cifras en las tres casas, y la calle con luz', async () => {
    await momento(local(MANANA, '12:00'), { nubes: 0 })
    for (const casa of CASAS) {
      expect(await leerDos(casa)).toBe(true)
      const d = await comparar(casa)
      const s = (await resumen(casa)).situacion
      expect(s, casa).toMatchObject({ calle: 'con_luz', casa: 'encendida' })
      expect(s.fuentes.includes('sol'), casa).toBe(d.strings.some((x) => x.potencia > 50))
      expect(await avisos(casa), casa).toEqual([])
    }
  }, 60_000)

  it('apagón de día: con batería sigue la casa, sin ella se apaga; y vuelve', async () => {
    await momento(local(MANANA, '13:00'), { redPresente: false })
    for (const casa of CASAS) {
      expect(await leerDos(casa), casa).toBe(true)
      const d = await comparar(casa)
      expect(d.red.presente).toBe(false)
      const { situacion } = await resumen(casa)
      expect(situacion, casa).toMatchObject({ calle: 'sin_luz', casa: d.casa.recibe > 0 ? 'encendida' : 'apagada' })
      expect(situacion.frase, casa).toMatch(/^Sin red eléctrica/)
      expect((await avisos(casa)).map((a) => a.titulo), casa).toEqual(['Sin red eléctrica'])
    }
    await momento(local(MANANA, '13:10'), { redPresente: true })
    for (const casa of CASAS) {
      await leerDos(casa)
      expect((await resumen(casa)).situacion.calle, casa).toBe('con_luz')
      expect(await avisos(casa), casa).toEqual([])
    }
  }, 60_000)

  it('apagón de noche: las híbridas tiran de la batería y dicen hasta cuándo', async () => {
    await momento(local(MANANA, '22:00'), { redPresente: false })
    for (const casa of ['casa-hibrida', 'casa-deye'] as const) {
      await leerDos(casa)
      await comparar(casa)
      const { situacion } = await resumen(casa)
      expect(situacion, casa).toMatchObject({ calle: 'sin_luz', casa: 'encendida', fuentes: ['bateria'] })
      expect(situacion.autonomiaMin, casa).toBeGreaterThan(0)
      expect(situacion.frase, casa).toMatch(/^Sin red eléctrica\. Con la batería (hasta la|por muchas)|batería baja/)
    }
    await momento(local(MANANA, '22:10'), { redPresente: true })
    for (const casa of ['casa-hibrida', 'casa-deye'] as const) await leerDos(casa)
  }, 60_000)
})
