/**
 * Todo lo que le pasó a un sistema en una sola tira de tiempo, por carriles. Se lleva con el dedo de hoy hacia atrás, sin páginas.
 * Lo que se amontona va junto con su número, y se abre al acercarse. Al arrastrar no trabaja React: solo cuando asoma un trozo nuevo o cambia lo que va junto.
 */
import { memo, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { ahoraL, CARRILES, haceDias, inicioHace, marcasDe, nombreTramo, reintentarTramo, tramoDe, type Carril, type DiasL, type EventoL } from '../../datos/alerta.ts'
import { zonaDe } from '../../datos/flota.ts'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { Icono } from '../../iconos'
import { useAncho, useMedia } from '../../movimiento'
import { BotonIcono, Grupo } from '../../ui/base'
import { ICONO_CARRIL } from './abre.ts'
import { pasa, type Filtro } from './historia.ts'
import { abreEn, acercaEn, AIRE, ALCANCES, alcanceDe, casilla, D, dentro, entero, junta, piezas, sitios, topes, type Alcance, type Junto, type Sitio, type Tramo } from './tira.ts'
import { useTira, type Tira } from './useTira.ts'

/** La que se eligió: su nombre y cuándo fue. */
export interface Elegida { id: string; ms: number }
export interface MandoLinea { /** Lleva la tira hasta ahí sin cambiar lo que abarca. */ a: (ms: number) => void }
const ORDEN = Object.keys(CARRILES) as Carril[]
/** Lo que está puesto: una pantalla a cada lado de lo que se ve. */
interface Puesto { a: number; b: number; tam: number; k: number }

export function Linea({ sistema, papeles, f, dias: DI, elegida, elegir, guarda, mando, children }: { sistema: string; papeles: boolean; f: Filtro; dias: DiasL; elegida: Elegida | null; elegir: (e: EventoL | null) => void; /** Por dónde iba, para volver igual. */ guarda: { v: Tramo | null; pon: (v: Tramo) => void }; mando: RefObject<MandoLinea | null>; /** La tarjeta de la elegida. */ children: (e: EventoL) => ReactNode }) {
  const ahora = ahoraL(), zona = zonaDe(sistema), primero = DI.primero ?? ahora, [ref, { w }] = useAncho<HTMLDivElement>(340), W = Math.max(120, w), dedo = useMedia('(pointer: coarse)'), alto = 50, cabe = dedo ? 40 : 34, [caja, ponCaja] = useState<HTMLDivElement | null>(null)
  const s = useTira(caja, () => { const t = ALCANCES.mes[1], v = guarda.v ?? (elegida ? [elegida.ms - t / 2, elegida.ms + t / 2] : [ahora - t * (1 - AIRE), ahora + t * AIRE]) as Tramo; return { v: dentro(v, topes(primero, ahora, v[1] - v[0])), W, primero, ahora } })
  Object.assign(s.current, { W, primero, ahora })
  const mide = (v: Tramo): Puesto => { const t = v[1] - v[0]; return { a: v[0] - t, b: v[1] + t, tam: casilla(t, W, cabe), k: t / W } }
  const [q, ponQ] = useState(() => mide(s.current.v)), [alcance, ponAlcance] = useState<Alcance | null>(() => alcanceDe(s.current.v[1] - s.current.v[0])), [lejos, ponLejos] = useState(false), [quieta, ponQuieta] = useState(s.current.v)
  // Siempre cuenta desde la misma medianoche, un lunes: las casillas no se mueven de un día para otro.
  const cero = useMemo(() => inicioHace(haceDias(Date.UTC(2024, 0, 1, 12), sistema), sistema), [sistema])
  const pide = q.tam < 14 * D, dia = (ms: number) => haceDias(ms, sistema), noche = (k: number) => inicioHace(k, sistema), [de, a] = entero([Math.max(Math.min(q.a, ahora), Math.min(primero, ahora)), Math.min(q.b, ahora)], q.tam, cero, dia, noche), T = pide ? tramoDe(sistema, de, Math.min(a - 1, ahora), papeles) : null
  const dias = useMemo(() => DI.dias.filter((d) => pasa(f, d.c, d.g)), [DI, f]), carriles = useMemo(() => { const C = new Set(dias.map((d) => d.c)); return ORDEN.filter((c) => C.has(c)) }, [dias])
  const L = useMemo(() => (T?.L ?? []).filter((e) => pasa(f, e.carril, e.g)), [T, f])
  const J = useMemo(() => {
    const S: Tramo[] = []; if (T) { let x = de; for (const [p, z] of [...T.falta].sort((m, n) => m[0] - n[0])) { if (p > x) S.push([x, p]); x = Math.max(x, z) } if (a > x) S.push([x, a]) }
    const cerca = dias.filter((d) => { const x = inicioHace(d.k, sistema); return x < q.b + q.tam && (d.fin === null ? x : inicioHace(d.fin, sistema)) + D > q.a - q.tam })
    return junta(piezas(L, cerca, S, (k) => inicioHace(k, sistema)), q.tam, cero).filter((j) => j.de < q.b && Math.max(j.b, j.de + j.tam) > q.a)
  }, [L, T, dias, q, de, a, sistema, cero])
  const marcas = useMemo(() => marcasDe(q.a, Math.min(q.b, ahora), Math.max(6, Math.floor((W / (q.k * W > 2 * D ? 72 : 82)) * 3)), zona), [q, W, zona]) // eslint-disable-line

  // ── Lo que se mueve sin React ──
  const capa = useRef<HTMLDivElement>(null), nodos = useRef(new Map<string, HTMLElement>()), titulo = useRef<HTMLElement>(null), marco = useRef<HTMLElement>(null), m = useRef({ o: 0, k: 0, S: new Map<string, Sitio & { j: Junto }>(), N: [] as { x: number; w: number; n: HTMLElement; ya: number }[], F: [] as { x: number; m: number; n: HTMLElement; ya: boolean }[], q, dice: '' }); m.current.q = q
  const general: Tramo = [Math.min(primero, ahora - 60 * D), ahora]
  const coloca = (k: number) => {
    const c = m.current; c.o = q.a; c.k = k; const X = (ms: number) => (ms - c.o) / k; c.S = new Map(); c.N = []; c.F = []
    for (const r of carriles) { const C = J.filter((j) => j.c === r); sitios(C, X, X(ahora) + W * AIRE - 5).forEach((p, i) => { const j = C[i]!, n = nodos.current.get(j.id); if (!n) return; c.S.set(j.id, { ...p, j }); n.style.transform = `translateX(${p.x.toFixed(1)}px)`; n.style.width = `${p.w.toFixed(1)}px`; n.style.setProperty('--cola', `${p.cola.toFixed(0)}px`); const dice = p.w > 76 && !!j.E[0] && j.n === 1; n.toggleAttribute('data-dice', dice); if (dice) c.N.push({ x: p.x, w: p.w, n: n.firstElementChild as HTMLElement, ya: 0 }) }) }
    for (const n of capa.current!.querySelectorAll<HTMLElement>('[data-ms]')) { const x = X(+n.dataset.ms!), f = n.querySelector('em'); n.style.transform = `translateX(${x.toFixed(1)}px)`; if (f) c.F.push({ x, m: f.textContent!.length * 3.4, n: f, ya: f.hasAttribute('data-fuera') }); if (n.dataset.fin) n.style.width = `${Math.max(0, X(+n.dataset.fin) - x).toFixed(1)}px` }
    for (const r of c.N) r.n.style.transform = ''
  }
  const pinta = (v: Tramo) => {
    const c = m.current, t = v[1] - v[0], k = t / W; if (!capa.current) return; if (Math.abs(k / c.k - 1) > 1e-6 || c.o !== c.q.a) coloca(k)
    const x = (c.o - v[0]) / k; capa.current.style.transform = `translate3d(${x.toFixed(2)}px,0,0)`
    // La que empezó antes de lo que se ve lleva su nombre pegado al borde.
    for (const r of c.N) { const d = Math.max(0, Math.min(r.w - 60, -(r.x + x))); if (d !== r.ya) { r.ya = d; r.n.style.transform = d ? `translateX(${d.toFixed(1)}px)` : '' } }
    // Una fecha que no cabe entera en el borde no sale a medias.
    for (const r of c.F) { const y = r.x + x, fuera = y < r.m || y > W - r.m; if (fuera !== r.ya) { r.ya = fuera; r.n.toggleAttribute('data-fuera', fuera) } }
    const dice = nombreTramo(v[0], v[1], sistema); if (dice !== c.dice && titulo.current) { c.dice = dice; /* Cambiar el texto y no el nodo: lo otro hacía medir la página entera a cada paso. */ const n = titulo.current.firstChild as Text | null; if (n) n.data = dice; else titulo.current.textContent = dice }
    if (marco.current) { const G = general[1] - general[0], w = Math.max(24, Math.min(1, t / G) * W), i = Math.max(0, Math.min(W - w, ((v[0] + v[1]) / 2 - general[0]) / G * W - w / 2)); marco.current.style.transform = `translateX(${i.toFixed(1)}px)`; marco.current.style.width = `${w.toFixed(1)}px` }
    const z = mide(v), falta = (v[0] < c.q.a + t * 0.3 && c.q.a > primero - t) || (v[1] > c.q.b - t * 0.3 && c.q.b < ahora + t * 0.3)
    if (z.tam !== c.q.tam || k / c.q.k > 1.35 || c.q.k / k > 1.35) { c.q = z; ponQ(z) } else if (falta) { c.q = z; startTransition(() => ponQ(z)) }
    const al = alcanceDe(t); if (al !== alcance) ponAlcance(al); const le = v[1] < ahora - t * 0.2; if (le !== lejos) ponLejos(le)
  }
  s.current.pinta = pinta; s.current.para = (v) => { guarda.pon(v); ponQuieta(v); quiere() }
  useLayoutEffect(() => { m.current.dice = ''; coloca((s.current.v[1] - s.current.v[0]) / W); pinta(s.current.v) }, [J, marcas, W, carriles, T]) // eslint-disable-line
  // Al cambiar de ancho, o si hay otra cosa que enseñar, no se queda fuera de la tira.
  useEffect(() => { const v = s.current.v, z = dentro(v, topes(primero, ahora, v[1] - v[0])); if (Math.abs(z[0] - v[0]) > 1) s.current.va(z, 0) }, [W, primero]) // eslint-disable-line

  // ── Tocar ──
  const espera = useRef<{ c: Carril; a: number; b: number } | null>(null)
  /** La que se tocó cuando aún no había llegado: al llegar, se elige. */
  const quiere = () => { const e = espera.current && L.find((x) => x.carril === espera.current!.c && x.desde >= espera.current!.a && x.desde < espera.current!.b); if (e) { espera.current = null; elegir(e) } }
  useEffect(quiere, [L]) // eslint-disable-line
  const abre = (j: Junto) => {
    espera.current = null; if (j.n === 1 && j.E[0]) return elegir(elegida?.id === j.E[0].id ? null : j.E[0]); const z = abreEn(j, s.current.v[1] - s.current.v[0])
    if (!z) { if (j.E[0]) elegir(j.E[0]); return } if (j.n === 1) espera.current = { c: j.c, a: j.a - D / 2, b: j.a + D / 2 }; s.current.va(z)
  }
  /** La más cercana a ese punto de su carril: no hay que acertarle a una marca de 14 px. */
  const cerca = (x: number, carril: Carril | undefined) => { let r: Junto | null = null, d = 26; for (const p of m.current.S.values()) { if (carril && p.j.c !== carril) continue; const q = Math.max(p.x - x, x - p.x - p.w, 0); if (q < d) { d = q; r = p.j } } return r }
  s.current.toca = (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id; if (!e.detail) { const j = id && m.current.S.get(id)?.j; if (j) abre(j); return }
    const r = caja!.getBoundingClientRect(), c = m.current, j = cerca(e.clientX - r.left - (c.o - s.current.v[0]) / c.k, carriles[Math.floor((e.clientY - r.top) / alto)]); if (j) abre(j); else elegir(null)
  }
  const cambia = (k: Alcance, en?: number) => { const v = s.current.v, t = ALCANCES[k][1], hoy = v[1] >= ahora - (v[1] - v[0]) * 0.02, c = en ?? (elegida && elegida.ms >= v[0] && elegida.ms <= v[1] ? elegida.ms : null) ?? (hoy ? null : (v[0] + v[1]) / 2); s.current.va(c === null ? [ahora + t * AIRE - t, ahora + t * AIRE] : [c - t / 2, c + t / 2]) }
  s.current.doble = (ms) => { const t = s.current.v[1] - s.current.v[0], K = Object.keys(ALCANCES) as Alcance[], menor = K.filter((k) => ALCANCES[k][1] < t * 0.8).at(-1); cambia(menor ?? 'mes', ms) }
  const lleva = (ms: number) => { const v = s.current.v, t = v[1] - v[0]; if (ms < v[0] + t * 0.08 || ms > v[1] - t * 0.08) s.current.va([ms - t / 2, ms + t / 2]) }
  mando.current = { a: (ms) => { const t = s.current.v[1] - s.current.v[0]; s.current.va([ms - t / 2, ms + t / 2]) } }
  const tecla = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const v = s.current.v, t = v[1] - v[0], c = (v[0] + v[1]) / 2, mueve = (d: number) => s.current.va([v[0] + d * t, v[1] + d * t], 160), por = (f: number) => s.current.va(acercaEn(v, f, c), 200)
    const H: Record<string, () => void> = { ArrowLeft: () => mueve(-0.15), ArrowRight: () => mueve(0.15), PageUp: () => mueve(-0.9), PageDown: () => mueve(0.9), '+': () => por(1 / 0.6), '=': () => por(1 / 0.6), '-': () => por(0.6), Home: () => s.current.va([primero, primero + t]), End: () => s.current.va([ahora, ahora + t]), '0': () => cambia('mes'), Enter: () => { const j = cerca((c - m.current.o) / m.current.k, undefined) ?? [...m.current.S.values()].filter((p) => p.j.a >= v[0] && p.j.a <= v[1]).sort((p, r) => Math.abs(p.j.a - c) - Math.abs(r.j.a - c))[0]?.j; if (j) abre(j) }, ...(elegida && { Escape: () => elegir(null) }) }
    const h = H[e.key]; if (h) { e.preventDefault(); e.stopPropagation(); h() }
  }

  // ── La elegida, y la de antes y la de después ──
  const V = useMemo(() => { if (!elegida) return null; const k = haceDias(elegida.ms, sistema), K = [...new Set(dias.map((d) => d.k))].sort((x, y) => x - y), antes = K.find((x) => x > k), luego = K.filter((x) => x < k).at(-1); return { a: inicioHace(antes ?? k, sistema), b: Math.min(ahora, inicioHace(luego ?? k, sistema) + D - 1) } }, [elegida, dias, sistema]) // eslint-disable-line
  const TV = V && tramoDe(sistema, V.a, V.b, papeles), LV = TV ? TV.L.filter((e) => pasa(f, e.carril, e.g)) : [], i = elegida ? LV.findIndex((e) => e.id === elegida.id) : -1, este = LV[i], pasaA = (e: EventoL | undefined) => { if (e) { elegir(e); lleva(e.desde) } }
  const entra = useRef<HTMLDivElement>(null); useEffect(() => { if (este) entra.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [!!este]) // eslint-disable-line
  const alto2 = carriles.length * alto + 24, vacio = !!T && !T.falta.length && !J.some((j) => j.a <= quieta[1] && j.b >= quieta[0])
  return <>
    <div className="celda li-h"><b ref={titulo} className="li-t" /><span className="li-q" aria-live="polite">{nombreTramo(quieta[0], quieta[1], sistema)}</span>{lejos && <button type="button" className="bt chico tono li-hoy" onClick={() => { const t = s.current.v[1] - s.current.v[0]; elegir(null); s.current.va([ahora, ahora + t], 420) }}>Hoy<Icono n="derecha" t={16} /></button>}
      <Grupo bajo nombre="Cuánto se ve" v={(alcance ?? '') as Alcance} poner={(k) => cambia(k)} de={(Object.keys(ALCANCES) as Alcance[]).map((k) => [k, ALCANCES[k][0]] as const)} /></div>
    <div className="celda li-p"><div ref={ref}>
      <div ref={ponCaja} className="li-z" style={{ height: alto2 }} tabIndex={0} role="group" aria-label={`Línea de tiempo, ${nombreTramo(quieta[0], quieta[1], sistema)}. Flechas para correrla, más y menos para acercar`} onKeyDown={tecla}>
        {carriles.map((c, k) => <div key={c} className="li-f" style={{ top: k * alto, height: alto - 4 }}><span><Icono n={ICONO_CARRIL[c]} t={15} />{CARRILES[c]}</span></div>)}
        <div ref={capa} className="li-c" data-abre={q.tam}>
          {marcas.map((x) => <span key={x.ms} data-ms={x.ms} className="li-m"><i style={{ height: alto2 - 24 }} /><em style={{ top: alto2 - 20 }}>{x.t}</em></span>)}
          {T?.falta.map(([x, z]) => <span key={x} data-ms={x} data-fin={z} className="li-0" style={{ height: alto2 - 28 }} />)}
          <span data-ms={ahora} className="li-a" style={{ height: alto2 - 24 }} />
          {carriles.map((c, k) => <div key={c} role="group" aria-label={CARRILES[c]}>{J.filter((j) => j.c === c).map((j) => <Marca key={j.id} j={j} y={k * alto + 21} on={!!elegida && (j.E.length ? j.E.some((e) => e.id === elegida.id) : !!este && este.carril === c && elegida.ms >= j.de && elegida.ms < j.de + j.tam)} palida={pide} nodos={nodos.current} />)}</div>)}
        </div>{vacio && <span className="li-n">Nada en estos días</span>}</div>
      <General dias={dias} de={general} W={W} sistema={sistema} zona={zona} marco={marco} s={s} /></div>
      {T?.mal && <p className="li-mal" role="alert"><span className="crece">{T.mal}</span><button type="button" className="bt chico tono" onClick={() => reintentarTramo(sistema)}>Reintentar</button></p>}</div>
    {elegida && <div ref={entra} className="celda li-u"><div className="li-v"><BotonIcono n="izquierda" nombre="La anterior" chico claro disabled={i < 1} onClick={() => pasaA(LV[i - 1])} /><span className="crece">{este && `${este.cuando}`}</span><BotonIcono n="derecha" nombre="La siguiente" chico claro disabled={i < 0 || i >= LV.length - 1} onClick={() => pasaA(LV[i + 1])} /><BotonIcono n="cerrar" nombre="Soltarla" chico claro onClick={() => { elegir(null); caja?.focus({ preventScroll: true }) }} /></div></div>}
    {este && children(este)}
  </>
}

const dice = (j: Junto) => { const e = j.E[0]; return j.n === 1 && e ? `${e.g ? `${NOMBRE_TONO[e.g]}: ` : ''}${e.t}, ${[e.cuando, e.lapso].filter(Boolean).join(', ')}` : `${j.n} de ${CARRILES[j.c].toLowerCase()}` }
const Marca = memo(function Marca({ j, y, on, palida, nodos }: { j: Junto; y: number; on: boolean; /** Aún no llegó: se sabe cuántas, no a qué hora. */ palida: boolean; nodos: Map<string, HTMLElement> }) {
  const e = j.n === 1 ? j.E[0] : undefined
  return <button type="button" ref={(n) => { if (n) nodos.set(j.id, n); else nodos.delete(j.id) }} data-id={j.id} data-on={on || undefined} tabIndex={-1} className={`li-e alt-g ${j.g ?? 'neutra'} ${j.n > 1 ? 'varios' : ''} ${e?.abierto ? 'sigue' : ''} ${palida && !j.sabe ? 'cuenta' : ''}`} style={{ top: y }} title={dice(j)} aria-label={dice(j)}>{j.n > 1 ? j.n : <span>{e?.t}</span>}</button>
}, (p, n) => p.y === n.y && p.palida === n.palida && p.on === n.on && p.j.id === n.j.id && p.j.n === n.j.n && p.j.g === n.j.g && p.j.sabe === n.j.sabe && p.j.E[0] === n.j.E[0])

/** Toda la historia de un vistazo, con el trozo que se ve. También se lleva con el dedo. */
function General({ dias, de: [a, b], W, sistema, zona, marco, s }: { dias: DiasL['dias']; de: Tramo; W: number; sistema: string; zona: string; marco: RefObject<HTMLElement | null>; s: RefObject<Tira> }) {
  const coge = useRef<{ x: number; de: number; va: boolean } | null>(null), H = 30, N = Math.max(1, Math.min(Math.floor(W / 5), Math.round((b - a) / D))), k = (b - a) / W
  const B = useMemo(() => { const R = Array.from({ length: N }, () => ({ n: 0, mal: 0 })); for (const d of dias) { const q = R[Math.min(N - 1, Math.max(0, Math.floor(((inicioHace(d.k, sistema) + D / 2 - a) / (b - a)) * N)))]!; q.n += d.n; if (d.g === 'critica') q.mal += d.n } return R }, [dias, N, sistema, Math.floor(a / D)]) // eslint-disable-line
  const top = Math.max(1, ...B.map((q) => q.n)), centra = (x: number, ya: boolean) => { const v = s.current.v, t = v[1] - v[0], c = a + x * k, z = dentro([c - t / 2, c + t / 2], topes(s.current.primero, s.current.ahora, t)); if (ya) { s.current.frena(); s.current.pon(z) } else s.current.va(z) }
  const x = (e: PointerEvent) => e.clientX - e.currentTarget.getBoundingClientRect().left
  return <div className="li-g" aria-hidden onPointerDown={(e) => { if (e.button) return; const v = s.current.v, c = ((v[0] + v[1]) / 2 - a) / k, d = x(e) - c, w = Math.max(24, (v[1] - v[0]) / k); coge.current = { x: e.clientX, de: Math.abs(d) <= w / 2 + 10 ? d : 0, va: false } }} onPointerMove={(e) => { const m = coge.current; if (!m) return; if (!m.va) { if (Math.abs(e.clientX - m.x) < 2) return; m.va = true; e.currentTarget.setPointerCapture(e.pointerId) } centra(x(e) - m.de, true) }} onPointerUp={(e) => { const m = coge.current; coge.current = null; if (!m) return; if (m.va) s.current.para(s.current.v); else centra(x(e), false) }} onPointerCancel={() => { if (coge.current?.va) s.current.para(s.current.v); coge.current = null }}>
    <svg width={W} height={H + 18}>{B.map((q, i) => { const h = q.n ? 4 + Math.sqrt(q.n / top) * (H - 8) : 2; const r = { x: (i * W) / N, width: W / N - 1.5, rx: 1.5 }, m = q.mal && Math.max(3, (h * q.mal) / q.n); return <g key={i}><rect {...r} y={H - h} height={h} fill={q.n ? 'var(--calle)' : 'var(--rejilla)'} />{m > 0 && <rect {...r} y={H - m} height={m} fill="var(--fallaViva)" />}</g> })}
      {marcasDe(a, b, Math.max(2, Math.floor(W / 80)), zona).map((m) => { const x = (m.ms - a) / k; return x > 16 && x < W - 16 && <text key={m.ms} x={x} y={H + 14} textAnchor="middle" className="eje">{m.t}</text> })}</svg><i ref={marco} className="li-w" style={{ height: H + 2 }} /></div>
}
