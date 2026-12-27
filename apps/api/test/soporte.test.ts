/** A dónde escribir y llamar: lo pide la pantalla de entrada, sin sesión. */
import { describe, expect, it } from 'vitest'
import { crearEntorno } from './ayuda.ts'

const soporte = async (env: Record<string, string>) => {
  const e = await crearEntorno({ sembrar: false, env })
  try { return await e.ok('GET', '/soporte') } finally { await e.cerrar() }
}

describe('soporte', () => {
  it('da los dos números, solo cifras, sin pedir sesión', async () => {
    expect(await soporte({ WHATSAPP_SOPORTE: '+1 (809) 000-0001', TELEFONO_SOPORTE: '1 809 000 0002' }))
      .toEqual({ whatsapp: '18090000001', telefono: '18090000002', demo: true })
  })
  it('sin teléfono propio, se llama al de WhatsApp', async () => {
    expect(await soporte({ WHATSAPP_SOPORTE: '18090000001', TELEFONO_SOPORTE: '' })).toEqual({ whatsapp: '18090000001', telefono: '18090000001', demo: true })
  })
  it('sin configurar no inventa ninguno', async () => {
    expect(await soporte({ WHATSAPP_SOPORTE: '' })).toEqual({ whatsapp: null, telefono: null, demo: true })
  })
  it('el de respaldo dice desde cuándo y con qué copia; una fecha mal puesta no lo tumba ni se inventa', async () => {
    const N = { WHATSAPP_SOPORTE: '', RESPALDO_DESDE: '2026-12-27T11:30:00-04:00' }
    expect(await soporte({ ...N, RESPALDO_COPIA: '2026-12-27T07:30:00Z' })).toMatchObject({ respaldo: { desde: '2026-12-27T15:30:00.000Z', copia: '2026-12-27T07:30:00.000Z' } })
    expect(await soporte({ ...N, RESPALDO_COPIA: 'ayer' })).toMatchObject({ respaldo: { copia: null } })
    expect(await soporte({ RESPALDO_DESDE: '', RESPALDO_COPIA: '2026-12-27T07:30:00Z' })).not.toHaveProperty('respaldo')
  })
  it('solo con teléfono, no hay WhatsApp', async () => {
    expect(await soporte({ WHATSAPP_SOPORTE: '', TELEFONO_SOPORTE: '18090000002' })).toEqual({ whatsapp: null, telefono: '18090000002', demo: true })
  })
})
