/**
 * Por dónde sale el Link a internet, mirando lo que dice Linux. Sin ejecutar nada ni preguntar a nadie de fuera. Lo que
 * el sistema no diga (la señal de un módem LTE, por ejemplo) se queda sin mandar.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SalidaInternet } from '@electsun/contratos'

export interface RutasDeRed { rutas: string; interfaces: string; inalambrico: string }
const DE_LINUX: RutasDeRed = { rutas: '/proc/net/route', interfaces: '/sys/class/net', inalambrico: '/proc/net/wireless' }

const leer = (f: string) => { try { return readFileSync(f, 'utf8') } catch { return '' } }

/** La interfaz de la ruta por defecto; si hay varias, la que Linux prefiere (la de menor métrica). */
function interfaz(tabla: string): string | null {
  const porDefecto = tabla.split('\n').slice(1).map((l) => l.trim().split(/\s+/)).filter((c) => c[1] === '00000000' && c[7] === '00000000')
  return porDefecto.sort((a, b) => Number(a[6]) - Number(b[6]))[0]?.[0] ?? null
}

export function salidaAInternet(o: RutasDeRed = DE_LINUX): { red?: SalidaInternet; senal?: number } {
  const nombre = interfaz(leer(o.rutas))
  if (!nombre) return {}
  const dir = join(o.interfaces, nombre)
  if (existsSync(join(dir, 'wireless')) || existsSync(join(dir, 'phy80211'))) {
    // «wlan0: 0000   54.  -56.  -256 …»: la tercera columna es el nivel en dBm.
    const fila = leer(o.inalambrico).split('\n').find((l) => l.trim().startsWith(`${nombre}:`))
    const dbm = Number(fila?.trim().split(/\s+/)[3]?.replace(/\.$/, ''))
    return { red: 'wifi', ...(Number.isFinite(dbm) && dbm < 0 && dbm > -200 && { senal: dbm }) }
  }
  if (/^(ww|ppp|rmnet)/.test(nombre) || /DEVTYPE=wwan/.test(leer(join(dir, 'uevent')))) return { red: 'movil' }
  return { red: /^(en|eth)/.test(nombre) ? 'ethernet' : 'otra' }
}
