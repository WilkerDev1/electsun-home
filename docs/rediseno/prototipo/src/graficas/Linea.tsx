import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { DESDE, HASTA, MESES_LINEA, type Carril, type Marca } from '../datos/clientes.ts'
import { fecha } from '../datos/negocio.ts'
import { Icono, type NombreIcono } from '../iconos'
import { useAncho } from '../movimiento'
import { Insignia } from '../ui/base'

const pc = (d: number) => ((d - DESDE) / (HASTA - DESDE)) * 100
const ICONO: Record<Marca['que'], NombreIcono> = { visita: 'llave', cotizacion: 'factura', factura: 'billete', cuota: 'documento' }
const NOMBRE: Record<Marca['que'], string> = { visita: 'Visitas', cotizacion: 'Cotizaciones', factura: 'Facturas', cuota: 'Plan y sus cuotas' }
/** Las que caen juntas se abren lo justo para verse enteras; ninguna cambia de orden. `aire`: lo que mide una, en tanto por ciento. */
function abre(L: Marca[], aire: number) {
  const r = [...L].sort((a, b) => a.dia - b.dia).map((m) => ({ m, x: pc(m.dia) }))
  for (let n = 0; n < 60; n++) { for (let i = 1; i < r.length; i++) { const e = aire - (r[i]!.x - r[i - 1]!.x); if (e > 0.01) { r[i]!.x += e / 2; r[i - 1]!.x -= e / 2 } } for (const q of r) q.x = Math.min(100 - aire / 2, Math.max(aire / 2, q.x)) }
  return r
}
/**
 * Lo que ha pasado con un cliente y lo que viene, en el tiempo: un carril por sistema o, si solo tiene uno, un carril por cosa.
 * Arriba, visitas y papeles en su día. Abajo, el plan como una barra con una cuenta por cuota: llena si se pagó, hueca si se debe.
 * Se lee pasando el ratón, arrastrando el dedo o con las flechas; tocar una la abre.
 */
export function Linea({ L, abrir, vista, titulo }: { L: Carril[]; abrir: (m: Marca) => void; /** La imagen de cada carril, si es de un sistema. */ vista?: (c: Carril) => ReactNode; titulo: string }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(700), [sel, elegir] = useState<string | null>(null), dedo = useRef('mouse'), chica = w < 560, T = chica ? 20 : 24
  const C = useMemo(() => L.map((c) => { const solo = c.marcas.every((m) => m.que !== 'cuota') && !c.plan, arriba = c.marcas.filter((m) => m.que !== 'cuota'); return { c, solo, arriba: abre(arriba, ((T + 1) / w) * 100), cuotas: c.marcas.filter((m) => m.que === 'cuota') } }), [L, w, T])
  const todas = useMemo(() => L.flatMap((c) => c.marcas).sort((a, b) => a.dia - b.dia), [L]), m = todas.find((q) => q.id === sel), hay = new Set(todas.map((q) => q.que))
  const tecla = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); const i = todas.findIndex((q) => q.id === sel); elegir(todas[i < 0 ? todas.length - 1 : Math.min(todas.length - 1, Math.max(0, i + d))]?.id ?? null) } else if ((e.key === 'Enter' || e.key === ' ') && m) { e.preventDefault(); abrir(m) } else if (e.key === 'Escape') elegir(null) }
  const lee = (e: PointerEvent<HTMLDivElement>, i: number) => { const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 100, y = (e.clientY - r.top) / r.height, q = C[i]!, P = [...q.arriba.map((a) => ({ id: a.m.id, x: a.x, y: q.cuotas.length ? 0.32 : 0.5 })), ...q.cuotas.map((a) => ({ id: a.id, x: pc(a.dia), y: q.arriba.length || q.c.x ? 0.78 : 0.5 }))]; let mejor: string | null = null, k = 1e9; for (const p of P) { const d = Math.hypot((p.x - x) * r.width / 100, (p.y - y) * r.height * 0.9); if (d < k) { k = d; mejor = p.id } } if (mejor) elegir(mejor) }
  return <div className="celda ln">
    <div className="cabeza ln-h"><h2>{titulo}</h2>{m ? <button type="button" className={`ln-lee e-${m.estado}`} onClick={() => abrir(m)}><b>{fecha(m.dia)}</b><span className="corta">{m.t}</span><small className="corta">{m.d}</small><Icono n="derecha" t={16} /></button> : <span className="ln-ley">{(['visita', 'cotizacion', 'factura', 'cuota'] as const).filter((q) => hay.has(q)).map((q) => <span key={q}><i className={`ln-m ${q}`}>{q !== 'cuota' && <Icono n={ICONO[q]} t={12} />}</i>{NOMBRE[q]}</span>)}</span>}</div>
    <div className="ln-c" role="slider" tabIndex={0} aria-label={titulo} aria-valuemin={0} aria-valuemax={Math.max(0, todas.length - 1)} aria-valuenow={Math.max(0, todas.findIndex((q) => q.id === sel))} aria-valuetext={m ? `${fecha(m.dia)}, ${m.t}, ${m.d}` : `${todas.length} cosas`} onKeyDown={tecla} onPointerLeave={(e) => e.pointerType === 'mouse' && elegir(null)}>
      {C.map(({ c, arriba, cuotas, solo }, i) => <div key={c.id} className="ln-f"><span className="ln-n">{vista?.(c)}<b className="corta">{c.nombre}</b></span>
        <div ref={i ? undefined : ref} className="ln-p" data-solo={solo || undefined} data-plan={(!arriba.length && !c.x) || undefined} onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && lee(e, i)} onPointerDown={(e) => { dedo.current = e.pointerType; lee(e, i) }} onClick={() => { if (dedo.current === 'mouse' && m) abrir(m) }}>
          <i className="ln-fut" style={{ left: `${pc(0)}%` }} />
          {c.plan && <i className="ln-b" data-ido={c.plan.a < 0 || undefined} style={{ left: `${pc(c.plan.de)}%`, width: `${pc(c.plan.a) - pc(c.plan.de)}%` }} />}{c.x && !c.plan && <i className="ln-b no" />}
          {cuotas.map((q) => <i key={q.id} className={`ln-q e-${q.estado}`} data-on={sel === q.id || undefined} style={{ left: `${pc(q.dia)}%` }} />)}
          {arriba.map(({ m: q, x }) => <i key={q.id} className={`ln-m ${q.que} e-${q.estado}`} data-on={sel === q.id || undefined} style={{ left: `${x}%`, width: T, height: T }}><Icono n={q.que === 'visita' && q.estado === 'hecho' ? 'hecho' : ICONO[q.que]} t={chica ? 13 : 15} /></i>)}
        </div></div>)}
      <div className="ln-f ln-e" aria-hidden><span /><div className="ln-p">{MESES_LINEA.map((q, i) => (!chica || i % 3 === 0) && <small key={i} style={{ left: `${pc(q.dia)}%` }} className={q.anio ? 'anio' : ''}>{q.anio ?? q.t}</small>)}</div></div>
      <div className="ln-hoy" aria-hidden><span /><div><i style={{ left: `${pc(0)}%` }}><Insignia de="galleta12" a="flor" t={18} fondo="var(--sol)" /></i></div></div>
    </div></div>
}
