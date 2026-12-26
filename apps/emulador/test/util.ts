import { describe, expect, it } from 'vitest'
import type { Registro } from '@electsun/contratos'
import { cargarLugares, cargarPlantas, ConfigPlanta, RUTA_PLANTAS } from '../src/config.ts'
import { Planta, type Falla, type Foto } from '../src/planta.ts'
import { deFecha } from '../src/tiempo.ts'

export const PLANTAS = cargarPlantas(new URL('../plantas.json', import.meta.url))
export const config = (nombre: string, cambios: Partial<ConfigPlanta> = {}): ConfigPlanta => ({ ...PLANTAS.find((p) => p.nombre === nombre)!, ...cambios })
export const NOMBRES = PLANTAS.map((p) => p.nombre)

/** Una planta llevada a una hora local, con cielo despejado y sin apagones salvo que se pidan. */
export function plantaEn(nombre: string, fecha: string, hora: number, { nubes = 0, fallas = [] as Falla[], ...cambios }: { nubes?: number | null; fallas?: Falla[] } & Partial<ConfigPlanta> = {}): Planta {
  const t = deFecha(fecha)
  const p = new Planta(config(nombre, { instalada: new Date((t - 86400 - 4 * 3600) * 1000).toISOString().slice(0, 10), apagonesPorDia: 0, ...cambios }))
  p.avanzar(t + 60, 60)
  p.control.nubes = nubes
  p.control.fallas = new Set(fallas)
  p.avanzar(t + hora * 3600 - 900, 60)
  p.avanzar(t + hora * 3600, 1)
  return p
}
/** El WeCo XTS de la villa, sin fecha de instalación: la pone `plantaEn`. */
export const XTS = (() => { const { instalada: _, ...c } = cargarLugares(RUTA_PLANTAS).flat().find((x) => x.inversor.gemelo)!; return c })()
export const perdido = (f: Foto) => f.perdidas.seguidor + f.perdidas.conversion + f.perdidas.propio + f.perdidas.bateria

/** Un año con apagones y cada falla, comprobando el balance en cada paso. Cada planta va en su archivo para que corran a la vez. */
const FALLA_DEL_MES: Record<number, Falla[]> = { 2: ['string_caido'], 4: ['aislamiento'], 6: ['sobretemperatura'], 8: ['bms_sin_comunicacion'], 10: ['panel_sucio'] }

export const unAnio = (nombre: string) => describe(`un año de ${nombre}`, () => {
  it('con apagones y cada falla dos días, la energía cuadra en cada paso y en el total', () => {
    const p = new Planta(config(nombre, { instalada: '2025-01-01', apagonesPorDia: 0.8 }))
    const guardado = p.energiaBateria()
    let perdidas = 0, peorPaso = 0, peorDia = 0, sinRed = 0, malos = 0, antes = guardado
    const dias: number[] = []
    let hoy = 0
    const total = { ...p.estado.total }
    for (let i = 0; i < 365 * 1440; i++) {
      const mes = Math.floor(i / 43800), dia = Math.floor(i / 1440) % 30
      p.control.fallas = new Set(dia > 3 && dia < 6 ? FALLA_DEL_MES[mes] ?? [] : [])
      const errorDia = Math.abs(p.errorBalance())
      const f = p.paso(60)
      const { hoy: h, bateria: b, total: T } = p.estado
      if (h.pv < hoy) { dias.push(hoy / p.kwp); peorDia = Math.max(peorDia, errorDia) }
      hoy = h.pv
      const ahora = p.energiaBateria()
      const residuo = f.pvW + f.redW - f.cargaW - perdido(f) - (ahora - antes) * 60000
      antes = ahora
      peorPaso = Math.max(peorPaso, Math.abs(residuo) / Math.max(500, f.pvW + Math.abs(f.redW) + Math.abs(f.pila?.p ?? 0)))
      perdidas += perdido(f) / 60000
      if (!f.red.presente) { sinRed++; if (f.redW !== 0 || f.red.tension !== 0) malos++ }
      if (f.sol.elevacion < -1 && f.pvW !== 0) malos++
      if (Object.values(f.perdidas).some((x) => x < -1e-6 || !Number.isFinite(x))) malos++
      if (b && (b.soc < p.config.bateria!.minimo - 1e-6 || b.soc > 1 || f.pila!.p > f.limites.descarga + 1 || -f.pila!.p > f.limites.carga + 1)) malos++
      if (f.inversorW > p.nominal + 1 || f.pv.some((s, k) => s.i > p.config.inversor.corrienteMpptA[k]! + 0.01)) malos++
      if (T.pv < total.pv || T.importada < total.importada || T.exportada < total.exportada || T.carga < total.carga) malos++
      Object.assign(total, T)
    }
    const T = p.estado.total
    const movido = T.pv + T.importada
    const error = movido - T.exportada - T.carga - perdidas - (p.energiaBateria() - guardado)
    expect(malos).toBe(0)
    expect(sinRed / 60).toBeGreaterThan(100)
    expect(peorPaso).toBeLessThan(0.01)
    expect(peorDia).toBeLessThan(0.02)
    expect(Math.abs(error) / movido).toBeLessThan(0.0005)
    const especifica = T.pv / p.kwp
    dias.sort((a, b) => a - b)
    const mediana = dias[Math.floor(dias.length / 2)]!
    console.log(`${nombre}: ${especifica.toFixed(0)} kWh/kWp·año, día mediano ${mediana.toFixed(2)}, máximo ${dias.at(-1)!.toFixed(2)}; error ${(error / movido * 1e6).toFixed(0)} ppm; peor paso ${(peorPaso * 100).toFixed(3)} %; peor día ${(peorDia * 1000).toFixed(1)} Wh`)
    expect(especifica).toBeGreaterThan(1250)
    expect(especifica).toBeLessThan(1650)
    expect(mediana).toBeGreaterThan(3.7)
    expect(mediana).toBeLessThan(5)
    expect(dias.at(-1)!).toBeLessThan(6.1)
  }, 60_000)
})

/** Decodificador de pruebas, escrito aparte del codificador y del paquete modbus. */
export function leerRegistro(r: Registro, w: number[]): number | string | null {
  const b = Buffer.alloc(w.length * 2)
  w.forEach((x, i) => b.writeUInt16BE(x, i * 2))
  if (r.tipo === 'ascii') { if (r.byte === 'intercambiado') b.swap16(); return b.toString('latin1').replace(/\0+$/, '') }
  const le = () => { const c = Buffer.from([b[2]!, b[3]!, b[0]!, b[1]!]); return c }
  const n = {
    u8: () => b[r.byte === 'alto' ? 0 : 1]!, s8: () => b.readInt8(r.byte === 'alto' ? 0 : 1), u16: () => b.readUInt16BE(), bits: () => b.readUInt16BE(), s16: () => b.readInt16BE(),
    u32be: () => b.readUInt32BE(), s32be: () => b.readInt32BE(), u32le: () => le().readUInt32BE(), s32le: () => le().readInt32BE(),
  }[r.tipo]()
  return r.ausente.includes(n) ? null : n * r.escala + r.desplazamiento
}
