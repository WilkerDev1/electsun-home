import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { enMapa, PROVINCIAS } from '../datos/mapa.ts'
import { type Fuente, type Item } from '../datos/flota.ts'
import { trazo, type Forma } from '../formas'
import { useAncho } from '../movimiento'
import { agrupa, alcance, diceGrupo, encuadra, escalon, GRAVE, JUNTOS, TOPE, type Caja, type Grupo, type Vista } from './grupos.ts'
import type { Mando, Rotulado } from './mando.ts'
import type { Armado, Encima } from './encima.ts'

export const TONO: Record<Fuente, string> = { sol: 'var(--sol)', bateria: 'var(--bateria)', calle: 'var(--calle)' }
export const FORMA_ESTADO: Record<Item['estado'], Forma> = { bien: 'circulo', aviso: 'pentagono', falla: 'estallido', sinluz: 'gema', sindatos: 'circulo' }
export interface Punto { x: Item; f: Fuente | null; kw: number }
export const ALTO_MAPA = 684
const SIN_NADA: Armado = { T: [], R: [], H: [], dice: new Map() }, PAIS: Caja = [18, 6, 968, 680]
const TINTA_EN: Record<Fuente, string> = { sol: '#2B1700', bateria: '#001E2C', calle: '#0A1B3D' }

/** Cómo se dibuja un sistema, o un grupo por el peor de dentro (`P[0]`). Igual en la silueta y en el mapa con calles. */
export function aspecto(P: Punto[]) {
  const { x, f: suya, kw } = P[0]!, n = P.length, bien = x.estado === 'bien', falla = x.estado === 'falla'
  // Si todos van bien, el color es el de la mayoría.
  const f = bien && n > 1 ? ([suya, 'sol', 'bateria', 'calle'] as const).map((f) => [f, P.filter((q) => q.f === f).length] as const).reduce((a, q) => (q[1] > a[1] ? q : a))[0] : suya
  return {
    forma: FORMA_ESTADO[x.estado], r: n > 1 ? 11.5 + Math.min(8, Math.log2(n) * 1.5) : bien ? 4.5 + Math.min(5.5, Math.sqrt(x.kwp || 1) * 0.55) : 9.5 + (falla || x.estado === 'sinluz' ? 2 : 0), relleno: falla ? 'var(--fallaViva)' : f ? TONO[f] : 'var(--celda)', tinta: falla ? '#1A0300' : f ? TINTA_EN[f] : 'var(--tinta)',
    borde: x.estado === 'sinluz' ? 'var(--fallaViva)' : x.estado === 'sindatos' ? 'var(--tinta2)' : x.estado === 'aviso' ? 'var(--tinta)' : 'var(--celda)', grueso: bien ? 1.6 : 2.4, raya: x.estado === 'sindatos', apagado: bien && n === 1 && f === 'sol' ? 0.62 + 0.38 * Math.min(1, kw / (x.kwp || 1) / 0.6) : 1,
  }
}
/** Donde hay algo de otra capa y los sistemas están apagados: solo el sitio. */
export const ANCLA: ReturnType<typeof aspecto> = { forma: 'circulo', r: 5, relleno: 'var(--tinta2)', tinta: 'var(--celda)', borde: 'var(--celda)', grueso: 1.6, raya: false, apagado: 1 }
export const nombreDe = (P: Punto[], mas = '') => (P.length > 1 ? diceGrupo(P.map((q) => q.x.estado)) : `${[P[0]!.x.nombre, P[0]!.x.sector].filter(Boolean).join(', ')}${P[0]!.x.asunto ? `: ${P[0]!.x.asunto}` : ''}`) + mas
/** Lo que se le puede pedir a un mapa desde fuera, sea la silueta o el de calles. */
export interface Manejo { todo: () => void; vista: () => Vista; /** Se está mirando una parte, no el país entero. */ cerca: () => boolean; pon: (v: Vista) => void; acerca: (f: number) => void; ocupado: () => boolean }
export interface PropsMapa {
  puntos: Punto[]; sel?: string | null; elegir: (id: string) => void; /** Lo de las demás capas. Solo en el grande. */ encima?: Encima; margen?: [number, number, number, number]
  /** Lo que tapa por abajo la tarjeta del elegido, en px. */ tapado?: number; /** Se tocó donde no hay nada. */ alVacio?: () => void
  manejo?: RefObject<Manejo | null>; /** Si está acercado: para ofrecer la vuelta. */ alCercar?: (si: boolean) => void; /** Un grupo que ni acercado se separa. */ alJuntos?: (ids: string[]) => void
}
const cajaTrazo = (nombres: string[]): Caja | null => { const n = PROVINCIAS.filter((q) => nombres.includes(q.nombre)).flatMap((r) => [...r.trazo.matchAll(/-?\d+(?:\.\d+)?/g)].map((q) => +q[0])), X = n.filter((_, i) => i % 2 === 0), Y = n.filter((_, i) => i % 2); return n.length ? [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] : null }

/**
 * La flota sobre el país. El color dice con qué corre cada casa ahora (sol, batería o calle) y la forma, si algo va mal.
 * Los que se pisan van en un grupo, con su cuenta y la forma del peor. Al mover el mapa solo se cambian sitios: React entra al cambiar de escalón.
 */
export function Mapa({ puntos, sel, elegir, provincia, ponerProvincia, encima, rotulos, encuadre, margen = [0, 0, 0, 0], manejo, alCercar, alJuntos, grande, desde, alVacio, tapado = 0 }: PropsMapa & { provincia: string | null; ponerProvincia: (p: string | null) => void; rotulos?: boolean; /** Provincias que tienen que caber: el mapa se acerca a ellas. */ encuadre?: string[]; /** Es la pantalla entera. */ grande?: boolean; desde?: Vista }) {
  const [ref, { w, h: alto }] = useAncho<HTMLDivElement>(360), h = alto || 260, [sobre, pasar] = useState<string | null>(null), [ma, md, mb, mi] = margen, aw = Math.max(80, w - mi - md), ah = Math.max(80, h - ma - mb), cx = mi + aw / 2, cy = ma + ah / 2
  const pais = encuadra(PAIS, aw, ah), base = useMemo(() => { const c = encuadre && cajaTrazo(encuadre); return c ? encuadra(c, aw, ah, 5) : pais }, [encuadre?.join(), aw, ah]) // eslint-disable-line
  const meta = useMemo(() => { const c = provincia && cajaTrazo([provincia]); return c ? encuadra([c[0] - 30, c[1] - 30, c[2] + 30, c[3] + 30], aw, ah, 5) : base }, [provincia, base]) // eslint-disable-line
  const m = useRef<Mando>(null), mio = useRef(false), toque = useRef(0), tierra = useRef<SVGGElement>(null), pines = useRef<SVGGElement>(null), camino = useRef<SVGGElement>(null), manchas = useRef<SVGGElement>(null), numeros = useRef<SVGGElement>(null), letreros = useRef<HTMLDivElement>(null), vista = useRef(desde ?? meta)
  /** Lo que React necesita saber de la vista: el escalón, por dónde anda y si está acercada. */
  const [E, poner] = useState({ e: escalon(vista.current.k), zx: 0, zy: 0, cerca: false, n: 0 })
  const para = () => poner((q) => ({ ...q, n: q.n + 1 })), S = useMemo(() => puntos.map((q) => ({ id: q.x.id, estado: q.x.estado, ...enMapa(q.x.lat, q.x.lon) })), [puntos]), G = useMemo(() => agrupa(S, E.e), [S, E.e]), grave = (i: number) => GRAVE[S[G[i]!.de[0]!]!.estado]
  const enG = useMemo(() => new Map(G.flatMap((g) => g.de.map((i) => [S[i]!.id, g] as const))), [G]), ve = !encima || encima.sistemas, forma = (P: Punto[]) => (ve ? aspecto(P) : ANCLA), radio = (g: Grupo) => forma(g.de.map((j) => puntos[j]!)).r, { T, R, H, dice } = (encima && m.current?.arma(encima, (id) => enG.get(id), { k: E.e, r: radio, G })) || SIN_NADA, enSel = sel ? G.indexOf(enG.get(sel)!) : -1 // eslint-disable-line
  // Solo los que se ven o están a punto. Los graves y el elegido, encima.
  const cerca = useMemo(() => [...G.keys()].filter((i) => Math.abs(G[i]!.x * E.e - (E.zx * w) / 2) < w + 40 && Math.abs(G[i]!.y * E.e - (E.zy * h) / 2) < h + 40).sort((a, b) => +(a === enSel) - +(b === enSel) || grave(b) - grave(a)), [G, E.zx, E.zy, w, h, enSel]), quedan = alcance(G, ve, dice, G[enSel]), V = ve ? cerca : cerca.filter((i) => quedan.includes(G[i]!)) // eslint-disable-line
  const cuenta = useMemo(() => { const c: Record<string, number> = {}; for (const { x } of puntos) c[x.provincia] = (c[x.provincia] ?? 0) + 1; return c }, [puntos])

  const pinta = () => {
    const v = vista.current, X = (x: number) => cx + (x - v.x) * v.k, Y = (y: number) => cy + (y - v.y) * v.k, a = (g: Grupo) => `${X(g.x).toFixed(1)} ${Y(g.y).toFixed(1)}`
    tierra.current?.setAttribute('transform', `translate(${X(0)} ${Y(0)}) scale(${v.k})`)
    const N = pines.current?.children; V.forEach((i, j) => N?.[j]?.setAttribute('transform', `translate(${a(G[i]!)})`))
    T.forEach((q, j) => { const x = X(q.a.x), y = Y(q.a.y), dx = X(q.b.x) - x, dy = Y(q.b.y) - y, l = q.aparta / (Math.hypot(dx, dy) || 1); camino.current?.children[j]?.setAttribute('d', `M${(x - dy * l).toFixed(1)} ${(y + dx * l).toFixed(1)}l${dx.toFixed(1)} ${dy.toFixed(1)}`) }); R.forEach((q, j) => numeros.current?.children[j]?.setAttribute('transform', `translate(${a(q.g)})`)); H.forEach((q, j) => manchas.current?.children[j]?.setAttribute('transform', `translate(${a(q.g)})`))
    for (const n of (letreros.current?.children ?? []) as Iterable<HTMLElement>) n.style.transform = `translate(${X(+n.dataset.x!)}px, ${Y(+n.dataset.y!)}px)`
    const e = escalon(v.k), zx = Math.round((v.x * e) / (w / 2)), zy = Math.round((v.y * e) / (h / 2)), cerca = grande ? v.k > pais.k * 1.06 : mio.current || !!provincia
    poner((q) => (q.e === e && q.zx === zx && q.zy === zy && q.cerca === cerca ? q : { ...q, e, zx, zy, cerca }))
  }
  /** Hasta que llegan los gestos se cambia de golpe. */
  const va = (z: Vista, seguido?: boolean) => { if (m.current) m.current[seguido ? 'lleva' : 'pon'](z); else { vista.current = z; pinta() } }, todo = () => { mio.current = false; va(base, true); ponerProvincia(null) }
  const lienzo = { pinta, cx, cy, caja: PAIS, min: pais.k, max: TOPE, grande, S, G: quedan, aw, ah, sel, elegir, alJuntos, alVacio, todo }, ya = useRef(lienzo); ya.current = lienzo
  useLayoutEffect(() => {
    let fuera = false; mio.current = !!desde
    void import('./mando.ts').then((d) => { if (fuera) return; m.current = d.mando(ref.current!, vista, () => ya.current, { mio: () => { mio.current = true }, para, doble: () => clearTimeout(toque.current) }); para() }, () => {})
    return () => { fuera = true; clearTimeout(toque.current); m.current?.quita(); m.current = null }
  }, []) // eslint-disable-line
  const antes = useRef(provincia)
  useLayoutEffect(() => { const otra = antes.current !== provincia; antes.current = provincia; if (otra) mio.current = false; va(mio.current ? vista.current : meta, otra) }, [meta]) // eslint-disable-line
  useLayoutEffect(pinta)
  useEffect(() => alCercar?.(E.cerca), [E.cerca]) // eslint-disable-line
  useLayoutEffect(() => { if (manejo) manejo.current = { todo, acerca: (f) => { mio.current = true; va({ ...vista.current, k: vista.current.k * f }, true) }, pon: va, vista: () => vista.current, cerca: () => E.cerca, ocupado: () => !!m.current?.ocupado() } })
  // El elegido no se queda debajo de su tarjeta ni fuera.
  useEffect(() => { const g = grande && sel ? enG.get(sel) : null, v = vista.current; if (g && (Math.abs((g.x - v.x) * v.k) > aw / 2 - 28 || (g.y - v.y) * v.k < 28 - ah / 2 || (g.y - v.y) * v.k > ah / 2 - tapado - 28)) { mio.current = true; va({ ...v, x: g.x, y: g.y + tapado / 2 / v.k }, true) } }, [sel, tapado]) // eslint-disable-line

  const toca = (g: Grupo) => { if (g.de.length === 1) elegir(S[g.de[0]!]!.id); else m.current?.abre(g) }
  const tocaTierra = (p: string) => { clearTimeout(toque.current); if (alVacio) { alVacio(); return } if (cuenta[p] && p !== provincia) toque.current = window.setTimeout(() => ponerProvincia(p), 230) }

  const primero = V.includes(enSel) ? enSel : V.at(-1), laten = ve && V.filter((i) => grave(i) < 2).length <= 8
  return <div ref={ref} className="mapa" data-cerca={E.cerca}>
    <svg width={w} height={h} role="group" aria-label="Mapa de sistemas" onClick={alVacio && ((e) => { if (e.target === e.currentTarget) alVacio() })}><g ref={tierra}>{PROVINCIAS.map((p) => <path key={p.nombre} d={p.trazo} className={`prov ${cuenta[p.nombre] ? 'hay' : ''} ${provincia === p.nombre ? 'on' : ''}`} strokeWidth="2.400" vectorEffect="non-scaling-stroke" onClick={() => tocaTierra(p.nombre)}><title>{`${p.nombre}: ${cuenta[p.nombre] ?? 0}`}</title></path>)}</g>
      {H.length > 0 && <g ref={manchas}>{H.map((q, j) => <circle key={j} r={radio(q.g) + 13} fill={q.color} opacity=".26" />)}</g>}
      {T.length > 0 && <g ref={camino} fill="none" strokeWidth="2.500" strokeDasharray=".1 7" strokeLinecap="round">{T.map((q, j) => <path key={j} stroke={q.color} className={q.pasada ? '' : 'corre'} opacity={q.pasada ? 0.35 : 1} style={{ ['--paso' as string]: -7.1, ['--dur' as string]: '.9s' }} />)}</g>}
      <g ref={pines}>{V.map((i) => { const g = G[i]!, P = g.de.map((j) => puntos[j]!), x = P[0]!.x, a = forma(P), n = P.length, on = i === enSel; return (
        <g key={`${x.id}${n > 1 ? '+' : ''}`} className={`pin ${provincia && !P.some((q) => q.x.provincia === provincia) ? 'lejos' : ''}`} role="button" tabIndex={i === primero ? 0 : -1} aria-label={nombreDe(P, dice.has(g) ? `, ${dice.get(g)}` : '')} aria-pressed={n > 1 ? undefined : on} data-id={x.id} data-n={n > 1 ? n : undefined} onClick={() => toca(g)} onPointerEnter={(e) => { if (e.pointerType !== 'touch') pasar(x.id) }} onPointerLeave={() => pasar(null)}>
          <circle r={Math.max(15, a.r + 4)} fill="transparent" />{laten && grave(i) < 2 && <circle r={a.r - 2} fill="var(--fallaViva)" className="late" opacity=".5" />}{on && <circle r={a.r + 5} fill="none" stroke="var(--tinta)" strokeWidth="2.500" />}
          <path className="pin-f" d={trazo(a.forma, a.forma, 0, a.r)} fill={a.relleno} stroke={a.borde} strokeWidth={a.grueso} strokeDasharray={a.raya ? '2.5 2.5' : undefined} opacity={a.apagado} />{ve && n > 1 && <text y="4.500" textAnchor="middle" fill={a.tinta}>{n}</text>}</g>) })}</g>
      {R.length > 0 && <g ref={numeros} aria-hidden>{R.map((q, j) => <g key={j}>{m.current!.etiqueta(q, radio(q.g))}</g>)}</g>}</svg>
    {rotulos && <div ref={letreros}>{m.current?.rotula(V.map((i): Rotulado => { const P = G[i]!.de.map((j) => puntos[j]!), q = P[0]!.x; return { id: q.id, nombre: q.nombre, x: G[i]!.x, y: G[i]!.y, r: radio(G[i]!), mas: R.filter((o) => o.g === G[i]).map((o) => m.current!.caja(o, radio(o.g))), grave: grave(i), solo: P.length === 1, on: sobre === q.id || sel === q.id } }), { w, h, cx, cy, cerca: E.cerca }).map((q) => <span key={q.id} data-x={q.x} data-y={q.y} className={`mapa-r ${q.on ? 'on' : ''}`} style={{ left: q.dx, top: q.dy, minWidth: q.an }}>{q.nombre}</span>)}</div>}
  </div>
}
