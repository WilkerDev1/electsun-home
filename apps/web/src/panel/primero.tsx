import { useMemo } from 'react'
import { usarQuieto } from '../contexto'
import { quieto } from '../movimiento'
import { BotonIcono } from '../ui/base'
import { useGuardado } from './guardado'

/** Las secciones que cada quien quiere ver primero en la ficha de un sistema. Vale para todos los sistemas; el diagrama no se mueve. */
export function usePrimero<T extends string>(L: readonly T[]): [T[], T[]] {
  const { papel } = usarQuieto(), [g] = useGuardado<string[]>(`primero-${papel}`), k = JSON.stringify(g)
  return useMemo(() => { const F = (Array.isArray(g) ? g : []).filter((q): q is T => L.includes(q as T)); return [[...F, ...L.filter((q) => !F.includes(q))], F] }, [L, k]) // eslint-disable-line
}
/** La chincheta de un título: pone la sección justo debajo del diagrama, o la devuelve a su sitio. */
export function Chincheta({ id, nombre }: { id: string; nombre: string }) {
  const { papel, avisar } = usarQuieto(), [g, guarda] = useGuardado<string[]>(`primero-${papel}`), F = Array.isArray(g) ? g : [], on = F.includes(id)
  const toca = () => { guarda(on ? (F.length > 1 ? F.filter((q) => q !== id) : null) : [...F, id]); avisar(on ? `${nombre}, a su sitio de siempre` : `${nombre}, primero en todos los sistemas`, () => guarda(F.length ? F : null)); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' }))) }
  return <BotonIcono n="chincheta" nombre={on ? `Quitar ${nombre} de lo primero` : `Ver ${nombre} primero`} chico className="chin" aria-pressed={on} onClick={toca} />
}
