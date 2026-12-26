/** Lo que la agenda añade a cada visita: cuánto dura si nadie lo dijo, y lo lejos que queda de la anterior. */
import type { Api } from '@electsun/contratos'
import { redondo } from './dato.ts'
import { diaLocal } from './tiempo.ts'

export const DURACION_MIN: Record<Api.VisitaResumen['tipo'], number> = { preventiva: 90, correctiva: 120, puesta_en_marcha: 240 }

/** Por las calles se anda más que en línea recta. Es una aproximación y se marca como estimada: no hay rutas ni tiempos de viaje. */
export const FACTOR_CALLE = 1.3

export interface Lugar { latitud: number; longitud: number; zonaHoraria: string }

export function distanciaKm(a: Pick<Lugar, 'latitud' | 'longitud'>, b: Pick<Lugar, 'latitud' | 'longitud'>): number {
  const rad = (g: number) => (g * Math.PI) / 180
  const x = Math.sin(rad(b.latitud - a.latitud) / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(rad(b.longitud - a.longitud) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(x))
}

/** `lista` en el orden de la agenda. Cada técnico lleva su recorrido de cada día. */
export function conTramos(lista: Api.VisitaResumen[], lugarDe: (sistemaId: string) => Lugar | undefined): Api.VisitaResumen[] {
  const anterior = new Map<string, Api.VisitaResumen>()
  return lista.map((v) => {
    const aqui = lugarDe(v.sistemaId)
    if (!v.tecnicoId || !aqui) return { ...v, tramo: null }
    const clave = `${v.tecnicoId}|${diaLocal(new Date(v.programada), aqui.zonaHoraria)}`
    const antes = anterior.get(clave)
    anterior.set(clave, v)
    const alli = antes && lugarDe(antes.sistemaId)
    return { ...v, tramo: antes && alli ? { desdeVisitaId: antes.id, km: redondo(distanciaKm(alli, aqui) * FACTOR_CALLE, 1), estimado: true as const } : null }
  })
}
