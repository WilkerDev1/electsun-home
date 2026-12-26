/**
 * El clima de la demostración: las mismas nubes, temperatura y viento que simula el emulador, hora a hora, con su misma
 * cuenta y su misma semilla. Lo que se fuerce en la consola (las nubes) llega de su estado. Nada sale del servidor.
 */
import type { Api } from '@electsun/contratos'
import { posicionSol } from '@electsun/sol'
import { azar, ruido } from '../../../emulador/src/azar.ts'
import { clima, diaDeLluvia } from '../../../emulador/src/clima.ts'
import { diaLocal, horaLocal } from '../../../emulador/src/tiempo.ts'
import type { Ctx } from '../contexto.ts'
import { condicionDe, sensacion, type FuenteClima, type Lugar, type Tramo } from './comun.ts'

const HORA = 3_600_000
const r1 = (x: number) => Math.round(x * 10) / 10

/** Una hora simulada. `forzadas`: la nubosidad puesta a mano en la consola. */
export function horaEmulada({ zona, planta }: Lugar, ts: number, forzadas: number | null = null): Tramo {
  const t = ts / 1000 + 1800, semilla = planta.semilla
  const c = clima(semilla, t, forzadas), hora = horaLocal(t)
  const llueve = diaDeLluvia(semilla, diaLocal(t)) && c.nubes > 0.55 && azar(semilla, 120, Math.floor(t / 3600)) < (hora > 12 && hora < 19 ? 0.65 : 0.25)
  const lluvia = llueve ? r1(0.3 + 9 * azar(semilla, 121, Math.floor(t / 3600)) ** 2) : 0
  // El emulador no simula humedad: baja con el calor y sube con las nubes, como en la costa.
  const humedad = Math.round(Math.min(97, Math.max(48, 92 - (c.temperatura - 20) * 2.6 + c.nubes * 8 + (llueve ? 6 : 0))))
  const sol = posicionSol(ts + HORA / 2, zona.latitud, zona.longitud)
  return {
    ts, horas: 1,
    condicion: condicionDe(c.nubes, lluvia),
    temperaturaC: r1(c.temperatura), sensacionC: sensacion(c.temperatura, humedad, c.viento), humedadPct: humedad,
    // Los alisios: del este, algo del nordeste.
    vientoKmh: r1(c.viento * 3.6), vientoDesdeGrados: Math.round(80 + 35 * ruido(semilla, 122, t, 21_600)),
    nubes: Math.round(c.nubes * 100) / 100, lluviaMm: lluvia,
    uvDespejado: sol.altura <= 0 ? 0 : r1(12 * Math.sin((sol.altura * Math.PI) / 180) ** 2.2),
  }
}

export interface EstadoPlanta { ahora: number; nubes: number }
const vistos = new WeakMap<Ctx, Map<string, { cuando: number; estado: EstadoPlanta | null }>>()

/** La hora que simula el emulador y sus nubes de ahora. Nulo si no está en marcha. */
export async function estadoDePlanta(ctx: Ctx, planta: string): Promise<EstadoPlanta | null> {
  const mapa = vistos.get(ctx) ?? new Map()
  vistos.set(ctx, mapa)
  const antes = mapa.get(planta)
  if (antes && Math.abs(ctx.ahora().getTime() - antes.cuando) < 5000) return antes.estado
  const estado = await fetch(`${ctx.config.emuladorUrl}/plantas/${encodeURIComponent(planta)}`, { signal: AbortSignal.timeout(1500) })
    .then(async (res) => {
      const x = res.ok ? (await res.json()) as Partial<Api.EstadoEmulador> : null
      const ahora = Date.parse(x?.horaSimulada ?? '')
      return x && Number.isFinite(ahora) && typeof x.nubes === 'number' ? { ahora, nubes: x.nubes } : null
    }).catch(() => null)
  mapa.set(planta, { cuando: ctx.ahora().getTime(), estado })
  return estado
}

export const fuenteEmulador = (ctx: Ctx): FuenteClima => ({
  nombre: 'emulador',
  async tramos(lugar, desde, hasta) {
    const estado = lugar.planta.nombre ? await estadoDePlanta(ctx, lugar.planta.nombre) : null
    // Forzadas a mano: difieren de las que tocaban, y valen hasta la medianoche, como en el emulador.
    const forzadas = estado && Math.abs(estado.nubes - clima(lugar.planta.semilla, estado.ahora / 1000).nubes) > 0.05 ? estado.nubes : null
    const tramos: Tramo[] = []
    for (let ts = Math.floor(desde / HORA) * HORA; ts < hasta; ts += HORA) {
      const deHoy = !!estado && ts + HORA > estado.ahora && diaLocal(ts / 1000) === diaLocal(estado.ahora / 1000)
      tramos.push(horaEmulada(lugar, ts, deHoy ? forzadas : null))
    }
    return { fuente: 'emulador', obtenido: ctx.ahora().getTime(), atrasado: false, atribucion: null, tramos }
  },
})
