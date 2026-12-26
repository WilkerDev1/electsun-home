import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { Maquina } from '../src/maquina.ts'

let raiz: string
const poner = (f: string, t: string) => { mkdirSync(dirname(join(raiz, f)), { recursive: true }); writeFileSync(join(raiz, f), t + '\n') }
beforeEach(() => { raiz = mkdtempSync(join(tmpdir(), 'electsun-maquina-')) })
afterEach(() => rmSync(raiz, { recursive: true, force: true }))

it('lee lo que hay, y nada que diga de quién es la máquina', () => {
  poner('proc/uptime', '7200.50 100.00')
  poner('proc/stat', 'cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 2 3 4 5 6 7 8 0 0')
  poner('proc/meminfo', 'MemTotal:       4096000 kB\nMemFree:  1 kB\nMemAvailable:    1024000 kB')
  poner('proc/net/route', 'Iface\tDestination\tGateway\tFlags\tRefCnt\tUse\tMetric\tMask\nwlinventada\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000')
  poner('proc/net/wireless', 'Inter-| sta-|\n face | tus |\nwlinventada: 0000   54.  -56.  -256        0')
  poner('sys/class/net/wlinventada/wireless/x', ''); poner('sys/class/net/wlinventada/address', '02:00:00:00:00:01')
  poner('proc/sys/kernel/hostname', 'casa-de-alguien')
  poner('sys/class/hwmon/hwmon0/name', 'nvme'); poner('sys/class/hwmon/hwmon0/temp1_input', '30000')
  poner('sys/class/hwmon/hwmon1/name', 'k10temp'); poner('sys/class/hwmon/hwmon1/temp1_input', '61250')
  poner('sys/class/power_supply/raton/type', 'Battery'); poner('sys/class/power_supply/raton/scope', 'Device'); poner('sys/class/power_supply/raton/capacity', '9')
  poner('sys/class/power_supply/zBAT/type', 'Battery'); poner('sys/class/power_supply/zBAT/capacity', '81'); poner('sys/class/power_supply/zBAT/status', 'Discharging')
  poner('sys/class/power_supply/AC/type', 'Mains'); poner('sys/class/power_supply/AC/online', '0')
  const m = new Maquina(raiz, raiz), primera = m.mirar()!
  expect(primera).toEqual({
    arranque: expect.any(String), cpuPct: null, tempC: 61.3, memoria: { usadaMb: 3000, totalMb: 4000 }, discoLibreGb: expect.any(Number),
    bateria: { pct: 81, enchufada: false }, red: { via: 'wifi', dbm: -56 },
  })
  expect(Date.now() - Date.parse(primera.arranque)).toBeCloseTo(7_200_500, -3)
  // El uso es desde la vez anterior: 100 de trabajo y 300 de reposo.
  poner('proc/stat', 'cpu  150 0 150 950 150 0 0 0 0 0')
  expect(m.mirar()!.cpuPct).toBe(25)
  expect(JSON.stringify([primera, m.mirar()])).not.toMatch(/wlinventada|02:00|0101A8C0|casa-de-alguien/)
})

it('lo que no se puede medir va nulo, nunca cero', () => {
  poner('proc/uptime', '10.00 1.00')
  poner('sys/class/thermal/thermal_zone0/type', 'cpu-thermal'); poner('sys/class/thermal/thermal_zone0/temp', '')
  const m = new Maquina(join(raiz, 'no-existe'), raiz)
  m.mirar()
  expect(m.mirar()).toEqual({ arranque: expect.any(String), cpuPct: null, tempC: null, memoria: null, discoLibreGb: null, bateria: null, red: null })
  expect(new Maquina(raiz, join(raiz, 'vacia')).mirar()).toBeNull()
})
