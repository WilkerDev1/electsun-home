import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, connect, type AddressInfo, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { equipo } from '@electsun/catalogo'
import { abridor, buscar } from '@electsun/modbus'
import { cargarPerfiles, equiposPosibles } from '@electsun/perfiles'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { revisar } from '../../api/src/dominio/compatibilidad.ts'
import { Ventana, type Vista } from '../../link/src/ventana.ts'
import { cargarLugares, RUTA_PLANTAS, type ConfigPlanta } from '../src/config.ts'
import type { Detalle, Lugares } from '../src/detalle.ts'
import { arrancar, type Emulador } from '../src/emulador.ts'
import { Salida, saludaMqtt, type DiaReal } from '../src/enlace.ts'
import { Imagen } from '../src/imagen.ts'
import { Operacion } from '../src/operacion.ts'
import { leerRegistro, plantaEn } from './util.ts'

const PERFILES = cargarPerfiles()
const LUGARES = cargarLugares(RUTA_PLANTAS)
const TODAS = LUGARES.flat().map((c) => [`${c.nombre} con ${c.combinacion}`, c] as const)
const datos = mkdtempSync(join(tmpdir(), 'emulador-'))
afterAll(() => rmSync(datos, { recursive: true }))
const haceDias = (n: number) => new Date(Date.now() - (n * 24 + 4) * 3_600_000).toISOString().slice(0, 10)
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
/** CONNECT de MQTT 3.1.1, sin usuario, con «EL» de nombre. */
const SALUDO = Buffer.from([0x10, 14, 0, 4, 0x4d, 0x51, 0x54, 0x54, 4, 2, 0, 60, 0, 2, 0x45, 0x4c])
const perfilDe = (c: ConfigPlanta) => PERFILES.find((p) => p.id === c.perfil[0])!

describe('lo que se puede elegir', () => {
  it('hay Luxpower y Deye en los tres sitios, con su inversor y su batería', () => {
    for (const lugar of LUGARES) for (const marca of ['LuxpowerTek', 'Deye']) {
      expect(lugar.some((c) => equipo(c.inversor.catalogoId)!.brand === marca && c.bateria && equipo(c.bateria.catalogoId)!.brand === marca), `${marca} en ${lugar[0]!.nombre}`).toBe(true)
    }
  })
  it('en un mismo sitio ningún número de serie se repite', () => { for (const l of LUGARES) expect(new Set(l.map((c) => c.serie)).size).toBe(l.length) })

  it.each(TODAS)('%s: los paneles caben en el inversor', (_, c) => {
    const inv = equipo(c.inversor.catalogoId)!
    const strings = c.mppts.map((m, k) => ({ nombre: `String ${k + 1}`, mppt: k + 1, panel: equipo(m.panel)!, enSerie: m.enSerie }))
    const avisos = revisar({ inversores: [{ equipo: inv, cantidad: 1 }], paneles: c.mppts.map((m) => ({ equipo: equipo(m.panel)!, cantidad: m.enSerie * m.paralelo })), strings })
    expect(avisos.filter((a) => a.gravedad !== 'info')).toEqual([])
    const kwp = strings.reduce((s, x) => s + x.panel.powerW! * x.enSerie, 0) / 1000
    if (inv.maxPvPowerKW) expect(kwp).toBeLessThanOrEqual(inv.maxPvPowerKW)
    // Algunos recortan un poco a mediodía, como los de verdad con paneles de 13 A.
    strings.forEach((s, k) => expect(s.panel.imp!).toBeLessThanOrEqual((c.inversor.corrienteMpptA[k] ?? 0) * 1.05))
  })

  it.each(TODAS)('%s: por el cable se le reconoce, y es del catálogo', (_, c) => {
    const p = perfilDe(c)
    const img = new Imagen(p, plantaEn(c.nombre, '2026-03-15', 12, { ...c, instalada: '2026-03-14' }))
    const leido = Object.fromEntries(p.registros.filter((r) => r.clave === 'identidad.tipoEquipo' || r.clave === 'identidad.potenciaNominal').map((r) => {
      const x = leerRegistro(r, img.leer(r.funcion, r.direccion, r.palabras)!)!
      return [r.clave, r.enums?.[String(x)] ?? x]
    }))
    expect(equiposPosibles(p, leido)).toContain(c.inversor.catalogoId)
    expect(p.comunicacion.baudios).toContain(c.modbus.baudios ?? p.comunicacion.baudios[0])
  })

  it.each(TODAS)('%s: un día entero cuadra y la batería no se sale de lo suyo', (_, c) => {
    const p = plantaEn(c.nombre, '2026-03-15', 23, { ...c, instalada: '2026-03-14', apagonesPorDia: 0 })
    expect(Math.abs(p.errorBalance())).toBeLessThan(0.02)
    expect(p.estado.hoy.pv / p.kwp).toBeGreaterThan(4)
    if (p.ficha) { expect(p.foto.pila!.v).toBeGreaterThan(44); expect(p.ficha.iCarga).toBeLessThanOrEqual(c.inversor.corrienteBateriaA ?? Infinity) }
  })
})

describe('pasar de unos equipos a otros', () => {
  const [base, deye] = [LUGARES[0]![0]!, LUGARES[0]!.find((c) => c.combinacion === 'deye')!].map((c) => ({ ...c, instalada: haceDias(6) })) as [ConfigPlanta, ConfigPlanta]

  it('el momento es del sitio; el estado, de cada equipo', () => {
    const a = new Operacion(base, null), b = new Operacion(deye, null)
    const t = Math.floor(Date.now() / 1000) + 86400
    a.ajustar({ hora: t, pausado: true, nubes: 0.4, aparatos: { bomba: true }, redPresente: false, fallas: ['string_caido'] })
    b.seguir(a.momento)
    expect(b.planta.estado.t).toBeCloseTo(a.planta.estado.t, -1)
    expect(b.pausado).toBe(true)
    expect(b.planta.foto.red.presente).toBe(false)
    expect(b.planta.foto.aparatos.bomba).toBeGreaterThan(700)
    expect([...b.planta.control.fallas]).toEqual([])
    // Mientras se ponía al día, la calle estaba: la batería no se vació por un corte que acaba de empezar.
    expect(b.planta.estado.cortes.at(-1)!.ini).toBeGreaterThan(b.planta.estado.t - 5)
    const antes = structuredClone(a.planta.estado)
    a.seguir(b.momento)
    // Cada cambio vive un segundo: a los 12 kW del inversor, menos de tres diezmilésimas de una batería de 16 kWh.
    expect(Math.abs(a.planta.estado.bateria!.soc - antes.bateria!.soc)).toBeLessThan(0.0003)
    expect(a.planta.estado.total.pv).toBeCloseTo(antes.total.pv, 2)
    expect([...a.planta.control.fallas]).toEqual(['string_caido'])
    b.ajustar({ hora: null })
    a.seguir(b.momento)
    expect(a.enHoraReal).toBe(true)
    expect(Math.abs(a.planta.estado.t - Date.now() / 1000)).toBeLessThan(4)
  })
})

describe('por la consola', () => {
  let e: Emulador, url = '', ventana: Ventana, vista: Vista | null
  const broker = createServer((s) => { s.on('error', () => {}); s.on('data', (d) => s.write(d)) })
  const opciones = () => ({ plantas: LUGARES.slice(0, 1).map((l) => l.map((c) => ({ ...c, instalada: haceDias(4), apagonesPorDia: 0 }))), datos: join(datos, 'x'), puerto: 0 })
  beforeAll(async () => {
    vista = {
      v: 1, ts: new Date().toISOString(), origen: 'real', link: 'EL-AAAA-BBBB', version: '0', fase: 'leyendo', desde: new Date().toISOString(), dice: null, adaptador: null, equipo: null, ritmoS: 5,
      servidor: { conectado: true, enCola: 3 }, vueltas: { buenas: 4, mudas: 0, mezcladas: 0 }, ultima: null, valores: { 'pv.potencia': { valor: 1200, ts: new Date().toISOString() } }, avisos: [],
    }
    ventana = new Ventana({ vista: () => vista!, perfil: () => null })
    const puertoVentana = await ventana.abrir(0)
    await new Promise<void>((ok) => broker.listen(0, '127.0.0.1', ok))
    const suya = `http://127.0.0.1:${puertoVentana}`
    e = await arrancar({ ...opciones(), ventanas: [suya], real: suya, realNombre: 'Casa de prueba', realEscena: 'finca', salidas: { puertos: [0], destino: { host: '127.0.0.1', port: (broker.address() as AddressInfo).port } } })
    url = `http://127.0.0.1:${e.puerto}`
  }, 40_000)
  afterAll(async () => { await e.parar(); await ventana.cerrar(); broker.close() })
  const lee = async <T>(ruta: string) => (await fetch(url + ruta)).json() as Promise<T>
  const manda = (ruta: string, x: unknown) => fetch(url + ruta, { method: 'POST', body: JSON.stringify(x) })
  const RUTA = '/plantas/casa-hibrida'
  const ver = () => lee<Detalle>(`${RUTA}/detalle`)
  /** Lo mismo que hace el Link al conectar, sin gastar tiempo en las demás marcas y velocidades: elegir entre todas se prueba con un Link de verdad. */
  async function reconocer(ids?: number[]) {
    const { puerto, perfil } = e.puestos.get('casa-hibrida')!, { ruta, baudios } = puerto!.opciones
    const { hallazgo: h } = await buscar(abridor(ruta), { perfiles: [perfil], baudios: [baudios], ...(ids && { ids }) })
    await h?.transporte.cerrar()
    return h && { perfil: h.perfil?.id, baudios: h.ajustes.baudios, serie: h.serie }
  }

  it('enseña los equipos de cada sitio con lo que dice su ficha', async () => {
    const { lugares, real } = await lee<Lugares>('/lugares')
    expect(real).toEqual({ nombre: 'Casa de prueba', escena: 'finca', bateriaKwh: null, bateriaReserva: null, leyendo: true })
    expect(lugares[0]).toMatchObject({ nombre: 'casa-hibrida', escena: 'villa', elegida: 'luxpower-hinaess' })
    expect(lugares[0]!.combinaciones.map((c) => [c.id, c.marca, c.bateria?.marca])).toEqual([['luxpower-hinaess', 'Luxpower', 'HinaESS'], ['luxpower', 'Luxpower', 'Luxpower'], ['deye', 'Deye', 'Deye'], ['weco', 'WeCo', 'WeCo']])
    expect(lugares[0]!.combinaciones[1]!.bateria).toMatchObject({ cantidad: 2, kwh: 30 })
  })

  it('en el cable es otro inversor, el Link lo reconoce y al volver todo sigue como estaba', async () => {
    await manda(RUTA, { pausado: true })
    const antes = await ver()
    expect(await reconocer()).toMatchObject({ perfil: 'luxpower-lxp', baudios: 19200 })
    for (const c of LUGARES[0]!.slice(1)) {
      await manda(RUTA, { combinacion: c.combinacion })
      for (let i = 0; i < 100 && (await ver()).cambiandoA; i++) await espera(100)
      const d = await ver()
      expect(d).toMatchObject({ combinacion: c.combinacion, modelo: c.modelo, perfil: c.perfil[0], pausado: true })
      expect(Math.abs(Date.parse(d.hora) - Date.parse(antes.hora))).toBeLessThan(10_000)
      expect(await reconocer()).toEqual({ perfil: c.perfil[0], baudios: d.puerto!.baudios, serie: c.serie })
    }
    expect([antes.puerto!.baudios, (await ver()).puerto!.baudios]).toEqual([19200, 9600]) // el WeCo XTS solo habla a 9600
    await manda(RUTA, { combinacion: 'luxpower-hinaess' })
    const despues = await ver()
    // Cada cambio adelanta la planta tres segundos, aun en pausa. Son doce: con sol pleno, 0,17 % de una batería de 16 kWh, que leído con un decimal puede ser 0,2.
    expect(Math.abs(despues.bateria!.soc - antes.bateria!.soc)).toBeLessThan(0.25)
    expect(despues.contadores.total.pv).toBeGreaterThanOrEqual(antes.contadores.total.pv)
    expect(despues.contadores.total.pv - antes.contadores.total.pv).toBeLessThan(0.04) // 11,8 kWp en doce segundos
    expect(despues.puerto!.cuentas.peticiones).toBeGreaterThan(antes.puerto!.cuentas.peticiones)
    expect(despues.puerto!.cuentas.escrituras).toBe(0)
    expect((await manda(RUTA, { combinacion: 'otra' })).status).toBe(400)
  }, 60_000)

  it('velocidad y dirección se cambian en el inversor; el cable se ensucia y se suelta', async () => {
    expect((await manda(RUTA, { cable: { baudios: 4800 } })).status).toBe(400)
    await manda(RUTA, { cable: { baudios: 9600, id: 3 } })
    expect((await ver()).puerto).toMatchObject({ baudios: 9600, idModbus: 3, velocidades: [19200, 9600] })
    expect(await reconocer([3])).toMatchObject({ baudios: 9600 })
    const c = (await ver()).puerto!.cuentas
    await manda(RUTA, { cable: { baudios: 19200, id: 1, suelto: true } })
    expect(await reconocer()).toBeNull()
    expect((await ver()).puerto!.cuentas).toMatchObject({ peticiones: c.peticiones, buenas: c.buenas })
    expect((await ver()).puerto!.cuentas.perdidas).toBeGreaterThan(c.perdidas)
    await manda(RUTA, { cable: { suelto: false } })
    expect(await reconocer()).toMatchObject({ perfil: 'luxpower-lxp' })
  }, 60_000)

  it('sin internet, el Link se queda sin salida y la recupera', async () => {
    const salida = (e.puestos.get('casa-hibrida')!.salida as unknown as { servidor: { address: () => AddressInfo } }).servidor.address().port
    const llega = () => new Promise<boolean>((ok) => { const s = connect(salida, '127.0.0.1', () => s.write(SALUDO)); s.on('data', () => { ok(true); s.destroy() }); s.on('error', () => ok(false)); s.on('close', () => ok(false)) })
    expect(await llega()).toBe(true)
    await manda(RUTA, { internet: false })
    expect(await llega()).toBe(false)
    expect((await ver()).internet).toMatchObject({ cortado: true, conectado: false })
    await manda(RUTA, { internet: true })
    expect(await llega()).toBe(true)
  })

  it('cuenta lo que el Link dice de sí mismo, sin repetir sus lecturas', async () => {
    for (let i = 0; i < 30 && !(await ver()).link; i++) await espera(100)
    const { link } = await ver()
    expect(link).toMatchObject({ link: 'EL-AAAA-BBBB', fase: 'leyendo', leidos: 1, servidor: { enCola: 3 } })
    expect(link).not.toHaveProperty('valores')
  })

  it('el inversor real se mira y no se toca', async () => {
    expect(await lee('/plantas/real')).toMatchObject({ origen: 'real', valores: { 'pv.potencia': { valor: 1200 } } })
    expect((await fetch(`${url}/plantas/real/perfil`)).status).toBe(404)
    for (const ruta of ['/plantas/real', '/plantas/real/lector', '/plantas/real/perfil', '/plantas/real/dia']) expect((await manda(ruta, { activo: true })).status).toBe(405)
    expect((await fetch(`${url}/plantas/real/..%2festado`)).status).toBe(404)
    expect((await lee<DiaReal>('/plantas/real/dia')).puntos.map(({ t: _, ...p }) => p)).toEqual([{ pv: 1200, carga: null, red: null, bateria: null, soc: null }])
    expect((await lee<{ nombre: string }[]>('/plantas')).map((p) => p.nombre)).not.toContain('real')
    const corte = new AbortController()
    const r = await fetch(`${url}/plantas/real/vivo`, { signal: corte.signal })
    let texto = ''
    const leyendo = (async () => { try { for await (const d of r.body!.pipeThrough(new TextDecoderStream())) texto += d } catch { /* se cortó */ } })()
    for (let i = 0; i < 40 && !texto.includes('EL-AAAA'); i++) await espera(50)
    expect(texto).toMatch(/^event: estado\ndata: \{/)
    ventana.trama({ ts: '', sentido: 'rx', hex: '00', funcion: 3, direccion: 1, cantidad: 1, baudios: 9600, nota: null })
    for (let i = 0; i < 40 && !texto.includes('trafico'); i++) await espera(50)
    expect(texto).toContain('event: trafico')
    corte.abort()
    await leyendo
  })

  it('al reiniciar siguen los equipos que se dejaron puestos', async () => {
    await manda(RUTA, { hora: null, combinacion: 'deye' })
    for (let i = 0; i < 100 && (await ver()).cambiandoA; i++) await espera(100)
    await e.parar()
    e = await arrancar(opciones())
    url = `http://127.0.0.1:${e.puerto}`
    expect(await ver()).toMatchObject({ combinacion: 'deye', perfil: 'deye' })
    expect((await manda(RUTA, { internet: false })).status).toBe(409)
    expect((await fetch(`${url}/plantas/real`)).status).toBe(404)
  }, 40_000)
})

describe('la salida a internet del Link emulado', () => {
  const llegado: Buffer[] = []
  let broker: Server, s: Salida, puerto = 0, abiertas = 0
  beforeAll(async () => {
    broker = createServer((x) => { abiertas++; x.on('data', (d: Buffer) => { llegado.push(d); x.write(Buffer.from([0x20, 2, 0, 0])) }).on('error', () => {}) })
    await new Promise<void>((ok) => broker.listen(0, '127.0.0.1', ok))
    s = new Salida({ host: '127.0.0.1', port: (broker.address() as AddressInfo).port })
    puerto = await s.abrir(0)
  })
  afterAll(async () => { await s.cerrar(); await new Promise((ok) => broker.close(ok)) })

  it('no pasa nada que no sea MQTT, y ni siquiera llama al otro lado', async () => {
    const lectura = [1, 4, 0, 0, 0, 40, 0xf0, 0x14], escrituras = [[1, 6, 0, 21, 0, 1, 0x58, 0x0e], [0x10, 0x10, 0, 21, 0, 1, 2, 0, 4, 0xaa, 0xaa], [0, 1, 0, 0, 0, 6, 1, 5, 0, 1, 0xff, 0]]
    for (const trama of [lectura, ...escrituras]) {
      await new Promise<void>((ok) => { const x = connect(puerto, '127.0.0.1', () => x.write(Buffer.from(trama))).on('error', () => {}).on('close', () => ok()) })
    }
    expect({ abiertas, llegado: llegado.length, conectados: s.conectados }).toEqual({ abiertas: 0, llegado: 0, conectados: 0 })
  })

  it('el saludo llega entero y en orden, aunque venga a trozos', async () => {
    const x = connect(puerto, '127.0.0.1').setNoDelay(true)
    for (const [a, b] of [[0, 1], [1, 5], [5, 9], [9, 16]] as const) { x.write(SALUDO.subarray(a, b)); await espera(20) }
    expect(await new Promise<Buffer>((ok) => x.once('data', ok))).toEqual(Buffer.from([0x20, 2, 0, 0]))
    x.write(Buffer.from([0xc0, 0]))
    for (let i = 0; i < 40 && Buffer.concat(llegado).length < 18; i++) await espera(20)
    expect(Buffer.concat(llegado)).toEqual(Buffer.concat([SALUDO, Buffer.from([0xc0, 0])]))
    expect(s.conectados).toBe(1)
    const fin = new Promise((ok) => x.once('close', ok))
    s.cortar(true)
    await fin
    s.cortar(false)
    expect(s.conectados).toBe(0)
  })

  it('solo sale hacia esta máquina', () => {
    for (const host of ['192.168.1.50', '10.0.0.2', 'inversor.local', '0.0.0.0']) expect(() => new Salida({ host, port: 502 })).toThrow('esta máquina')
  })

  it('reconoce el saludo con el largo en varios bytes', () => {
    expect(saludaMqtt(Buffer.from([0x10, 0x80, 0x80, 1, 0, 4, 0x4d, 0x51, 0x54, 0x54]))).toBe(true)
    expect([saludaMqtt(Buffer.alloc(0)), saludaMqtt(SALUDO.subarray(0, 7)), saludaMqtt(Buffer.from([0x10, 2, 0, 3]))]).toEqual([null, null, false])
  })
})

it('si el servidor no está, la salida no se cae', async () => {
  const s = new Salida({ host: '127.0.0.1', port: 1 })
  const puerto = await s.abrir(0)
  await new Promise<void>((ok) => { const x = connect(puerto, '127.0.0.1', () => x.write(SALUDO)).on('error', () => {}).on('close', () => ok()) })
  await s.cerrar()
})
