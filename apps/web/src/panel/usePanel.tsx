import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usarQuieto } from '../contexto'
import { apagadas, tarjetaApagada } from '../datos/funciones.ts'
import { useOrdenInicio } from '../datos/preferencias.ts'
import type { NombreIcono } from '../iconos'
import { mete, sanea, type Puesta, type Talla } from './rejilla.ts'

/** Lo que recibe una tarjeta para pintarse: sus píxeles y qué talla es, de menor a mayor. */
export interface Medida { w: number; h: number; t: number }
export interface Tarjeta { id: string; nombre: string; n: NombreIcono; grupo: string; tallas: readonly Talla[]; pinta: (m: Medida) => ReactNode }
const igual = (a: Puesta[], b: Puesta[]) => a.length === b.length && a.every((x, i) => x.id === b[i]!.id && x.t === b[i]!.t)

/**
 * El panel de un papel: qué tarjetas hay, en qué orden y de qué talla. Cada cambio se guarda solo y se puede deshacer.
 * Se guarda en la cuenta de la persona, con copia en el aparato. Si nadie ha tocado nada, manda la composición de fábrica.
 */
export function usePanel(todas: Tarjeta[], fabrica: Puesta[]) {
  // Lo de una función apagada no está: ni puesto ni para añadir. Su sitio guardado vuelve al encenderla.
  const fuera = apagadas(), tarjetas = useMemo(() => todas.filter((t) => !tarjetaApagada(t.id)), [todas, fuera])
  const { papel, avisar } = usarQuieto(), T = useMemo(() => new Map(tarjetas.map((t) => [t.id, t])), [tarjetas]), tallas = useMemo(() => new Map(tarjetas.map((t) => [t.id, t.tallas as Talla[]])), [tarjetas])
  const base = useMemo(() => { const v = new URLSearchParams(location.search).get('todas'); return v === null ? fabrica.filter((q) => T.has(q.id)) : tarjetas.map((q) => ({ id: q.id, t: Math.min(+v, q.tallas.length - 1) })) }, [fabrica, T]) // `todas=1`: cada tarjeta en esa talla, para revisarlas
  const [guardado, ponGuardado] = useOrdenInicio(papel), propio = useMemo(() => sanea(guardado, tallas), [guardado, tallas]), [editando, editar] = useState(() => new URLSearchParams(location.search).get('personalizar') === '1')
  // Una tarjeta que hoy no aplica (sin batería, sin calle) se queda guardada y vuelve cuando aplique.
  const L = useMemo(() => (propio ?? base).filter((q) => T.has(q.id)), [propio, base, T]), atras = useRef<Puesta[][]>([]), alante = useRef<Puesta[][]>([]), [, latir] = useState(0)
  const guarda = (v: Puesta[]) => ponGuardado(igual(v, base) ? null : v)
  const cambia = useCallback((v: Puesta[]) => { if (igual(v, L)) return; atras.current.push(L); alante.current = []; guarda(v); latir((n) => n + 1) }, [L, base, papel])
  const salta = (de: typeof atras, a: typeof atras) => { const v = de.current.pop(); if (!v) return; a.current.push(L); guarda(v); latir((n) => n + 1) }
  const P = {
    T, L, editando, base, deFabrica: igual(L, base), puedeAtras: atras.current.length > 0, puedeAlante: alante.current.length > 0, libres: tarjetas.filter((t) => !L.some((q) => q.id === t.id)), cambia,
    editar: (v: boolean) => { if (v) { atras.current = []; alante.current = [] } editar(v) },
    deshacer: () => salta(atras, alante), rehacer: () => salta(alante, atras), original: () => { cambia(base); avisar('Como venía de fábrica') },
    quitar: (id: string) => cambia(L.filter((q) => q.id !== id)), talla: (id: string, t: number) => cambia(L.map((q) => (q.id === id ? { id, t } : q))), poner: (id: string, i: number, t = 0) => cambia(mete(L.filter((q) => q.id !== id), i, { id, t })),
  }
  const ref = useRef(P); ref.current = P
  useEffect(() => { if (!editando) return
    const f = (e: KeyboardEvent) => { if ((e.target as Element).matches('input, textarea')) return; const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z'; if (z) { e.preventDefault(); e.shiftKey ? ref.current.rehacer() : ref.current.deshacer() } else if (e.key === 'Escape' && !e.defaultPrevented) ref.current.editar(false) }
    document.documentElement.dataset.personaliza = 'si'; addEventListener('keydown', f); return () => { delete document.documentElement.dataset.personaliza; removeEventListener('keydown', f) } }, [editando])
  return P
}
export type PanelVivo = ReturnType<typeof usePanel>
