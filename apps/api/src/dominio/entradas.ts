/**
 * Las entradas (MPPT) del inversor que tienen strings: es lo que el equipo mide de verdad. Dos strings en la misma entrada
 * se ven como uno, y una entrada sin strings marca cero sin que le pase nada.
 */
import type { Perfil } from '../consultas/equipos.ts'

/** El aviso de un grupo de paneles anotado del que no se ha leído nada nunca. Es para Electsun: al cliente no se le enseña. */
export const GRUPO_SIN_VER = 'grupo_sin_ver'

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
    // Cada string, con la ficha de sus propios paneles.
    const fichas = suyos.map((s) => ({ enSerie: s.enSerie, ficha: p.equipos.find((e) => e.id === s.panelId)?.ficha }))
    return {
      mppt, ids: suyos.map((s) => s.id), nombre: suyos.map((s) => s.nombre).join(' y '),
      paneles: suyos.reduce((a, s) => a + s.enSerie, 0), wp: suyos.reduce((a, s) => a + s.wp, 0),
      grupo: `g${grupos.indexOf(forma) + 1}`, panelId: suyos[0]!.panelId,
      vocV: fichas.every((x) => x.ficha?.voc) ? Math.round(Math.max(...fichas.map((x) => x.ficha!.voc! * x.enSerie))) : null,
      // En paralelo, las corrientes se suman.
      iscA: fichas.every((x) => x.ficha?.isc) ? Math.round(fichas.reduce((a, x) => a + x.ficha!.isc!, 0) * 100) / 100 : null,
    }
  })
}

/** Corriente de una entrada entre las medidas de un momento. */
export const corriente = (v: Record<string, unknown>, mppt: number): number | null => {
  const x = v[`pv.${mppt}.corriente`]
  return typeof x === 'number' ? x : null
}

/** Menos que esto en una entrada vacía es ruido: un solo panel ya pasa. */
export const TENSION_VIVA = 30
export const CORRIENTE_VIVA = 0.5
/** Hay algo conectado: corriente, o al menos la tensión de unos paneles. */
export const daAlgo = (v: Record<string, unknown>, mppt: number): boolean =>
  (corriente(v, mppt) ?? 0) >= CORRIENTE_VIVA || Number(v[`pv.${mppt}.tension`] ?? 0) >= TENSION_VIVA

/** Las que no dan corriente mientras otra sí. Con todas a cero es de noche y no se señala a ninguna. */
export function muertas(v: Record<string, unknown>, mppts: number[]): number[] {
  if (!mppts.some((m) => (corriente(v, m) ?? 0) >= 1)) return []
  return mppts.filter((m) => { const a = corriente(v, m); return a !== null && a < 0.1 })
}

const NUMEROS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce']
const enLetra = (n: number) => NUMEROS[n] ?? String(n)

/** Lo anotado frente a lo que se lee. `nunca`: las entradas de las que no ha llegado nada desde el primer día. */
export function textoGrupos(entradas: Entrada[], nunca: number[]): { titulo: string; detalle: string } {
  const faltan = entradas.filter((e) => nunca.includes(e.mppt)), vistas = entradas.length - faltan.length
  return {
    titulo: `Hay ${entradas.reduce((a, e) => a + e.paneles, 0)} paneles anotados y solo ${vistas === 1 ? 'se ve un grupo' : `se ven ${enLetra(vistas)} grupos`} de ${enLetra(entradas.length)}`,
    detalle: `${faltan.map((e) => `${e.nombre} (entrada ${e.mppt})`).join(', ')}: sin tensión ni corriente desde la primera lectura. Comprueba si está conectado o corrige lo anotado.`,
  }
}
