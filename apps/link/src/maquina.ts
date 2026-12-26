/**
 * Cómo está la máquina donde corre el Link, leyendo lo que Linux deja en `/proc` y `/sys`: sin lanzar programas. Solo va a la ventana.
 * Nada que la identifique: ni su nombre, ni el de la red, ni direcciones. Lo que no se pueda medir va nulo.
 */
import { readdirSync, readFileSync, statfsSync } from 'node:fs'
import { join } from 'node:path'
import { salidaAInternet } from './red.ts'

export interface VistaMaquina {
  arranque: string
  cpuPct: number | null
  tempC: number | null
  memoria: { usadaMb: number; totalMb: number } | null
  discoLibreGb: number | null
  bateria: { pct: number; enchufada: boolean } | null
  red: { via: 'wifi' | 'cable'; dbm: number | null } | null
}

const leer = (f: string) => { try { return readFileSync(f, 'utf8').trim() } catch { return '' } }
const listar = (d: string) => { try { return readdirSync(d).sort() } catch { return [] } }
/** Vacío o ilegible no es un cero. */
const numero = (t: string | undefined) => (t && Number.isFinite(Number(t)) ? Number(t) : null)
const uno = (x: number) => Math.round(x * 10) / 10

/** Los sensores del procesador, por el nombre que les pone Linux. */
const DE_CPU = /^(k10temp|zenpower|coretemp|cpu_thermal|soc_thermal)$/
const ZONA_CPU = /^(x86_pkg_temp|cpu|soc|acpitz)/

export class Maquina {
  readonly #raiz: string
  readonly #datos: string
  #antes: { total: number; quieta: number } | null = null
  /** `datos`: la carpeta cuyo disco importa. */
  constructor(datos: string, raiz = '/') { this.#datos = datos; this.#raiz = raiz }
  #en(...x: string[]) { return join(this.#raiz, ...x) }

  mirar(): VistaMaquina | null {
    const encendida = numero(leer(this.#en('proc/uptime')).split(' ')[0])
    if (encendida === null) return null
    return {
      arranque: new Date(Date.now() - encendida * 1000).toISOString(),
      cpuPct: this.#cpu(), tempC: this.#temperatura(), memoria: this.#memoria(), discoLibreGb: this.#disco(), bateria: this.#bateria(), red: this.#red(),
    }
  }
  /** Desde la vez anterior. La primera no se sabe. */
  #cpu() {
    const x = /^cpu +(.*)$/m.exec(leer(this.#en('proc/stat')))?.[1]?.split(/\s+/).slice(0, 8).map(Number)
    const antes = this.#antes
    // Quieta: en reposo o esperando al disco.
    this.#antes = x && x.length === 8 && x.every(Number.isFinite) ? { total: x.reduce((a, b) => a + b, 0), quieta: x[3]! + x[4]! } : null
    const total = antes && this.#antes ? this.#antes.total - antes.total : 0
    return total > 0 ? uno(Math.min(100, Math.max(0, 100 * (1 - (this.#antes!.quieta - antes!.quieta) / total)))) : null
  }
  #temperatura() {
    const de = (dir: string, nombre: string, que: RegExp, dato: string) => listar(this.#en(dir)).filter((d) => que.test(leer(this.#en(dir, d, nombre)))).map((d) => numero(leer(this.#en(dir, d, dato))))
    const mili = [...de('sys/class/hwmon', 'name', DE_CPU, 'temp1_input'), ...de('sys/class/thermal', 'type', ZONA_CPU, 'temp')].find((x) => x !== null && x > 0)
    return mili === undefined || mili === null ? null : uno(mili / 1000)
  }
  #memoria() {
    const t = leer(this.#en('proc/meminfo')), de = (k: string) => numero(new RegExp(`^${k}: +(\\d+) kB`, 'm').exec(t)?.[1])
    const total = de('MemTotal'), libre = de('MemAvailable')
    return total && libre !== null ? { usadaMb: Math.round((total - libre) / 1024), totalMb: Math.round(total / 1024) } : null
  }
  #disco() { try { const d = statfsSync(this.#datos); return uno((d.bavail * d.bsize) / 1e9) } catch { return null } }
  #bateria() {
    const dir = 'sys/class/power_supply', fuentes = listar(this.#en(dir)).map((d) => ({ tipo: leer(this.#en(dir, d, 'type')), de: (k: string) => leer(this.#en(dir, d, k)) }))
    // La de un ratón o un mando también sale aquí.
    const b = fuentes.find((f) => f.tipo === 'Battery' && f.de('scope') !== 'Device'), pct = numero(b?.de('capacity'))
    if (!b || pct === null) return null
    const enchufes = fuentes.filter((f) => f.tipo !== 'Battery').map((f) => f.de('online')).filter(Boolean)
    return { pct, enchufada: enchufes.length ? enchufes.some((x) => x !== '0') : b.de('status') !== 'Discharging' }
  }
  #red() {
    const { red, senal } = salidaAInternet({ rutas: this.#en('proc/net/route'), interfaces: this.#en('sys/class/net'), inalambrico: this.#en('proc/net/wireless') })
    return red === 'wifi' ? { via: 'wifi' as const, dbm: senal ?? null } : red === 'ethernet' ? { via: 'cable' as const, dbm: null } : null
  }
}
