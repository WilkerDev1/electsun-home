/**
 * Generador simple de historia, SOLO para pruebas y para no dejar la demo vacía mientras no haya
 * `apps/emulador historico`. No es un modelo físico: eso es cosa del emulador.
 */
import { CUBO_MS } from '../dominio/energia.ts'
import { esperadoDia } from '../dominio/produccion.ts'
import { horaDelDia, diaLocal } from '../dominio/tiempo.ts'

export interface Casa {
  zona: string
  latitud: number
  longitud: number
  strings: { kwp: number; azimut: number | null; inclinacion: number | null }[]
  bateriaKwh: number
  /** Consumo de fondo, W. */
  base: number
  /** Parte de lo esperado que produce de verdad. */
  rendimiento: number
  semilla: number
}

const azar = (semilla: number) => () => ((semilla = (semilla * 48271) % 2147483647) - 1) / 2147483646
const campana = (h: number) => (h > 6.4 && h < 18.4 ? Math.sin((Math.PI * (h - 6.4)) / 12) ** 1.4 : 0)
/** Integral de la campana en horas. */
const HORAS_SOL = Array.from({ length: 288 }, (_, i) => campana(i / 12)).reduce((a, b) => a + b, 0) / 12
const r3 = (x: number) => Math.round(x * 1000) / 1000

export function* generar(casa: Casa, desde: Date, hasta: Date) {
  const dado = azar(casa.semilla)
  let soc = 60, dia = '', nubes = 1
  let hoy = { pv: 0, carga: 0, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0 }
  for (let t = Math.ceil(desde.getTime() / CUBO_MS) * CUBO_MS; t < hasta.getTime(); t += CUBO_MS) {
    const ts = new Date(t)
    const d = diaLocal(ts, casa.zona)
    if (d !== dia) {
      dia = d
      nubes = 0.82 + dado() * 0.3
      hoy = { pv: 0, carga: 0, importada: 0, exportada: 0, cargaBateria: 0, descargaBateria: 0 }
    }
    const h = horaDelDia(ts, casa.zona)
    const pico = (esperadoDia(d, { grupos: casa.strings, zona: casa }) * 1000) / HORAS_SOL
    const pv = Math.round(pico * campana(h) * casa.rendimiento * nubes * (0.92 + dado() * 0.16))
    const carga = Math.round(casa.base * (1 + (h > 18 && h < 23 ? 3 : h > 12 && h < 16 ? 1.6 : h < 6 ? 1.2 : 0.4)) * (0.85 + dado() * 0.3))
    let bateria = 0
    if (casa.bateriaKwh) {
      const sobra = pv - carga
      if (sobra > 0 && soc < 100) bateria = -Math.min(sobra, 6000, ((100 - soc) / 100) * casa.bateriaKwh * 12_000)
      else if (sobra < 0 && soc > 25) bateria = Math.min(-sobra, 6000)
      soc = Math.min(100, Math.max(0, soc - (bateria / 12 / (casa.bateriaKwh * 1000)) * 100))
    }
    bateria = Math.round(bateria)
    const red = carga - pv - bateria
    hoy.pv += pv / 12_000
    hoy.carga += carga / 12_000
    hoy.importada += Math.max(red, 0) / 12_000
    hoy.exportada += Math.max(-red, 0) / 12_000
    hoy.cargaBateria += Math.max(-bateria, 0) / 12_000
    hoy.descargaBateria += Math.max(bateria, 0) / 12_000
    const valores: Record<string, number> = { 'pv.potencia': pv, 'carga.potencia': carga, 'red.potencia': red, 'red.tension': 122 }
    for (const [k, v] of Object.entries(hoy)) {
      if (casa.bateriaKwh || !k.endsWith('Bateria')) valores[`energia.hoy.${k}`] = r3(v)
    }
    if (casa.bateriaKwh) Object.assign(valores, { 'bateria.potencia': bateria, 'bateria.soc': Math.round(soc), 'bateria.soh': 99 })
    yield { tipo: 'punto' as const, ts: ts.toISOString(), valores }
  }
}
