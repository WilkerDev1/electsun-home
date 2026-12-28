import { useEffect, useMemo, useRef, useState, type PointerEvent as Puntero } from 'react'
import { Icono } from '../iconos'
import { useAncho } from '../movimiento'
import { Grupo } from '../ui/base'
import { JUNTA } from './Panel'
import type { PanelVivo, Tarjeta } from './usePanel'

/** La tarjeta de verdad, con los datos de ahora, encogida hasta caber. */
function Muestra({ q, t, pasoX, pasoY, w, h }: { q: Tarjeta; t: number; pasoX: number; pasoY: number; w: number; h: number }) {
  const z = q.tallas[t]!, W = z.w * pasoX - JUNTA, H = z.h * pasoY - JUNTA, k = Math.min(w / W, h / H, 0.62), [ref, , ] = useAncho<HTMLSpanElement>(w), [ve, ver] = useState(false)
  useEffect(() => { const o = new IntersectionObserver((avisos) => { if (avisos.at(-1)!.isIntersecting) { ver(true); o.disconnect() } }, { rootMargin: '0px 400px' }); o.observe(ref.current!); return () => o.disconnect() }, []) // eslint-disable-line
  return <span ref={ref} className="gal-v" style={{ width: Math.round(W * k), height: Math.round(H * k) }}><span className="tj-c" inert style={{ width: W, height: H, transform: `scale(${k})` }}>{ve && q.pinta({ w: Math.round(W), h: Math.round(H), t })}</span></span>
}
/** Bandeja de abajo: lo que no está puesto, dibujado como quedará. Al pulsarla se ve entera, con el «+» se pone, y se puede arrastrar al tablero; y al revés, soltar aquí la quita. */
export function Galeria({ p, saca, mirar, anadir, soltar, encima, pasoX, pasoY }: { p: PanelVivo; saca: (id: string, t: number, e: Puntero) => void; /** Verla entera antes de ponerla. */ mirar: (id: string, t: number) => void; anadir: (id: string, t: number) => void; soltar: boolean; encima: boolean; pasoX: number; pasoY: number }) {
  const [g, filtrar] = useState('todo'), [baja, bajar] = useState(false), tira = useRef<HTMLDivElement>(null), L = p.libres, grupos = useMemo(() => [...new Set(L.map((q) => q.grupo))], [L]), G = grupos.includes(g) ? g : 'todo', movio = useRef(0)
  // La rueda vertical también recorre la tira.
  useEffect(() => { const n = tira.current; if (!n) return; const f = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); n.scrollLeft += e.deltaY } }; n.addEventListener('wheel', f, { passive: false }); return () => n.removeEventListener('wheel', f) }, [baja])
  return <aside className="gal" data-baja={baja} data-soltar={soltar} data-encima={encima} aria-label="Tarjetas para añadir">
    <div className="gal-c"><h2 className="subtitulo">{soltar ? (encima ? 'Suelta para quitarla' : 'Arrástrala aquí para quitarla') : L.length ? 'Añadir' : 'Ya están todas puestas'}</h2>{!soltar && !baja && grupos.length > 1 && <Grupo bajo nombre="Tipo de tarjeta" v={G} poner={filtrar} de={[['todo', 'Todas'], ...grupos.map((q) => [q, q] as [string, string])]} />}<span className="crece" />
      <span className="gal-k" aria-hidden><kbd>← ↑ ↓ →</kbd>mover<kbd>+ −</kbd>talla<kbd>Supr</kbd>quitar</span>{L.length > 0 && <button type="button" className="ic chico claro" aria-expanded={!baja} aria-label={baja ? 'Abrir la galería' : 'Recoger la galería'} onClick={() => bajar(!baja)}><Icono n="abajo" t={20} style={{ rotate: baja ? '180deg' : undefined }} /></button>}</div>
    {!baja && L.length > 0 && <div className="gal-t" ref={tira}>{L.filter((q) => G === 'todo' || q.grupo === G).map((q) => { const t = q.tallas.length > 2 ? 1 : 0; return <div key={q.id} className="gal-i" onPointerDown={(e) => { movio.current = e.clientX + e.clientY; saca(q.id, t, e) }} onClick={(e) => { if (e.detail === 0 || Math.abs(e.clientX + e.clientY - movio.current) < 5) ((e.target as Element).closest('.gal-m') ? anadir : mirar)(q.id, t) }}><Muestra q={q} t={t} pasoX={pasoX} pasoY={pasoY} w={232} h={118} /><span className="gal-p"><button type="button" className="gal-n" aria-label={`Ver ${q.nombre}`}><Icono n={q.n} t={18} /><b className="corta">{q.nombre}</b></button><button type="button" className="gal-m" aria-label={`Añadir ${q.nombre}`} title="Añadir"><i><Icono n="mas" t={16} /></i></button></span></div> })}</div>}
  </aside>
}
