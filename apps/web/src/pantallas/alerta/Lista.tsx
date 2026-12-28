/** Todo lo que le pasó a un sistema, por días y de lo más reciente a lo más antiguo. Llega por trozos al bajar. */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { recordado, recordar, useRecuerdo } from '../../contexto'
import { ahoraL, inicioHace, nombreDia, reintentarTramo, tramoDe, type DiasL, type EventoL, type TramoL } from '../../datos/alerta.ts'
import { Icono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { correDe, fija } from './fija.ts'
import { diasPara, filasDe, pasa, tandas, type Fila, type Filtro } from './historia.ts'
import type { Elegida } from './Linea'
import { Dentro, Tarjeta, type Propio } from './Tarjeta'

/** De cuántas en cuántas llegan. */
export const TROZO = 30
const D = 864e5
export function Lista({ sistema, papeles, f, dias: DI, tope, saltar, elegida, elegir, busca, propio, ancha }: { sistema: string; papeles: boolean; f: Filtro; dias: DiasL; /** El día por el que empieza: hace cuántos. Cero, por hoy. */ tope: number; saltar: (k: number) => void; elegida: Elegida | null; elegir: (e: EventoL | null) => void; /** La que hay que dejar a la vista en cuanto salga. */ busca: { current: string | null }; propio?: Propio; ancha: boolean }) {
  const [caben, pon] = useRecuerdo(`historia-n-${sistema}`, TROZO), caja = useRef<HTMLDivElement>(null), fin = useRef<HTMLDivElement>(null), [lado, { w }] = useAncho<HTMLDivElement>(700)
  const S = DI.dias.filter((d) => pasa(f, d.c, d.g)), { K, mas } = diasPara(S, tope, caben), T = tandas(K).map(([a, b]) => tramoDe(sistema, inicioHace(b, sistema), Math.min(ahoraL(), inicioHace(a, sistema) + D - 1), papeles)), ahora: TramoL | null = tope ? null : tramoDe(sistema, ahoraL() - 1, ahoraL(), papeles)
  const M = new Map<number, EventoL[]>(), sueltas = (e: EventoL) => pasa(f, e.carril, e.g) && !(ahora && e.abierto), hay = new Set(K.map((q) => q.k)); for (const t of T) for (const e of t.L) if (hay.has(e.k) && sueltas(e)) (M.get(e.k) ?? M.set(e.k, []).get(e.k)!).push(e)
  const A = (ahora?.L ?? []).filter((e) => e.abierto && pasa(f, e.carril, e.g)), falta = (k: number) => { const x = inicioHace(k, sistema); return T.some((t) => t.falta.some(([a, b]) => x >= a && x < b)) }, mal = T.find((t) => t.mal)?.mal
  const G: { id: string; t: string; R: Fila[]; huecos: number }[] = [...(A.length ? [{ id: 'ahora', t: 'Ahora', R: filasDe(A), huecos: 0 }] : []), ...K.map(({ k, n }) => ({ id: `k${k}`, t: nombreDia(k), R: filasDe(M.get(k) ?? []), huecos: falta(k) && !mal ? Math.min(5, n) : 0 })).filter((q) => q.R.length || q.huecos)]
  const filas = G.flatMap((q) => q.R), suya = (q: Fila) => !!elegida && q.E.some((e) => e.id === elegida.id), abierta = filas.find(suya) ?? (ancha ? filas[0] : undefined)

  // ── Que nada salte ──
  const quieta = useRef<(() => void) | null>(null); useLayoutEffect(() => { quieta.current?.(); quieta.current = null })
  const toca = (q: Fila, n: HTMLElement) => { quieta.current = fija(n); elegir(!ancha && suya(q) ? null : q.e) }
  useEffect(() => { const id = busca.current, n = id && caja.current && [...caja.current.querySelectorAll<HTMLElement>('.ht')].find((x) => x.dataset.on !== undefined); if (!n) return; busca.current = null; const r = n.getBoundingClientRect(); if (r.top < 120 || r.bottom > innerHeight - 90) n.scrollIntoView({ block: 'center' }) })
  // Más, al acercarse al final. Tras unos cuantos trozos espera a que se pida: debajo hay otras cosas a las que también se quiere llegar.
  const clave = `historia-solas-${sistema}`, sigue = useRef(false); sigue.current = mas && !G.some((q) => q.huecos) && !mal
  useEffect(() => {
    const n = fin.current; if (!n || !mas) return; const c = correDe(n); let salta = 0, cerca = false
    const mira = () => { if (cerca && sigue.current && performance.now() - salta > 1500 && recordado(clave, 0) < 4) { recordar(clave, recordado(clave, 0) + 1); pon(caben + TROZO) } }, va = () => { salta = performance.now() }
    const o = new IntersectionObserver(([e]) => { cerca = e!.isIntersecting; mira() }, { root: c === document.scrollingElement ? null : c, rootMargin: '0px 0px 700px 0px' }); o.observe(n); addEventListener('seccion', va); const t = setInterval(mira, 400)
    return () => { o.disconnect(); clearInterval(t); removeEventListener('seccion', va) }
  }, [mas, caben, sistema]) // eslint-disable-line
  /** Lo de más arriba, sin mover lo que se está leyendo. */
  const recientes = () => { const C = [...new Set(S.filter((d) => d.k < tope).map((d) => d.k))].sort((a, b) => b - a); let n = 0, k = 0; for (const x of C) { k = x; n += S.filter((d) => d.k === x).reduce((s, d) => s + d.n, 0); if (n >= TROZO) break } if (n < TROZO) k = 0
    const p = caja.current?.querySelector<HTMLElement>('.ht'), id = p?.dataset.id; if (p) quieta.current = fija(p, () => [...caja.current!.querySelectorAll('.ht')].find((x) => (x as HTMLElement).dataset.id === id) ?? null); pon(caben + n); saltar(k) }
  const lista: ReactNode = <div ref={caja} className="hl">
    {tope > 0 && <div className="hl-a"><button type="button" className="bt chico tono" onClick={recientes}><Icono n="arriba" t={18} />Más recientes</button><button type="button" className="bt chico tono" onClick={() => { recordar(clave, 0); pon(TROZO); saltar(0) }}>Hoy</button></div>}
    {G.map((g) => <section key={g.id} aria-label={g.t}><h3 className="hl-d">{g.t}</h3><div className="bloque">{g.R.map((q) => <Tarjeta key={q.id} sistema={sistema} q={q} on={q === abierta} toca={(n) => toca(q, n)} propio={propio} panel={ancha} />)}{Array.from({ length: g.huecos }, (_, i) => <div key={i} className="celda ht-h ht-0" aria-hidden><span className="ht-i" /><span className="crece"><b /><small /></span></div>)}</div></section>)}
    {!G.length && !mal && <p className="hl-n">Nada {tope ? 'de ahí hacia atrás' : 'todavía'}</p>}
    {mal && <p className="hl-n" role="alert">{mal}<button type="button" className="bt chico tono" onClick={() => reintentarTramo(sistema)}>Reintentar</button></p>}
    <div ref={fin}>{mas && !mal && <button type="button" className="ver-mas" onClick={() => { recordar(clave, 0); pon(caben + TROZO) }}>Ver más<Icono n="abajo" t={18} /></button>}</div></div>
  if (!ancha) return lista
  return <div className="hl-2">{lista}<div ref={lado} className="hl-p">{abierta && <Dentro key={abierta.id} sistema={sistema} q={abierta} propio={propio} ancho={w} />}</div></div>
}
