import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Perfil } from '@electsun/contratos'
import { construirPeticion, construirRespuesta, crcCorrecto, type TramaVista } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it, vi } from 'vitest'
import { Esclavo, esclavoEnPty, parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Agente } from '../src/agente.ts'
import { cargarIdentidad } from '../src/identidad.ts'
import { Tapador } from '../src/tapar.ts'
import { Ventana } from '../src/ventana.ts'

const perfiles = cargarPerfiles().map((p) => ({ ...p, comunicacion: { ...p.comunicacion, pausaMs: 2, esperaMs: 300 } }))
/** Inventada, y con letras que no salen en ningún otro dato de los simulados. */
const SERIE = 'QZ7J9K4V6Y8W3XQZ7J9K'
/** Cuántas palabras de la serie cabe poner: el texto de su registro, o una por registro suelto (Solis). */
const palabras = (t: string, intercambiado: boolean) => Array.from({ length: t.length / 2 }, (_, i) => {
  const [a, b] = [t.charCodeAt(i * 2), t.charCodeAt(i * 2 + 1)]
  return intercambiado ? (b << 8) | a : (a << 8) | b
})

/** El inversor de mentira de ese perfil, con `SERIE` en todos los sitios donde su perfil dice que está. */
function inversor(p: Perfil) {
  const mapa = imitar(p)
  const suyos = p.registros.filter((r) => r.clave === 'identidad.serie' || r.clave.startsWith('identidad.serie.'))
  let van = 0
  for (const r of suyos) {
    const w = palabras(SERIE.slice(van, van + r.palabras * 2), r.byte === 'intercambiado')
    if (suyos.length > 1) van += r.palabras * 2
    for (const en of [r, ...(r.copias ?? [])]) w.forEach((x, i) => { mapa[en.funcion]![en.direccion + i] = x })
  }
  return { mapa, serie: SERIE.slice(0, suyos.reduce((a, r) => a + r.palabras * 2, 0)) }
}

/** Cuatro letras seguidas ya delatan: en texto, en hexadecimal y con los bytes de cada palabra cambiados. */
function lleva(hex: string, serie: string): boolean {
  const b = Buffer.from(hex, 'hex')
  const cambiados = (desde: number) => { const x = Buffer.from(b); for (let i = desde; i + 1 < x.length; i += 2) [x[i], x[i + 1]] = [x[i + 1]!, x[i]!]; return x }
  const formas = [b, cambiados(0), cambiados(1)].map((x) => x.toString('latin1'))
  return Array.from({ length: serie.length - 3 }, (_, i) => serie.slice(i, i + 4)).some((t) => formas.some((f) => f.includes(t)))
}

/** Arranca un Link contra `e`, mira por su ventana como la consola y devuelve todo lo que salió. */
async function mirar(e: Esclavo, serie: string, recordado?: object) {
  const dir = mkdtempSync(join(tmpdir(), 'electsun-tapar-')), par = await parPty()
  if (recordado) writeFileSync(join(dir, 'ultimo-puerto.json'), JSON.stringify(recordado))
  symlinkSync(par.maestro, join(dir, 'tty'))
  const bus = await esclavoEnPty(e, par.esclavo)
  let todo = ''
  const agente: Agente = new Agente({
    identidad: cargarIdentidad(join(dir, 'identidad.json')), origen: 'emulado', destino: join(dir, 'tty'), perfiles, mqtt: 'mqtt://127.0.0.1:1', datos: dir,
    ritmoS: 0.1, lentaS: 0.2, reintentoMs: 200, alCambiar: () => ventana.cambio(), mirar: (t) => ventana.trama(t),
  })
  const ventana = new Ventana({ vista: () => agente.vista(), perfil: () => agente.perfil })
  const puerto = await ventana.abrir(0)
  const pide = get(`http://127.0.0.1:${puerto}/vivo`, (r) => r.on('data', (d) => { todo += d }))
  await vi.waitFor(() => expect(todo).toContain('event: estado'))
  try {
    agente.arrancar()
    // Cada 0,2 s vuelve a preguntar la serie para saber si sigue siendo él.
    await vi.waitFor(() => expect(agente.vista().vueltas.buenas).toBeGreaterThanOrEqual(6), { timeout: 30_000, interval: 50 })
    const vista = agente.vista()
    await vi.waitFor(() => expect(todo).toContain('event: trafico'))
    await new Promise((ok) => setTimeout(ok, 150))
    const tramas = todo.split('\n\n').filter((x) => x.startsWith('event: trafico')).flatMap((x) => JSON.parse(x.slice(x.indexOf('data: ') + 6)) as TramaVista[])
    return { tramas, vista, todo, serie }
  } finally {
    pide.destroy()
    await agente.parar()
    await ventana.cerrar()
    await bus.cerrar()
    par.cerrar()
    rmSync(dir, { recursive: true, force: true })
  }
}

function comprobar({ tramas, todo, serie }: Awaited<ReturnType<typeof mirar>>) {
  expect(tramas.filter((t) => lleva(t.hex, serie)).map((t) => `${t.sentido} ${t.funcion}:${t.direccion} ${t.hex}`)).toEqual([])
  expect(todo).not.toContain(serie)
  // Se llegó a preguntar por ella, y lo tapado conserva el largo y un CRC que cuadra.
  const tapadas = tramas.filter((t) => t.hex.includes('2a2a2a2a'))
  expect(tapadas.length).toBeGreaterThan(0)
  for (const t of tapadas.filter((x) => x.ms !== undefined && !x.nota)) {
    expect(crcCorrecto(Buffer.from(t.hex, 'hex'))).toBe(true)
    expect(t.hex.length / 2).toBe((t.dialecto === 'lux' ? 17 : 5) + t.cantidad * 2)
  }
}

describe('La serie no sale en las tramas de /vivo', () => {
  it.each(perfiles.map((p) => p.id))('%s', async (id) => {
    const p = perfiles.find((x) => x.id === id)!, { mapa, serie } = inversor(p)
    const r = await mirar(new Esclavo({ registros: mapa }), serie)
    expect(r.vista.equipo).toMatchObject({ perfil: id })
    comprobar(r)
  }, 45_000)

  it.each(['luxpower-lxp', 'luxpower-sna'])('%s con su trama propia, que la lleva en cada cabecera', async (id) => {
    const p = perfiles.find((x) => x.id === id)!, { mapa, serie } = inversor(p)
    // El esclavo de las pruebas solo entiende una envoltura: el Link ya recuerda cuál.
    const r = await mirar(new Esclavo({ registros: mapa, dialecto: 'lux', serie }), serie, { ajustes: { baudios: 9600, paridad: 'N', bitsParada: 1 }, id: 0, dialecto: 'lux' })
    expect(r.vista.equipo).toMatchObject({ perfil: id })
    const respuestas = r.tramas.filter((t) => t.sentido === 'tx' && t.ms !== undefined)
    expect(respuestas.length).toBeGreaterThan(0)
    expect(respuestas.map((t) => t.hex.slice(4, 24))).toEqual(respuestas.map(() => '2a'.repeat(10)))
    comprobar(r)
  }, 45_000)

  it('lo que no forma una respuesta se tapa entero, salvo el eco; y conocido el equipo, lo suyo se ve', () => {
    const tapador = new Tapador(perfiles), lux = perfiles.find((x) => x.id === 'luxpower-lxp')!
    const q = { id: 1, funcion: 3 as const, direccion: 7, cantidad: 2 }, pregunta = construirPeticion(q).toString('hex')
    const base = { ts: '', funcion: 3, direccion: 7, cantidad: 2, dialecto: 'rtu' as const, baudios: 9600, nota: null }
    expect(tapador.tapar({ ...base, sentido: 'rx', hex: pregunta }, null).hex).toBe(pregunta)
    expect(tapador.tapar({ ...base, sentido: 'tx', hex: pregunta + pregunta, nota: 'eco' }, null).hex).toBe(pregunta + pregunta)
    expect(tapador.tapar({ ...base, sentido: 'tx', hex: '01030a515a374a', nota: 'ruido' }, null).hex).toBe('2a'.repeat(7))
    // El 7 es la serie de un Deye y el firmware de un Luxpower.
    const hex = construirRespuesta(q, { palabras: [0x4141, 0x4246] }).toString('hex')
    const r = { ...base, sentido: 'tx' as const, hex, ms: 5 }
    expect(tapador.tapar(r, lux).hex).toBe(hex)
    expect(tapador.tapar(r, null).hex.slice(6, 10)).toBe('2a2a')
  })
})
