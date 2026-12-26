import { useCallback, useState, type KeyboardEvent, type PointerEvent, type PropsWithChildren, type ReactNode } from 'react'
import { Boton } from '../ui/piezas'

export interface SitioCable { donde: 'lado' | 'bajo'; ancho: number; alto: number; cambiar: (x: Partial<{ donde: 'lado' | 'bajo'; ancho: number; alto: number }>) => void }
const DONDE = 'consola.panel'
/** Dónde y de qué tamaño dejó cada uno el panel del cable. */
export function useSitioCable(): SitioCable {
  const [s, poner] = useState<Omit<SitioCable, 'cambiar'>>(() => { try { return { donde: 'lado', ancho: 460, alto: 380, ...(JSON.parse(localStorage.getItem(DONDE) ?? '{}') as object) } } catch { return { donde: 'lado', ancho: 460, alto: 380 } } })
  const cambiar = useCallback((x: Partial<SitioCable>) => poner((a) => {
    const b = { ...a, ...x }
    // La planta no baja de lo que necesita para verse entera.
    b.ancho = Math.round(Math.max(380, Math.min(innerWidth - 900 > 380 ? innerWidth - 900 : 460, 760, b.ancho))); b.alto = Math.round(Math.max(280, Math.min(innerHeight * 0.62, b.alto)))
    localStorage.setItem(DONDE, JSON.stringify(b))
    return b
  }), [])
  return { ...s, cambiar }
}

/** El cable en pantalla ancha: a un lado o debajo, del tamaño que se quiera. La planta sigue viva al lado. */
export function PanelCable({ titulo = 'Cable', sitio: s, extra, alCerrar, children }: PropsWithChildren<{ titulo?: string; sitio: SitioCable; extra?: ReactNode; alCerrar: () => void }>) {
  const lado = s.donde === 'lado', valor = lado ? s.ancho : s.alto
  const mueve = (e: PointerEvent<HTMLElement>) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) s.cambiar(lado ? { ancho: innerWidth - e.clientX } : { alto: innerHeight - e.clientY }) }
  const tecla = (e: KeyboardEvent) => { const p = lado ? { ArrowLeft: 24, ArrowRight: -24 }[e.key] : { ArrowUp: 24, ArrowDown: -24 }[e.key]; if (p) { e.preventDefault(); s.cambiar(lado ? { ancho: valor + p } : { alto: valor + p }) } }
  return (
    <aside className="panel-cable" data-donde={s.donde} style={lado ? { width: s.ancho } : { height: s.alto }} aria-label={titulo} onKeyDown={(e) => { if (e.key === 'Escape') alCerrar() }}>
      <div className="junta" role="separator" tabIndex={0} aria-orientation={lado ? 'vertical' : 'horizontal'} aria-label="Tamaño del panel" aria-valuenow={valor} aria-valuemin={lado ? 380 : 280} aria-valuemax={lado ? 760 : Math.round(innerHeight * 0.62)} onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={mueve} onKeyDown={tecla} />
      <header><h2>{titulo}</h2>{extra}<Boton n={lado ? 'bajo' : 'lado'} etiqueta={lado ? 'Ponerlo debajo' : 'Ponerlo al lado'} clase="claro chico" alTocar={() => s.cambiar({ donde: lado ? 'bajo' : 'lado' })} /><Boton n="cerrar" etiqueta="Cerrar el cable" clase="claro chico" alTocar={alCerrar} /></header>
      {children}
    </aside>
  )
}
