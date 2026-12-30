/** El reloj: entra con un código que su dueño confirma desde el teléfono, y con su sesión solo se lee. */
import { randomUUID } from 'node:crypto'
import { and, eq, isNotNull } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { RUTAS, VER_COMO, type Api, type NombreApi, type Ruta } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { huella } from '../src/claves.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { ALTA, crearEntorno, type Entorno } from './ayuda.ts'

const MINUTO = 60_000, DIA = 86_400_000
const casa = idDemo('casa-hibrida')

let e: Entorno
beforeAll(async () => { e = await crearEntorno() }, 120_000)
afterAll(() => e.cerrar())
// Pasan los límites de intentos y caducan los códigos de la prueba anterior.
beforeEach(async () => {
  e.reloj.t += 16 * MINUTO
  await e.ctx.bd.delete(t.sesiones).where(isNotNull(t.sesiones.reloj))
  await e.ctx.bd.delete(t.relojesPedidos)
})

const desde = (ip: string) => ({ 'x-forwarded-for': ip })
const pide = (nombre = 'Reloj de prueba', ip?: string) => e.ok<Api.RelojPedido>('POST', '/reloj/pide', { cuerpo: { nombre }, ...(ip && { cabeceras: desde(ip) }) })
const recoge = (secreto: string, ip?: string) => e.pedir<Api.RelojRecogido & Api.ErrorApi>('POST', '/reloj/recoge', { cuerpo: { secreto }, ...(ip && { cabeceras: desde(ip) }) })
const vincula = (token: string, codigo: string) => e.pedir<Api.Reloj & Api.ErrorApi>('POST', '/yo/relojes', { token, cuerpo: { codigo } })
const mira = (token: string, codigo: string) => e.pedir<Api.RelojPorVincular & Api.ErrorApi>('POST', '/yo/relojes/mirar', { token, cuerpo: { codigo } })
const lista = (token: string) => e.ok<Api.Reloj[]>('GET', '/yo/relojes', { token })
const quita = (token: string, id: string) => e.pedir('DELETE', `/yo/relojes/${id}`, { token })
const yo = async (token: string) => (await e.pedir('GET', '/yo', { token })).estado
const sesion = async (token: string) => (await e.ctx.bd.select().from(t.sesiones).where(eq(t.sesiones.tokenHash, huella(token))))[0]
const abiertas = async () => (await e.ctx.bd.select().from(t.sesiones).where(isNotNull(t.sesiones.reloj))).length
const otroCodigo = (...usados: string[]) => ['000000', '111111', '222222', '333333'].find((c) => !usados.includes(c))!

/** Un reloj ya dentro: lo que hace la pantalla del reloj y la del teléfono. */
async function entraReloj(dueno: string, nombre?: string) {
  const p = await pide(nombre)
  const fila = (await vincula(dueno, p.codigo)).cuerpo
  const r = (await recoge(p.secreto)).cuerpo
  if (r.estado !== 'listo') throw new Error(`no entró: ${JSON.stringify(r)}`)
  return { ...p, id: fila.id, token: r.sesion.token }
}

describe('emparejar', () => {
  it('pide un código, el teléfono lo mira y lo confirma, y el reloj recoge su sesión', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide('  Reloj\n de \tprueba  ')
    expect(p.codigo).toMatch(/^[0-9]{6}$/)
    expect(Buffer.from(p.secreto, 'base64url')).toHaveLength(32)
    expect(Date.parse(p.vence)).toBe(e.reloj.t + 10 * MINUTO)
    expect((await recoge(p.secreto)).cuerpo).toEqual({ estado: 'espera' })

    // Mirar no lo gasta.
    expect((await mira(cliente, p.codigo)).cuerpo).toEqual({ nombre: 'Reloj de prueba' })
    expect((await mira(cliente, p.codigo)).estado).toBe(200)
    expect(await lista(cliente)).toEqual([])

    const puesto = (await vincula(cliente, p.codigo)).cuerpo
    expect(puesto).toMatchObject({ nombre: 'Reloj de prueba', desde: new Date(e.reloj.t).toISOString(), visto: null })
    // La sesión aún no existe, pero ya sale en la lista.
    expect(await abiertas()).toBe(0)
    expect(await lista(cliente)).toEqual([puesto])

    const r = await recoge(p.secreto)
    if (r.cuerpo.estado !== 'listo') throw new Error(JSON.stringify(r.cuerpo))
    expect(r.cuerpo.sesion.usuario).toMatchObject({ rol: 'cliente' })
    expect(Date.parse(r.cuerpo.sesion.vence)).toBe(e.reloj.t + 90 * DIA)
    expect(r.respuesta.headers['set-cookie']).toBeUndefined()
    expect(await lista(cliente)).toEqual([puesto])
    expect(await e.ok('GET', '/yo', { token: r.cuerpo.sesion.token })).toEqual(r.cuerpo.sesion.usuario)
    expect(await lista(cliente)).toEqual([{ ...puesto, visto: new Date(e.reloj.t).toISOString() }])
  })

  it('en la base solo hay huellas', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide()
    await vincula(cliente, p.codigo)
    const [fila] = await e.ctx.bd.select().from(t.relojesPedidos)
    const r = (await recoge(p.secreto)).cuerpo
    if (r.estado !== 'listo') throw new Error()
    const todo = JSON.stringify([fila, await e.ctx.bd.select().from(t.sesiones)])
    for (const claro of [p.codigo, p.secreto, r.sesion.token, r.sesion.token.slice(6)]) expect(todo).not.toContain(`"${claro}"`)
  })

  it('un nombre vacío o largo y un código mal escrito no pasan', async () => {
    for (const nombre of ['', ' \n\t ', 'x'.repeat(61), 'x'.repeat(5000)]) {
      expect((await e.pedir('POST', '/reloj/pide', { cuerpo: { nombre } })).estado).toBe(400)
    }
    const cliente = await e.entrar('cliente')
    for (const codigo of ['12345', '1234567', 'abcdef', '']) expect((await vincula(cliente, codigo)).estado).toBe(400)
  })

  it('si la respuesta se pierde, repetir da la misma sesión; dos a la vez no abren dos; usada, el secreto ya no vale', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide()
    await vincula(cliente, p.codigo)
    const tres = await Promise.all([recoge(p.secreto), recoge(p.secreto), recoge(p.secreto)])
    e.reloj.t += 5 * MINUTO
    const otra = await recoge(p.secreto)
    const tokens = [...tres, otra].map((r) => (r.cuerpo.estado === 'listo' ? r.cuerpo.sesion.token : JSON.stringify(r.cuerpo)))
    expect(new Set(tokens).size).toBe(1)
    expect(await abiertas()).toBe(1)
    expect(await yo(tokens[0]!)).toBe(200)
    expect((await recoge(p.secreto)).cuerpo).toMatchObject({ codigo: 'codigo_vencido' })
    expect(await yo(tokens[0]!)).toBe(200)
  })

  it('caducado, gastado o inventado: el mismo 410', async () => {
    const [cliente, tecnico] = [await e.entrar('cliente'), await e.entrar('tecnico')]
    const viejo = await pide()
    e.reloj.t += 10 * MINUTO
    const gastado = await pide()
    expect((await vincula(cliente, gastado.codigo)).estado).toBe(200)
    const inventado = otroCodigo(viejo.codigo, gastado.codigo)
    const respuestas = [
      await mira(cliente, viejo.codigo), await vincula(cliente, viejo.codigo), await recoge(viejo.secreto),
      await mira(tecnico, gastado.codigo), await vincula(tecnico, gastado.codigo),
      await vincula(cliente, inventado), await recoge('inventado'),
    ]
    for (const r of respuestas) {
      expect(r.estado).toBe(410)
      expect(r.cuerpo).toEqual(respuestas[0]!.cuerpo)
    }
    expect(respuestas[0]!.cuerpo.codigo).toBe('codigo_vencido')
  })

  it('de dos cuentas a la vez con el mismo código, se lo queda una', async () => {
    const [cliente, tecnico] = [await e.entrar('cliente'), await e.entrar('tecnico')]
    const p = await pide()
    const r = await Promise.all([vincula(cliente, p.codigo), vincula(tecnico, p.codigo)])
    expect(r.map((x) => x.estado).sort()).toEqual([200, 410])
    expect([...(await lista(cliente)), ...(await lista(tecnico))]).toHaveLength(1)
  })

  it('confirmado en el último momento, aún lo recoge; sin recoger, desaparece', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide(), q = await pide()
    e.reloj.t += 10 * MINUTO - 1000
    await vincula(cliente, p.codigo)
    await vincula(cliente, q.codigo)
    e.reloj.t += 30_000
    expect((await recoge(p.secreto)).cuerpo.estado).toBe('listo')
    e.reloj.t += MINUTO
    expect((await recoge(q.secreto)).estado).toBe(410)
    expect(await lista(cliente)).toHaveLength(1)
  })

  it('si la sesión que lo confirmó se cierra antes de recoger, no entra', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide()
    await vincula(cliente, p.codigo)
    await e.ok('DELETE', '/sesion', { token: cliente })
    expect((await recoge(p.secreto)).estado).toBe(410)
    expect(await abiertas()).toBe(0)
    expect(await lista(await e.entrar('cliente'))).toEqual([])
  })
})

describe('solo lee', () => {
  const direccion = (r: Ruta) => r.ruta.replace(':vista', 'inicio').replace(':clave', 'inicio').replace(/:\w+/g, () => randomUUID())
  const escrituras = (Object.keys(RUTAS) as NombreApi[]).filter((n) => (RUTAS[n] as Ruta).metodo !== 'GET' && n !== 'salir')

  it('toda ruta de la tabla que no sea GET contesta 403 `solo_lectura`, con cualquier rol, por cabecera o por galleta', async () => {
    expect(escrituras.length).toBeGreaterThan(80)
    for (const rol of ['cliente', 'tecnico', 'administrador'] as const) {
      const { token } = await entraReloj(await e.entrar(rol))
      e.reloj.t += 16 * MINUTO
      for (const n of escrituras) {
        const r: Ruta = RUTAS[n]
        for (const como of [{ token }, { cabeceras: { cookie: `sesion=${token}` } }]) {
          const x = await e.pedir<Api.ErrorApi>(r.metodo, direccion(r), { ...como, cuerpo: {} })
          expect([n, x.estado, x.cuerpo?.codigo]).toEqual([n, 403, 'solo_lectura'])
        }
      }
    }
  }, 120_000)

  it('las de fuera de la tabla tampoco: subidas, el alta de un Link y lo que no existe', async () => {
    const { token } = await entraReloj(await e.entrar('administrador'))
    const archivo = () => { const f = new FormData(); f.append('archivo', new Blob(['x']), 'x.jpg'); return f }
    for (const [ruta, cuerpo] of [
      [`/visitas/${randomUUID()}/fotos`, archivo()], [`/sistemas/${casa}/instalacion/fotos`, archivo()], [`/sistemas/${casa}/documentos`, archivo()],
      ['/links/alta', { linkId: 'ES-000000000001', clave: 'x'.repeat(12), codigo: '123456', claveAlta: ALTA }], ['/no-existe', {}],
    ] as const) {
      const x = await e.pedir<Api.ErrorApi>('POST', ruta, { token, cuerpo })
      expect([ruta, x.estado, x.cuerpo?.codigo]).toEqual([ruta, 403, 'solo_lectura'])
    }
  })

  it('lee lo de su dueño y puede cerrar su sesión', async () => {
    const cliente = await e.entrar('cliente')
    const { token } = await entraReloj(cliente)
    for (const ruta of ['/yo', '/sistemas', `/sistemas/${casa}`, `/sistemas/${casa}/historia?periodo=mes`, '/yo/relojes']) await e.ok('GET', ruta, { token })
    await e.ok('DELETE', '/sesion', { token })
    expect(await yo(token)).toBe(401)
    expect(await lista(cliente)).toEqual([])
  })

  it('el token no vale sin su marca, ni uno de teléfono con ella', async () => {
    const cliente = await e.entrar('cliente')
    const { token } = await entraReloj(cliente)
    expect(token.startsWith('reloj.')).toBe(true)
    expect(await yo(token.slice(6))).toBe(401)
    expect(await yo(`reloj.${cliente}`)).toBe(401)
  })

  it('no abre «ver como», ni se vincula o se quita un reloj mientras se mira como otro', async () => {
    const admin = await e.entrar('administrador')
    const { token, id } = await entraReloj(admin)
    const como = { [VER_COMO]: `cliente:${casa}` }
    for (const ruta of ['/yo', `/sistemas/${casa}`, `/sistemas/${casa}/vivo`, '/soporte', `/fotos/${randomUUID()}`]) {
      const x = await e.pedir<Api.ErrorApi>('GET', ruta, { token, cabeceras: como })
      expect([ruta, x.estado, x.cuerpo?.codigo]).toEqual([ruta, 403, 'no_puedes_ver_asi'])
    }
    expect((await e.pedir('GET', `/yo?${VER_COMO}=cliente:${casa}`, { token })).estado).toBe(403)
    const p = await pide()
    for (const [metodo, ruta] of [['POST', '/yo/relojes'], ['POST', '/yo/relojes/mirar'], ['DELETE', `/yo/relojes/${id}`]] as const) {
      expect((await e.pedir(metodo, ruta, { token: admin, cabeceras: como, cuerpo: { codigo: p.codigo } })).cuerpo).toMatchObject({ codigo: 'solo_mirar' })
    }
    // Mirando como otro no se enseñan los de quien mira.
    expect(await e.ok('GET', '/yo/relojes', { token: admin, cabeceras: como })).toEqual([])
    expect(await lista(admin)).toHaveLength(1)
  })

  it('no cuenta como teléfono, y lo que lee no se da por entregado al cliente', async () => {
    const [admin, cliente] = [await e.entrar('administrador'), await e.entrar('cliente')]
    const { token } = await entraReloj(cliente)
    expect((await e.pedir('POST', '/yo/aparatos', { token, cuerpo: { ficha: null, plataforma: 'android' } })).estado).toBe(403)
    expect(await e.ctx.bd.select().from(t.aparatos)).toEqual([])

    const q = await e.ok<{ id: string }>('POST', `/clientes/${idDemo('cliente:casa-hibrida')}/cotizaciones`, { token: admin, cuerpo: { motivo: 'Protector', sistemaId: casa, lineas: [{ concepto: 'Protector', cantidad: 1, precio: 100 }] } })
    const entregada = async () => (await e.ctx.bd.select().from(t.cotizaciones).where(eq(t.cotizaciones.id, q.id)))[0]!
    expect((await entregada()).estado).toBe('enviada')
    for (const ruta of ['/sistemas', `/sistemas/${casa}/cotizaciones`, `/sistemas/${casa}/historial`]) await e.ok('GET', ruta, { token })
    // Tampoco si se lo trae el teléfono con su sesión.
    for (const ruta of ['/sistemas', '/flota']) await e.ok('GET', ruta, { token: cliente, cabeceras: { 'para-reloj': '1' } })
    expect((await entregada()).entregada).toBeNull()
    await e.ok('GET', `/sistemas/${casa}/cotizaciones`, { token: cliente })
    expect((await entregada()).entregada).not.toBeNull()
  })
})

describe('cuánto dura', () => {
  it('90 días desde el último uso, con una escritura al día; `visto`, una por hora. El teléfono sigue con 30', async () => {
    const cliente = await e.entrar('cliente')
    const { token } = await entraReloj(cliente)
    const [delTelefono, alta] = [(await sesion(cliente))!.vence, e.reloj.t]
    const fila = async () => { await yo(token); const s = (await sesion(token))!; return { vence: s.vence.getTime() - alta, visto: s.relojVisto!.getTime() - alta } }
    expect(await fila()).toEqual({ vence: 90 * DIA, visto: 0 })
    e.reloj.t = alta + 59 * MINUTO
    expect(await fila()).toEqual({ vence: 90 * DIA, visto: 0 })
    e.reloj.t = alta + 61 * MINUTO
    expect(await fila()).toEqual({ vence: 90 * DIA, visto: 61 * MINUTO })
    e.reloj.t = alta + DIA
    expect(await fila()).toEqual({ vence: 91 * DIA, visto: DIA })
    e.reloj.t = alta + 89 * DIA
    expect(await yo(token)).toBe(200)
    e.reloj.t = alta + 150 * DIA
    expect(await yo(token)).toBe(200)
    expect((await sesion(cliente))!.vence).toEqual(delTelefono)
    expect(await yo(cliente)).toBe(401)
    e.reloj.t += 90 * DIA
    expect(await yo(token)).toBe(401)
    expect(await lista(await e.entrar('cliente'))).toEqual([])
  })
})

describe('quitarlo', () => {
  it('el suyo se va al momento; el de otro es como si no existiera', async () => {
    const [cliente, tecnico] = [await e.entrar('cliente'), await e.entrar('tecnico')]
    const reloj = await entraReloj(cliente)
    for (const x of [await quita(tecnico, reloj.id), await quita(cliente, randomUUID()), await quita(cliente, 'uno')]) {
      expect(x.estado).toBe(404)
      expect(x.cuerpo).toMatchObject({ codigo: 'no_existe' })
    }
    expect(await yo(reloj.token)).toBe(200)
    expect((await quita(cliente, reloj.id)).estado).toBe(200)
    expect(await yo(reloj.token)).toBe(401)
    expect((await quita(cliente, reloj.id)).estado).toBe(404)
  })

  it('quitado antes de recoger, o antes de usarse, repetir `recoge` no lo devuelve', async () => {
    const cliente = await e.entrar('cliente')
    const p = await pide(), q = await pide()
    const a = (await vincula(cliente, p.codigo)).cuerpo, b = (await vincula(cliente, q.codigo)).cuerpo
    expect((await recoge(q.secreto)).cuerpo.estado).toBe('listo')
    for (const x of [a, b]) expect((await quita(cliente, x.id)).estado).toBe(200)
    for (const x of [p, q]) expect((await recoge(x.secreto)).estado).toBe(410)
    expect(await abiertas()).toBe(0)
  })

  it('cinco por cuenta: al vincular el sexto sale el que lleva más sin usar', async () => {
    const cliente = await e.entrar('cliente')
    const relojes = []
    for (let i = 1; i <= 5; i++) {
      relojes.push(await entraReloj(cliente, `Reloj ${i}`))
      e.reloj.t += MINUTO
    }
    // El primero se usa después que el segundo: el que sale es el segundo.
    for (const r of [relojes[1]!, relojes[2]!, relojes[3]!, relojes[4]!, relojes[0]!]) {
      expect(await yo(r.token)).toBe(200)
      e.reloj.t += 61 * MINUTO
    }
    const sexto = await entraReloj(cliente, 'Reloj 6')
    expect((await lista(cliente)).map((r) => r.nombre).sort()).toEqual(['Reloj 1', 'Reloj 3', 'Reloj 4', 'Reloj 5', 'Reloj 6'])
    expect(await yo(relojes[1]!.token)).toBe(401)
    expect(await yo(sexto.token)).toBe(200)
  })

  it('muere al cambiar la clave, también si aún no se había recogido', async () => {
    const [admin, cliente] = [await e.entrar('administrador'), await e.entrar('cliente')]
    const reloj = await entraReloj(cliente)
    const p = await pide()
    await vincula(cliente, p.codigo)
    const { enlace } = await e.ok<Api.Acceso>('POST', `/clientes/${idDemo('cliente:casa-hibrida')}/acceso`, { token: admin })
    await e.ok('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave: 'otra-clave-de-prueba' } })
    expect(await yo(reloj.token)).toBe(401)
    expect((await recoge(p.secreto)).estado).toBe(410)
    expect(await abiertas()).toBe(0)
  })

  it('muere al quitar el acceso y al borrar la cuenta', async () => {
    const admin = await e.entrar('administrador')
    const { id } = await e.ok<Api.CuentaEquipo>('POST', '/cuentas', { token: admin, cuerpo: { nombre: 'Técnico de prueba', correo: 'otro.tecnico@demo.electsun.test', rol: 'tecnico' } })
    const dentro = async () => {
      const { enlace } = await e.ok<Api.Acceso>('POST', `/cuentas/${id}/acceso`, { token: admin })
      return (await e.ok<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave: 'clave-del-tecnico' } })).token
    }
    const suyo = await dentro()
    const reloj = await entraReloj(suyo)
    const p = await pide()
    await vincula(suyo, p.codigo)
    await e.ok('PUT', `/cuentas/${id}/activo`, { token: admin, cuerpo: { activo: false } })
    expect(await yo(reloj.token)).toBe(401)
    expect((await recoge(p.secreto)).estado).toBe(410)
    expect(await abiertas()).toBe(0)

    await e.ok('PUT', `/cuentas/${id}/activo`, { token: admin, cuerpo: { activo: true } })
    expect((await recoge(p.secreto)).estado).toBe(410)
    const otra = await dentro()
    const nuevo = await entraReloj(otra)
    const q = await pide()
    await vincula(otra, q.codigo)
    await e.ctx.bd.delete(t.registro).where(eq(t.registro.de, id))
    await e.ctx.bd.delete(t.usuarios).where(eq(t.usuarios.id, id))
    expect(await yo(nuevo.token)).toBe(401)
    expect((await recoge(q.secreto)).estado).toBe(410)
    expect(await e.ctx.bd.select().from(t.relojesPedidos).where(and(eq(t.relojesPedidos.usuarioId, id)))).toEqual([])
  })
})

describe('límites', () => {
  it('adivinar códigos: diez fallos por cuenta y treinta por dirección; acertar no gasta', async () => {
    const [cliente, tecnico, admin] = [await e.entrar('cliente'), await e.entrar('tecnico'), await e.entrar('administrador')]
    const p = await pide()
    const mal = otroCodigo(p.codigo)
    for (let i = 0; i < 12; i++) expect((await mira(cliente, p.codigo)).estado).toBe(200)
    for (let i = 0; i < 10; i++) expect((await (i % 2 ? mira : vincula)(cliente, mal)).estado).toBe(410)
    const tope = await vincula(cliente, p.codigo)
    expect(tope.estado).toBe(429)
    expect(tope.cuerpo).toMatchObject({ codigo: 'demasiados_intentos', espera: 900 })
    for (let i = 0; i < 10; i++) expect((await mira(tecnico, mal)).estado).toBe(410)
    for (let i = 0; i < 10; i++) expect((await mira(admin, mal)).estado).toBe(410)
    // La dirección ya no puede, aunque la cuenta sea otra; desde otra dirección, sí.
    await e.ok('POST', '/cuentas', { token: admin, cuerpo: { nombre: 'Cuarta Cuenta', correo: 'cuarta@demo.electsun.test', rol: 'tecnico' } })
    const { enlace } = await e.ok<Api.Acceso>('POST', `/cuentas/${(await e.ok<Api.CuentaEquipo[]>('GET', '/cuentas', { token: admin })).find((c) => c.correo === 'cuarta@demo.electsun.test')!.id}/acceso`, { token: admin })
    const cuarta = (await e.ok<Api.Sesion>('POST', '/acceso', { cuerpo: { codigo: new URL(enlace).searchParams.get('c'), clave: 'clave-de-la-cuarta' } })).token
    expect((await mira(cuarta, p.codigo)).estado).toBe(429)
    expect((await e.pedir('POST', '/yo/relojes/mirar', { token: cuarta, cuerpo: { codigo: p.codigo }, cabeceras: desde('203.0.113.9') })).estado).toBe(200)
  })

  it('pedir: veinte cada diez minutos por dirección, la que anota el paso de delante', async () => {
    for (let i = 0; i < 20; i++) await pide('Uno', '203.0.113.1')
    expect((await e.pedir('POST', '/reloj/pide', { cuerpo: { nombre: 'Uno' }, cabeceras: desde('203.0.113.1') })).estado).toBe(429)
    // Lo que el cliente escriba por delante no le da otra dirección.
    expect((await e.pedir('POST', '/reloj/pide', { cuerpo: { nombre: 'Uno' }, cabeceras: desde('198.51.100.7, 203.0.113.1') })).estado).toBe(429)
    await pide('Otro', '203.0.113.2')
  })

  it('preguntar cada 3 segundos cabe de sobra, también con seis relojes en la misma casa', async () => {
    const seis = []
    for (let i = 0; i < 6; i++) seis.push(await pide(`Reloj ${i}`, '203.0.113.3'))
    for (let vuelta = 0; vuelta < 40; vuelta++) {
      for (const p of seis) expect((await recoge(p.secreto, '203.0.113.3')).estado).toBe(200)
      e.reloj.t += 3000
    }
    let n = 0
    while ((await recoge(seis[0]!.secreto, '203.0.113.3')).estado === 200) expect(++n).toBeLessThan(200)
    expect((await recoge(seis[0]!.secreto, '203.0.113.3')).estado).toBe(429)
    expect((await recoge(seis[0]!.secreto, '203.0.113.4')).estado).toBe(200)
  })
})
