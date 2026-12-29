/**
 * Los avisos con la app cerrada: a quién le llega cada cosa, cuándo, una sola vez, y que por Google solo pasa un número.
 * El mensajero es de mentira; el de Firebase se prueba aparte sin salir a internet.
 */
import { randomUUID, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { VER_COMO, type Api } from '@electsun/contratos'
import { PLANTILLA } from '@electsun/contratos/visita'
import { abrirAlerta, cerrarAlerta } from '../src/alertas.ts'
import { despachador } from '../src/avisos/enviar.ts'
import { fcm, mensajeroDeMentira } from '../src/avisos/mensajero.ts'
import { REGLAS, temasDe } from '../src/avisos/reglas.ts'
import * as t from '../src/bd/esquema.ts'
import { huella } from '../src/claves.ts'
import { leerConfig } from '../src/config.ts'
import { puedeVer, quienesVen } from '../src/consultas/sistemas.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearServidor } from '../src/servidor.ts'
import { CLAVE, consultas, crearEntorno, local, vaciar, type Entorno } from './ayuda.ts'

const mensajero = mensajeroDeMentira()
let e: Entorno
const casa = idDemo('casa-hibrida'), otra = idDemo('casa-inyeccion'), finca = idDemo('casa-deye')
/** Lunes. */
const HOY = '2026-12-28'

type Quien = 'ana' | 'luis' | 'tecnico' | 'suelto' | 'oficina'
const CORREOS: Record<Quien, string> = {
  ana: 'cliente@demo.electsun.test', luis: 'cliente2@demo.electsun.test', tecnico: 'tecnico@demo.electsun.test',
  suelto: 'suelto@demo.electsun.test', oficina: 'admin@demo.electsun.test',
}
const token = {} as Record<Quien, string>, ids = {} as Record<Quien, string>
const ficha = (q: string) => `ficha-de-prueba-${q}-0000000000`

const entrar = async (q: Quien) => (await e.ok<Api.Sesion>('POST', '/sesion', { cuerpo: { correo: CORREOS[q], clave: CLAVE } })).token
const apuntar = (tk: string, f: string) => e.ok('POST', '/yo/aparatos', { token: tk, cuerpo: { ficha: f, plataforma: 'android' } })
const nuevos = async (q: Quien) => (await e.ok<Api.AvisosNuevos>('GET', '/yo/avisos/nuevos', { token: token[q] })).avisos
const que = async (q: Quien) => (await nuevos(q)).map((a) => a.que).sort()
const a = (hora: string, dia = HOY) => { e.reloj.t = local(dia, hora).getTime() }
const pasa = (min: number) => { e.reloj.t += min * 60_000 }
const vuelta = () => e.despachar()
/** La vuelta que apunta y, pasada la espera, la que manda. */
const tras = async (min = 6) => { await vuelta(); pasa(min); await vuelta() }
const llegaron = () => Object.fromEntries((Object.keys(CORREOS) as Quien[]).map((q) => [q, mensajero.enviados.filter((x) => x.ficha === ficha(q)).length]).filter(([, n]) => n))

/** Los que sonaron: los mandados con prisa. */
const sonaron = () => Object.fromEntries((Object.keys(CORREOS) as Quien[]).map((q) => [q, mensajero.enviados.filter((x) => x.ficha === ficha(q) && x.urgente).length]).filter(([, n]) => n))
const falla = (sistema: string, codigo = 'prueba.falla') => abrirAlerta(e.ctx, sistema, { codigo, clase: 'equipo', gravedad: 'critica', asunto: 'falla_equipo', tecnico: 'F01: texto del fabricante' }, new Date(e.reloj.t))
const apagon = (sistema: string) => abrirAlerta(e.ctx, sistema, { codigo: 'red.apagon', clase: 'red', gravedad: 'info', asunto: 'apagon', tecnico: 'red.tension = 0' }, new Date(e.reloj.t))
const vuelveLaLuz = (sistema: string) => cerrarAlerta(e.ctx, sistema, 'red.apagon', new Date(e.reloj.t))

async function limpiar() {
  for (const s of [casa, otra, finca]) await vaciar(e, s)
  await e.ctx.bd.delete(t.solicitudes)
  await e.ctx.bd.delete(t.cotizaciones)
  await e.ctx.bd.delete(t.visitas).where(eq(t.visitas.estado, 'programada'))
  await e.ctx.bd.delete(t.preferencias)
  for (const x of [t.avisosAjustes, t.avisosSistemas, t.avisosGrupos]) await e.ctx.bd.delete(x)
  await e.ctx.bd.delete(t.avisos)
  await e.ctx.bd.delete(t.sucesos)
}

beforeAll(async () => {
  e = await crearEntorno({ ahora: local(HOY, '10:00').toISOString(), mensajero })
  // Un técnico que no atiende ninguna de las tres casas.
  const [modelo] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.correo, CORREOS.tecnico))
  await e.ctx.bd.insert(t.usuarios).values({ nombre: 'Pedro Demo', correo: CORREOS.suelto, rol: 'tecnico', claveHash: modelo!.claveHash })
  for (const u of await e.ctx.bd.select().from(t.usuarios)) for (const q of Object.keys(CORREOS) as Quien[]) if (u.correo === CORREOS[q]) ids[q] = u.id
})
afterAll(() => e.cerrar())

/** Todos con su teléfono, a las diez de la mañana y sin nada pendiente. */
async function deCero() {
  a('10:00')
  await limpiar()
  for (const q of Object.keys(CORREOS) as Quien[]) {
    token[q] = await entrar(q)
    await apuntar(token[q], ficha(q))
  }
  mensajero.enviados.length = 0
  for (const k of Object.keys(mensajero.de)) delete mensajero.de[k]
}

describe('la tabla de reglas', () => {
  it('a cada papel, lo suyo y nada más', () => {
    const de = (rol: Api.Rol) => Object.entries(REGLAS).filter(([k, r]) => k !== 'prueba' && r.a.includes(rol)).map(([k]) => k).sort()
    const delSistema = ['apagon', 'aviso', 'bateria', 'conexion', 'falla', 'luz', 'suelto']
    expect(de('cliente')).toEqual([...delSistema, 'cotizacion', 'manana', 'visita_cambiada', 'visita_puesta'].sort())
    expect(de('tecnico')).toEqual([...delSistema, 'manana', 'visita_asignada', 'visita_cambiada', 'visita_quitada'].sort())
    expect(de('administrador')).toEqual([...delSistema, 'apagon_general', 'respuesta', 'solicitud'].sort())
    const monitoreo = ['fallas', 'apagones', 'bateria', 'conexion', 'otros']
    expect(temasDe('cliente')).toEqual([...monitoreo, 'visitas', 'cotizaciones'])
    expect(temasDe('tecnico')).toEqual([...monitoreo, 'visitas'])
    expect(temasDe('administrador')).toEqual([...monitoreo, 'cotizaciones', 'solicitudes'])
  })

  it('quién ve cada sistema de golpe es lo mismo que preguntarlo de uno en uno', async () => {
    a('10:00')
    await limpiar()
    // Con un acompañante, una visita que volvió sola y otra ya cerrada: los casos en que difiere.
    const base = { tipo: 'correctiva' as const, plantilla: PLANTILLA, dia: HOY }
    await e.ctx.bd.insert(t.visitas).values([
      { ...base, sistemaId: casa, estado: 'programada', tecnicoId: ids.tecnico, acompanan: [ids.suelto] },
      { ...base, sistemaId: otra, estado: 'en_curso', tecnicoId: ids.suelto, llego: { porque: 'cancelada', motivo: null, fecha: HOY } },
      { ...base, sistemaId: finca, estado: 'cerrada', tecnicoId: ids.suelto },
    ])
    const gente = await e.ctx.bd.select().from(t.usuarios)
    const sistemas = (await e.ctx.bd.select({ id: t.sistemas.id }).from(t.sistemas)).map((s) => s.id)
    const ven = await quienesVen(e.ctx, sistemas, gente)
    for (const s of sistemas) for (const u of gente) expect(ven.get(s)!.has(u.id), `${u.nombre} ${s}`).toBe(!!(await puedeVer(e.ctx, u, s)))
    expect([...ven.get(casa)!]).toContain(ids.suelto)
    expect([...ven.get(otra)!]).not.toContain(ids.suelto)
    await e.ctx.bd.delete(t.visitas).where(eq(t.visitas.dia, HOY))
  })
})

describe('los teléfonos', () => {
  beforeEach(deCero)
  const fichas = async () => (await e.ctx.bd.select().from(t.aparatos)).map((x) => [x.ficha, x.usuarioId])

  it('una ficha es de una sola persona: entra otra y cambia de dueño', async () => {
    await apuntar(token.luis, ficha('ana'))
    expect((await fichas()).filter(([f]) => f === ficha('ana'))).toEqual([[ficha('ana'), ids.luis]])
    // La misma sesión con ficha nueva es el mismo teléfono.
    await apuntar(token.luis, ficha('nueva'))
    expect((await fichas()).map(([f]) => f)).not.toContain(ficha('ana'))
  })

  it('se va al salir, al quitar el acceso y al cambiar la clave desde otro sitio', async () => {
    await e.ok('DELETE', '/sesion', { token: token.ana })
    expect((await fichas()).map(([f]) => f)).not.toContain(ficha('ana'))

    await e.ok('PUT', `/cuentas/${ids.suelto}/activo`, { token: token.oficina, cuerpo: { activo: false } })
    expect((await fichas()).map(([f]) => f)).not.toContain(ficha('suelto'))
    await e.ok('PUT', `/cuentas/${ids.suelto}/activo`, { token: token.oficina, cuerpo: { activo: true } })

    const { enlace } = await e.ok<Api.Acceso>('POST', `/cuentas/${ids.tecnico}/acceso`, { token: token.oficina })
    await e.ok('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave: CLAVE } })
    expect((await fichas()).map(([f]) => f)).not.toContain(ficha('tecnico'))
  })

  it('una sesión vencida no recibe, y la que el mensajero no encuentra se olvida', async () => {
    mensajero.de[ficha('ana')] = 'no_existe'
    await falla(casa)
    await tras()
    expect((await fichas()).map(([f]) => f)).not.toContain(ficha('ana'))

    await e.ctx.bd.update(t.sesiones).set({ vence: new Date(e.reloj.t - 1000) }).where(eq(t.sesiones.tokenHash, huella(token.luis)))
    mensajero.enviados.length = 0
    await falla(otra)
    await tras()
    expect(llegaron()).not.toHaveProperty('luis')
  })

  it('la ficha no sale en ninguna respuesta, ni en la que dice que está mal', async () => {
    const mala = 'secreta con espacios 123456789'
    const r = await e.pedir('POST', '/yo/aparatos', { token: token.ana, cuerpo: { ficha: mala, plataforma: 'android' } })
    expect(r.estado).toBe(400)
    expect(JSON.stringify(r.cuerpo)).not.toContain('secreta')
    for (const ruta of ['/yo', '/yo/avisos/nuevos', '/yo/avisos/ajustes', '/yo/preferencias']) {
      expect((await e.pedir('GET', ruta, { token: token.ana })).respuesta.body).not.toContain('ficha-de-prueba')
    }
  })
})

describe('a cada quien lo suyo', () => {
  beforeEach(deCero)

  it('una falla grave: a su dueño, a quien la atiende y a la oficina; a nadie más', async () => {
    await falla(casa)
    await vuelta()
    expect(mensajero.enviados).toEqual([])
    expect(await que('ana')).toEqual([])
    pasa(6)
    await vuelta()
    expect(llegaron()).toEqual({ ana: 1, tecnico: 1, oficina: 1 })
    const [suyo] = await nuevos('ana')
    expect(suyo).toMatchObject({ que: 'falla', tema: 'fallas', canal: 'grave', gravedad: 'critica', titulo: 'El inversor reporta una falla', texto: 'Villa Naco', destino: { pantalla: 'alerta', sistemaId: casa, id: expect.any(String) } })
    expect(mensajero.enviados.find((x) => x.ficha === ficha('ana'))).toEqual({ ficha: ficha('ana'), numero: suyo!.numero, urgente: true })
    expect((await nuevos('tecnico'))[0]!.texto).toBe('Villa Naco · Naco')
    expect(JSON.stringify(await nuevos('ana'))).not.toContain('F01')
    expect([await que('luis'), await que('suelto')]).toEqual([[], []])
  })

  it('la que llevaba días de aviso y se pone grave avisa ahora', async () => {
    const calor = (gravedad: 'aviso' | 'critica') => abrirAlerta(e.ctx, casa, { codigo: 'prueba.calor', clase: 'equipo', gravedad, asunto: 'inversor_caliente', tecnico: 'T01' }, new Date(e.reloj.t))
    await calor('aviso')
    await tras()
    // A su dueño le llega callado; nada suena.
    expect([llegaron(), sonaron()]).toEqual([{ ana: 1 }, {}])
    expect(await nuevos('ana')).toMatchObject([{ que: 'aviso', tema: 'otros', canal: 'silencio' }])
    pasa(3 * 24 * 60)
    mensajero.enviados.length = 0
    await calor('critica')
    await vuelta()
    // Lo que se avisó ya no es eso: se quita, sin sonar.
    expect([mensajero.enviados, await que('ana')]).toEqual([[{ ficha: ficha('ana'), numero: 0, urgente: false }], []])
    pasa(6)
    await vuelta()
    expect(sonaron()).toEqual({ ana: 1, tecnico: 1, oficina: 1 })
  })

  it('mirando como otro no se ve ningún aviso, y no se puede apuntar un teléfono', async () => {
    await falla(casa)
    await tras()
    for (const como of [`cliente:${casa}`, `tecnico:${casa}`]) {
      const r = await e.ok<Api.AvisosNuevos>('GET', '/yo/avisos/nuevos', { token: token.oficina, cabeceras: { [VER_COMO]: como } })
      expect(r.avisos).toEqual([])
    }
    expect((await e.pedir('POST', '/yo/aparatos', { token: token.oficina, cuerpo: { ficha: ficha('x'), plataforma: 'android' }, cabeceras: { [VER_COMO]: `cliente:${casa}` } })).estado).toBe(409)
  })

  it('si deja de poder verlo, ya no se le entrega aunque se le hubiera mandado', async () => {
    await falla(casa)
    await tras()
    expect(await que('tecnico')).toEqual(['falla'])
    await e.ctx.bd.delete(t.asignaciones).where(eq(t.asignaciones.sistemaId, casa))
    expect(await que('tecnico')).toEqual([])
    await e.ctx.bd.insert(t.asignaciones).values({ sistemaId: casa, tecnicoId: ids.tecnico })
  })

  it('con la visita ya puesta, la falla no le suena a la oficina', async () => {
    await e.ctx.bd.insert(t.visitas).values({ sistemaId: casa, tipo: 'correctiva', estado: 'programada', plantilla: PLANTILLA, dia: '2026-12-30', tecnicoId: ids.tecnico })
    await e.ctx.bd.delete(t.sucesos)
    await falla(casa)
    await tras()
    expect(llegaron()).toEqual({ ana: 1, tecnico: 1 })
  })

  it('muchas fallas de golpe son una que dice cuántas', async () => {
    const mas = await e.ctx.bd.insert(t.sistemas).values([1, 2].map((n) => ({ clienteId: idDemo('cliente:casa-hibrida'), nombre: `Nave ${n}`, tipo: 'hibrido' as const, sector: 'Naco', latitud: 18.47, longitud: -69.9 }))).returning()
    for (const s of [casa, otra, finca, ...mas.map((x) => x.id)]) await falla(s)
    await tras()
    await vuelta()
    expect(await nuevos('oficina')).toMatchObject([{ que: 'falla', titulo: '5 sistemas con falla grave', texto: 'Sin visita puesta', destino: { pantalla: 'alertas' } }])
    expect(llegaron().oficina).toBe(1)
    await e.ctx.bd.delete(t.sistemas).where(inArray(t.sistemas.id, mas.map((x) => x.id)))
  })

  it('el que junta varias tampoco suena si ya se leyeron, y leídas en un teléfono se quita de los otros', async () => {
    const cuatro = ['a', 'b', 'c', 'd']
    const leer = async (codigos: string[]) => {
      const L = await e.ctx.bd.select().from(t.alertas).where(inArray(t.alertas.codigo, codigos.map((k) => `prueba.${k}`)))
      await e.ok('POST', '/yo/avisos/leidos', { token: token.ana, cuerpo: { ids: L.map((x) => x.id) } })
    }
    for (const k of cuatro) await falla(casa, `prueba.${k}`)
    await tras()
    // Ya juntas, antes de que salga el resumen.
    await leer(cuatro)
    await vuelta()
    expect(llegaron()).not.toHaveProperty('ana')
    expect(await que('ana')).toEqual([])

    await limpiar()
    mensajero.enviados.length = 0
    const tableta = await entrar('ana')
    await apuntar(tableta, ficha('tableta'))
    for (const k of cuatro) await falla(casa, `prueba.${k}`)
    await tras()
    await vuelta()
    expect(await que('ana')).toEqual(['falla'])
    pasa(1)
    await leer(['a', 'b', 'c'])
    expect(await que('ana')).toEqual(['falla'])
    mensajero.enviados.length = 0
    await leer(['d'])
    await vuelta()
    expect(await que('ana')).toEqual([])
    expect(mensajero.enviados).toEqual([{ ficha: ficha('tableta'), numero: 0, urgente: false }])
  })
})

describe('sin molestar y sin repetir', () => {
  beforeEach(deCero)

  it('lo que se abre y se cierra en minutos no avisa; si vuelve y se queda, sí', async () => {
    await apagon(casa)
    await vuelta()
    pasa(2)
    await vuelveLaLuz(casa)
    await tras()
    expect(mensajero.enviados).toEqual([])
    expect(await que('ana')).toEqual([])
    pasa(60)
    await apagon(casa)
    await tras()
    // Al que la atiende le llega callado.
    expect([sonaron(), llegaron()]).toEqual([{ ana: 1 }, { ana: 1, tecnico: 1 }])
  })

  it('la misma causa es un solo aviso, por muchas vueltas que se den', async () => {
    await falla(casa)
    await tras()
    await cerrarAlerta(e.ctx, casa, 'prueba.falla', new Date(e.reloj.t))
    pasa(30)
    await falla(casa)
    await tras()
    for (let i = 0; i < 3; i++) await vuelta()
    expect(llegaron()).toEqual({ ana: 1, tecnico: 1, oficina: 1 })
  })

  it('de noche, miles de avisos por reintentar no tapan una falla', async () => {
    a('22:30')
    const ahora = new Date(e.reloj.t), antes = new Date(e.reloj.t - 3_600_000)
    await e.ctx.bd.insert(t.avisos).values(Array.from({ length: 2000 }, (_, i) => ({
      usuarioId: ids.ana, llave: `cotizacion:${i}`, numero: 1_000_000 + i, que: 'cotizacion' as const, datos: {}, creado: antes, para: antes,
      caduca: new Date(ahora.getTime() + 86_400_000), liberado: antes, empujado: null, intentos: 1,
    })))
    await falla(casa)
    await tras()
    expect(llegaron()).toEqual({ ana: 1, tecnico: 1, oficina: 1 })
    expect(mensajero.enviados.every((x) => x.urgente)).toBe(true)
  })

  it('de noche solo lo grave; lo demás espera a las siete', async () => {
    a('23:00')
    await apagon(casa)
    await falla(otra)
    await tras()
    expect(sonaron()).toEqual({ luis: 1, tecnico: 1, oficina: 1 })
    expect(await que('ana')).toEqual([])
    a('06:59', '2026-12-29')
    await vuelta()
    expect(llegaron()).not.toHaveProperty('ana')
    a('07:00', '2026-12-29')
    await vuelta()
    expect(llegaron().ana).toBe(1)
    expect(await que('ana')).toEqual(['apagon'])
  })

  it('la vuelta de la luz solo se dice a quien se le dijo el corte', async () => {
    await apagon(casa)
    await tras()
    expect(await que('ana')).toEqual(['apagon'])
    pasa(30)
    await vuelveLaLuz(casa)
    await vuelta()
    expect(await nuevos('ana')).toMatchObject([{ que: 'luz', titulo: 'Volvió la luz', texto: 'Villa Naco' }])
    expect(sonaron()).toEqual({ ana: 2 })
  })

  it('tope por persona y día', async () => {
    for (let i = 0; i < 11; i++) await e.ok('POST', `/sistemas/${casa}/solicitudes`, { token: token.ana, cuerpo: { tipo: 'revision', detalle: `${i}` } })
    await vuelta()
    expect(await que('oficina')).toHaveLength(8)
    expect(llegaron()).toEqual({ oficina: 1 })
  })

  it('se apunta como mandado antes de mandarlo: un corte a mitad no lo repite', async () => {
    const vistos: (Date | null)[] = []
    const mirando = { enviar: async () => { vistos.push(...(await e.ctx.bd.select().from(t.avisos)).filter((x) => x.liberado).map((x) => x.empujado)); return 'bien' as const } }
    await falla(casa)
    const otro = despachador(e.ctx, mirando)
    await otro()
    pasa(6)
    await otro()
    expect(vistos.length).toBeGreaterThan(0)
    expect(vistos.every((x) => x !== null)).toBe(true)
    await vuelta()
    expect(mensajero.enviados).toEqual([])
  })

  it('si no llega, reintenta con espera y lo deja', async () => {
    mensajero.de[ficha('ana')] = 'luego'
    await apagon(casa)
    await tras()
    const veces = () => llegaron().ana ?? 0
    expect(veces()).toBe(1)
    await vuelta()
    expect(veces()).toBe(1)
    for (const min of [1, 5, 15, 60]) { pasa(min); await vuelta() }
    expect(veces()).toBe(5)
    pasa(120)
    await vuelta()
    expect(veces()).toBe(5)
    // Sigue en la lista: la app lo verá cuando pregunte.
    expect(await que('ana')).toEqual(['apagon'])
  })

  it('con dos teléfonos, se insiste solo en el que faltó', async () => {
    await apuntar(await entrar('ana'), ficha('tableta'))
    mensajero.de[ficha('tableta')] = 'luego'
    await falla(casa)
    await tras()
    const a_ = (f: string) => mensajero.enviados.filter((x) => x.ficha === ficha(f)).length
    expect([a_('ana'), a_('tableta')]).toEqual([1, 1])
    pasa(1); await vuelta()
    expect([a_('ana'), a_('tableta')]).toEqual([1, 2])
    mensajero.de[ficha('tableta')] = 'bien'
    pasa(5); await vuelta(); pasa(60); await vuelta()
    expect([a_('ana'), a_('tableta')]).toEqual([1, 3])
  })

  it('visto en un teléfono, se quita de los demás', async () => {
    const otro = await entrar('ana')
    await apuntar(otro, ficha('tableta'))
    await falla(casa)
    await tras()
    const [suyo] = await nuevos('ana')
    mensajero.enviados.length = 0
    expect(await e.ok('POST', '/yo/avisos/vistos', { token: token.ana, cuerpo: { numeros: [suyo!.numero] } })).toEqual({ marcados: 1 })
    await vuelta()
    expect(mensajero.enviados).toEqual([{ ficha: ficha('tableta'), numero: 0, urgente: false }])
    expect(await que('ana')).toEqual([])
    // Lo ajeno no se marca.
    expect(await e.ok('POST', '/yo/avisos/vistos', { token: token.luis, cuerpo: { numeros: [(await nuevos('tecnico'))[0]!.numero] } })).toEqual({ marcados: 0 })
    expect(await que('tecnico')).toEqual(['falla'])
  })

  it('verlo en la campana también lo quita del teléfono', async () => {
    await falla(casa)
    await tras()
    const [alerta] = await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token: token.ana })
    await e.ok('POST', '/yo/avisos/leidos', { token: token.ana, cuerpo: { ids: [alerta!.id] } })
    expect(await que('ana')).toEqual([])
  })

  it('leída en la campana antes de que suene, no suena; si vuelve a pasar, sí', async () => {
    const leer = async () => {
      const [alerta] = await e.ok<Api.Alerta[]>('GET', `/sistemas/${casa}/alertas?activas=true`, { token: token.ana })
      await e.ok('POST', '/yo/avisos/leidos', { token: token.ana, cuerpo: { ids: [alerta!.id] } })
    }
    // Durante la espera.
    await falla(casa)
    await vuelta()
    pasa(2)
    await leer()
    await tras()
    expect(await que('ana')).toEqual([])
    expect(llegaron()).toEqual({ tecnico: 1, oficina: 1 })
    // Vuelve: es otra vez noticia.
    pasa(20)
    await cerrarAlerta(e.ctx, casa, 'prueba.falla', new Date(e.reloj.t))
    pasa(20)
    await falla(casa)
    await tras()
    expect(llegaron().ana).toBe(1)
    // Y antes de que se llegara a apuntar.
    await limpiar()
    mensajero.enviados.length = 0
    pasa(60)
    await falla(casa)
    pasa(1)
    await leer()
    await tras()
    expect(llegaron()).toEqual({ tecnico: 1, oficina: 1 })
  })

  it('cada quien calla lo que no quiere; las fallas, avisando antes', async () => {
    const poner = (cambios: Api.ReglaAvisos['cambios'], seguro?: boolean) => e.pedir<any>('PUT', '/yo/avisos/ajustes', { token: token.ana, cuerpo: { general: { nivel: 'todo', cambios, noche: false }, seguro } })
    for (const fallas of ['no', 'calla'] as const) {
      const r = await poner({ fallas })
      expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'callas_lo_grave'])
    }
    expect((await poner({ fallas: 'no' }, true)).cuerpo.general.cambios).toEqual({ fallas: 'no' })
    // Ya callado, volver a guardarlo no pregunta otra vez.
    expect((await poner({ fallas: 'no', apagones: 'suena' })).estado).toBe(200)
    await falla(casa)
    await apagon(casa)
    await tras()
    expect(await que('ana')).toEqual(['apagon'])
    expect(sonaron()).toEqual({ ana: 1, tecnico: 1, oficina: 1 })
  })
})

describe('visitas, cotizaciones y solicitudes', () => {
  beforeEach(deCero)
  const poner = async (x: Partial<typeof t.visitas.$inferInsert> = {}) => (await e.ctx.bd.insert(t.visitas)
    .values({ sistemaId: casa, tipo: 'correctiva', estado: 'programada', plantilla: PLANTILLA, dia: '2026-12-30', tecnicoId: ids.tecnico, ...x }).returning())[0]!.id
  const cambiar = (id: string, x: Partial<typeof t.visitas.$inferInsert>) => e.ctx.bd.update(t.visitas).set(x).where(eq(t.visitas.id, id))

  it('puesta, cambiada, de mano y cancelada: cada uno lo que le toca', async () => {
    const id = await poner()
    await tras()
    expect(await nuevos('ana')).toMatchObject([{ que: 'visita_puesta', titulo: 'Visita programada', texto: 'mié 30 dic', destino: { pantalla: 'visita', sistemaId: casa, id } }])
    expect(await nuevos('tecnico')).toMatchObject([{ que: 'visita_asignada', texto: 'mié 30 dic · Villa Naco · Naco' }])
    expect(await que('oficina')).toEqual([])

    await cambiar(id, { dichoDesde: 540, dichoHasta: 660 })
    await tras()
    expect(await nuevos('ana')).toMatchObject([{ que: 'visita_cambiada', texto: 'mié 30 dic, 9:00 am a 11:00 am' }])
    expect(await que('tecnico')).toEqual(['visita_cambiada'])

    await cambiar(id, { tecnicoId: ids.suelto })
    await tras()
    expect(await nuevos('tecnico')).toMatchObject([{ que: 'visita_quitada', titulo: 'Ya no tienes una visita', texto: 'mié 30 dic · Villa Naco' }])
    expect(await que('suelto')).toEqual(['visita_asignada'])
    // Al cliente, quién va no le cambia nada.
    expect(await que('ana')).toEqual(['visita_cambiada'])

    await cambiar(id, { cancelada: new Date(e.reloj.t), estado: 'cancelada', motivoCancelada: 'nota interna de la oficina' })
    await tras()
    expect(await nuevos('ana')).toMatchObject([{ que: 'visita_cambiada', titulo: 'Se canceló tu visita' }])
    expect(await que('suelto')).toEqual(['visita_quitada'])
    expect(JSON.stringify([await nuevos('ana'), await nuevos('suelto')])).not.toContain('interna')
    // Sin verla ya, ni su nombre.
    expect((await nuevos('suelto'))[0]!.texto).toBe('mié 30 dic')
  })

  it('con día y sin técnico no está puesta: se anuncia al ponerle uno', async () => {
    const id = await poner({ tecnicoId: null, dia: '2026-12-29' })
    await tras()
    a('18:00')
    await vuelta()
    expect(await que('ana')).toEqual([])
    // Nadie va: de la falla, la oficina sí se entera.
    await falla(casa)
    await tras()
    expect(await que('oficina')).toEqual(['falla'])
    await cambiar(id, { tecnicoId: ids.tecnico })
    await tras()
    expect(await que('ana')).toEqual(expect.arrayContaining(['visita_puesta']))
    await cambiar(id, { tecnicoId: null })
    await tras()
    expect((await nuevos('ana')).filter((x) => x.que.startsWith('visita_'))).toMatchObject([{ que: 'visita_cambiada', titulo: 'Tu visita quedó sin día' }])
  })

  it('movida y devuelta antes de decirlo: nada', async () => {
    const id = await poner()
    await tras()
    mensajero.enviados.length = 0
    await cambiar(id, { dia: '2027-01-04' })
    await vuelta()
    pasa(1)
    await cambiar(id, { dia: '2026-12-30' })
    await tras()
    expect(mensajero.enviados).toEqual([])
  })

  it('lo de mañana, por la tarde', async () => {
    await poner({ dia: '2026-12-29' })
    await poner({ sistemaId: otra, dia: '2026-12-29' })
    await e.ctx.bd.delete(t.sucesos)
    a('17:59')
    await vuelta()
    expect(mensajero.enviados).toEqual([])
    a('18:00')
    await vuelta()
    await vuelta()
    expect(llegaron()).toEqual({ ana: 1, luis: 1, tecnico: 1 })
    expect(await nuevos('tecnico')).toMatchObject([{ que: 'manana', titulo: 'Mañana: 2 visitas' }])
    expect(await nuevos('ana')).toMatchObject([{ que: 'manana', titulo: 'Mañana es tu visita', texto: 'mar 29 dic' }])
  })

  it('de lo que uno mismo cambia no se le avisa', async () => {
    const id = await poner()
    await tras()
    mensajero.enviados.length = 0
    await e.ok('POST', `/visitas/${id}/soltar`, { token: token.tecnico, cuerpo: { id: randomUUID(), dia: '2026-12-30', motivo: 'se me cruzó otra' } })
    await tras()
    expect(llegaron()).toEqual({ ana: 1 })
  })

  it('la cotización por contestar va al cliente; la respuesta, a la oficina', async () => {
    const [c] = await e.ctx.bd.insert(t.cotizaciones).values({ numero: 'COT-2026-9001', sistemaId: casa, moneda: 'DOP', lineas: [], subtotal: 1000, impuesto: 180, total: 1180, motivo: 'Cambiar un conector', estado: 'borrador', vence: '2027-01-30' }).returning()
    await tras()
    expect(mensajero.enviados).toEqual([])
    await e.ctx.bd.update(t.cotizaciones).set({ estado: 'enviada' }).where(eq(t.cotizaciones.id, c!.id))
    await vuelta()
    expect(llegaron()).toEqual({ ana: 1 })
    expect(await nuevos('ana')).toMatchObject([{ que: 'cotizacion', titulo: 'Cotización por contestar', texto: 'Cambiar un conector', destino: { pantalla: 'cotizacion', id: c!.id } }])
    // Vencida y reenviada: vuelve a decirse, una vez.
    await e.ctx.bd.update(t.avisos).set({ visto: new Date(e.reloj.t) }).where(eq(t.avisos.usuarioId, ids.ana))
    await e.ctx.bd.update(t.cotizaciones).set({ vence: '2027-02-15' }).where(eq(t.cotizaciones.id, c!.id))
    await tras()
    expect(await que('ana')).toEqual(['cotizacion'])
    await e.ok('POST', `/cotizaciones/${c!.id}/respuesta`, { token: token.ana, cuerpo: { acepta: true } })
    await vuelta()
    expect(await que('ana')).toEqual([])
    expect(await nuevos('oficina')).toMatchObject([{ que: 'respuesta', titulo: 'Cotización aceptada', texto: 'COT-2026-9001 · Villa Naco' }])
    // Ni el técnico ni nadie más: hay precios detrás.
    expect([await que('tecnico'), await que('luis')]).toEqual([[], []])
  })

  it('una solicitud nueva, a la oficina', async () => {
    await e.ok('POST', `/sistemas/${casa}/solicitudes`, { token: token.ana, cuerpo: { tipo: 'problema', detalle: 'algo suena' } })
    await vuelta()
    expect(llegaron()).toEqual({ oficina: 1 })
    expect(await nuevos('oficina')).toMatchObject([{ que: 'solicitud', titulo: 'Solicitud nueva', texto: 'Villa Naco · Naco' }])
  })

  it('a quien la apunta en la oficina no se le avisa de la suya', async () => {
    await e.ok('POST', `/sistemas/${casa}/solicitudes`, { token: token.oficina, cuerpo: { tipo: 'problema', detalle: 'llamó por teléfono' } })
    await vuelta()
    expect(llegaron()).toEqual({})
  })
})

describe('un apagón general', () => {
  const CASAS = 300, GENTE = 70
  const sistemas: string[] = [], gente: string[] = []
  beforeAll(async () => {
    a('10:00')
    await limpiar()
    await e.ctx.bd.delete(t.aparatos)
    const [modelo] = await e.ctx.bd.select().from(t.usuarios).where(eq(t.usuarios.correo, CORREOS.ana))
    const todo = { nivel: 'importante', cambios: { apagones: 'suena' }, noche: false } as const
    for (let i = 0; i < GENTE; i++) {
      const clienteId = randomUUID(), usuarioId = randomUUID(), sesion = huella(`sesion-${i}`)
      await e.ctx.bd.insert(t.clientes).values({ id: clienteId, nombre: `Cliente Inventado ${i}` })
      await e.ctx.bd.insert(t.usuarios).values({ id: usuarioId, nombre: `Cliente Inventado ${i}`, correo: `c${i}@demo.electsun.test`, rol: 'cliente', clienteId, claveHash: modelo!.claveHash })
      await e.ctx.bd.insert(t.sesiones).values({ tokenHash: sesion, usuarioId, vence: local('2027-06-01', '00:00') })
      await e.ctx.bd.insert(t.aparatos).values({ ficha: ficha(`c${i}`), usuarioId, sesion, plataforma: 'android', puesto: new Date(e.reloj.t) })
      gente.push(usuarioId)
    }
    const duenos = await e.ctx.bd.select({ u: t.usuarios.id, c: t.usuarios.clienteId }).from(t.usuarios).where(inArray(t.usuarios.id, gente))
    const clienteDe = new Map(duenos.map((x) => [x.u, x.c!]))
    for (let i = 0; i < CASAS; i++) sistemas.push(randomUUID())
    await e.ctx.bd.insert(t.sistemas).values(sistemas.map((id, i) => ({ id, clienteId: clienteDe.get(gente[i % GENTE]!)!, nombre: `Casa ${i}`, tipo: 'hibrido' as const, sector: 'Naco', latitud: 18.47, longitud: -69.9 })))
    token.oficina = await entrar('oficina')
    await apuntar(token.oficina, ficha('oficina'))
    // Cada quien con sus reglas: un grupo de filtro y otro a mano, un sistema de los suyos y otro con regla propia.
    for (const [i, usuarioId] of [...gente, ids.oficina].entries()) {
      await e.ctx.bd.insert(t.avisosGrupos).values({ usuarioId, nombre: 'Filtro', de: 'filtro', tipo: i === GENTE ? 'aislado' : 'hibrido', regla: todo, creado: new Date(e.reloj.t) })
      const [g] = await e.ctx.bd.insert(t.avisosGrupos).values({ usuarioId, nombre: 'A mano', de: 'lista', regla: todo, creado: new Date(e.reloj.t) }).returning()
      await e.ctx.bd.insert(t.avisosGruposSistemas).values({ grupoId: g!.id, sistemaId: i === GENTE ? otra : sistemas[i]! })
      if (i === GENTE) continue
      await e.ctx.bd.insert(t.avisosSistemas).values([{ usuarioId, sistemaId: sistemas[i]!, mio: true }, { usuarioId, sistemaId: sistemas[i + GENTE]!, regla: todo }])
    }
    await e.ctx.bd.delete(t.sucesos)
  })

  /** Cuántas consultas cuesta un corte en tantas casas a la vez. */
  async function corte(n: number) {
    await e.ctx.bd.delete(t.alertas).where(inArray(t.alertas.sistemaId, sistemas))
    await e.ctx.bd.delete(t.avisos)
    await e.ctx.bd.delete(t.sucesos)
    mensajero.enviados.length = 0
    await e.ctx.bd.insert(t.alertas).values(sistemas.slice(0, n).map((sistemaId) => ({
      sistemaId, codigo: 'red.apagon', clase: 'red' as const, gravedad: 'info' as const, asunto: 'apagon' as const, titulo: 'Sin red eléctrica', detalle: '', desde: new Date(e.reloj.t),
    })))
    const apunta = await consultas(e, vuelta)
    pasa(6)
    const manda = await consultas(e, vuelta)
    return { apunta, manda }
  }

  it('cada cliente lo suyo, la oficina uno que dice cuántos, y las mismas consultas para 8 sistemas que para 300', async () => {
    const pocos = await corte(8)
    expect(mensajero.enviados).toHaveLength(9)
    const muchos = await corte(CASAS)
    expect(mensajero.enviados).toHaveLength(GENTE + 1)
    expect(muchos).toEqual(pocos)
    expect(await nuevos('oficina')).toMatchObject([{ que: 'apagon_general', titulo: 'Apagón en 300 sistemas' }])
  })
})

describe('lo que sale hacia Google', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  let carpeta: string, cuenta: string
  const pedidos: { url: string; cuerpo: string }[] = []
  let contesta = () => new Response('{"name":"x"}', { status: 200 })
  const pedir = (async (url: string, o: RequestInit) => {
    pedidos.push({ url: String(url), cuerpo: String(o.body) })
    return String(url).endsWith('/token') ? Response.json({ access_token: 'pase', expires_in: 3600 }) : contesta()
  }) as typeof fetch

  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'electsun-fcm-'))
    cuenta = join(carpeta, 'cuenta.json')
    writeFileSync(cuenta, JSON.stringify({ project_id: 'proyecto-de-prueba', client_email: 'x@proyecto-de-prueba.test', private_key: privateKey, token_uri: 'https://google.test/token' }))
  })
  afterAll(() => rm(carpeta, { recursive: true, force: true }))
  afterEach(() => { pedidos.length = 0 })
  const mandados = () => pedidos.filter((p) => p.url.endsWith('messages:send'))

  it('la ficha y un número, y nada más', async () => {
    const m = (await fcm(cuenta, () => new Date(), pedir))!
    expect(await m.enviar('una-ficha', 12345, true)).toBe('bien')
    expect(mandados()).toEqual([{ url: 'https://fcm.googleapis.com/v1/projects/proyecto-de-prueba/messages:send', cuerpo: JSON.stringify({ message: { token: 'una-ficha', data: { n: '12345' }, android: { priority: 'HIGH' } } }) }])
  })

  it('con un aviso de verdad tampoco se cuela nada de quién ni de qué', async () => {
    await deCero()
    await falla(casa)
    const m = despachador(e.ctx, (await fcm(cuenta, () => new Date(e.reloj.t), pedir))!)
    await m()
    pasa(6)
    await m()
    expect(mandados().length).toBe(3)
    for (const { cuerpo } of mandados()) {
      const { message } = JSON.parse(cuerpo)
      expect(Object.keys(message).sort()).toEqual(['android', 'data', 'token'])
      expect(message.data).toEqual({ n: expect.stringMatching(/^\d+$/) })
      // Fuera de la ficha, que en la prueba lleva el nombre de quien es.
      expect(cuerpo.replace(message.token, '')).not.toMatch(/Naco|Villa|Ana\b|falla|inversor|F01/i)
    }
  })

  it('el que ya no existe se dice; lo demás se reintenta', async () => {
    const m = (await fcm(cuenta, () => new Date(), pedir))!
    contesta = () => Response.json({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 })
    expect(await m.enviar('f', 1, false)).toBe('no_existe')
    contesta = () => new Response('', { status: 503 })
    expect(await m.enviar('f', 1, false)).toBe('luego')
    contesta = () => new Response('{"name":"x"}', { status: 200 })
  })

  it('sin la cuenta, apagado y sin errores', async () => {
    expect(await fcm(join(carpeta, 'no-esta.json'))).toBeNull()
    expect(leerConfig({}).fcmCuenta).toBeUndefined()
  })
})

describe('un reinicio y el servidor de respaldo', () => {
  let carpeta: string
  afterAll(() => rm(carpeta, { recursive: true, force: true }))

  it('no repiten nada, y el número de un aviso es el mismo', async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'electsun-relevo-'))
    const reloj = { t: local(HOY, '10:00').getTime() }, m = mensajeroDeMentira()
    const abrir = async (env: Record<string, string> = {}) => crearServidor(
      { ...leerConfig({ DATOS_DIR: carpeta, MQTT_PUERTO: '0', SOL_REAL: '0', ...env }), databaseUrl: undefined },
      { ahora: () => new Date(reloj.t), tareas: false, mensajero: m })
    let s = await abrir()
    const clienteId = randomUUID(), usuarioId = randomUUID(), sistemaId = randomUUID()
    await s.ctx.bd.insert(t.clientes).values({ id: clienteId, nombre: 'Cliente Inventado' })
    await s.ctx.bd.insert(t.usuarios).values({ id: usuarioId, nombre: 'Cliente Inventado', correo: 'r@demo.electsun.test', rol: 'cliente', clienteId, claveHash: 'x' })
    await s.ctx.bd.insert(t.sistemas).values({ id: sistemaId, clienteId, nombre: 'Casa', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.9 })
    await s.ctx.bd.insert(t.sesiones).values({ tokenHash: 'h', usuarioId, vence: local('2027-06-01', '00:00') })
    await s.ctx.bd.insert(t.aparatos).values({ ficha: ficha('r'), usuarioId, sesion: 'h', plataforma: 'android', puesto: new Date(reloj.t) })
    await abrirAlerta(s.ctx, sistemaId, { codigo: 'prueba.falla', clase: 'equipo', gravedad: 'critica', asunto: 'falla_equipo', tecnico: null }, new Date(reloj.t))
    const vueltas = async () => { await s.despachar(); reloj.t += 6 * 60_000; await s.despachar() }
    await vueltas()
    expect(m.enviados).toHaveLength(1)
    const numero = m.enviados[0]!.numero

    await s.cerrar()
    s = await abrir()
    await vueltas()
    expect(m.enviados).toHaveLength(1)

    // El respaldo arranca con una copia en la que aquello aún no constaba como mandado.
    await s.ctx.bd.update(t.avisos).set({ empujado: null })
    await s.cerrar()
    reloj.t += 3_600_000
    s = await abrir({ RESPALDO_DESDE: new Date(reloj.t).toISOString() })
    await vueltas()
    expect(m.enviados).toHaveLength(1)
    // Lo que pasa estando él al mando sí sale.
    await abrirAlerta(s.ctx, sistemaId, { codigo: 'prueba.otra', clase: 'equipo', gravedad: 'critica', asunto: 'falla_equipo', tecnico: null }, new Date(reloj.t))
    await vueltas()
    expect(m.enviados).toHaveLength(2)

    // Apuntado otra vez desde cero (otra base), el aviso lleva el mismo número: el teléfono no lo repite.
    await s.ctx.bd.delete(t.avisos)
    await s.ctx.bd.insert(t.sucesos).values({ tabla: 'alertas', fila: (await s.ctx.bd.select().from(t.alertas).where(eq(t.alertas.codigo, 'prueba.falla')))[0]!.id })
    reloj.t = local(HOY, '15:00').getTime()
    await s.despachar()
    expect((await s.ctx.bd.select().from(t.avisos)).map((x) => x.numero)).toContain(numero)
    await s.cerrar()
  }, 90_000)
})
