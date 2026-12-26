import { execFileSync } from 'node:child_process'
import { accessSync, constants, existsSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { type Adaptador, adaptadores, ATAJO, CONVERSOR, leerSys as leer } from '@electsun/modbus'

export interface Puerto extends Adaptador { permiso: boolean; grupo: string }

const lista = (d: string) => { try { return readdirSync(d) } catch { return [] } }
export { ATAJO }

/** Adaptadores USB-serie enchufados, con el más probable primero, y si se pueden usar. */
export function listarPuertos(sys = '/sys', dev = '/dev'): Puerto[] {
  return adaptadores(sys, dev).map((a) => ({ ...a, permiso: puedeUsar(a.ruta), grupo: grupoDe(a.ruta) }))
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
    return CONVERSOR.test(`${leer(join(base, 'idVendor'))}:${leer(join(base, 'idProduct'))}`)
  })
  return usb ? 'El USB está enchufado, pero Linux no le dio puerto. Desenchufa, espera 3 s y vuelve a enchufar; si sigue igual, mira «sudo dmesg | tail».' : null
}

/** ModemManager escribe órdenes de módem en los puertos nuevos: nadie quiere eso en el bus de un inversor. */
export function modemManagerActivo(): boolean {
  try { return execFileSync('systemctl', ['is-active', 'ModemManager'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() === 'active' } catch { return false }
}
export const PARAR_MODEM_MANAGER = 'sudo systemctl stop ModemManager'
