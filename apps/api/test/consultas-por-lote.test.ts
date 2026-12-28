/** Lo que se pide al abrir cada pantalla cuesta lo mismo con una visita que con muchas, y no lee dos veces lo de ahora. */
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { resumenVisita } from '../src/consultas/visitas.ts'
import { resumenSistema, sistemasDe } from '../src/consultas/sistemas.ts'
import { consultas, crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno, admin: string, tecnico: string, cliente: string, sistema: string
beforeAll(async () => {
  e = await crearEntorno({ flota: { historia: 10, detalle: 3 } })
  ;[admin, tecnico, cliente] = await Promise.all([e.entrar('administrador'), e.entrar('tecnico'), e.entrar('cliente')])
  sistema = (await e.ok<Api.SistemaResumen[]>('GET', '/sistemas', { token: cliente }))[0]!.id
}, 120_000)
afterAll(() => e.cerrar())

const cuesta = (ruta: string, token: string) => consultas(e, () => e.ok('GET', ruta, { token }))

test('la lista de sistemas dice lo mismo que el resumen de cada uno', async () => {
  for (const [rol, token] of [['administrador', admin], ['tecnico', tecnico], ['cliente', cliente]] as const) {
    const [u] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.id, (await e.ok<Api.Usuario>('GET', '/yo', { token })).id))
    const uno = []
    for (const s of await sistemasDe(e.ctx, u!)) uno.push(await resumenSistema(e.ctx, s, rol))
    expect(await e.ok('GET', '/sistemas', { token })).toEqual(JSON.parse(JSON.stringify(uno)))
  }
})

test('si la salud de hoy aún no está guardada, la lista la calcula igual que el resumen', async () => {
  const antes = await e.ok('GET', '/sistemas', { token: admin })
  await e.ctx.bd.delete(t.saludes)
  expect(await e.ok('GET', '/sistemas', { token: admin })).toEqual(antes)
})

test('al cliente, de una visita sin publicar no le llega ni la salud, ni el resumen, ni el avance, ni la portada', async () => {
  const [v] = await e.ctx.bd.select().from(t.visitas).where(inArray(t.visitas.id, e.ctx.bd.select({ id: t.fotos.visitaId }).from(t.fotos).innerJoin(t.visitas, and(eq(t.fotos.visitaId, t.visitas.id), eq(t.visitas.estado, 'cerrada'), isNotNull(t.visitas.resumen)))))
  const abierta = { ...v!, estado: 'pendiente_validacion' as const }
  expect(await resumenVisita(e.ctx, abierta, 'tecnico')).toMatchObject({ resumen: v!.resumen, avance: 1, portada: expect.any(String), contacto: expect.any(Object) })
  expect(await resumenVisita(e.ctx, abierta, 'cliente')).toMatchObject({ resumen: null, salud: null, avance: 0, portada: null, contacto: null, tecnicoId: null })
})

test('las visitas cuestan las mismas consultas sean cuantas sean', async () => {
  const rutas = [['/visitas/pendientes', admin], ['/visitas/pendientes', tecnico], ['/agenda/mia', tecnico], [`/sistemas/${sistema}/visitas`, admin], [`/sistemas/${sistema}/visitas`, cliente]] as const
  const [mia] = await e.ctx.bd.select().from(t.visitas).where(and(eq(t.visitas.estado, 'programada'), isNotNull(t.visitas.tecnicoId), isNotNull(t.visitas.dia)))
  const otra = (sistemaId: string) => e.ctx.bd.insert(t.visitas).values({ ...mia!, id: randomUUID(), sistemaId })
  // Con una por hacer se carga la agenda; con más, no se vuelve a cargar.
  await otra(sistema)
  for (const [r, u] of rutas) await cuesta(r, u)
  const antes = []
  for (const [r, u] of rutas) antes.push(await cuesta(r, u))
  for (let i = 0; i < 12; i++) await otra(i % 2 ? sistema : mia!.sistemaId)
  const despues = []
  for (const [r, u] of rutas) despues.push(await cuesta(r, u))
  expect(despues).toEqual(antes)
})

test('la lista de sistemas no hace consultas por cada uno', async () => {
  await cuesta('/sistemas', admin)
  const antes = await cuesta('/sistemas', admin)
  const [s] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, sistema))
  const nuevos = Array.from({ length: 10 }, (_, i) => ({ ...s!, id: randomUUID(), nombre: `Copia ${i}` }))
  await e.ctx.bd.insert(t.sistemas).values(nuevos)
  await cuesta('/sistemas', admin)
  expect(await cuesta('/sistemas', admin)).toBe(antes)
})
