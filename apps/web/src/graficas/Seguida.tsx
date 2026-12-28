import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { diaDeHace, fuenteDias } from '../datos/periodos.ts'
import { num, reloj } from '../datos/modelo.ts'
import { useAncho, useMedia, useMuelle } from '../movimiento'
import { area, Asas, escala, franja, grosor, horaEje, Limites, linea, Noches, useIds } from './comun'
import type { Tono } from '../datos/ficha.ts'
import { AsaSuceso } from './Asa'
import { TONO_SUCESO } from './tono.ts'
import type { Linea } from './Traza'
import { useTramo, useZoom, type Tramo } from './useZoom'
import { alcance, barrasDe, cadaHora, conPuntos, esDia, horaFina, junta, MINIMO_DIAS, trozoDias, valorSuelto, type Fina, type Ventana } from './ventana.ts'
import { Ventanita } from './Zoom'

type Curvas = Record<string, Fina>
export interface Seguidas { base: Curvas | null; cerca: Curvas; falta: boolean; otra: () => void }
/** Lo ya pedido: pasar de barras a líneas y volver no pide nada. */
const hechas = new Map<string, Curvas>(), NADA: Curvas = {}
const guarda = (k: string, f: Curvas) => { if (hechas.size > 30) hechas.delete(hechas.keys().next().value!); hechas.set(k, f) }
/**
 * Las curvas de varios días: una vez el periodo entero, a pasos gruesos, y más finas solo del trozo que se ve al acercar, cuando el dedo para.
 * `k0`: hace cuántos días fue el primero. `dias`: cuántos son. `tosco`: son tantas que no se pide cada lectura, solo medias.
 */
export function useSeguidas(sistema: string, ids: string[], k0: number, dias: number, tramo: Tramo, ahora: number, activo = true, tosco = false): Seguidas {
  const [v] = useTramo(tramo), T = dias * 24, hoy = k0 - dias + 1 <= 0, lista = [...ids].sort().join(), /* Con la fecha, no con «hace cuántos días»: abierta toda la noche, lo de ayer no es lo de hoy. */ de = `${sistema}|${diaDeHace(k0)}|${dias}|${lista}`, /* Con hoy dentro se renueva cada cuarto de hora. */ kb = activo && lista ? `${de}|${hoy ? Math.floor(ahora * 4) : ''}` : '', [r, poner] = useState<{ de: string; f: Curvas } | null>(null), [c, ponCerca] = useState<{ de: string; f: Curvas }>({ de: '', f: NADA }), [falla, fallar] = useState(false), [vez, otraVez] = useState(0)
  useEffect(() => {
    if (!kb) return; const ya = hechas.get(kb); if (ya) { poner({ de, f: ya }); fallar(false); return }
    const corta = new AbortController(); fuenteDias.pide({ sistema, ids: lista.split(','), k0, desde: 0, hasta: T, ahora, senal: corta.signal }).then((f) => { guarda(kb, f); if (!corta.signal.aborted) { poner({ de, f }); fallar(false) } }, () => { if (!corta.signal.aborted) fallar(true) }); return () => corta.abort()
  }, [kb, vez]) // eslint-disable-line
  const base = kb ? hechas.get(kb) ?? (r?.de === de ? r.f : null) : null, z = kb ? trozoDias(v, T) : null, fin = hoy ? (dias - 1) * 24 + ahora : T, kc = !z || !base || z.de[0] >= fin ? '' : `${de}|${z.de}|${z.lecturas && !tosco}|${hoy && z.de[1] > fin ? Math.floor(ahora * 20) : ''}`
  useEffect(() => {
    if (!kc || !z) return; const ya = hechas.get(kc); if (ya) { ponCerca({ de, f: ya }); return }
    const corta = new AbortController(), t = setTimeout(() => { fuenteDias.pide({ sistema, ids: lista.split(','), k0, desde: z.de[0], hasta: z.de[1], lecturas: z.lecturas && !tosco, base: base ?? undefined, ahora, senal: corta.signal }).then((f) => { guarda(kc, f); if (!corta.signal.aborted) ponCerca({ de, f }) }, () => { /* sin detalle: queda la línea gruesa */ }) }, 140)
    return () => { clearTimeout(t); corta.abort() }
  }, [kc]) // eslint-disable-line
  return { base, cerca: z && c.de === de ? c.f : NADA, falta: falla && !base, otra: () => otraVez((q) => q + 1) }
}
/** Cada curva con lo mejor que hay de ella: lo grueso y, donde se ve de cerca, lo fino. */
export const useJuntas = ({ base, cerca }: Seguidas): Curvas => useMemo(() => Object.fromEntries(Object.entries(base ?? NADA).map(([id, f]) => [id, junta(f, cerca[id])])), [base, cerca])

/** Un momento de un periodo de varios días: «jue 24, 2:10 pm». */
export const momento = (h: number, dia: (i: number) => string) => `${dia(Math.floor(h / 24 + 1e-6))}, ${reloj(h % 24)}`
/** Qué trozo se ve: los días y, si es menos de día y medio, también las horas. */
const queSeVe = ([a, b]: Ventana, n: number, dia: (i: number) => string) => { if (b - a > 36) { const [i, j] = barrasDe([a, b], n); return i === j ? dia(i) : `${dia(i)} – ${dia(j)}` } const i = Math.floor(a / 24 + 1e-6), j = Math.floor(b / 24 - 1e-6); return i === j ? (b - a > 23.9 ? dia(i) : `${dia(i)}, ${reloj(a % 24, false)} – ${reloj(b % 24, false)}`) : `${dia(i)}, ${reloj(a % 24, false)} – ${dia(j)}, ${reloj(b % 24, false)}` }
/** Dónde se lee: la hora que se mira si se ve; si no, la última que se ve con algo que leer. */
export const leidaEn = (h: number | null, [a, b]: Ventana, fin: number) => { const q = h ?? fin; return q >= a && q <= b ? q : Math.max(a, Math.min(b, fin)) }

/** Un suceso en la gráfica. `on`: el que se está mirando. */
export interface MarcaS { id: string; t?: string; /** La alerta que se abre al tocarla. */ alerta?: string | null; a: number; b: number; g: Tono; on?: boolean }
export interface CurvaS extends Pick<Linea, 'id' | 'nombre' | 'color' | 'punteada' | 'relleno' | 'fina'> { f: Fina; /** Es una franja: de `f` a `hasta`, con las mismas horas. */ hasta?: (number | null)[]; /** De cerca, entre qué valores se movió cada punto. */ mueve?: Fina }
/**
 * Varios días seguidos, como la gráfica de 24 h: sus noches, el nombre de cada día y la raya con su día y su hora. Lo que no se leyó queda en blanco.
 * El tramo y la hora que se mira los manda la pantalla, para que todas vayan juntas.
 */
export function Seguida({ L, n, k0, dia, tramo, mirada, mirar, fin, u, dec = 0, alto, desde, hasta, limite, banda, nombre, resalta, pie, sucesos, tocar, minimo = MINIMO_DIAS }: { tocar?: (alerta: string) => void; /** Lo que pasó, en horas desde el primer día. */ sucesos?: MarcaS[]; /** Cuánto se puede acercar. */ minimo?: number; L: CurvaS[]; /** Cuántos días. */ n: number; /** Hace cuántos fue el primero. */ k0: number; /** El nombre corto del día `i`: «jue 24». */ dia: (i: number) => string; tramo: Tramo; mirada: number | null; mirar: (h: number | null) => void; /** Hasta dónde puede haber algo leído. */ fin: number; u: string; dec?: number; alto: number; desde?: number; hasta?: number; limite?: { v: number; t: string }[]; banda?: [number, number]; nombre: string; resalta?: string | null; pie?: ReactNode }) {
  const T = n * 24, [V, pon] = useTramo(tramo), [va, vb] = V, [ref, { w }] = useAncho<HTMLDivElement>(420), id = useIds(), IZQ = 38, DER = 8, B = 24, W = Math.max(10, w - IZQ - DER), cerca = !esDia(V, T), h = leidaEn(mirada, V, fin), dice = cerca || mirada !== null, asas = useMedia('(pointer: coarse)') && cerca
  const Z = useZoom<SVGSVGElement>({ v: V, pon, izq: IZQ, W, total: T, minimo, mirar, elegir: mirar, mirada, cursor: h, tope: fin, ahora: fin }), { marco } = Z
  const dato = (q: number | null): q is number => q !== null, Q = useMemo(() => { let a = Infinity, b = -Infinity; for (const l of L) for (const K of [l.f.v, l.hasta ?? []]) for (const q of K) if (q !== null) { a = Math.min(a, q); b = Math.max(b, q) } return a > b ? null : [a, b] as const }, [L]), hi0 = Math.max(Q?.[1] ?? 0, ...(limite ?? []).map((l) => l.v), 0.01), lo0 = desde ?? Math.min(0, Q?.[0] ?? 0), entero = hasta !== undefined ? [lo0, hasta, [lo0, (lo0 + hasta) / 2, hasta]] as const : escala(lo0, hi0, alto > 260 ? 4 : 3)
  const S = cerca ? L.flatMap((l) => [l.f.v, l.hasta ?? [], ...(l.mueve ? [l.mueve.min ?? [], l.mueve.max ?? []] : [])].flatMap((K, j) => K.filter((_, i) => { const q = horaFina(j > 1 ? l.mueve! : l.f, i); return q >= va && q <= vb }))).filter(dato) : [], E = S.length ? escala(...alcance(S, [entero[0], entero[1]], true), alto > 260 ? 4 : 3) : entero, [lo, hi, marcas] = hasta !== undefined && E[1] > hasta && E[0] < hasta ? [E[0], hasta, [...E[2].filter((q) => q < hasta - (hasta - E[0]) * 0.22), hasta]] as const : E
  const arr = useMuelle(cerca ? 40 : 8, muelles.efecto.normal, 0.1), lo1 = useMuelle(lo, muelles.efecto.lento, 0.002), hi1 = useMuelle(hi, muelles.efecto.lento, 0.002), x = (q: number) => IZQ + ((q - va) / (vb - va)) * W, y = (v: number) => arr + (1 - (v - lo1) / (hi1 - lo1 || 1)) * (alto - arr - B), nivel = (v: number) => y(Math.max(lo, v)), paso = marcas.length > 1 ? Math.abs(marcas[1]! - marcas[0]!) : 1, decE = [0, 1, 2, 3].find((d) => marcas.every((q) => Math.abs(q * 10 ** d - Math.round(q * 10 ** d)) < 1e-6 * 10 ** d + 1e-9)) ?? 1
  const d0 = Math.max(0, Math.floor(va / 24)), d1 = Math.min(n - 1, Math.ceil(vb / 24) - 1), dias = Array.from({ length: d1 - d0 + 1 }, (_, i) => d0 + i), ancho = (24 / (vb - va)) * W, /** Con el día ancho, el eje dice horas; si no, los días, cada uno en su mediodía. */ porHoras = ancho > 210, cada = Math.max(1, Math.ceil(50 / ancho)), cadaH = porHoras ? [cadaHora(V, W), 12].find((q) => (q / (vb - va)) * W >= 44) ?? 12 : 0, texto = momento(h, dia), pill = texto.length * 3.4 + (asas ? 20 : 9), xh = Math.min(w - pill - 1, Math.max(IZQ + pill - 10, x(h))), libre = (c: number, z: number) => c - z > IZQ - 12 && c + z < w + 2 && !(dice && Math.abs(c - xh) < pill + z + 4)
  /** Solo lo que asoma, y un punto a cada lado: un mes de cerca no se dibuja entero en cada fotograma. */
  const corta = (f: Fina): [number, number] => { let a = 0, b = f.v.length - 1; while (a < b && horaFina(f, a + 1) < va) a++; while (b > a && horaFina(f, b - 1) > vb) b--; return [a, b] }
  return <div ref={ref} className="traza" style={{ height: alto }}><svg ref={Z.ref} width={w} height={alto} role="slider" tabIndex={0} aria-label={nombre} aria-valuemin={0} aria-valuemax={T} aria-valuenow={+h.toFixed(2)} aria-valuetext={`${texto}: ${L.filter((l) => l.nombre).map((l) => `${l.nombre} ${num(valorSuelto(l.f, h), dec)} ${u}`).join(', ')}`} data-tramo={`${va.toFixed(2)}-${vb.toFixed(2)}`} data-puntos={L.reduce((a, l) => Math.max(a, l.f.v.length), 0)} data-seguida style={{ display: 'block', touchAction: 'pan-y', cursor: 'crosshair' }} {...Z.raton} onKeyDown={Z.tecla}>
    <defs><clipPath id={id('m')}><rect x={IZQ - 1} y="0" width={W + 2} height={alto - B + 1} /></clipPath>{L.filter((l) => l.relleno).map((l) => <linearGradient key={l.id} id={id('g' + l.id)} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l.color} stopOpacity=".38" /><stop offset="1" stopColor={l.color} stopOpacity=".03" /></linearGradient>)}</defs>
    <g clipPath={`url(#${id('m')})`}><Noches v={V} n={n} k={k0} x={x} y={8} alto={alto - 8 - B} />
      {sucesos?.filter((q) => q.b >= va && q.a <= vb).map((q) => <g key={q.id} opacity={q.on ? 1 : 0.45}><rect x={x(q.a)} y="8" width={Math.max(0, x(Math.min(q.b, fin)) - x(q.a))} height={alto - 8 - B} fill={TONO_SUCESO[q.g]} opacity=".15" /><path d={`M${x(q.a)} 8V${alto - B}`} stroke={TONO_SUCESO[q.g]} strokeWidth="1.8" strokeDasharray="2 4" strokeLinecap="round" /></g>)}</g>
    {banda && banda[1] > lo && banda[0] < hi && <rect x={IZQ} y={y(Math.min(hi, banda[1]))} width={W} height={Math.max(0, y(Math.max(lo, banda[0])) - y(Math.min(hi, banda[1])))} rx="6" fill="var(--bien)" opacity=".1" />}
    {marcas.map((v, i) => <g key={i}><path d={`M${IZQ} ${y(v)}H${w - DER}`} stroke="var(--rejilla)" /><text x={IZQ - 7} y={y(v) + (i === marcas.length - 1 ? 8 : i ? 4 : 0)} textAnchor="end" className="eje">{Q || limite?.length ? num(v, Math.max(decE, hi - lo < 4 && paso < 1 ? 1 : 0)) : ''}</text></g>)}
    <Limites L={limite?.filter((l) => l.v <= hi && l.v >= lo)} y={y} izq={IZQ} der={w - DER} />
    <g clipPath={`url(#${id('m')})`}>{L.map((l) => { const [a, b] = corta(l.f), X = (i: number) => x(horaFina(l.f, i)), op = resalta && resalta !== l.id; if (l.hasta) return <path key={l.id} d={franja(l.f.v.slice(a, b + 1), l.hasta.slice(a, b + 1), (i) => X(i + a), y)} fill={l.color} opacity={op ? 0.14 : 0.34} />; const M = conPuntos(l.mueve); return <g key={l.id}>{M?.min && M.max && <path className="franja" d={franja(M.min, M.max, (i) => x(horaFina(M, i)), nivel)} fill={l.color} opacity={op ? 0.08 : 0.26} />}{l.relleno && <path d={area(l.f.v, X, nivel, a, b)} fill={`url(#${id('g' + l.id)})`} />}<path className="linea-d" d={linea(l.f.v, X, y, a, b)} fill="none" stroke={l.color} strokeWidth={resalta === l.id ? 3.2 : grosor(l, ancho < 26 ? 1.8 : 2.2)} opacity={op ? 0.28 : 1} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={l.punteada ? '7 5' : undefined} /></g> })}
    {marco && <rect x={x(Math.min(...marco))} y="8" width={Math.abs(x(marco[1]) - x(marco[0]))} height={alto - 8 - B} fill="var(--bateria)" opacity=".24" />}
    {dice && <path d={`M${x(h)} 4V${alto - B}`} stroke="var(--tinta)" strokeWidth="1.500" opacity=".4" />}
    {dice && L.map((l) => { const v = valorSuelto(l.f, h); return v !== null && !l.hasta && <circle key={l.id} cx={x(h)} cy={y(v)} r={l.fina ? 3.6 : 5} fill={l.color} stroke="var(--fondo-celda, var(--celda))" strokeWidth={l.fina ? 1.8 : 2.5} opacity={resalta && resalta !== l.id ? 0.28 : 1} /> })}</g>
    {porHoras ? Array.from({ length: Math.ceil((vb - va) / cadaH) + 1 }, (_, i) => (Math.ceil((va + 0.001) / cadaH) + i) * cadaH).filter((q) => q < vb).map((q) => { const m = Math.abs(q / 24 - Math.round(q / 24)) < 1e-6, t = m ? dia(Math.min(n - 1, Math.round(q / 24))) : q % 1 ? reloj(q % 24) : horaEje(q % 24); return libre(x(q), t.length * 3.4) && <text key={q.toFixed(3)} x={x(q)} y={alto - 6} textAnchor="middle" className="eje" fontWeight={m ? 700 : undefined}>{t}</text> })
      : dias.filter((d) => (n - 1 - d) % cada === 0).map((d) => { const c = x(d * 24 + 12), t = dia(d); return libre(c, t.length * 3.4) && <text key={d} x={c} y={alto - 6} textAnchor="middle" className="eje">{t}</text> })}
    {dice && <g transform={`translate(${xh} ${alto - 11})`} style={{ pointerEvents: 'none' }}><rect x={-pill} y="-11" width={pill * 2} height="22" rx="11" fill="var(--flotante)" />{asas && <Asas x={pill - 7} />}<text textAnchor="middle" y="4.500" fontSize="12" fontWeight="600" fill="var(--sobreFlotante)">{texto}</text></g>}
  {tocar && sucesos?.map((q) => q.alerta && q.a >= va && q.a <= vb && <AsaSuceso key={q.id} x={x(q.a)} g={q.g} t={q.t ?? ''} tenue={q.on === false} toca={() => tocar(q.alerta!)} />)}
  </svg><Ventanita v={V} pon={pon} total={T} clase="encima" entero="al periodo entero" dice={queSeVe(V, n, dia)} />{pie}</div>
}
