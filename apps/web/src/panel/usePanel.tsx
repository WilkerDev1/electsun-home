import { useMemo, useState, type ReactNode } from 'react'
import type { ConfigGrafica } from '@electsun/vistas'
import { usarQuieto } from '../contexto'
import type { NombreIcono } from '../iconos'
import { mete, type Puesta, type Talla } from './rejilla.ts'
import { tarjetaDe } from '@electsun/vistas'
import type { Editor } from './useEditor'

/** Lo que recibe una tarjeta para pintarse: sus píxeles y qué talla es, de menor a mayor. En las gráficas propias, qué miden. */
interface Medida { w: number; h: number; t: number; config?: ConfigGrafica }
export interface Tarjeta { id: string; nombre: string; n: NombreIcono; grupo: string; tallas: readonly Talla[]; pinta: (m: Medida) => ReactNode; /** Lo que mide: se cambia al personalizar. */ config?: ConfigGrafica }

/** El tablero de un papel: las tarjetas que sabe pintar, puestas donde dice `useEditor`, con su talla. */
export function usePanel(todas: Tarjeta[], E: Editor) {
  const { avisar } = usarQuieto(), D = useMemo(() => new Map(todas.map((t) => [t.id, t])), [todas]), clave = JSON.stringify(E.cartas.map((q) => [q.id, q.t, q.config])), [ajusta, ajustar] = useState<string | null>(null)
  const revisa = new URLSearchParams(location.search).get('todas') // `todas=1`: cada tarjeta en esa talla, para revisarlas
  const [T, L] = useMemo(() => {
    const T = new Map(D), L = revisa !== null ? todas.map((q) => ({ id: q.id, t: Math.min(+revisa, q.tallas.length - 1) })) : E.cartas.flatMap((q): Puesta[] => { const x = D.get(q.tarjeta); if (!x) return []; if (q.config) { const c = q.config; T.set(q.id, { ...x, id: q.id, config: c, pinta: (m) => x.pinta({ ...m, config: c }) }) } return [{ id: q.id, t: Math.min(q.t, x.tallas.length - 1) }] })
    return [T, L] as const
  }, [D, clave, revisa]) // eslint-disable-line -- por lo que dicen las cartas
  const cambia = (v: Puesta[]) => { if (v.length !== L.length || v.some((x, i) => x.id !== L[i]!.id || x.t !== L[i]!.t)) E.ponOrden(v) }
  return {
    E, T, L, cambia, ajusta, ajustar, configurar: E.configurar, editando: E.editando, editar: E.editar, deFabrica: E.deFabrica, puedeAtras: E.puedeAtras, puedeAlante: E.puedeAlante, deshacer: E.deshacer, rehacer: E.rehacer,
    libres: E.libres.flatMap((id) => D.get(id) ?? []), original: () => { E.original(); avisar('Como venía', E.deshacer) }, quitar: E.quitar,
    talla: (id: string, t: number) => cambia(L.map((q) => (q.id === id ? { id, t } : q))),
    /** Moverla o añadirla. Una gráfica nueva sin decir qué mide lo pregunta. */
    poner: (id: string, i: number, t = 0, config?: ConfigGrafica): string => { if (L.some((q) => q.id === id)) { cambia(mete(L.filter((q) => q.id !== id), i, { id, t })); return id } const n = E.anadir(id, i, t, config); if (!config && tarjetaDe(n)?.config) ajustar(n); return n },
  }
}
export type PanelVivo = ReturnType<typeof usePanel>
