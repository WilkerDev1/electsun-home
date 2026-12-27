import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { muelles } from '../../../tokens'
import type { Nota, Revision } from '../../datos/ficha.ts'
import { num } from '../../datos/modelo.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { quieto, useMuelle } from '../../movimiento'

/** Botón con su burbuja: se abre pegada a él, se cierra fuera o con Escape y devuelve el foco. */
export function Burbuja({ boton, nombre, children, lado = 'der', arriba }: { boton: (p: { abierta: boolean; alternar: () => void }) => ReactNode; nombre: string; children: (cerrar: () => void) => ReactNode; lado?: 'izq' | 'der'; arriba?: boolean }) {
  const [abierta, abrir] = useState(false), ref = useRef<HTMLDivElement>(null), caja = useRef<HTMLDivElement>(null), cerrar = () => { abrir(false); ref.current?.querySelector('button')?.focus({ preventScroll: true }) }
  useEffect(() => { if (!abierta) return; caja.current?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true }); const f = (e: Event) => { if (!ref.current?.contains(e.target as Node)) abrir(false) }, t = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }; addEventListener('pointerdown', f); addEventListener('keydown', t, true); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', t, true) } }, [abierta])
  return <div ref={ref} className="burbuja">{boton({ abierta, alternar: () => abrir(!abierta) })}<AnimatePresence>{abierta && <motion.div ref={caja} role="dialog" aria-label={nombre} className={`burbuja-c ${lado} ${arriba ? 'arriba' : ''}`} initial={quieto() ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: arriba ? 10 : -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.1 } }} transition={{ type: 'spring', ...muelles.espacio.rapido }}>{children(cerrar)}</motion.div>}</AnimatePresence></div>
}
export const NOTA: Record<Nota, [NombreIcono, string, string]> = { bien: ['hecho', 'bien', 'Bien'], aviso: ['alerta', 'aviso', 'Ojo'], mal: ['alerta', 'mal', 'Mal'], sin: ['reloj', 'gris', 'Sin lectura'] }
/** Dónde cae un valor: la pista, su tramo bueno y la aguja. La versión de un renglón de `Rango`. */
export function Regla({ r }: { r: Revision }) {
  const p = (x: number) => Math.min(100, Math.max(0, ((x - r.a) / (r.b - r.a)) * 100)), k = useMuelle(p(r.v ?? r.a), muelles.espacio.normal, 0.05)
  return <span className="regla-m" aria-hidden>{r.ok && <i style={{ left: `${p(r.ok[0])}%`, right: `${100 - p(r.ok[1])}%` }} />}{r.v !== null && <b style={{ left: `${k}%`, background: r.nota === 'mal' ? 'var(--fallaViva)' : r.nota === 'aviso' ? 'var(--solTrazo)' : undefined }} />}</span>
}
export function FilaRevision({ r, on, elegir }: { r: Revision; on: boolean; elegir: (eq: string) => void }) {
  const [n, c, t] = NOTA[r.nota], [dicho, decir] = useState(false)
  return <button type="button" className="rev" aria-pressed={r.dice ? undefined : on} aria-expanded={r.dice ? dicho : undefined} onClick={() => (r.dice ? decir(!dicho) : elegir(r.eq))} aria-label={`${r.nombre}: ${num(r.v, r.dec)} ${r.u}. ${r.dice ?? (r.nota === 'sin' && r.v !== null ? `Última lectura${r.pie ? `, ${r.pie}` : ''}` : t)}`}><span className={`t-est ${c}`}><Icono n={n} t={15} /></span><span className="crece rev-n">{r.nombre}{r.pie && <small className="tinta2">{r.pie}</small>}{dicho && r.dice && <small className="tinta2">{r.dice}</small>}</span><Regla r={r} /><b className="rev-v">{r.v !== null && r.v > 0 && r.a < 0 ? '+' : ''}{num(r.v, r.dec)}{r.v !== null && !Number.isNaN(r.v) && <span className="u">{r.u}</span>}</b></button>
}
/** Dos o tres cifras en fila. */
export const Cifras = ({ d }: { d: { v: ReactNode; u?: string; t: string }[] }) => <div className="cifras">{d.map((q) => <span key={q.t}><b className="cifra-m">{q.v}{q.u && <span className="u">{q.u}</span>}</b><small>{q.t}</small></span>)}</div>
/** Garantía como aro, igual que la salud. */
export const Aro = ({ f, t = 26, c = 'var(--bien)' }: { f: number; t?: number; c?: string }) => <svg width={t} height={t} viewBox="0 0 26 26" aria-hidden style={{ flex: 'none' }}><circle cx="13" cy="13" r="10" fill="none" stroke="currentColor" strokeOpacity=".16" strokeWidth="4.500" /><circle cx="13" cy="13" r="10" fill="none" stroke={c} strokeWidth="4.500" strokeLinecap="round" strokeDasharray={`${Math.max(0.01, Math.min(1, f)) * 62.8} 99`} transform="rotate(-90 13 13)" /></svg>
