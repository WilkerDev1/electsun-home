import { useMemo, useSyncExternalStore } from 'react'
import { usar } from '../../contexto'
import type { Vivo } from '../../datos/inicio.ts'
import { lee, oye } from '../../datos/negocio.ts'
import { cotizacionesDe, dinero, facturasDe, vistaVisitas, type CotizacionC, type FacturaC, type VistaVisitas } from '../../datos/papeles.ts'

/** Los papeles de esta casa tal como están ahora: los leen el inicio, el menú y sus pantallas, y así dicen lo mismo. */
export function usePapeles(): { visitas: VistaVisitas; cotizaciones: CotizacionC[]; facturas: FacturaC[] } {
  const { sistema: s, ahora } = usar(), S = useSyncExternalStore(oye, lee), H = Math.floor(ahora * 4) / 4
  return useMemo(() => ({ visitas: vistaVisitas(s, S, H), cotizaciones: cotizacionesDe(s, S, H), facturas: facturasDe(s, S) }), [s, S, H])
}
const debenDe = (F: FacturaC[]) => F.filter((f) => f.estado === 'pendiente')
export function useVivo(): Vivo {
  const P = usePapeles(); return useMemo(() => {
    const c = P.cotizaciones.find((q) => q.pide), v = P.visitas.proximas[0], D = debenDe(P.facturas), m = D[0]?.moneda
    return { cotizacion: c ? { id: c.id, t: c.motivo, v: dinero(c.total, c.moneda) } : null, visita: v ? { t: `${v.largo}${v.dicho ? `, ${v.dicho}` : ''}`, d: `${v.que} con ${v.tecnico}`, confirma: v.estado === 'confirmar' } : null, debe: D.length ? { t: D.length === 1 ? D[0]!.concepto : `${D.length} facturas`, v: dinero(D.filter((f) => f.moneda === m).reduce((a, f) => a + f.total, 0), m), id: D.length === 1 ? D[0]!.id : undefined } : null }
  }, [P])
}
/** Lo que espera algo del cliente, por sección. Es lo único que cuenta el menú. */
export function useCuentasCliente(): Record<string, number> { const P = usePapeles(); return { visitas: P.visitas.proximas.filter((v) => v.estado === 'confirmar').length, cotizaciones: P.cotizaciones.filter((q) => q.pide).length, facturas: debenDe(P.facturas).length } }
