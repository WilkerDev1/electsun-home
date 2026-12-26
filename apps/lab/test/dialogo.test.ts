import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abridorVolcado, AJUSTES, Grabador, leerGrabacion, Maestro, reconocer, type TramaOida } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { describe, expect, it } from 'vitest'
import { parPty } from '../../../packages/modbus/test/esclavo.ts'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Dialogo } from '../src/dialogo.ts'
import { escuchar } from '../src/escuchar.ts'
import { type Banco, montar } from './banco.ts'
import { conversar, Muda, XTS } from './xts.ts'

const pregunta = (direccion: number, cantidad: number, id = 1): TramaOida => ({ tipo: 'pregunta', formato: 'rtu', id, funcion: 3, direccion, cantidad, hex: '', texto: '' })
const respuesta = (palabras: number[], id = 1): TramaOida => ({ tipo: 'respuesta', formato: 'rtu', id, funcion: 3, palabras, direccion: null, hex: '', texto: '' })

describe('emparejar pregunta y respuesta', () => {
  it('cada respuesta va a la pregunta que tiene justo delante', () => {
    const d = new Dialogo()
    d.oir(pregunta(100, 2), 0); d.oir(respuesta([1, 2]), 50)
    d.oir(pregunta(200, 2), 1000); d.oir(respuesta([3, 4]), 1050)
    d.oir(pregunta(100, 2), 5000); d.oir(respuesta([5, 6]), 5050)
    expect(d.registros()).toEqual({ id: 1, registros: { 3: { 100: 5, 101: 6, 200: 3, 201: 4 } } })
    expect(d.lecturas).toMatchObject([{ direccion: 100, veces: 2, contestadas: 2, cadaMs: 5000 }, { direccion: 200, veces: 1, cadaMs: null }])
  })
  it('si no se sabe de qué registro es, no se usa: sin pregunta, repetida, de otro equipo, de otro tamaño o tarde', () => {
    const d = new Dialogo()
    d.oir(respuesta([9]), 0)
    d.oir(pregunta(1, 1), 10); d.oir(respuesta([7]), 20); d.oir(respuesta([8]), 30)
    d.oir(pregunta(2, 1), 100); d.oir(respuesta([9], 2), 110)
    d.oir(pregunta(3, 1), 200); d.oir(respuesta([9, 9]), 210)
    d.oir(pregunta(4, 1), 300); d.oir(respuesta([9]), 9000)
    expect(d.registros()!.registros).toEqual({ 3: { 1: 7 } })
    expect(d.sueltas).toBe(5)
  })
  it('con un medidor en el mismo cable no mezcla los dos equipos', () => {
    const d = new Dialogo()
    d.oir(pregunta(5, 1, 2), 0); d.oir(respuesta([22], 2), 10)
    d.oir(pregunta(5, 2, 1), 20); d.oir(respuesta([11, 12], 1), 30)
    expect(d.registros()).toMatchObject({ id: 1, registros: { 3: { 5: 11, 6: 12 } } })
    expect(d.registros([2])).toMatchObject({ id: 2, registros: { 3: { 5: 22 } } })
  })
  it('una orden de escritura y su acuse cuentan una vez, y la clave del Wi-Fi no se guarda', () => {
    const d = new Dialogo(), orden: TramaOida = { tipo: 'escritura', formato: 'rtu', id: 1, funcion: 6, direccion: 0x2100, palabras: [1], hex: '', texto: '' }
    d.oir(orden, 0); d.oir(orden, 40); d.oir(orden, 60_000)
    expect(d.escrituras).toBe(2)
    d.oir(pregunta(0x305f, 2), 70_000); d.oir(respuesta([1, 0x4d69]), 70_050)
    expect(d.registros()!.registros).toEqual({ 3: { [0x305f]: 1 } })
  })
})

it('oye a un módulo y a su XTS, lo descifra con el mapa y no saca ni un byte', async () => {
  const par = await parPty(), carpeta = mkdtempSync(join(tmpdir(), 'electsun-xts-'))
  const bus = await conversar(par.esclavo), g = new Grabador(join(carpeta, 'oido.jsonl'))
  try {
    const r = await escuchar(par.maestro, { perfil: XTS, segundos: 5, grabador: g, senal: new AbortController().signal, c: new Muda() })
    expect(r.ajustes?.baudios).toBe(9600)
    expect(r.perfil?.id).toBe('weco-xts')
    expect(r.volcado?.registros[3]).toMatchObject({ [0x1010]: 3520, [0x2000]: 78, [0x2006]: 532 })
    expect(r.volcado?.registros[3]).not.toHaveProperty(String(0x3060))
    expect(r.lecturas.map((l) => [l.direccion, l.cantidad])).toEqual([[0x1000, 64], [0x1300, 64], [0x1340, 32], [0x1a00, 32], [0x2000, 40], [0x3060, 32], [0x4000, 4]])
    expect(r.lecturas.at(-1)?.rechazo).toBe('excepción 2')
    expect(r.escrituras).toBeGreaterThan(0)
    // Se empieza a oír a mitad de una frase: esa respuesta sin pregunta no se usa.
    expect(r.sueltas).toBeLessThanOrEqual(1)
    expect(bus.recibido()).toBe(0)
    expect(leerGrabacion(g.archivo).filter((l) => l.s === 'tx')).toEqual([])
  } finally { await bus.callar(); g.cerrar(); par.cerrar(); rmSync(carpeta, { recursive: true, force: true }) }
}, 20_000)

it('lo reconoce solo por lo que repite: el modelo y la serie quizá solo pasen al encender', async () => {
  const mapa = imitar(XTS)[3]!, d = new Dialogo()
  for (const [i, desde] of [0x1000, 0x1300, 0x2000].entries()) { d.oir(pregunta(desde, 64), i * 100); d.oir(respuesta(Array.from({ length: 64 }, (_, k) => mapa[desde + k] ?? 0)), i * 100 + 50) }
  const o = d.registros()!
  const m = new Maestro(await abridorVolcado({ ...o, dialecto: 'rtu' })(AJUSTES))
  // Nadie ha dicho su nombre: se sabe la familia y no cuál es.
  expect((await reconocer(m, { ajustes: AJUSTES, id: 1, dialecto: 'rtu' }, cargarPerfiles())).perfil?.id).toBe('senergy')
})

describe('la orden escuchar', () => {
  it('con alguien hablando: valores cruzados con el mapa, serie tapada, y desde ahí no deja preguntar', async () => {
    const b: Banco = await montar(false), bus = await conversar(b.otroLado)
    try {
      const r = (await b.lab(['escuchar', '--perfil', 'weco-xts', '--segundos', '5', '--json'])).json()
      expect(r).toMatchObject({ veredicto: 'ocupado', mapa: 'weco-xts', valores: { 'bateria.soc': 78, 'bateria.tension': 53.2, 'pv.potencia': 2147.2, 'carga.potencia': 460, 'red.potencia': 60, 'inversor.estado': 'en_red' } })
      expect(r.valores['identidad.serie']).toMatch(/^WX·+01$/)
      expect(r.conocidos).toBeGreaterThan(50)
      const q = await b.lab(['contacto', '--perfil', 'weco-xts', '--preguntar'])
      expect(q.codigo).toBe(2)
      expect(q.out).toMatch(/alguien hablando/)
      expect(bus.recibido()).toBe(0)
      // La grabación se puede compartir después de limpiarla: ni la serie ni la clave.
      const limpia = (await b.lab(['anonimizar', r.archivo, '--perfil', 'weco-xts', '--json'])).json()
      const t = readFileSync(join(limpia.salida, limpia.archivos[0]), 'utf8')
      expect(t).not.toContain('4d69')
      expect(t).not.toContain(Buffer.from('WX00000000000001').toString('hex'))
    } finally { await bus.callar(); b.desmontar() }
  }, 40_000)
})
