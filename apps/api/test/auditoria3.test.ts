/** Auditoría 3: avisos, apagones, sumas de cada día y archivos. */
import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { and, eq, lt, sql } from 'drizzle-orm'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Api } from '@electsun/contratos'
import { abrirAlerta, cerrarAlerta } from '../src/alertas.ts'
import * as t from '../src/bd/esquema.ts'
import { consolidar, marcarDia, purgar } from '../src/consultas/historia.ts'
import { numerar } from '../src/consultas/numerar.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { guardarLectura } from '../src/ingesta.ts'
import { crearEntorno, linkDePrueba, local, vaciar, type Entorno } from './ayuda.ts'

const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion'), MIN = 60_000, HORA = 60 * MIN
let e: Entorno, l: Awaited<ReturnType<typeof linkDePrueba>>, admin: string, tecnico: string, cliente: string
beforeAll(async () => {
  e = await crearEntorno({ ahora: local('2026-12-26', '09:00').toISOString() })
  ;[admin, tecnico, cliente] = [await e.entrar('administrador'), await e.entrar('tecnico'), await e.entrar('cliente')]
  l = await linkDePrueba(e, 'EL-AAAA-0301')
  await l.vincular(casa)
}, 120_000)
afterAll(async () => { await l.cerrar(); await e.cerrar() })

const CON = { 'red.tension': 121, 'red.frecuencia': 60, 'red.potencia': 300, 'carga.potencia': 400, 'bateria.soc': 90, 'inversor.estado': 'autoconsumo' }
const SIN = { ...CON, 'red.tension': 0, 'red.frecuencia': 0, 'red.potencia': 0, 'inversor.estado': 'respaldo' }
const SUELTO = { ...CON, 'inversor.estado': 'respaldo', 'red.potencia': 0 }
const deCasa = (asunto: Api.Asunto) => e.ctx.bd.select().from(t.alertas).where(eq(t.alertas.sistemaId, casa)).then((x) => x.filter((a) => a.asunto === asunto))
const evento = (activo: boolean, ts: number) => l.publicar('evento', { ts: new Date(ts).toISOString(), tipo: 'red', codigo: 'sin_red', texto: 'Sin red eléctrica', gravedad: 'aviso', clase: 'red', asunto: 'apagon', activo })

describe('I3. Un apagón durante el que también cae internet', () => {
  it('dura lo que dice la cola del Link, no hasta que volvió internet; y uno segundo cuenta aparte', async () => {
    await vaciar(e, casa)
    const T0 = local('2026-12-27', '09:00').getTime()
    e.reloj.t = T0 - 5_000; await l.telemetria(CON)
    for (let i = 0; i < 4; i++) { e.reloj.t = T0 + i * 5_000; await l.telemetria(SIN); if (i === 1) await evento(true, e.reloj.t) }
    // A las 12 vuelve internet: primero la lectura de ahora, luego la cola en orden.
    e.reloj.t = T0 + 180 * MIN; await l.telemetria(CON)
    await evento(false, T0 + 30 * MIN)
    const dura = async () => { const [a] = await deCasa('apagon'); return { min: Math.round((a!.hasta!.getTime() - a!.desde.getTime()) / MIN), veces: a!.veces } }
    expect(await dura()).toEqual({ min: 30, veces: 1 })
    // El mismo evento otra vez, o uno de antes de empezar, no cambia nada.
    await evento(false, T0 + 30 * MIN); await evento(false, T0 - MIN)
    expect(await dura()).toEqual({ min: 30, veces: 1 })
    // Se fue otra vez de 10 a 10:20, también sin internet.
    await evento(true, T0 + 60 * MIN); await evento(false, T0 + 80 * MIN)
    const h = await e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=dia&fecha=2026-12-27`, { token: tecnico }), calle = await e.ok<Api.Calle>('GET', `/sistemas/${casa}/calle?periodo=dia&fecha=2026-12-27`, { token: tecnico })
    expect(h.desde).toBeTruthy()
    const semana = await e.ok<Api.Historia>('GET', `/sistemas/${casa}/historia?periodo=semana&fecha=2026-12-27`, { token: tecnico })
    expect(semana.puntos.map((p) => p.sinLuzMin).filter(Boolean)).toEqual([50])
    expect(JSON.stringify(calle)).toContain('50')
  })
})

describe('I1. Un inversor suelto no frena la entrada de los demás', () => {
  it('cerrado a mano y aún suelto, cada lectura cuesta lo de siempre; a los diez minutos vuelve el aviso', async () => {
    await vaciar(e, casa)
    e.reloj.t = local('2026-12-30', '12:00').getTime()
    const gordas = { ...Object.fromEntries(Array.from({ length: 90 }, (_, i) => [`relleno.${i}`, i / 7])), ...SUELTO }
    const lee = async (x: Record<string, number | string>) => { e.reloj.t += 5_000; const t0 = performance.now(); await guardarLectura(e.ctx, casa, new Date(e.reloj.t), 'emulado', x, []); return performance.now() - t0 }
    const media = async (n: number, x: Record<string, number | string>) => { const L: number[] = []; for (let i = 0; i < n; i++) L.push(await lee(x)); return L.sort((a, b) => a - b)[Math.floor(n / 2)]! }
    const normal = await media(15, { ...gordas, 'inversor.estado': 'autoconsumo' })
    await vaciar(e, casa)
    for (let i = 0; i < 24 * 720; i += 2000) {
      await e.ctx.bd.execute(sql`insert into crudo (sistema_id, ts, origen, valores, fallidas) select ${casa}::uuid, ${new Date(e.reloj.t).toISOString()}::timestamptz - (g * interval '5 seconds'), 'emulado', ${JSON.stringify(gordas)}::jsonb, '[]'::jsonb from generate_series(${i}::int, ${Math.min(24 * 720, i + 2000) - 1}::int) g`)
    }
    await lee(gordas)
    const [a] = await deCasa('suelto_de_calle')
    expect(a!.hasta).toBeNull()
    await cerrarAlerta(e.ctx, casa, a!.codigo, new Date(e.reloj.t))
    // Antes, setenta veces lo normal.
    expect(await media(6, gordas)).toBeLessThan(normal * 8)
    const abierto = async () => (await deCasa('suelto_de_calle')).some((x) => !x.hasta)
    expect(await abierto()).toBe(false)
    for (let i = 0; i < 10; i++) { e.reloj.t += MIN; await lee(gordas) }
    expect(await abierto()).toBe(true)
  }, 100_000)
})

describe('I2. Quien abre su historia espera solo por su casa', () => {
  it('no suma las demás, y la ronda sí las suma todas', async () => {
    const N = 6, [s] = await e.ctx.bd.select().from(t.sistemas).where(eq(t.sistemas.id, casa)), ids = Array.from({ length: N }, (): string => randomUUID())
    await e.ctx.bd.insert(t.sistemas).values(ids.map((id, i) => ({ ...s!, id, nombre: `Copia ${i}` })))
    const fin = Math.floor(e.reloj.t / 300_000) * 300_000
    for (const id of [...ids, casa]) {
      await e.ctx.bd.execute(sql`insert into cubos (sistema_id, ts, origen, pv, carga, red, bateria, soc, contadores, medidas) select ${id}::uuid, ${new Date(fin).toISOString()}::timestamptz - g * interval '5 minutes', 'emulado', 100, 200, 50, 50, 60, '{}'::jsonb, '{}'::jsonb from generate_series(0, 20) g on conflict do nothing`)
      marcarDia(e.ctx, id, e.ctx.ahora())
    }
    const sumadas = async () => (await e.ctx.bd.select({ id: t.diarios.sistemaId }).from(t.diarios)).filter((d) => ids.includes(d.id)).length
    for (const ruta of ['historia?periodo=dia', 'ficha', 'rendimiento', 'pronostico', 'series?claves=pv.potencia&periodo=mes']) await e.pedir('GET', `/sistemas/${casa}/${ruta}`, { token: admin })
    expect(await sumadas()).toBe(0)
    await consolidar(e.ctx)
    expect(await sumadas()).toBeGreaterThanOrEqual(N)
    await e.ctx.bd.delete(t.sistemas).where(sql`${t.sistemas.nombre} like 'Copia %'`)
  })
})

describe('Menores', () => {
  it('m5. por el vivo, a cada quien el aviso con sus palabras', async () => {
    const dir = await e.app.listen({ port: 0, host: '127.0.0.1' }), corte = new AbortController()
    const oye = async (token: string) => {
      const res = await fetch(`${dir}/api/sistemas/${casa}/vivo`, { headers: { authorization: `Bearer ${token}` }, signal: corte.signal }), lector = res.body!.getReader(), d = new TextDecoder(); let texto = ''
      void (async () => { try { for (;;) { const { done, value } = await lector.read(); if (done) return; texto += d.decode(value) } } catch { /* cortado */ } })()
      return () => { const x = texto.split('\n\n').find((q) => q.startsWith('event: alerta')); return !x ? null : JSON.parse(x.split('data: ')[1]!) as Api.Alerta }
    }
    const [suyo, campo] = [await oye(cliente), await oye(tecnico)]
    await e.ctx.bd.delete(t.alertas).where(eq(t.alertas.sistemaId, casa))
    await abrirAlerta(e.ctx, casa, { codigo: 'red.suelto', clase: 'red', gravedad: 'aviso', asunto: 'suelto_de_calle', tecnico: 'inversor.estado = respaldo' }, e.ctx.ahora(), 'lectura')
    await expect.poll(() => suyo() && campo()).toBeTruthy()
    const deRuta = async (token: string) => (await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token })).find((a) => a.codigo === 'red.suelto')
    expect([suyo()!.detalle, suyo()!.tecnico]).toEqual([(await deRuta(cliente))!.detalle, null])
    expect(campo()!.detalle).toBe((await deRuta(tecnico))!.detalle)
    expect(campo()!.detalle).not.toBe(suyo()!.detalle)
    corte.abort()
  })
  it('m6. el 31 de diciembre de noche todavía es ese año', async () => {
    const antes = e.reloj.t, serie = async (h: string) => { e.reloj.t = Date.parse(h); return (await e.ctx.bd.transaction((tx) => numerar({ ...e.ctx, bd: tx as never }, t.cotizaciones, 'COT'))).slice(0, 9) }
    expect([await serie('2027-01-01T03:59:00Z'), await serie('2027-01-01T04:01:00Z')]).toEqual(['COT-2026-', 'COT-2027-'])
    e.reloj.t = antes
  })
  it('m7. si falta el archivo en el disco, no existe: ni 500 ni una respuesta colgada', async () => {
    const f = new FormData(), imagen = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123' } }).jpeg().toBuffer()
    for (const [k, v] of Object.entries({ nombre: 'Plano', tipo: 'otro', ve: 'todos' })) f.set(k, v)
    f.set('archivo', new Blob([new Uint8Array(imagen)]), 'plano.jpg')
    const d = await e.ok<Api.Documento>('POST', `/sistemas/${casa}/documentos`, { token: admin, cuerpo: f })
    expect((await e.pedir('GET', `/documentos/${d.id}`, { token: admin })).estado).toBe(200)
    const [doc] = await e.ctx.bd.select().from(t.documentos).where(eq(t.documentos.id, d.id)), [foto] = await e.ctx.bd.select().from(t.fotos).limit(1)
    await Promise.all([rm(join(e.config.datos, 'documentos', doc!.archivo)), rm(join(e.config.datos, 'fotos', foto!.archivo), { force: true })])
    for (const ruta of [`/documentos/${d.id}`, `/fotos/${foto!.id}`]) expect(await e.pedir('GET', ruta, { token: admin })).toMatchObject({ estado: 404, cuerpo: { codigo: 'no_existe' } })
  })
  it('m8. la limpieza quita lo viejo de cada casa y deja lo demás', async () => {
    const pon = (id: string, dias: number) => e.ctx.bd.insert(t.crudo).values({ sistemaId: id, ts: new Date(e.reloj.t - dias * 24 * HORA), origen: 'emulado', valores: {}, fallidas: [] }).onConflictDoNothing()
    for (const id of [casa, otra]) { await pon(id, 10); await pon(id, 1) }
    await purgar(e.ctx)
    const quedan = (await e.ctx.bd.select({ ts: t.crudo.ts }).from(t.crudo)).map((x) => (e.reloj.t - x.ts.getTime()) / (24 * HORA))
    expect(Math.max(...quedan)).toBeLessThanOrEqual(3)
    expect(quedan.length).toBeGreaterThanOrEqual(2)
  })
  it('m10. al año se proyectan solo días acabados y leídos casi enteros', async () => {
    e.reloj.t = local('2026-12-30', '08:00').getTime()
    await e.ctx.bd.delete(t.cubos).where(eq(t.cubos.sistemaId, casa)); await e.ctx.bd.delete(t.crudo).where(eq(t.crudo.sistemaId, casa)); await e.ctx.bd.delete(t.diarios).where(eq(t.diarios.sistemaId, casa))
    await e.ctx.bd.update(t.sistemas).set({ tarifaKwh: 10 }).where(eq(t.sistemas.id, casa))
    const origen = (await e.ctx.bd.select().from(t.ultimos).where(eq(t.ultimos.sistemaId, casa)))[0]!.origen
    const dia = (n: number) => new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10)
    const fila = (d: string, propio: number, cobertura: number) => ({ sistemaId: casa, dia: d, origen, pv: propio, carga: propio, cargaCalculada: false, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0, origenSolar: propio, origenBateria: 0, origenRed: 0, cobertura, medidas: {} })
    // Cuarenta días enteros de 10 kWh, cinco a medias y el de hoy, que apenas empieza.
    await e.ctx.bd.insert(t.diarios).values([...Array.from({ length: 40 }, (_, i) => fila(dia(i), 10, 1)), ...Array.from({ length: 5 }, (_, i) => fila(dia(40 + i), 2, 0.3)), fila('2026-12-30', 0.5, 0.3)])
    const r = await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=mes`, { token: admin })
    // Noviembre y diciembre son de los meses con menos sol: el año entero da algo más que 365 días como estos.
    const anual = r.dinero!.ahorroAnual.valor!
    expect(anual / 36_500).toBeGreaterThan(1.05)
    expect(anual / 36_500).toBeLessThan(1.3)
    // Lo acumulado sí lo cuenta todo.
    expect(r.dinero!.ahorroAcumulado).toMatchObject({ valor: 4105 })
    // Sin los días a medias sale lo mismo: no contaban.
    await e.ctx.bd.delete(t.diarios).where(and(eq(t.diarios.sistemaId, casa), lt(t.diarios.cobertura, 0.5)))
    expect((await e.ok<Api.Ahorro>('GET', `/sistemas/${casa}/ahorro?periodo=mes`, { token: admin })).dinero!.ahorroAnual.valor).toBeCloseTo(anual, 0)
  })
})
