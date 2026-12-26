import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { cargarPlantas, type ConfigPlanta } from './config.ts'
import { DATOS } from './entorno.ts'
import { Resumen, type PuntoDia } from './operacion.ts'
import { Planta, type Contadores } from './planta.ts'
import { deFecha, diaLocal, fechaLocal } from './tiempo.ts'

const r = (x: number, d: number) => { const n = Number(x.toFixed(d)); return n === 0 ? 0 : n }
type Fila = { tipo: 'punto' | 'dia'; planta: string; origen: 'emulado'; ts?: string; fecha?: string; completo?: boolean; valores: Record<string, number | string> }

const energia = (ambito: 'hoy' | 'total', c: Contadores, conBateria: boolean) => Object.fromEntries(
  (['pv', 'carga', 'importada', 'exportada', ...(conBateria ? ['cargaBateria', 'descargaBateria'] as const : [])] as const).map((k) => [`energia.${ambito}.${k}`, r(c[k], 3)]))

/** La historia de una planta desde su instalación hasta `hasta`: la misma que vive el emulador si se le deja encendido. */
export function* historico(config: ConfigPlanta, desde: number, hasta: number): Generator<Fila> {
  const planta = new Planta(config)
  const resumen = new Resumen()
  const base = { planta: config.nombre, origen: 'emulado' as const }
  const bateria = planta.ficha !== null
  const cierre = (completo: boolean): Fila => {
    const { estado: e } = planta
    return { tipo: 'dia', ...base, fecha: fechaLocal(e.t), completo, valores: { ...energia('hoy', e.hoy, bateria), ...energia('total', e.total, bateria) } }
  }
  while (planta.estado.t + 60 <= hasta) {
    const { t, dia } = planta.estado
    if (diaLocal(t + 60) !== dia && t >= desde) yield cierre(true)
    const f = planta.paso(60)
    const p: PuntoDia | null = resumen.sumar(f, 60, planta.estado)
    if (!p || p.t < desde) continue
    const e = planta.estado
    const v: Record<string, number | string> = {
      'pv.potencia': p.pv, 'carga.potencia': p.carga, 'red.potencia': p.red, 'red.tension': r(f.red.tension, 1), 'red.frecuencia': r(f.red.frecuencia, 2),
      'inversor.estado': f.estado, 'inversor.temperatura': r(e.interior, 1), 'inversor.disipador.temperatura': r(e.disipador, 1),
    }
    f.pv.forEach((s, k) => { v[`pv.${k + 1}.tension`] = r(s.v, 1); v[`pv.${k + 1}.corriente`] = r(s.i, 2); v[`pv.${k + 1}.potencia`] = Math.round(s.p) })
    if (f.pila && e.bateria) Object.assign(v, { 'bateria.potencia': p.bateria!, 'bateria.soc': p.soc!, 'bateria.soh': r(e.bateria.soh * 100, 1), 'bateria.tension': r(f.pila.v, 2), 'bateria.temperatura': r(e.bateria.temperatura, 1) })
    yield { tipo: 'punto', ...base, ts: new Date(p.t * 1000).toISOString(), valores: v }
  }
  if (planta.estado.t > desde) yield cierre(false)
}

export function escribirHistorico(config: ConfigPlanta, desde: number, hasta: number, ruta: string): number {
  mkdirSync(dirname(ruta), { recursive: true })
  const fd = openSync(ruta, 'w')
  let lote = ''
  let n = 0
  try {
    for (const f of historico(config, desde, hasta)) { lote += `${JSON.stringify(f)}\n`; n++; if (lote.length > 1 << 20) { writeSync(fd, lote); lote = '' } }
    writeSync(fd, lote)
  } finally { closeSync(fd) }
  return n
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values: a } = parseArgs({ options: { planta: { type: 'string' }, desde: { type: 'string' }, hasta: { type: 'string' }, meses: { type: 'string', default: '6' }, salida: { type: 'string' } } })
  const hasta = a.hasta ? deFecha(a.hasta) : Math.floor(Date.now() / 60_000) * 60
  const desde = a.desde ? deFecha(a.desde) : hasta - Number(a.meses) * 30.44 * 86400
  if (!Number.isFinite(desde) || !Number.isFinite(hasta) || desde >= hasta) throw new Error('Fechas no válidas: usa --desde y --hasta en AAAA-MM-DD, o --meses')
  const plantas = cargarPlantas().filter((c) => !a.planta || c.nombre === a.planta)
  if (!plantas.length) throw new Error(`No hay planta ${a.planta}`)
  for (const c of plantas) {
    const ruta = resolve(a.salida ?? `${DATOS}/historico`, `${c.nombre}.jsonl`)
    const t = performance.now()
    console.log(`${ruta}: ${escribirHistorico(c, desde, hasta, ruta)} líneas en ${((performance.now() - t) / 1000).toFixed(1)} s`)
  }
}
