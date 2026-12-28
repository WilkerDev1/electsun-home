import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as dormir } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { MsgEquipo, MsgEstado, MsgEvento, MsgRespuesta, MsgTelemetria, tema } from '@electsun/contratos'
import type { TramaVista } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { Aedes } from 'aedes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type AparatoFalso, BluezFalso, REAL } from '../../../packages/modbus/test/bluez.ts'
import { Esclavo, type OpcionesEsclavo } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente, type OpcionesAgente } from '../src/agente.ts'
import { cargarIdentidad } from '../src/identidad.ts'

// Pase lo que pase, estas pruebas no pueden llegar al Bluetooth de verdad de la máquina.
const NINGUNO = process.env.DBUS_SYSTEM_BUS_ADDRESS = 'unix:path=/dev/null/ninguno'
const NODE = fileURLToPath(new URL('../node_modules/.bin/node', import.meta.url)), LINK = fileURLToPath(new URL('../src/index.ts', import.meta.url))
const ESQUEMAS = { estado: MsgEstado, equipo: MsgEquipo, telemetria: MsgTelemetria, evento: MsgEvento, respuesta: MsgRespuesta }
const perfiles = cargarPerfiles().filter((p) => p.id === 'weco-xts' || p.id === 'senergy').map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 5 } }))
const XTS = perfiles.find((p) => p.id === 'weco-xts')!
/** El inversor inventado: su nombre acaba como su serie, igual que el de verdad. */
const NOMBRE = 'BLE000001', SERIE = 'WX00000000000001'
const hasta = (f: () => unknown, ms = 15_000) => vi.waitFor(() => { if (!f()) throw new Error('aún no') }, { timeout: ms, interval: 20 })

describe('Link por Bluetooth', () => {
  let dir: string, bz: BluezFalso, e: Esclavo, broker: Aedes, srv: Server, agente: Agente | null, msgs: { canal: string; m: any; t: number }[], dicho: string[], tramas: TramaVista[]
  const de = (canal: string) => msgs.filter((x) => x.canal === canal).map((x) => x.m)
  const veces = (que: string) => bz.llamadas.filter((x) => x.startsWith(que)).length
  const identidad = () => cargarIdentidad(join(dir, 'identidad.json'))

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'electsun-link-ble-'))
    msgs = []; dicho = []; tramas = []; agente = null
    broker = await Aedes.createBroker()
    broker.on('publish', (p) => { const canal = p.topic.split('/').at(-1) as keyof typeof ESQUEMAS; if (p.topic.startsWith('electsun/') && canal in ESQUEMAS) msgs.push({ canal, m: ESQUEMAS[canal].parse(JSON.parse(p.payload.toString())), t: Date.now() }) })
    srv = createServer(broker.handle)
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok))
  })
  afterEach(async () => {
    await agente?.parar()
    const raras = bz.llamadas.filter((x) => !/^(SetDiscoveryFilter|StartDiscovery|StopDiscovery|(Connect|Disconnect) BLE000001|(StartNotify|StopNotify) BLE000001 FF10\/FF12|WriteValue BLE000001 FF10\/FF11 0103[0-9a-f]{12})$/.test(x)), quedan = bz.conectados()
    process.env.DBUS_SYSTEM_BUS_ADDRESS = NINGUNO
    await bz.desmontar()
    await new Promise<void>((ok) => broker.close(() => srv.close(() => ok())))
    rmSync(dir, { recursive: true, force: true })
    // En ninguna prueba sale otra cosa que una lectura 03 por FF11, ni queda el inversor cogido.
    expect([raras, quedan]).toEqual([[], bz.ajeno ? 1 : 0])
  })
  async function arrancar(aparato: Partial<AparatoFalso> = {}, esclavo: Partial<OpcionesEsclavo> = {}, extra: Partial<OpcionesAgente> = {}) {
    e = new Esclavo({ registros: imitar(XTS), funciones: [3], huecos: 'cero', ...esclavo })
    bz = await BluezFalso.montar([{ nombre: 'WN00000000', rssi: -40, servicios: REAL }, { nombre: NOMBRE, rssi: -61, servicios: REAL, inversor: e, ...aparato }])
    process.env.DBUS_SYSTEM_BUS_ADDRESS = bz.direccion
    agente = new Agente({
      identidad: identidad(), origen: 'emulado', destino: `ble:${NOMBRE}`, perfiles, mqtt: `mqtt://127.0.0.1:${(srv.address() as { port: number }).port}`, datos: dir, ritmoS: 2, graciaS: 0,
      bluetooth: { minimoS: 1, buscarMs: 300, conectarMs: 800, reposoMs: 20 }, aviso: (t) => dicho.push(t), mirar: (t) => tramas.push(t), ...extra,
    })
    agente.arrancar()
    return agente
  }

  it('conecta, lee, suelta y repite; quién es lo pregunta una vez, y la serie no sale por ningún lado', async () => {
    const a = await arrancar()
    await hasta(() => de('telemetria').length >= 1)
    await hasta(() => bz.conectados() === 0)
    const primera = e.peticiones.length
    await hasta(() => de('telemetria').length >= 3)
    expect(de('telemetria')[0]).toMatchObject({ fallidas: [], valores: { 'carga.potencia': 460, 'inversor.potencia': 460, 'bateria.soc': 78, 'red.potencia': 60, 'energia.hoy.pv': 7.4, 'inversor.estado': 'en_red' } })
    expect(de('equipo')[0]).toMatchObject({ perfil: 'weco-xts', marca: 'WeCo', modelo: 'XTS-8K', serie: null, puerto: null })
    // 5 de identidad y 9 de datos la primera vez; después, solo las 9.
    expect([primera, (e.peticiones.length - primera) / (veces('Connect') - 1)]).toEqual([14, 9])
    expect(e.peticiones.every((p) => p.funcion === 3 && p.cantidad <= 40)).toBe(true)
    // Entre una vuelta y la siguiente el inversor queda libre, y pasan los segundos pedidos.
    const t = msgs.filter((x) => x.canal === 'telemetria').map((x) => x.t)
    for (let i = 1; i < t.length; i++) expect(t[i]! - t[i - 1]!).toBeGreaterThan(1500)
    expect(veces('Disconnect')).toBeGreaterThanOrEqual(veces('Connect') - 1)
    expect(a.vista()).toMatchObject({ fase: 'leyendo', adaptador: { ruta: 'bluetooth' }, equipo: { modelo: 'XTS-8K', serie: null }, modelo: { exacto: 'XTS-8K', texto: 'WeCo XTS-8K' } })
    // Lo visto en un equipo real solo se da por bueno al saber que es ese modelo.
    expect(a.perfil!.registros.find((r) => r.clave === 'red.tension')!.confianza).toBe('equipo_real')
    expect(dicho.join('\n')).toMatch(/Vuelta 1: [\d.]+ s conectado .*; tardó [\d.]+ s en conectar/)
    // Ni entera, ni sus últimas cifras, ni dentro de una trama en hexadecimal.
    for (const x of [SERIE, NOMBRE, SERIE.slice(-6)]) expect([x, JSON.stringify([msgs, dicho, a.vista()]).includes(x)]).toEqual([x, false])
    expect(tramas.filter((x) => x.hex.includes(Buffer.from(SERIE.slice(-6)).toString('hex')))).toEqual([])
    // La que la trae sale igual de larga, con el modelo a la vista y la serie tapada.
    const [identidad] = tramas.filter((x) => x.sentido === 'tx' && x.direccion === 0x1a00)
    expect(identidad!.hex).toHaveLength((5 + 2 * identidad!.cantidad) * 2)
    expect([identidad!.hex.slice(6, 18), identidad!.hex.slice(70, 102)]).toEqual([Buffer.from('XTS-8K').toString('hex'), '2a'.repeat(16)])
    expect(tramas.length).toBeGreaterThan(10)
  }, 30_000)

  it('si se va la señal no publica nada, espera cada vez más, lo cuenta a la tercera, y al volver sigue', async () => {
    const a = await arrancar({}, {}, { ritmoS: 1 as number })
    await hasta(() => de('telemetria').length >= 1 && bz.conectados() === 0)
    bz.senal(NOMBRE)
    await dormir(300)
    const antes = de('telemetria').length, t0 = bz.llamadas.length
    await hasta(() => de('evento').length >= 1)
    expect(de('evento')[0]).toMatchObject({ tipo: 'comunicacion', codigo: 'inversor_sin_respuesta', texto: expect.stringMatching(/Sin alcance por Bluetooth/), activo: true })
    expect(a.vista().fase).toBe('no_contesta')
    expect(de('telemetria')).toHaveLength(antes)
    expect(bz.llamadas.slice(t0).filter((x) => /^(Connect|WriteValue)/.test(x))).toEqual([])
    // Lo último leído sigue en la ventana con su hora: se ve viejo, no nuevo ni a cero.
    expect(Date.parse(a.vista().valores['bateria.soc']!.ts)).toBeLessThan(Date.now() - 2500)
    bz.senal(NOMBRE, -70)
    await hasta(() => de('telemetria').length > antes)
    await hasta(() => de('evento').at(-1)!.activo === false)
    expect(a.vista().fase).toBe('leyendo')
  }, 40_000)

  it('si se corta a mitad, tira la vuelta entera y la siguiente va bien', async () => {
    await arrancar({ cortaEn: 17 })
    await hasta(() => dicho.some((x) => /a mitad: descarto/.test(x)))
    expect(de('telemetria')).toHaveLength(1)
    await hasta(() => de('telemetria').length >= 2)
    expect(de('evento')).toEqual([])
    for (const t of de('telemetria')) expect(t.fallidas).toEqual([])
  }, 30_000)

  it('si conecta pero calla, no lo confunde con falta de alcance', async () => {
    await arrancar({}, { callaCada: 1 }, { bluetooth: { minimoS: 0.2, buscarMs: 300, conectarMs: 800, reposoMs: 20 } })
    await hasta(() => dicho.some((x) => /conecta por Bluetooth, pero no contesta/.test(x)), 20_000)
    expect([de('telemetria'), de('equipo')]).toEqual([[], []])
  }, 30_000)

  it('si otro programa ya está conectado, ni lo usa ni lo corta', async () => {
    await arrancar({ yaConectado: true })
    await hasta(() => dicho.some((x) => /Otro programa de esta máquina/.test(x)))
    expect(bz.llamadas.filter((x) => /Connect|Disconnect|Write/.test(x))).toEqual([])
    bz.ajeno = true
  }, 20_000)

  it('un aparato cuya serie no acaba como su nombre no se da por bueno', async () => {
    const registros = imitar(XTS)
    registros[3]![0x1a17] = 0x3939
    await arrancar({}, { registros })
    await hasta(() => dicho.some((x) => /no es como se esperaba/.test(x)))
    expect([de('telemetria'), de('equipo')]).toEqual([[], []])
  }, 20_000)

  it('uno de la familia que no conozco se lee con lo común, y se dice que no consta cuál es', async () => {
    const poner = (d: number, t: string) => Object.fromEntries(Array.from({ length: 8 }, (_, i) => [d + i, ((t.charCodeAt(i * 2) || 0) << 8) | (t.charCodeAt(i * 2 + 1) || 0)]))
    const a = await arrancar({}, { registros: { 3: { ...imitar(XTS)[3]!, ...poner(0x1a00, 'XTS-15K'), 0x1a46: 15000 } } })
    await hasta(() => de('telemetria').length >= 1)
    expect(de('equipo')[0]).toMatchObject({ perfil: 'weco-xts', marca: 'WeCo', modelo: 'XTS-15K' })
    expect(a.vista().modelo).toEqual({ exacto: null, texto: 'WeCo, modelo sin confirmar (dice «XTS-15K»)' })
    expect(a.perfil!.registros.filter((r) => r.confianza === 'equipo_real')).toEqual([])
    expect(dicho.join('\n')).toContain('Reconocido: WeCo, modelo sin confirmar')
  })
  it('con uno de solo red no sigue: su mapa es otro', async () => {
    await arrancar({}, { registros: { 3: { ...imitar(XTS)[3]!, 0x1a5a: 0 } } })
    await hasta(() => dicho.some((x) => /no es como se esperaba/.test(x)))
    expect(de('telemetria')).toEqual([])
  })

  it('nunca va más rápido que el mínimo, se le pida como se le pida; y las órdenes no abren conexiones', async () => {
    const a = await arrancar({}, {}, { ritmoS: 5, bluetooth: { buscarMs: 300, conectarMs: 800, reposoMs: 20 } })
    expect(a.vista().ritmoS).toBe(60)
    await hasta(() => de('telemetria').length >= 1 && bz.conectados() === 0)
    const antes = bz.llamadas.length
    const ordenar = (x: object) => new Promise<void>((ok) => broker.publish({ cmd: 'publish', topic: tema(identidad().linkId, 'orden'), payload: JSON.stringify({ v: 1, ts: new Date().toISOString(), ...x }), qos: 1, retain: false, dup: false }, () => ok()))
    await ordenar({ id: '00000000-0000-4000-8000-000000000001', orden: 'ritmo', segundos: 2 })
    await ordenar({ id: '00000000-0000-4000-8000-000000000002', orden: 'escaneo_profundo' })
    await ordenar({ id: '00000000-0000-4000-8000-000000000003', orden: 'identificar' })
    await hasta(() => de('respuesta').length === 3)
    expect(de('respuesta').map((x) => x.ok)).toEqual([true, false, true])
    await dormir(1500)
    expect(a.vista().ritmoS).toBe(60)
    expect(bz.llamadas.slice(antes)).toEqual([])
  }, 30_000)

  describe('seguido', () => {
    const MOVIDO = [0x1001, 0x1037, 0x134e, 0x1300, 0x2000], LENTO = [0x1048, 0x1332, 0x2017, 0x1360, 0x2100], TODO = MOVIDO.length + LENTO.length, TRES = TODO + 2 * MOVIDO.length, QUIEN = 5
    /** El espacio va de principio a principio de vuelta, y la primera pregunta puede esperar a que pase el aire de la anterior. */
    const AIRE = 320
    const ajustes = { minimoS: 1, buscarMs: 300, conectarMs: 800, reposoMs: 20, esperaMs: 400, espaciosS: [2.2, 3, 4, 5] }
    const seguir = (aparato: Partial<AparatoFalso> = {}, esclavo: Partial<OpcionesEsclavo> = {}, extra: Partial<OpcionesAgente> = {}, bluetooth: OpcionesAgente['bluetooth'] = {}) =>
      arrancar(aparato, esclavo, { seguido: true, ritmoS: 1, lentaS: 6, ...extra, bluetooth: { ...ajustes, ...bluetooth } })
    const direcciones = (d = 0, h?: number) => e.peticiones.slice(d, h).map((p) => p.direccion)

    it('una sola conexión, a dos ritmos, con aire entre preguntas y nunca dos a la vez', async () => {
      const a = await seguir()
      await hasta(() => de('telemetria').length >= 4)
      // Primero todo; después, lo que se mueve; lo demás vuelve cuando le toca.
      expect(direcciones(QUIEN, QUIEN + TRES)).toEqual([...MOVIDO, ...LENTO, ...MOVIDO, ...MOVIDO])
      expect(direcciones(QUIEN + TRES, QUIEN + TRES + TODO)).toEqual([...MOVIDO, ...LENTO])
      // El modo, suelto: los demás ajustes solo se leen en el escaneo del técnico.
      expect(new Set(e.peticiones.filter((p) => p.direccion >= 0x2100).map((p) => p.cantidad))).toEqual(new Set([1]))
      expect([veces('Connect'), veces('Disconnect'), bz.conectados()]).toEqual([1, 0, 1])
      expect(bz.preguntas.filter((p) => p.pisa)).toEqual([])
      expect(Math.min(...bz.preguntas.slice(QUIEN).map((p) => p.aire!))).toBeGreaterThanOrEqual(300)
      // Ni pidiéndole una por segundo baja de su mínimo.
      const t = msgs.filter((x) => x.canal === 'telemetria').map((x) => x.t)
      expect(e.peticiones[QUIEN + TODO + 5]!.t - e.peticiones[QUIEN + TODO]!.t).toBeGreaterThanOrEqual(2200 - AIRE)
      expect(t.length).toBeGreaterThanOrEqual(4)
      // Lo que se mueve sale de cuatro preguntas seguidas: poco más de un segundo entre los paneles y la calle.
      expect(e.peticiones[QUIEN + TODO + 3]!.t - e.peticiones[QUIEN + TODO]!.t).toBeLessThan(1500)
      const [todo, movido] = de('telemetria')
      expect(movido).toMatchObject({ fallidas: [], valores: { 'pv.potencia': 2147.2, 'inversor.potencia': 460, 'carga.potencia': 460, 'red.potencia': 60, 'bateria.soc': 78, 'inversor.estado': 'en_red' } })
      expect([todo.valores['energia.hoy.pv'], 'energia.hoy.pv' in movido.valores]).toEqual([7.4, false])
      // Los ajustes se miran aquí; al servidor no van.
      expect([Object.keys(todo.valores).filter((k) => k.startsWith('config.')), Object.keys(a.vista().valores).filter((k) => k.startsWith('config.'))]).toEqual([[], ['config.modoTrabajo']])
      expect(JSON.stringify([msgs, dicho, a.vista()])).not.toContain(SERIE.slice(-6))
      // Cada pregunta y su respuesta se pueden ver, sin la serie; y todas cuentan.
      expect(tramas.filter((x) => x.hex.includes(Buffer.from(SERIE.slice(-6)).toString('hex')))).toEqual([])
      const deDatos = tramas.slice(2 * QUIEN), { enlace } = a.vista(), idas = deDatos.filter((x) => x.sentido === 'rx'), vueltas = deDatos.filter((x) => x.sentido === 'tx')
      expect(new Set(idas.map((x) => x.direccion))).toEqual(new Set([...MOVIDO, ...LENTO]))
      expect(vueltas.every((x) => x.ms! >= 0)).toBe(true)
      expect(enlace).toMatchObject({ via: 'bluetooth', desde: expect.any(String), cortes: 0, senal: { dbm: -61, ts: expect.any(String) }, preguntas: { ilegibles: 0 }, msPregunta: { ultimo: expect.any(Number) } })
      expect(enlace!.preguntas.hechas).toBeGreaterThanOrEqual(QUIEN + TRES)
      expect(enlace!.reciente.slice(0, 2)).toMatchObject([{ hechas: TODO, contestadas: TODO }, { hechas: 5, contestadas: 5 }])
    }, 40_000)

    it('de fábrica, cada 5 s: ni una orden ni un ajuste lo bajan de ahí', async () => {
      const { espaciosS: _, ...deFabrica } = ajustes
      e = new Esclavo({ registros: imitar(XTS), funciones: [3], huecos: 'cero' })
      const a = await arrancar({}, {}, { seguido: true, ritmoS: 60, bluetooth: deFabrica })
      expect(a.vista().ritmoS).toBe(60)
      await hasta(() => de('telemetria').length >= 1)
      const t0 = e.peticiones[QUIEN]!.t
      await new Promise<void>((ok) => broker.publish({ cmd: 'publish', topic: tema(identidad().linkId, 'orden'), payload: JSON.stringify({ v: 1, ts: new Date().toISOString(), id: '00000000-0000-4000-8000-000000000001', orden: 'ritmo', segundos: 2 }), qos: 1, retain: false, dup: false }, () => ok()))
      await hasta(() => de('telemetria').length >= 2)
      expect(a.vista().ritmoS).toBe(5)
      expect(e.peticiones[QUIEN + TODO]!.t - t0).toBeGreaterThanOrEqual(5000 - AIRE)
      expect(e.peticiones[QUIEN + TODO]!.t - t0).toBeLessThan(6500)
    }, 30_000)

    it('si calla no insiste: deja la vuelta, se espacia, y a la tercera suelta y vuelve a la vuelta por minuto', async () => {
      const a = await seguir({}, {}, {}, { minimoS: 2 })
      await hasta(() => de('telemetria').length >= 1)
      await dormir(200)
      const antes = e.peticiones.length
      e.o.callaCada = 1
      await hasta(() => veces('Disconnect') === 1 && bz.conectados() === 0)
      // Una pregunta por vuelta y ninguna detrás de la que no contestó, cada vez más separadas.
      const mudas = e.peticiones.slice(antes)
      expect(mudas.map((p) => p.direccion)).toEqual([0x1001, 0x1001, 0x1001])
      expect(mudas[1]!.t - mudas[0]!.t).toBeGreaterThanOrEqual(3000 - AIRE)
      expect(mudas[2]!.t - mudas[1]!.t).toBeGreaterThanOrEqual(4000 - AIRE)
      expect([veces('Connect'), bz.conectados()]).toEqual([1, 0])
      await hasta(() => de('evento').length === 1)
      expect(de('evento')[0]).toMatchObject({ codigo: 'inversor_sin_respuesta', activo: true })
      // Primero avisa del suceso y enseguida dice qué hace: un instante después.
      await hasta(() => /no contesta\. Lo suelto y vuelvo a una lectura por minuto/.test(dicho.at(-1)!))
      expect(a.vista()).toMatchObject({ fase: 'no_contesta', ritmoS: 2 })
      expect(a.vista().enlace).toMatchObject({ desde: null, cortes: 0, reciente: [{ contestadas: TODO }, { hechas: 1, contestadas: 0 }, { hechas: 1, contestadas: 0 }, { hechas: 1, contestadas: 0 }] })
      // Al volver a contestar, vueltas sueltas: conecta y suelta en cada una.
      delete e.o.callaCada
      await hasta(() => a.vista().fase === 'leyendo' && bz.conectados() === 0)
      expect([veces('Connect'), veces('Disconnect')]).toEqual([2, 2])
    }, 40_000)

    it('si contesta despacio, se espacia; y si mejora, vuelve a apretar', async () => {
      const a = await seguir({}, { retrasoMs: 600 }, { lentaS: 600 }, { esperaMs: 3000, espaciosS: [1, 1.2, 1.4, 1.6] })
      await hasta(() => a.vista().ritmoS >= 1.4, 25_000)
      expect(dicho.filter((x) => /^Pregunto cada/.test(x))).toEqual(['Pregunto cada 1.2 s', 'Pregunto cada 1.4 s'])
      expect(a.vista().vueltas.mudas).toBe(0)
      e.o.retrasoMs = 0
      await hasta(() => a.vista().ritmoS === 1.2, 25_000)
      expect(veces('Connect')).toBe(1)
    }, 60_000)

    it('si se cae el enlace, espera y reconecta; si es un teléfono quien entró, no lo confunde con una avería del equipo', async () => {
      const a = await seguir({ cortaEn: QUIEN + TODO + 2 })
      await hasta(() => dicho.some((x) => /Se cortó/.test(x)))
      const cayo = Date.now()
      await hasta(() => veces('Connect') === 2)
      expect(Date.now() - cayo).toBeGreaterThanOrEqual(2500)
      await hasta(() => de('telemetria').length >= 2)
      expect(de('evento')).toEqual([])
      expect(a.vista().enlace).toMatchObject({ cortes: 1, desde: expect.any(String) })
    }, 40_000)

    it('con un teléfono dentro no se le oye: a la tercera pasa a probar cada minuto, y en cuanto contesta vuelve a seguirlo', async () => {
      const a = await seguir({}, {}, {}, { sesionS: 1, sueltoS: 0.2, espaciosS: [1, 1.1, 1.2, 1.3] })
      await hasta(() => veces('Disconnect') === 1)
      bz.senal(NOMBRE)
      await hasta(() => a.vista().fase === 'no_contesta', 25_000)
      const antes = veces('Connect')
      bz.senal(NOMBRE, -88)
      await hasta(() => dicho.includes('Contesta bien: vuelvo a seguirlo'), 20_000)
      expect(veces('Connect')).toBe(antes + 1)
      expect(a.vista().enlace).toMatchObject({ senal: { dbm: -88 }, cortes: 0 })
    }, 60_000)

    it('con mala señal hay vueltas buenas entre corte y corte: a los tres cortes tampoco insiste', async () => {
      const a = await seguir({}, {}, {}, { espaciosS: [0.5, 0.6, 0.7, 0.8] })
      for (let i = 1; i <= 3; i++) {
        const antes = de('telemetria').length
        await hasta(() => de('telemetria').length > antes && bz.conectados() === 1)
        bz.cae(NOMBRE)
        await hasta(() => a.vista().enlace!.cortes === i)
      }
      await hasta(() => dicho.some((x) => /vuelvo a una lectura por minuto/.test(x)))
      expect(dicho.filter((x) => /Se cortó/.test(x)).length).toBeGreaterThanOrEqual(3)
      // Contestaba: no es una falta de comunicación.
      expect(de('evento')).toEqual([])
      await hasta(() => a.vista().ritmoS === 1)
    }, 60_000)

    it('de vez en cuando suelta un rato, por si otro quiere entrar', async () => {
      await seguir({}, {}, {}, { sesionS: 2, sueltoS: 1.5 })
      await hasta(() => veces('Disconnect') === 1)
      // Lo dice cuando el equipo ya está suelto: un instante después de pedirlo.
      await hasta(() => /por si otro quiere entrar/.test(dicho.at(-1)!))
      const t0 = Date.now()
      await hasta(() => veces('Connect') === 2)
      expect(Date.now() - t0).toBeGreaterThanOrEqual(1400)
      await hasta(() => de('telemetria').length >= 3)
      expect(de('evento')).toEqual([])
    }, 30_000)

    it.each(['SIGINT', 'SIGTERM'] as const)('el programa entero, entre dos vueltas: con %s suelta antes de salir', async (s) => {
      e = new Esclavo({ registros: imitar(XTS), funciones: [3], huecos: 'cero' })
      bz = await BluezFalso.montar([{ nombre: NOMBRE, rssi: -61, servicios: REAL, inversor: e }])
      const p = spawn(NODE, [LINK, '--origen', 'emulado', '--puerto', 'ble', '--seguido', '--ventana', '0'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DBUS_SYSTEM_BUS_ADDRESS: bz.direccion, DATOS_DIR: dir, MQTT_URL: `mqtt://127.0.0.1:${(srv.address() as { port: number }).port}`, CLAVE_ALTA: '', API_URL: 'http://127.0.0.1:1/api' },
      })
      let out = ''
      for (const x of [p.stdout, p.stderr]) x.on('data', (d) => { out += d })
      const fin = once(p, 'exit')
      await hasta(() => de('telemetria').length >= 1, 25_000)
      expect(bz.conectados()).toBe(1)
      p.kill(s)
      expect(await fin).toEqual([0, null])
      expect([bz.llamadas.at(-1), bz.conectados()]).toEqual([`Disconnect ${NOMBRE}`, 0])
      expect(out).not.toContain('000001')
    }, 40_000)

    it('al pararlo a mitad de una pregunta, suelta', async () => {
      const a = await seguir({}, { retrasoMs: 300 })
      await hasta(() => e.peticiones.length >= QUIEN + 2)
      await a.parar()
      expect([bz.llamadas.at(-1), bz.conectados(), de('telemetria')]).toEqual([`Disconnect ${NOMBRE}`, 0, []])
    }, 20_000)
  })

  it('el programa entero: con Ctrl-C a mitad, aunque se insista, suelta antes de salir', async () => {
    e = new Esclavo({ registros: imitar(XTS), funciones: [3], huecos: 'cero' })
    bz = await BluezFalso.montar([{ nombre: NOMBRE, rssi: -61, servicios: REAL, inversor: e }])
    const p = spawn(NODE, [LINK, '--origen', 'emulado', '--puerto', 'ble', '--ventana', '0'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DBUS_SYSTEM_BUS_ADDRESS: bz.direccion, DATOS_DIR: dir, MQTT_URL: `mqtt://127.0.0.1:${(srv.address() as { port: number }).port}`, CLAVE_ALTA: '', API_URL: 'http://127.0.0.1:1/api' },
    })
    let out = ''
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d })
    const fin = once(p, 'exit')
    await hasta(() => e.peticiones.length >= 2, 25_000)
    for (let i = 0; i < 3; i++) { p.kill('SIGINT'); await dormir(50) }
    expect(await fin).toEqual([0, null])
    expect(bz.llamadas.at(-1)).toBe(`Disconnect ${NOMBRE}`)
    expect(out).not.toContain('000001')
  }, 40_000)

  it('al pararlo a mitad de una lectura, suelta el inversor', async () => {
    const a = await arrancar({}, { retrasoMs: 400 })
    await hasta(() => e.peticiones.length >= 2)
    expect(bz.conectados()).toBe(1)
    await a.parar()
    expect(bz.conectados()).toBe(0)
    expect(bz.llamadas.at(-1)).toBe(`Disconnect ${NOMBRE}`)
    expect(de('telemetria')).toEqual([])
  }, 20_000)
})
