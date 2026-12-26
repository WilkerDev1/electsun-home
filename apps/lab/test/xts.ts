import { construirPeticion, construirRespuesta, type Funcion } from '@electsun/modbus'
import { cargarPerfiles } from '@electsun/perfiles'
import { SerialPort } from 'serialport'
import { imitar } from '../../../packages/modbus/test/imitadores.ts'
import { Consola } from '../src/consola.ts'

export const XTS = cargarPerfiles().find((p) => p.id === 'weco-xts')!

/** Recoge lo que se diría en pantalla. */
export class Muda extends Consola {
  texto = ''
  datos: unknown = null
  constructor() { super(false) }
  override di(t = '') { this.texto += t + '\n' }
  override progreso() {}
  override resultado(d: unknown) { this.datos = d }
}

const escribe = (d: number, x: number) => {
  const b = Buffer.from([1, 6, d >> 8, d & 255, x >> 8, x & 255])
  let c = 0xffff
  for (const y of b) { c ^= y; for (let i = 0; i < 8; i++) c = c & 1 ? (c >> 1) ^ 0xa001 : c >> 1 }
  return Buffer.concat([b, Buffer.from([c & 255, c >> 8])])
}

/** Un módulo Wi-Fi y un XTS de mentira hablando por el mismo cable: bloques de 64, un rechazo, una orden de la nube y basura. */
export async function conversar(ruta: string) {
  const bus = await new Promise<SerialPort>((ok, no) => { const p = new SerialPort({ path: ruta, baudRate: 9600 }, (e) => (e ? no(e) : ok(p))) })
  let oido = 0, vivo = true
  bus.on('data', (d: Buffer) => { oido += d.length })
  const mapa = imitar(XTS)[3]!
  mapa[0x3060] = 0x4d69; mapa[0x3070] = 0x636c
  const dormir = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
  const decir = async (b: Buffer) => { for (let i = 0; i < b.length && vivo; i += 32) { bus.write(b.subarray(i, i + 32)); await dormir(15) } }
  const leer = async (direccion: number, cantidad: number, codigo = 0) => {
    const p = { id: 1, funcion: 3 as Funcion, direccion, cantidad }
    await decir(construirPeticion(p))
    await dormir(25)
    await decir(construirRespuesta(p, codigo ? { codigo } : { palabras: Array.from({ length: cantidad }, (_, i) => mapa[direccion + i] ?? 0) }))
    await dormir(80)
  }
  const charla = (async () => {
    while (vivo) {
      await leer(0x1000, 64)
      await leer(0x1300, 64)
      await leer(0x1340, 32)
      bus.write(Buffer.from([0x00, 0xff, 0x13]))
      await dormir(80)
      await leer(0x2000, 40)
      await leer(0x4000, 4, 2)
      await leer(0x1a00, 32)
      await leer(0x3060, 32)
      const orden = escribe(0x2100, 0)
      await decir(orden); await dormir(25); await decir(orden); await dormir(80)
    }
  })()
  return { recibido: () => oido, async callar() { vivo = false; await charla; await new Promise<void>((ok) => bus.close(() => ok())) } }
}
