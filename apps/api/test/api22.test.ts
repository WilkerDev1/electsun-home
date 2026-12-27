/** API 22: lo que la app encontró al conectar la agenda (reintentos y choques, la misma cuenta) y la ubicación desde un enlace. */
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import type { LookupAddress } from 'node:dns'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Api } from '@electsun/contratos'
import * as t from '../src/bd/esquema.ts'
import { esPublica, mirarCon, pedirUna, permitida, salida, SALTOS, TOPE_BYTES, ubicar, type Respuesta } from '../src/consultas/enlace-mapa.ts'
import { idDemo } from '../src/datos/sembrar.ts'
import { crearEntorno, type Entorno } from './ayuda.ts'

let e: Entorno
let cliente: string, tecnico: string, admin: string
const tecnicoId = idDemo('tecnico'), hibrida = idDemo('casa-hibrida')

beforeAll(async () => {
  e = await crearEntorno()
  cliente = await e.entrar('cliente')
  tecnico = await e.entrar('tecnico')
  admin = await e.entrar('administrador')
})
afterAll(() => e.cerrar())
afterEach(() => vi.restoreAllMocks())

const dentro = (dias: number) => new Date(e.reloj.t + dias * 86_400_000).toISOString()
const nuevo = async () => (await e.ok<{ sistema: Api.Sistema }>('POST', '/sistemas', {
  token: admin,
  cuerpo: {
    cliente: { nombre: 'Cliente Ficticio', correo: null, telefono: null }, nombre: 'Sistema de prueba', tipo: 'hibrido', sector: 'Naco', latitud: 18.47, longitud: -69.92, instalado: '2026-01-10',
    equipos: [{ catalogoId: 'eq-inv-luxpower-sna-us-6k', cantidad: 1 }, { catalogoId: 'eq-mod-cs-590', cantidad: 8 }],
  },
})).sistema
const filas = (sistema: string) => e.ctx.bd.select().from(t.visitas).where(eq(t.visitas.sistemaId, sistema))

describe('una visita mandada dos veces', () => {
  it('con `clienteId` no se crea otra, ni aunque su fecha ya haya pasado', async () => {
    const s = await nuevo(), clienteId = randomUUID()
    const cuerpo = { tipo: 'correctiva', programada: dentro(1), motivo: 'Prueba', clienteId, tecnicoId }
    const crear = () => e.ok<Api.VisitaResumen>('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo })
    const [a, b] = await Promise.all([crear(), crear()])
    expect([a.id, b.id]).toEqual([clienteId, clienteId])
    const antes = e.reloj.t
    e.reloj.t += 3 * 86_400_000
    expect((await crear()).id).toBe(clienteId)
    e.reloj.t = antes
    expect(await filas(s.id)).toHaveLength(1)
    const otra = await nuevo()
    const r = await e.pedir('POST', `/sistemas/${otra.id}/visitas`, { token: admin, cuerpo })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'id_usado'])
  })
})

describe('`era`: cómo se veía la visita al cambiarla', () => {
  const poner = async () => {
    const s = await nuevo()
    return e.ok<Api.VisitaResumen>('POST', `/sistemas/${s.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: dentro(2), tecnicoId } })
  }
  const mover = (id: string, cuerpo: object, token = tecnico) => e.pedir('PUT', `/visitas/${id}`, { token, cuerpo })
  const era = (v: Api.VisitaResumen) => ({ dia: v.dia!, dicho: null, confirmada: false })

  it('si sigue igual, se mueve; repetido, no es un choque; si otro la movió, 409', async () => {
    const v = await poner(), envio = { programada: dentro(4), era: era(v) }
    const uno = await mover(v.id, envio)
    expect([uno.estado, uno.cuerpo.dia]).toEqual([200, dentro(4).slice(0, 10)])
    const dos = await mover(v.id, envio)
    expect([dos.estado, dos.cuerpo.dia]).toEqual([200, uno.cuerpo.dia])
    const tarde = await mover(v.id, { programada: dentro(6), era: era(v) })
    expect([tarde.estado, tarde.cuerpo.codigo]).toEqual([409, 'cambio'])
    expect((await e.ok<Api.Visita>('GET', `/visitas/${v.id}`, { token: admin })).dia).toBe(uno.cuerpo.dia)
  })

  it('lo que se le dijo al cliente o su confirmación cuentan, también para cambiar solo la hora', async () => {
    const v = await poner()
    await e.ok('PUT', `/agenda/visitas/${v.id}`, { token: admin, cuerpo: { dicho: { desde: 480, hasta: 720 }, confirmada: true } })
    const r = await mover(v.id, { programada: dentro(2), era: era(v) })
    expect([r.estado, r.cuerpo.codigo]).toEqual([409, 'cambio'])
    const igual = await mover(v.id, { programada: dentro(2), era: { dia: v.dia, dicho: { desde: 480, hasta: 720 }, confirmada: true } })
    expect(igual.estado).toBe(200)
  })

  it('también cuenta quién la llevaba: el que acompaña no mueve lo que la oficina acaba de dar a otro', async () => {
    const v = await poner(), otro = randomUUID()
    await e.ctx.bd.insert(t.usuarios).values({ id: otro, nombre: 'Otro Demo', correo: `${otro}@demo.electsun.test`, rol: 'tecnico', claveHash: 'x' })
    const veia = { ...era(v), tecnicoId }
    const oficina = await mover(v.id, { tecnicoId: otro, era: veia }, admin)
    expect([oficina.estado, oficina.cuerpo.tecnicoId]).toEqual([200, otro])
    // Repetido, no es un choque.
    expect((await mover(v.id, { tecnicoId: otro, era: veia }, admin)).estado).toBe(200)
    const hora = await mover(v.id, { programada: dentro(2), era: veia }, admin)
    expect([hora.estado, hora.cuerpo.codigo]).toEqual([409, 'cambio'])
    const dia = await mover(v.id, { programada: dentro(5), era: veia }, admin)
    expect([dia.estado, dia.cuerpo.codigo]).toEqual([409, 'cambio'])
  })

  it('sin `era` responde como siempre', async () => {
    const v = await poner()
    expect((await mover(v.id, { programada: dentro(3) })).estado).toBe(200)
  })
})

describe('las dos cuentas que no coincidían', () => {
  it('`/flota` dice cuántas quedan por agendar, las mismas que `/agenda`; a un técnico no se le dice', async () => {
    const agenda = await e.ok<Api.SemanaDeAgenda>('GET', '/agenda', { token: admin })
    const flota = await e.ok<Api.Flota>('GET', '/flota', { token: admin })
    expect(flota.porAgendar).toBe(agenda.porAgendar.length)
    expect(await e.ok<Api.Flota>('GET', '/flota', { token: tecnico })).not.toHaveProperty('porAgendar')
  })

  it('la hora de un hueco es la que la agenda calcula al ponerla ahí', async () => {
    const s = await nuevo()
    const huecos = await e.ok<Api.HuecoLibre[]>('GET', `/sistemas/${s.id}/huecos?minutos=90`, { token: admin })
    expect(huecos.length).toBeGreaterThan(3)
    expect(huecos.every((h) => h.termina - h.llega === 90)).toBe(true)
    const hora = (dia: string, minuto: number) => new Date(Date.parse(`${dia}T00:00:00-04:00`) + minuto * 60_000).toISOString()
    // Uno de cada día, los tres primeros: cada uno, puesto ahí, sale a su hora.
    const dias = [...new Map(huecos.map((h) => [h.dia, h])).values()].slice(0, 3)
    for (const h of dias) {
      const casa = await nuevo()
      const libre = (await e.ok<Api.HuecoLibre[]>('GET', `/sistemas/${casa.id}/huecos`, { token: admin })).find((x) => x.dia === h.dia && x.tecnico === h.tecnico)!
      const v = await e.ok<Api.VisitaResumen>('POST', `/sistemas/${casa.id}/visitas`, { token: admin, cuerpo: { tipo: 'correctiva', programada: hora(libre.dia, libre.llega), tecnicoId: libre.tecnico } })
      expect(new Date(v.programada).toISOString()).toBe(hora(libre.dia, libre.llega))
    }
  })

  it('un técnico solo ve sus huecos, y el cliente ninguno', async () => {
    const s = await nuevo()
    const suyos = await e.ok<Api.HuecoLibre[]>('GET', `/sistemas/${s.id}/huecos`, { token: admin })
    const r = await e.pedir<Api.HuecoLibre[]>('GET', `/sistemas/${s.id}/huecos`, { token: tecnico })
    // El sistema recién creado por la oficina puede no ser suyo todavía.
    if (r.estado === 200) expect(r.cuerpo.every((h) => h.tecnico === tecnicoId)).toBe(true)
    else expect(r.estado).toBe(404)
    expect(suyos.length).toBeGreaterThan(0)
    const propios = await e.ok<Api.HuecoLibre[]>('GET', `/sistemas/${hibrida}/huecos`, { token: tecnico })
    expect(propios.length).toBeGreaterThan(0)
    expect(propios.every((h) => h.tecnico === tecnicoId)).toBe(true)
    expect((await e.pedir('GET', `/sistemas/${hibrida}/huecos`, { token: cliente })).estado).toBe(403)
  })
})

// Puntos inventados; ninguna de estas pruebas sale a internet.
const PUNTO = { lat: 18.4701, lon: -69.9202 }
const sigue = (destino: string, estado = 302): Respuesta => ({ estado, destino, cuerpo: '' })
const pagina = (cuerpo: string): Respuesta => ({ estado: 200, destino: null, cuerpo })
/** Google de mentira: contesta lo de cada paso y apunta a dónde se le pidió. */
function finge(...pasos: (Respuesta | Error)[]) {
  const pedidas: string[] = []
  vi.spyOn(salida, 'pedir').mockImplementation(async (u) => {
    const r = pasos[pedidas.push(u.href) - 1] ?? pasos.at(-1)!
    if (r instanceof Error) throw r
    return r
  })
  return pedidas
}
const CORTO = 'https://maps.app.goo.gl/AbCdEf123'
const codigo = async (enlace: string) => ubicar(enlace).then(() => 'ok', (x: { codigo: string }) => x.codigo)

describe('la ubicación de un enlace de Google Maps', () => {
  it('sigue el enlace corto y saca el punto marcado, no el centro de la vista', async () => {
    const pedidas = finge(sigue(`https://www.google.com/maps/place/Casa/@18.9,-70.9,17z/data=!3m1!4b1!3d${PUNTO.lat}!4d${PUNTO.lon}`))
    expect(await ubicar(`Aquí estoy 📍 ${CORTO}`)).toEqual(PUNTO)
    expect(pedidas).toEqual([CORTO])
  })

  it('entiende las otras formas, también tras la pantalla de consentimiento', async () => {
    const sinSalir = finge(new Error('no tenía que salir'))
    expect(await ubicar(`https://maps.google.com/maps?q=${PUNTO.lat}%2C${PUNTO.lon}&z=17`)).toEqual(PUNTO)
    expect(await ubicar(`https://www.google.com/maps/search/${PUNTO.lat},+${PUNTO.lon}?entry=tts`)).toEqual(PUNTO)
    expect(sinSalir).toEqual([])
    vi.restoreAllMocks()
    finge(sigue(`https://consent.google.com/ml?continue=${encodeURIComponent(`https://www.google.com/maps/@${PUNTO.lat},${PUNTO.lon},15z`)}`))
    expect(await ubicar(CORTO)).toEqual(PUNTO)
    vi.restoreAllMocks()
    finge(pagina(`<meta content="https://maps.google.com/maps/api/staticmap?center=${PUNTO.lat}%2C${PUNTO.lon}&amp;zoom=17">`))
    expect(await ubicar(CORTO)).toEqual(PUNTO)
  })

  it('solo sale a Google Maps, por https, y lo comprueba en cada salto', async () => {
    for (const u of ['http://maps.app.goo.gl/x', 'https://maps.app.goo.gl:8443/x', 'https://a:b@www.google.com/maps', 'https://goo.gl/abc',
      'https://maps.app.goo.gl.ejemplo.test/x', 'https://ejemplo.test/maps', 'https://127.0.0.1/maps', 'https://[::1]/maps']) expect(permitida(new URL(u))).toBe(false)
    expect(permitida(new URL('https://goo.gl/maps/abc'))).toBe(true)
    for (const x of ['no es un enlace', 'http://maps.app.goo.gl/x', 'https://ejemplo.test/x']) expect(await codigo(x)).toBe('enlace_no_valido')
    for (const destino of ['http://www.google.com/maps/@18.4,-69.9,15z', 'https://ejemplo.test/@18.4,-69.9', 'https://169.254.169.254/latest', 'https://consent.google.com/ml?continue=https://ejemplo.test/']) {
      const pedidas = finge(sigue(destino))
      expect(await codigo(CORTO)).toBe('sin_ubicacion')
      expect(pedidas).toEqual([CORTO])
      vi.restoreAllMocks()
    }
  })

  it('se rinde a los pocos saltos, si falla o si la página no dice dónde es', async () => {
    const vueltas = finge(sigue('/otra'))
    expect(await codigo(CORTO)).toBe('sin_ubicacion')
    expect(vueltas).toHaveLength(SALTOS)
    for (const r of [new Error('sin red'), pagina('<html>nada @18.4,-69.9 de una vista cualquiera</html>'), { estado: 404, destino: null, cuerpo: '' }]) {
      vi.restoreAllMocks()
      finge(r)
      expect(await codigo(CORTO)).toBe('sin_ubicacion')
    }
  })

  it('no entra a una dirección de dentro aunque el nombre apunte ahí', () => {
    for (const d of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::', 'no']) expect(esPublica(d), d).toBe(false)
    expect([esPublica('8.8.8.8'), esPublica('2607:f8b0:4000::1')]).toEqual([true, true])
    const resolver = (dirs: LookupAddress[]) => ((_n: string, _o: unknown, hecho: (e: null, d: LookupAddress[]) => void) => hecho(null, dirs)) as never
    const mirar = (...dirs: string[]) => new Promise((fin) => mirarCon(resolver(dirs.map((address) => ({ address, family: 4 }))))('maps.app.goo.gl', {}, (x, d) => fin(x ? 'no' : d)))
    return Promise.all([
      expect(mirar('8.8.8.8')).resolves.toBe('8.8.8.8'),
      expect(mirar('8.8.8.8', '10.0.0.1')).resolves.toBe('no'),
      expect(mirar()).resolves.toBe('no'),
    ])
  })

  it('la petición no lleva nada nuestro y no lee más del tope', async () => {
    let opciones: Record<string, unknown> = {}, cortada = false
    const falso = (estado: number) => ((_u: URL, o: Record<string, unknown>, alLlegar: (r: unknown) => void) => {
      opciones = o
      const p = new EventEmitter() as EventEmitter & { end(): void }
      p.end = () => {
        const r = Object.assign(new EventEmitter(), { statusCode: estado, headers: { location: '/luego' }, destroy: () => { cortada = true } })
        alLlegar(r)
        for (let i = 0; i < 20 && !cortada; i++) r.emit('data', Buffer.alloc(64 * 1024, 'a'))
        r.emit('end')
      }
      return p
    }) as never
    const senal = AbortSignal.timeout(5000)
    const r = await pedirUna(new URL(CORTO), senal, falso(200))
    expect([r.cuerpo.length, cortada]).toEqual([TOPE_BYTES, true])
    expect(Object.keys(opciones).sort()).toEqual(['agent', 'lookup', 'method', 'signal'])
    expect(await pedirUna(new URL(CORTO), senal, falso(302))).toEqual({ estado: 302, destino: '/luego', cuerpo: '' })
  })

  it('la ruta es de la oficina y del técnico, con tope por persona', async () => {
    finge(sigue(`https://www.google.com/maps/@${PUNTO.lat},${PUNTO.lon},15z`))
    const pedir = (token: string, enlace = CORTO) => e.pedir('POST', '/ubicacion/enlace', { token, cuerpo: { enlace } })
    expect((await pedir(tecnico)).cuerpo).toEqual(PUNTO)
    expect((await pedir(cliente)).estado).toBe(403)
    expect((await e.pedir('POST', '/ubicacion/enlace', { cuerpo: { enlace: CORTO } })).estado).toBe(401)
    for (let i = 0; i < 60; i++) expect((await pedir(admin)).estado).toBe(200)
    const r = await pedir(admin)
    expect([r.estado, r.cuerpo.codigo]).toEqual([429, 'demasiados_intentos'])
    expect((await pedir(tecnico)).estado).toBe(200)
  })
})
