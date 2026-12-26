/**
 * Las entradas (MPPT) del inversor que tienen strings: es lo que el equipo mide de verdad. Dos strings en la misma entrada
 * se ven como uno, y una entrada sin strings marca cero sin que le pase nada.
 */
import type { Perfil } from '../consultas/equipos.ts'

export interface Entrada {
  mppt: number
  ids: string[]
  nombre: string
  paneles: number
  wp: number
  /** Las del mismo grupo tienen los mismos paneles en serie mirando al mismo sitio: se pueden comparar. */
  grupo: string
  panelId: string
  /** Tensión en vacío y corriente de cortocircuito que admite la ficha de sus paneles. */
  vocV: number | null
  iscA: number | null
}

export function entradasDe(p: Perfil): Entrada[] {
  const por = new Map<number, Perfil['strings']>()
  for (const s of p.strings) por.set(s.mppt, [...(por.get(s.mppt) ?? []), s])
  const grupos: string[] = []
  return [...por].sort(([a], [b]) => a - b).map(([mppt, suyos]) => {
    const forma = suyos.map((s) => `${s.catalogoId}×${s.enSerie}@${s.azimut}/${s.inclinacion}`).sort().join('+')
    if (!grupos.includes(forma)) grupos.push(forma)
    const panel = p.equipos.find((e) => e.id === suyos[0]!.panelId)?.ficha
    return {
      mppt, ids: suyos.map((s) => s.id), nombre: suyos.map((s) => s.nombre).join(' y '),
      paneles: suyos.reduce((a, s) => a + s.enSerie, 0), wp: suyos.reduce((a, s) => a + s.wp, 0),
      grupo: `g${grupos.indexOf(forma) + 1}`, panelId: suyos[0]!.panelId,
      vocV: panel?.voc ? Math.round(panel.voc * Math.max(...suyos.map((s) => s.enSerie))) : null,
      // En paralelo, las corrientes se suman.
      iscA: panel?.isc ? Math.round(panel.isc * suyos.length * 100) / 100 : null,
    }
  })
}

/** Corriente de una entrada entre las medidas de un momento. */
export const corriente = (v: Record<string, unknown>, mppt: number): number | null => {
  const x = v[`pv.${mppt}.corriente`]
  return typeof x === 'number' ? x : null
}

/** Las que no dan corriente mientras otra sí. Con todas a cero es de noche y no se señala a ninguna. */
export function muertas(v: Record<string, unknown>, mppts: number[]): number[] {
  if (!mppts.some((m) => (corriente(v, m) ?? 0) >= 1)) return []
  return mppts.filter((m) => { const a = corriente(v, m); return a !== null && a < 0.1 })
}
