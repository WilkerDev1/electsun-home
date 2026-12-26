import { useEffect, useRef, type PropsWithChildren, type ReactNode } from 'react'
import { BotonIcono, Texto, Titulo } from '@/ui/base'

/** Lo que se sabe de una pieza y lo que se le puede hacer. No tapa la planta: se ve cómo responde. Se cierra con Esc. */
export function Ficha({ titulo, detalle, lado, alCerrar, children }: PropsWithChildren<{ titulo: string; detalle?: string; /** Donde está el botón que la abre. */ lado?: 'fin'; alCerrar: () => void }>) {
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => { caja.current?.focus({ preventScroll: true }) }, [titulo])
  return (
    <div ref={caja} className="ficha" data-lado={lado} role="dialog" aria-label={titulo} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); alCerrar() } }}>
      <header><div><Titulo>{titulo}</Titulo>{detalle ? <Texto tipo="nota" color="tinta2">{detalle}</Texto> : null}</div><BotonIcono n="cerrar" etiqueta="Cerrar" plano onPress={alCerrar} /></header>
      <div className="cuerpo">{children}</div>
    </div>
  )
}

export function Interruptor({ nombre, detalle, si, alCambiar }: { nombre: string; detalle?: string; si: boolean; alCambiar: (si: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={si} className="interruptor" onClick={() => alCambiar(!si)}>
      <span className="dicho"><Texto tipo="nota">{nombre}</Texto>{detalle ? <Texto tipo="minima" color="tinta2">{detalle}</Texto> : null}</span>
      <span className="riel" aria-hidden><i /></span>
    </button>
  )
}

/** Un dato con su nombre, en línea. */
export const Dato = ({ nombre, children }: { nombre: string; children: ReactNode }) => (
  <div className="dato"><Texto tipo="nota" color="tinta2">{nombre}</Texto><Texto tipo="nota" tabular>{children}</Texto></div>
)
/** De lo que podría ser a lo que es: cada escalón, lo que se quedó por el camino. */
export function Cascada({ de, pasos, a }: { de: { nombre: string; w: number; texto: string }; pasos: readonly { nombre: string; w: number; texto: string }[]; a: { nombre: string; w: number; texto: string } }) {
  const tope = Math.max(de.w, 1)
  let queda = de.w
  const fila = (n: string, texto: string, desde: number, ancho: number, clase: string) => (
    <div className="escalon" key={n} data-clase={clase}><Texto tipo="nota" color={clase === 'pierde' ? 'tinta2' : 'tinta'}>{n}</Texto><Texto tipo="nota" tabular>{texto}</Texto><span aria-hidden><i style={{ left: `${(desde / tope) * 100}%`, width: `${Math.max(0.6, (ancho / tope) * 100)}%` }} /></span></div>
  )
  return (
    <div className="cascada">
      {fila(de.nombre, de.texto, 0, de.w, 'todo')}
      {pasos.map((p) => { const antes = queda; queda -= p.w; return fila(p.nombre, p.texto, Math.max(0, Math.min(antes, queda)), Math.abs(p.w), 'pierde') })}
      {fila(a.nombre, a.texto, 0, a.w, 'queda')}
    </div>
  )
}
