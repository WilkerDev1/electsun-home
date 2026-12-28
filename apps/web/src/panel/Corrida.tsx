/**
 * Una página hecha de tarjetas, una debajo de otra (en la computadora, dos por fila donde caben): el inicio del teléfono, la ficha
 * de un sistema, y Energía y Equipos del cliente. Lo recogido es una fila con su dato que se abre en su sitio. Al personalizar,
 * las mismas tarjetas se encogen para poder llevarlas: se empieza manteniendo una pulsada o con «Personalizar».
 */
import { tarjetaDe } from '@electsun/vistas'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { usarQuieto } from '../contexto'
import { Icono } from '../iconos'
import { quieto, useMedia } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { BotonIcono } from '../ui/base'
import { mirando, negar } from '../ui/mirar.ts'
import { enFilas, enTramos, porColumnas } from './filas.ts'
import { Mesa, type Cogida } from './Mesa'
import { iconoDe, midio, Perezosa, type Piezas } from './piezas'
import { usePulsada } from './pulsada.ts'
import type { Carta, Editor } from './useEditor'

export function Corrida({ E, piezas, donde, primeras = 2 }: { E: Editor; piezas: Piezas; /** De qué se está editando, dicho en la barra: «En todos los sistemas». */ donde?: string; /** Cuántas se pintan sin esperar. */ primeras?: number }) {
  const { ancha } = usarQuieto(), caja = useRef<HTMLDivElement>(null), cogida = useRef<Cogida | null>(null), vivo = useRef(E); vivo.current = E
  const personaliza = useCallback((c?: Cogida) => {
    if (mirando && !vivo.current.oficina) return negar()
    const y0 = caja.current?.getBoundingClientRect().top ?? 0
    cogida.current = c ?? null; flushSync(() => vivo.current.editar(true))
    if (!c && (y0 < 0 || y0 > innerHeight * 0.6)) scrollBy(0, (caja.current?.getBoundingClientRect().top ?? 0) - 96)
  }, [])
  useEffect(() => { const f = () => personaliza(); addEventListener('personalizar', f); return () => removeEventListener('personalizar', f) }, [personaliza])
  // La oficina entra ya colocando: se le ponen delante, que en el teléfono están debajo de la casa.
  const deOficina = !!E.oficina && E.editando
  useEffect(() => { if (!deOficina) return; const y = caja.current?.getBoundingClientRect().top ?? 0; if (y > innerHeight * 0.5) scrollBy(0, y - 150) }, [deOficina])
  // Al terminar, la página vuelve a su alto de verdad: se queda delante la tarjeta que se estaba mirando. Se mira aquí, con las encogidas aún puestas.
  const editaba = useRef(E.editando), ancla = useRef<{ id: string; y: number } | null>(null)
  if (editaba.current && !E.editando) ancla.current = delante(caja.current)
  useLayoutEffect(() => {
    editaba.current = E.editando; const a = ancla.current; ancla.current = null; if (E.editando || !a) return
    const n = caja.current?.querySelector(`[data-carta="${a.id}"]`); if (n) scrollBy(0, n.getBoundingClientRect().top - a.y)
  }, [E.editando])
  usePulsada(caja, !E.editando && (!mirando || E.oficina), (id, e) => { tacto('largo'); personaliza({ id, pid: e.pointerId, x: e.clientX, y: e.clientY }) })
  return <div ref={caja} className="cr" data-edita={E.editando}>
    {E.editando ? <Mesa E={E} piezas={piezas} cogida={cogida} ancha={ancha} donde={donde} /> : <><Ver E={E} piezas={piezas} primeras={primeras} />{!ancha && !mirando && <button type="button" className="bt tono or-pie" onClick={() => personaliza()}><Icono n="personalizar" t={20} />Personalizar</button>}</>}
  </div>
}
/** La primera ficha que se ve entera bajo la barra de arriba. Con el principio de la página a la vista, ninguna: ahí no hay nada que guardar. */
function delante(caja: HTMLElement | null) {
  if (!caja || caja.getBoundingClientRect().top > 60) return null
  let R: { id: string; y: number } | null = null
  for (const n of caja.querySelectorAll<HTMLElement>('[data-ficha]')) { const y = n.getBoundingClientRect().top; if (y > 60 && (!R || y < R.y)) R = { id: n.dataset.ficha!, y } }
  return R
}

// ── Lo de todos los días ──
function Ver({ E, piezas, primeras }: { E: Editor; piezas: Piezas; primeras: number }) {
  const { ancha, avisar } = usarQuieto(), [abiertas, abrir] = useState<ReadonlySet<string>>(new Set()), [hasta, llegar] = useState(primeras), /** Una que no está puesta y a la que se saltó: sale al final, sin guardarse. */ [asoma, asomar] = useState<string | null>(null)
  const C: Pick<Carta, 'id' | 'tarjeta' | 'config' | 'recogida' | 'nueva' | 'fija' | 'quitable'>[] = E.cartas.filter((q) => piezas[q.tarjeta] && !piezas[q.tarjeta]!.sin); if (asoma && !C.some((q) => q.id === asoma)) C.push({ id: asoma, tarjeta: asoma, recogida: false, nueva: false, fija: false, quitable: true })
  const T = enTramos(C, (q) => q.recogida && !!piezas[q.tarjeta]), W = useMemo(() => enFilas(C.filter((q) => !q.recogida).map((q) => ({ id: q.id, w: piezas[q.tarjeta]?.w ?? 12 }))), [C.map((q) => `${q.id}${q.recogida}${piezas[q.tarjeta]?.w}`).join()]) // eslint-disable-line
  const vivo = useRef({ C, piezas }); vivo.current = { C, piezas }
  useEffect(() => {
    const f = (e: Event) => { const id = (e as CustomEvent<string>).detail, { C, piezas } = vivo.current, i = C.findIndex((q) => q.id === id)
      if (!piezas[id]) return
      // Antes de llegar: lo de arriba ya pintado y ella abierta, para que no se mueva al alcanzarla.
      flushSync(() => { if (i < 0) asomar(id); else if (C[i]!.recogida) abrir((A) => new Set(A).add(id)); llegar((n) => Math.max(n, (i < 0 ? C.length : i) + 1)) }) }
    addEventListener('seccion', f); return () => removeEventListener('seccion', f)
  }, [])
  const alterna = (id: string) => abrir((A) => { const n = new Set(A); if (!n.delete(id)) n.add(id); return n }), orden = new Map(C.map((q, i) => [q.id, i])), clave = (id: string) => `${E.vista}|${E.forma}|${id}`
  const sube = (q: { id: string }) => { E.arriba(q.id); avisar(`${E.nombre(q.id)}, arriba en ${/^sistema/.test(E.vista) ? 'todos los sistemas' : 'esta página'}`, E.deshacer); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`sec-${q.id}`)?.scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' }))) }
  const dentro = (q: (typeof C)[number]) => <Perezosa clave={clave(q.id)} alto={piezas[q.tarjeta]!.alto} ya={orden.get(q.id)! < hasta}>{() => piezas[q.tarjeta]!.ve({ id: q.id, config: q.config })}</Perezosa>
  const tableta = useMedia('(min-width: 720px)') && !ancha, carta = new Map(C.map((q) => [q.id, q]))
  const base = C.filter((q) => tarjetaDe(q.id)?.imprescindible).length
  const una = (q: (typeof C)[number]) => { const p = piezas[q.tarjeta]!; return <section key={q.id} id={`sec-${q.id}`} className="sec" data-carta={q.id} aria-label={E.nombre(q.id)} style={ancha ? { gridColumn: `span ${W.get(q.id) ?? 12}` } : undefined}>
    {p.titulo && <div className="sec-c"><h2 className="titular sec-t">{E.nombre(q.id)}</h2>{!mirando && orden.get(q.id)! > base && <BotonIcono n="chincheta" nombre={`Subir ${E.nombre(q.id)}`} chico className="chin" onClick={() => sube(q)} />}</div>}{q.nueva && <em className="cr-n suelta">Nueva</em>}{dentro(q)}</section> }
  return <>{T.map((g) => (g.recogidas
    ? <div className="cr-r" key={`r${g.de[0]!.id}`}>{g.de.map((q) => { const p = piezas[q.tarjeta]!, si = abiertas.has(q.id); return <section key={q.id} id={`sec-${q.id}`} className="sec cr-f" data-carta={q.id} data-abierta={si} aria-label={E.nombre(q.id)}>
      <button type="button" className="cr-fb" aria-expanded={si} onClick={() => alterna(q.id)}><Icono n={iconoDe(q.tarjeta)} t={22} /><b>{E.nombre(q.id)}</b>{q.nueva && <em className="cr-n">Nueva</em>}<span className="cr-d">{!si && p.dato?.()}</span><Icono n="abajo" t={20} className="cr-ab" /></button>
      {si && <div className="cr-fc">{p.ve({ id: q.id, config: q.config })}</div>}</section> })}</div>
    : <div className="cr-a" key={`a${g.de[0]!.id}`}>{!tableta ? g.de.map(una) : porColumnas(g.de.map((q) => ({ id: q.id, w: piezas[q.tarjeta]?.w ?? 12, alto: midio(clave(q.id), piezas[q.tarjeta]?.alto) }))).map((f) => ('ancha' in f ? una(carta.get(f.ancha)!) : <div className="cr-2" key={f.a[0]}>{[f.a, f.b].map((L, i) => <div key={i}>{L.map((id) => una(carta.get(id)!))}</div>)}</div>))}</div>))}</>
}
