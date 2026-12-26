import { execFileSync } from 'node:child_process'
import { accessSync, constants, existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

export interface Puerto { ruta: string; chip: string; conductor: string; permiso: boolean; grupo: string }

const CHIPS: Record<string, string> = { '1a86': 'WCH CH34x', '0403': 'FTDI', '10c4': 'Silicon Labs CP210x', '067b': 'Prolific' }
/** Productos de esas marcas que son conversores serie: fabrican también otras cosas. */
const SERIE = /^(1a86:(55..|7522|7523|5523)|0403:60..|10c4:ea..|067b:(2303|23.3))$/
const leer = (f: string) => { try { return readFileSync(f, 'utf8').trim() } catch { return '' } }
const lista = (d: string) => { try { return readdirSync(d) } catch { return [] } }
export const ATAJO = '/dev/electsun-rs485'

/** Adaptadores USB-serie enchufados. El atajo de udev, si existe, va primero. */
export function listarPuertos(sys = '/sys', dev = '/dev'): Puerto[] {
  const puertos = lista(join(sys, 'class/tty')).flatMap((n) => {
    let d: string
    try { d = realpathSync(join(sys, 'class/tty', n, 'device')) } catch { return [] }
    if (!d.includes('/usb')) return []
    const conductor = (() => { try { return realpathSync(join(d, 'driver')).split('/').at(-1)! } catch { return '' } })()
    while (d !== '/' && !existsSync(join(d, 'idVendor'))) d = dirname(d)
    const ruta = join(dev, n)
    return [{ ruta, conductor, chip: [CHIPS[leer(join(d, 'idVendor'))], leer(join(d, 'product'))].filter(Boolean).join(' · ') || 'USB-serie', permiso: puedeUsar(ruta), grupo: grupoDe(ruta) }]
  })
  const atajo = existsSync(ATAJO) ? realpathSync(ATAJO) : ''
  return puertos.sort((a, b) => Number(b.ruta === atajo) - Number(a.ruta === atajo) || a.ruta.localeCompare(b.ruta))
}

function puedeUsar(ruta: string): boolean {
  try { accessSync(ruta, constants.R_OK | constants.W_OK); return true } catch { return false }
}
function grupoDe(ruta: string): string {
  try {
    const { gid } = statSync(ruta)
    return leer('/etc/group').split('\n').find((l) => l.split(':')[2] === String(gid))?.split(':')[0] ?? String(gid)
  } catch { return 'uucp' }
}

/** Qué escribir exactamente cuando falta el permiso. */
export function comoDarPermiso(p: Puerto): string[] {
  const yo = process.env.USER ?? 'tu_usuario'
  const apuntado = leer('/etc/group').split('\n').some((l) => { const c = l.split(':'); return c[0] === p.grupo && (c[3] ?? '').split(',').includes(yo) })
  return apuntado
    ? [`Ya estás en el grupo «${p.grupo}», pero esta sesión empezó antes. Escribe:`, `    sg ${p.grupo} -c "pnpm lab"`, '  (o cierra la sesión de Linux y vuelve a entrar)']
    : ['Escribe esto, desenchufa y vuelve a enchufar el adaptador:', `    sudo usermod -aG ${p.grupo} ${yo}`, `    sg ${p.grupo} -c "pnpm lab"`]
}

/** Por qué no aparece ningún puerto aunque el adaptador esté enchufado. */
export function porQueNoAparece(sys = '/sys', modulos = '/lib/modules'): string | null {
  const nucleo = leer('/proc/sys/kernel/osrelease')
  if (!existsSync(join(modulos, nucleo))) return 'Linux se actualizó y falta reiniciar: sin eso no puede cargar el controlador del adaptador.'
  const usb = lista(join(sys, 'bus/usb/devices')).find((d) => {
    const base = join(sys, 'bus/usb/devices', d)
    return SERIE.test(`${leer(join(base, 'idVendor'))}:${leer(join(base, 'idProduct'))}`)
  })
  return usb ? 'El USB está enchufado, pero Linux no le dio puerto. Desenchufa, espera 3 s y vuelve a enchufar; si sigue igual, mira «sudo dmesg | tail».' : null
}

/** ModemManager escribe órdenes de módem en los puertos nuevos: nadie quiere eso en el bus de un inversor. */
export function modemManagerActivo(): boolean {
  try { return execFileSync('systemctl', ['is-active', 'ModemManager'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() === 'active' } catch { return false }
}
export const PARAR_MODEM_MANAGER = 'sudo systemctl stop ModemManager'
