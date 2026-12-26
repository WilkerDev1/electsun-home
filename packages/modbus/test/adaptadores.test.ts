import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { adaptadores } from '../src/index.ts'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'electsun-sys-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Un /sys de mentira con un equipo USB por puerto. */
function enchufar(tty: string, vendedor: string, producto: string, bus: string) {
  const usb = join(dir, 'devices/usb1', bus)
  mkdirSync(join(usb, 'interfaz'), { recursive: true })
  writeFileSync(join(usb, 'idVendor'), vendedor)
  writeFileSync(join(usb, 'idProduct'), producto)
  mkdirSync(join(dir, 'class/tty', tty), { recursive: true })
  symlinkSync(join(usb, 'interfaz'), join(dir, 'class/tty', tty, 'device'))
}

it('con otra placa en ttyACM0, el adaptador RS485 gana aunque venga después por nombre', () => {
  enchufar('ttyACM0', '2341', '0043', '1-1')
  enchufar('ttyUSB0', '1a86', '55d3', '1-2')
  expect(adaptadores(dir, '/dev', join(dir, 'sin-atajo')).map((a) => [a.ruta, a.conversor])).toEqual([['/dev/ttyUSB0', true], ['/dev/ttyACM0', false]])
})
it('el del atajo de udev manda sobre todos', () => {
  enchufar('ttyUSB0', '1a86', '55d3', '1-2')
  enchufar('ttyUSB1', '0403', '6001', '1-3')
  const dev = join(dir, 'dev')
  mkdirSync(dev)
  writeFileSync(join(dev, 'ttyUSB1'), '')
  symlinkSync(join(dev, 'ttyUSB1'), join(dir, 'atajo'))
  expect(adaptadores(dir, dev, join(dir, 'atajo'))[0]).toMatchObject({ ruta: join(dev, 'ttyUSB1'), chip: 'FTDI' })
})
