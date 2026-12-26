/** Qué adaptador serie hay enchufado. Lo usan el laboratorio y el Link: el mismo criterio en los dos. */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const ATAJO = '/dev/electsun-rs485'
/** `conversor`: es el del atajo de udev o un conversor serie conocido. Lo demás puede ser un módem, un GPS o una placa. */
export interface Adaptador { ruta: string; conductor: string; chip: string; conversor: boolean }

const CHIPS: Record<string, string> = { '1a86': 'WCH CH34x', '0403': 'FTDI', '10c4': 'Silicon Labs CP210x', '067b': 'Prolific' }
/** Productos de esas marcas que son conversores serie: fabrican también otras cosas. */
export const CONVERSOR = /^(1a86:(55..|7522|7523|5523)|0403:60..|10c4:ea..|067b:(2303|23.3))$/
export const leerSys = (f: string) => { try { return readFileSync(f, 'utf8').trim() } catch { return '' } }

/** Primero el del atajo de udev, después los conversores serie conocidos y al final cualquier otro equipo USB con puerto. */
export function adaptadores(sys = '/sys', dev = '/dev', atajo = ATAJO): Adaptador[] {
  const nombres = (() => { try { return readdirSync(join(sys, 'class/tty')) } catch { return [] } })()
  const preferido = existsSync(atajo) ? realpathSync(atajo) : ''
  return nombres.flatMap((n) => {
    let d: string
    try { d = realpathSync(join(sys, 'class/tty', n, 'device')) } catch { return [] }
    if (!d.includes('/usb')) return []
    const conductor = (() => { try { return realpathSync(join(d, 'driver')).split('/').at(-1)! } catch { return '' } })()
    while (d !== '/' && !existsSync(join(d, 'idVendor'))) d = dirname(d)
    const vendedor = leerSys(join(d, 'idVendor')), ruta = join(dev, n)
    const peso = ruta === preferido ? 2 : Number(CONVERSOR.test(`${vendedor}:${leerSys(join(d, 'idProduct'))}`))
    return [{ peso, conversor: peso > 0, ruta, conductor, chip: [CHIPS[vendedor], leerSys(join(d, 'product'))].filter(Boolean).join(' · ') || 'USB-serie' }]
  }).sort((a, b) => b.peso - a.peso || a.ruta.localeCompare(b.ruta)).map(({ peso: _, ...a }) => a)
}
