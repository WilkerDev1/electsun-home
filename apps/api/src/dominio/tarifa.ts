/** La tarifa de la luz con su fuente: un ahorro en pesos solo sale de una tarifa que alguien dijo. */
import type { Api } from '@electsun/contratos'

type Guardada = { tarifaKwh: number | null; tarifaFuente: Api.FuenteTarifa | null }

/** El precio que sirve para calcular. Uno guardado sin saber de quién viene no sirve, y con los tramos de su distribuidora mandan ellos. */
export const tarifaDe = (s: Guardada & { facturaLuz?: unknown }): number | null => (s.tarifaFuente && !s.facturaLuz ? s.tarifaKwh : null)

/** Cómo queda al anotarla. Repetir la misma sin nota conserva la que tenía; `null` borra las dos. */
export function anotarTarifa(antes: Guardada, rol: Api.Rol, hoy: string, tarifaKwh: number | null, nota?: string): Guardada {
  if (tarifaKwh === null) return { tarifaKwh, tarifaFuente: null }
  const conserva = antes.tarifaKwh === tarifaKwh ? (antes.tarifaFuente?.nota ?? null) : null
  return { tarifaKwh, tarifaFuente: { quien: rol === 'cliente' ? 'cliente' : 'oficina', nota: nota ?? conserva, anotada: hoy } }
}
