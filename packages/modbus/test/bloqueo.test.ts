import { readdirSync, readFileSync } from 'node:fs'
import { duplexPair } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { abridor, abridorGrabacion, AJUSTES, ambigua, cablear, conCrc, construirPeticion, type Dialecto, EscrituraBloqueada, exigirLectura, Maestro } from '../src/index.ts'

const FUNCIONES_PROHIBIDAS = [0x05, 0x06, 0x0f, 0x10, 0x16, 0x17, 0x2b]
const rtu = (id: number, f: number, resto = [0, 1, 0, 1]) => conCrc(Buffer.from([id, f, ...resto]))
const lux = (id: number, f: number) => conCrc(Buffer.from([id, f, ...Buffer.from('AAAA000000'), 1, 0, 1, 0]))
const tcp = (id: number, f: number) => Buffer.from([0, 1, 0, 0, 0, 6, id, f, 0, 1, 0, 1])

function banco(dialectos: Dialecto[]) {
  const [a, b] = duplexPair()
  const salio: Buffer[] = []
  b.on('data', (t: Buffer) => salio.push(t))
  return { t: cablear('banco', a, AJUSTES, dialectos), salio }
}

describe.each<[string, Dialecto[], (id: number, f: number) => Buffer]>([
  ['RTU (serie, pty y TCP crudo)', ['rtu', 'lux'], rtu],
  ['variante Luxpower', ['rtu', 'lux'], lux],
  ['Modbus TCP', ['tcp'], tcp],
])('bloqueo de escritura: %s', (_, dialectos, armar) => {
  const intentar = async (trama: Uint8Array) => {
    const { t, salio } = banco(dialectos)
    await expect(t.enviar(trama)).rejects.toThrow(EscrituraBloqueada)
    await new Promise((ok) => setTimeout(ok, 5))
    expect(Buffer.concat(salio)).toHaveLength(0)
  }
  it.each(FUNCIONES_PROHIBIDAS)('la función %i no deja salir ni un byte', (f) => intentar(armar(1, f)))
  it('ninguna función salvo 03 y 04, de las 256', async () => {
    for (let f = 0; f < 256; f++) if (f !== 3 && f !== 4) expect(() => exigirLectura(armar(1, f), dialectos)).toThrow(EscrituraBloqueada)
  })
  it('al ID 0 no sale nada en Modbus estándar; en la trama Luxpower, solo 03 y 04', async () => {
    for (let f = 0; f < 256; f++) if (armar !== lux || (f !== 3 && f !== 4)) expect(() => exigirLectura(armar(0, f), dialectos)).toThrow(EscrituraBloqueada)
    if (armar !== lux) await intentar(armar(0, 3))
    for (const f of FUNCIONES_PROHIBIDAS) await intentar(armar(0, f))
  })
  it('las lecturas 03 y 04 sí salen, intactas', async () => {
    for (const f of [3, 4]) {
      const { t, salio } = banco(dialectos)
      await t.enviar(armar(1, f))
      await new Promise((ok) => setTimeout(ok, 5))
      expect(Buffer.concat(salio)).toEqual(armar(1, f))
    }
  })
})

it('acepta tal cual las tramas propias documentadas de Luxpower', () => {
  for (const h of ['000400000000000000000000050001 00BBAF', '0004000000000000000000007300 0500A327', '010458583030303030303030 0500010061E2']) {
    expect(() => exigirLectura(Buffer.from(h.replaceAll(' ', ''), 'hex'), ['rtu', 'lux'])).not.toThrow()
  }
})

describe('bloqueo de escritura: disfraces', () => {
  const escritura = rtu(1, 6)
  const lectura = construirPeticion({ id: 1, funcion: 3, direccion: 0, cantidad: 1 })
  it.each<[string, Buffer]>([
    ['una lectura con una escritura pegada detrás', Buffer.concat([lectura, escritura])],
    ['una escritura con una lectura pegada detrás', Buffer.concat([escritura, lectura])],
    ['escritura múltiple con datos', conCrc(Buffer.from([1, 0x10, 0, 1, 0, 1, 2, 0, 9]))],
    ['CRC malo', Buffer.concat([lectura.subarray(0, 7), Buffer.from([0])])],
    ['trama vacía', Buffer.alloc(0)],
    ['un solo byte', Buffer.from([3])],
    ['ID reservado', rtu(250, 3)],
    ['cantidad cero', rtu(1, 3, [0, 0, 0, 0])],
    ['Modbus TCP por un puerto serie', tcp(1, 3)],
  ])('%s', (_, trama) => expect(() => exigirLectura(trama, ['rtu', 'lux'])).toThrow(EscrituraBloqueada))

  it('cambiar la trama después de pedir el envío no cuela otra cosa', async () => {
    const { t, salio } = banco(['rtu'])
    const trama = Buffer.from(lectura)
    const envio = t.enviar(trama)
    escritura.copy(trama)
    await envio
    await new Promise((ok) => setTimeout(ok, 5))
    expect(Buffer.concat(salio)).toEqual(lectura)
  })
  it('el Maestro tampoco puede pedir otra función', async () => {
    const { t, salio } = banco(['rtu'])
    await expect(new Maestro(t).leer({ id: 1, funcion: 6 as 3, direccion: 0, cantidad: 1 })).rejects.toThrow(EscrituraBloqueada)
    expect(salio).toHaveLength(0)
  })
  it('en modo escucha no sale ni una lectura', async () => {
    const [a, b] = duplexPair()
    const salio: Buffer[] = []
    b.on('data', (x: Buffer) => salio.push(x))
    await expect(cablear('oído', a, AJUSTES, ['rtu'], { soloEscucha: true }).enviar(lectura)).rejects.toThrow('escucha')
    expect(salio).toHaveLength(0)
  })
  it('la reproducción aplica el mismo bloqueo', async () => {
    const t = await abridorGrabacion([])(AJUSTES)
    await expect(t.enviar(escritura)).rejects.toThrow(EscrituraBloqueada)
  })
  it('no existe RTU crudo por TCP: un servidor Modbus TCP puede leer una lectura como escritura', () => {
    // Auditoría interna 1, C1: esta lectura legítima acababa escribiendo 53 en la dirección 260.
    expect(() => abridor('tcp://127.0.0.1:15021')).toThrow('modbus-tcp://')
    const t = construirPeticion({ id: 1, funcion: 4, direccion: 53, cantidad: 6 })
    expect(() => exigirLectura(t, ['tcp'])).toThrow(EscrituraBloqueada)
  })
  it('una petición Modbus TCP tampoco puede leerse como escritura RTU detrás de una pasarela transparente', async () => {
    const pregunta = (transaccion: number) => construirPeticion({ id: 1, funcion: 3, direccion: 0, cantidad: 1, dialecto: 'tcp', transaccion })
    const malas = Array.from({ length: 65536 }, (_, i) => i).filter((i) => ambigua(pregunta(i)))
    expect(malas.length).toBeGreaterThan(0)
    for (const i of malas) expect(() => exigirLectura(pregunta(i), ['tcp'])).toThrow(EscrituraBloqueada)
    // El Maestro las salta: atraviesa la primera sin fallar y sin que salga.
    const { t, salio } = banco(['tcp'])
    const m = new Maestro(t, { esperaMs: 1, reintentos: 0, pausaMs: 0 })
    const primera = malas[0]!
    for (let i = 0; i < Math.min(primera + 2, 40); i++) await m.leer({ id: 1, funcion: 3, direccion: 0, cantidad: 1 }).catch(() => {})
    expect(salio.some((x) => ambigua(x))).toBe(false)
  })
  it('hay un único punto de escritura en todo el código que toca un cable', () => {
    const raiz = new URL('../../../', import.meta.url)
    const de = (c: string) => (readdirSync(new URL(c, raiz), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => ({ f, s: readFileSync(new URL(c + f, raiz), 'utf8') }))
    const archivos = ['packages/modbus/src/', 'apps/lab/src/', 'apps/link/src/'].flatMap(de)
    // Nadie más puede abrir un cable, sea cual sea la forma de escribir en él.
    const abren = /(?:from|import|import\(|require\()\s*['"`](?:node:)?(?:net|tty|dgram|tls|worker_threads|serialport|@serialport\/[^'"`]+|(?:[^'"`]*\/)?(?:dbus-\w+|node-ble|noble))['"`]/
    for (const x of ["import x from 'serialport'", "await import('serialport')", 'require("node:net")', "import { systemBus } from '@jellybrick/dbus-next'"]) expect(x).toMatch(abren)
    expect(archivos.filter((a) => abren.test(a.s)).map((a) => a.f).sort()).toEqual(['bluetooth.ts', 'transporte.ts'])
    // El laboratorio solo consulta el estado de un servicio: nada de lanzar programas que hablen por el puerto.
    const lanzan = archivos.flatMap((a) => (/child_process/.test(a.s) ? [...a.s.matchAll(/\b(?:exec\w*|spawn\w*|fork)\(([^)]*)/g)].map((m) => `${a.f}: ${m[1]}`) : []))
    expect(lanzan).toEqual(["puertos.ts: 'systemctl', ['is-active', 'ModemManager'], { stdio: ['ignore', 'pipe', 'ignore'] }"])
    const { s } = archivos.find((a) => a.f === 'transporte.ts')!
    expect(s.match(/\.(write|end|pipe|cork|_write|writev)\(/g)).toEqual(['.write('])
    // Por Bluetooth no se escribe en un flujo, se le pide a BlueZ: una sola escritura, justo detrás de su comprobación, y a la vista.
    const ble = archivos.find((a) => a.f === 'bluetooth.ts')!.s
    expect(ble.match(/WriteValue/g)).toHaveLength(1)
    expect(ble).toMatch(/try \{ exigirLecturaBluetooth\(trama\) \} catch \(e\) \{ listo\(e as Error\); return \}\n\s+b\.pedir\(preguntar, GATT \+ 'Characteristic1', 'WriteValue'/)
    expect(ble.match(/\.(call|send)\(/g)).toEqual(['.call('])
    expect(ble).not.toMatch(/ReadValue|AcquireWrite|AcquireNotify|'Pair'|'Set'/)
    // El emulador crea puertos virtuales con socat y los lee con este mismo paquete: nunca abre uno por su cuenta.
    const emulador = de('apps/emulador/src/')
    // La excepción es el «router» que corta el internet del Link emulado: una sola conexión, a esta máquina y solo si
    // le hablan en MQTT. Lo que hace con una trama Modbus está probado en apps/emulador/test/combinaciones.test.ts.
    expect(emulador.filter((a) => abren.test(a.s)).map((a) => a.f)).toEqual(['enlace.ts'])
    const enlace = emulador.find((a) => a.f === 'enlace.ts')!.s
    expect(enlace.match(/from ['"](?:node:)?(?:net|tty|dgram|tls|worker_threads|serialport)['"]/g)).toEqual(["from 'node:net'"])
    expect(enlace.match(/\b(?:connect|createConnection)\([^)]*\)|new Socket\([^)]*\)/g)).toEqual(['connect(this.destino)'])
    expect(enlace).toContain('if (!LOCALES.has(destino.host)) throw')
    expect(enlace).toContain('if (mqtt) this.unir(ida, dicho); else soltar()')
    // Un puerto también es un archivo: nadie escribe en /dev.
    for (const a of [...archivos, ...emulador]) expect(a.s, a.f).not.toMatch(/(?:write\w*|append\w*|open\w*|createWriteStream)\([^)]*['"`]\/dev\//)
  })
})
