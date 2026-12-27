/** Antes de poner la clave: si el enlace vale, sin gastarlo y sin decir de más. */
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { CLAVE, crearEntorno } from './ayuda.ts'

let e: Awaited<ReturnType<typeof crearEntorno>>, admin: string
beforeAll(async () => { e = await crearEntorno(); admin = await e.entrar('administrador') })
afterAll(() => e.cerrar())
// Cada una empieza con el freno a cero.
beforeEach(() => { e.reloj.t += 20 * 60_000 })
const ID = idDemo('tecnico'), INVENTADO = 'un-codigo-que-no-existe'
const enlace = async () => new URL((await e.ok<Api.Acceso>('POST', `/cuentas/${ID}/acceso`, { token: admin })).enlace).searchParams.get('c')!
const mira = (codigo: string) => e.pedir('POST', '/acceso/mirar', { cuerpo: { codigo } })
const usa = (codigo: string) => e.pedir('POST', '/acceso', { cuerpo: { codigo, clave: CLAVE } })

it('dice el nombre y nada más, las veces que haga falta, y el enlace sigue sirviendo', async () => {
  const c = await enlace(), [u] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, ID))
  for (let i = 0; i < 40; i++) { const r = await mira(c); expect([r.estado, r.cuerpo]).toEqual([200, { nombre: u!.nombre }]) }
  expect((await usa(c)).estado).toBe(200)
  expect((await mira(c)).estado).toBe(410)
})
it('vencido, anulado, inventado o de alguien sin acceso: el mismo 410', async () => {
  const viejo = await enlace(), c = await enlace()
  const mal = await Promise.all([mira(viejo), mira(INVENTADO)])
  expect(mal.map((r) => [r.estado, r.cuerpo])).toEqual(Array(2).fill([410, { codigo: 'enlace_vencido', mensaje: 'Ese enlace ya no sirve. Pide uno nuevo.' }]))
  await e.ctx.bd.update(t.usuarios).set({ sinAcceso: e.ctx.ahora() }).where(eq(t.usuarios.id, ID)); expect((await mira(c)).estado).toBe(410)
  await e.ctx.bd.update(t.usuarios).set({ sinAcceso: null }).where(eq(t.usuarios.id, ID)); expect((await mira(c)).estado).toBe(200)
  await e.ctx.bd.update(t.accesos).set({ vence: new Date(e.ctx.ahora().getTime() - 1) }).where(eq(t.accesos.usuarioId, ID)); expect((await mira(c)).estado).toBe(410)
})
it('probar códigos se frena, junto con usarlos, y dice cuánto falta', async () => {
  const c = await enlace()
  for (let i = 0; i < 15; i++) { expect((await mira(INVENTADO)).estado).toBe(410); expect((await usa(INVENTADO)).estado).toBe(410) }
  for (const r of [await mira(c), await usa(c)]) { expect(r.estado).toBe(429); expect(r.cuerpo).toMatchObject({ codigo: 'demasiados_intentos', espera: 900 }) }
})
it('con la clave mal, el freno dice cuándo se puede otra vez', async () => {
  const entra = () => e.pedir('POST', '/sesion', { cuerpo: { correo: 'nadie@demo.electsun.test', clave: 'mala' } })
  for (let i = 0; i < 5; i++) expect((await entra()).estado).toBe(401)
  expect((await entra()).cuerpo).toMatchObject({ codigo: 'demasiados_intentos', espera: 900 })
})
it('el código no queda en los registros, tampoco si la base falla', async () => {
  const c = await enlace(), dicho: string[] = []
  const oye = [vi.spyOn(console, 'error'), vi.spyOn(console, 'log'), vi.spyOn(console, 'warn')].map((s) => s.mockImplementation((...a) => void dicho.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack} ${JSON.stringify(x)}` : String(x))).join(' '))))
  const falla = vi.spyOn(e.ctx.bd, 'select').mockImplementation(() => { throw new Error('sin base') })
  expect((await mira(c)).estado).toBe(500); falla.mockRestore(); await mira(c); oye.forEach((s) => s.mockRestore())
  expect(dicho.length).toBeGreaterThan(0); expect(dicho.join()).not.toContain(c)
})
