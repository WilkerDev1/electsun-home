/** Lo que se despliega de un botón: en el teléfono, una hoja que deja ver lo de detrás; con sitio, un panel pegado al botón. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../contexto'
import { Hoja, useAtrapa } from './Hoja'

interface Props { abierta: boolean; cerrar: () => void; ancla: RefObject<HTMLElement | null>; nombre: string; children: ReactNode; clase?: string }
export function Despliega(p: Props) {
  const { ancha } = usarQuieto(), volver = useRef(false)
  // El foco vuelve al botón: en algunos teléfonos tocarlo no se lo había dado.
  useEffect(() => { if (p.abierta) volver.current = true; else if (volver.current) { volver.current = false; requestAnimationFrame(() => p.ancla.current?.focus({ preventScroll: true })) } }, [p.abierta]) // eslint-disable-line
  return createPortal(ancha ? p.abierta && <Panel {...p} /> : <div className="dp-h"><Hoja abierta={p.abierta} cerrar={p.cerrar} nombre={p.nombre} clase={p.clase}>{p.children}</Hoja></div>, document.body)
}
/** Debajo del botón; si no cabe, encima. Se cierra al tocar fuera o si la página se mueve: ya no estaría a su lado. */
function Panel({ cerrar, ancla, nombre, children, clase = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null), [sitio, poner] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number }>({ left: 0, top: 0, maxHeight: 0 }); useAtrapa(true, ref, cerrar)
  useLayoutEffect(() => {
    const n = ref.current!, b = ancla.current?.getBoundingClientRect(); if (!b) return
    const w = n.offsetWidth, abajo = innerHeight - b.bottom - 14, arriba = b.top - 14, left = Math.max(8, Math.min(b.left, innerWidth - w - 8)), sube = abajo < Math.min(320, n.scrollHeight) && arriba > abajo
    poner(sube ? { left, bottom: innerHeight - b.top + 6, maxHeight: arriba } : { left, top: b.bottom + 6, maxHeight: abajo })
  }, []) // eslint-disable-line
  useEffect(() => {
    const mueve = (e: Event) => { if (!(e.target instanceof Node && ref.current?.contains(e.target))) cerrar() }
    addEventListener('scroll', mueve, { capture: true, passive: true }); addEventListener('resize', cerrar); return () => { removeEventListener('scroll', mueve, { capture: true }); removeEventListener('resize', cerrar) }
  }, []) // eslint-disable-line
  return <div className="dp-f"><div className="dp-v" onPointerDown={cerrar} /><div ref={ref} className={`dp ${clase}`} role="dialog" aria-label={nombre} tabIndex={-1} style={sitio}>{children}</div></div>
}
