import type { EquipoCatalogo } from '@electsun/catalogo'
import { acotar } from './azar.ts'

/** Tensión en reposo de una celda LFP según su carga: codo abajo, meseta casi plana y subida al final.
 * Valores típicos de celdas prismáticas, de elaboración propia: la ficha de la batería no trae curva. Libre Solar da unos 30 mV menos en la meseta. */
const OCV: readonly (readonly [number, number])[] = [
  [0, 2.8], [0.02, 3.0], [0.05, 3.13], [0.1, 3.205], [0.15, 3.23], [0.2, 3.252], [0.3, 3.281], [0.4, 3.293], [0.5, 3.298],
  [0.6, 3.31], [0.7, 3.331], [0.8, 3.334], [0.9, 3.337], [0.95, 3.342], [0.98, 3.36], [1, 3.42],
]
const AREA = OCV.reduce<number[]>((s, p, i) => { const a = OCV[i - 1]; s.push(a ? s[i - 1]! + (p[0] - a[0]) * (p[1] + a[1]) / 2 : 0); return s }, [])
const tramo = (soc: number) => { let i = 1; while (i < OCV.length - 1 && soc > OCV[i]![0]) i++; return i }

export function ocvCelda(soc: number): number {
  const i = tramo(soc)
  const [x0, y0] = OCV[i - 1]!
  const [x1, y1] = OCV[i]!
  return y0 + (y1 - y0) * (acotar(soc, 0, 1) - x0) / (x1 - x0)
}

export interface FichaBateria { celdas: number; ah: number; kwh: number; iCarga: number; iDescarga: number; ciclosVida: number; r: number }

/** La resistencia no viene en la ficha: 0,25 mΩ por celda de 314 Ah con sus uniones, más 2 mΩ de cables, y crece al bajar la capacidad. */
export function fichaBateria(e: EquipoCatalogo, cantidad: number, tope = Infinity): FichaBateria {
  const kwh = (e.capacityKWh ?? 0) * cantidad
  const celdas = Math.round((e.voltageV ?? 51.2) / 3.2)
  if (!kwh) throw new Error(`${e.id}: falta la capacidad en el catálogo`)
  const ah = kwh * 1000 / (celdas * 3.2)
  const iCarga = (e.maxChargeCurrentA ?? ah * 0.5) * cantidad
  const iDescarga = ((e.maxDischargeCurrentA as number | undefined) ?? iCarga / cantidad) * cantidad
  return { celdas, ah, kwh, iCarga: Math.min(tope, iCarga), iDescarga: Math.min(tope, iDescarga), ciclosVida: e.cycles ?? 6000, r: celdas * 0.00025 * 314 / ah + 0.002 }
}

export interface EstadoBateria { soc: number; soh: number; ciclos: number; temperatura: number }
export const bateriaNueva = (soc: number, temperatura: number): EstadoBateria => ({ soc, soh: 1, ciclos: 0, temperatura })

const capacidad = (f: FichaBateria, b: EstadoBateria) => f.ah * b.soh

/** kWh guardados: carga por la tensión en reposo, integrada desde vacío. */
export function energiaGuardada(f: FichaBateria, b: EstadoBateria): number {
  const i = tramo(b.soc)
  const [x0, y0] = OCV[i - 1]!
  return capacidad(f, b) * f.celdas * (AREA[i - 1]! + (b.soc - x0) * (y0 + ocvCelda(b.soc)) / 2) / 1000
}

/** Potencia máxima en bornes (W, ambas positivas) sin pasar de los límites del BMS ni del SOC en este paso. */
export function limites(f: FichaBateria, b: EstadoBateria, piso: number, dt: number): { carga: number; descarga: number } {
  const ocv = ocvCelda(b.soc) * f.celdas
  const cap = capacidad(f, b)
  const calor = acotar((55 - b.temperatura) / 10, 0, 1)
  const frio = acotar(b.temperatura / 10, 0, 1)
  const llena = b.soc < 0.93 ? 1 : 0.04 + 0.96 * ((1 - b.soc) / 0.07) ** 1.2
  const iC = Math.max(0, Math.min(f.iCarga * llena * calor * frio, (3.5 * f.celdas - ocv) / f.r, (1 - b.soc) * cap * 3600 / dt))
  const vacia = acotar((b.soc - piso) / 0.02, 0, 1)
  const iD = Math.max(0, Math.min(f.iDescarga * vacia * calor, (b.soc - piso) * cap * 3600 / dt))
  return { carga: iC * (ocv + iC * f.r), descarga: iD * (ocv - iD * f.r) }
}

export interface Pila { v: number; i: number; p: number; celdaMax: number; celdaMin: number; perdida: number }

/** Lo que le pasa por dentro. `pareja`: celdas tan iguales como las del equipo medido (1 mV en reposo). */
export interface Dentro { pareja?: boolean; celdaFloja?: boolean; caliente?: boolean }
/** SOC con el que una LFP en reposo está en 2,97 V por celda: los 47,5 V a los que corta la batería medida. */
export const SOC_CORTE = 0.017
/** Lo que pide el BMS medido, por celda: 58,4 y 47,5 V en una de 16. */
export const CELDA_TOPE = 3.65, CELDA_CORTE = 47.5 / 16
export const CALIENTE_C = 50

/** Mueve `p` W en bornes (positivo descarga) durante `dt` s y actualiza la batería. */
export function mover(f: FichaBateria, b: EstadoBateria, p: number, dt: number, ambiente: number, dentro: Dentro = {}): Pila {
  const cap = capacidad(f, b)
  // Dos vueltas: la segunda usa la tensión a mitad de paso, para que la energía cuadre aun en el codo de la curva.
  let medio = b.soc
  let i = 0
  let ocv = 0
  for (let k = 0; k < 3; k++) {
    ocv = ocvCelda(medio) * f.celdas
    i = p === 0 ? 0 : (ocv - Math.sqrt(Math.max(0, ocv * ocv - 4 * f.r * p))) / (2 * f.r)
    medio = b.soc - i * dt / 3600 / cap / 2
  }
  b.soc = acotar(b.soc - i * dt / 3600 / cap, 0, 1)
  const perdida = i * i * f.r
  const ah = Math.abs(i) * dt / 3600
  b.ciclos += ah / (2 * f.ah)
  // 80 % de salud al agotar los ciclos de la ficha, más 1 % al año por calendario; el calor lo acelera.
  const calor = 2 ** ((b.temperatura - 27) / 12)
  b.soh = Math.max(0.5, b.soh - (0.2 / f.ciclosVida * ah / (2 * f.ah) + 0.01 * dt / 31_557_600) * calor)
  const meta = dentro.caliente ? 58 : ambiente + perdida * 0.09
  // Una avería la calienta en minutos; y muy por encima de lo que toca, también suelta el calor antes.
  b.temperatura += (meta - b.temperatura) * (1 - Math.exp(-dt / (dentro.caliente ? 60 : b.temperatura > meta + 12 ? 1200 : 10800)))
  const v = ocv - i * f.r
  // Las celdas apenas se separan en la meseta y se abren en los extremos.
  const c = Math.abs(i) / f.ah
  const desbalance = dentro.pareja ? 0.001 + 0.03 * c + (i < 0 ? 0.012 * acotar((b.soc - 0.97) / 0.03, 0, 1) : 0) : 0.003 + 0.028 * acotar((b.soc - 0.93) / 0.07, 0, 1) ** 2 + 0.04 * acotar((0.12 - b.soc) / 0.12, 0, 1) + Math.abs(i) / f.ah * 0.008 + 0.01 * (1 - b.soh)
  const media = v / f.celdas
  let celdaMax = media + desbalance * 0.45, celdaMin = media - desbalance * 0.55
  // Una celda con menos capacidad y más resistencia: se queda atrás al descargar y se adelanta al cargar. Cuánto, supuesto.
  if (dentro.celdaFloja) { if (i < 0) celdaMax += 0.03 + 0.25 * c; else celdaMin -= 0.045 + 0.35 * c + 0.15 * acotar((0.3 - b.soc) / 0.3, 0, 1) }
  return { v, i, p, celdaMax, celdaMin, perdida }
}
