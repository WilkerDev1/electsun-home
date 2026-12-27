import { useDeferredValue, useMemo, type CSSProperties, type PointerEvent as PE, type ReactNode } from 'react'
import { ENTRA, type TipoPaso } from '../datos/ficha.ts'
import { num } from '../datos/modelo.ts'
import { coloca, rotula, type Punto, type Rotulo } from '../diagrama/coloca'
import { enPts, tubo } from '../diagrama/plano'
import { Corriente } from '../escena/Corriente'
import { Icono, type NombreIcono } from '../iconos'
import { FotoEstudio } from '../pantallas/estudio'
import { Valor, type Foto } from './Dibujo'
import type { Clase, Id } from './motor.ts'
import type { Grupo, Hilo } from './grupos.ts'
import { CON_FOTO, cuerposDe, MUCHOS, separa, simbolosDe, tramos, type Tendido } from './montaje.ts'
import { choca, llevaSimbolo, mide, pisa, type Caja, type P, type Tarjeta } from './orden.ts'
import { juntaStrings, type Cifra, type Fila, type Lente, type Pintura, type PinturaH } from './pintura.ts'
import { Simbolo } from './simbolos'

export const COLOR = { sol: '#F7A230', bateria: '#31B6EF', calle: '#9AA8BE', nada: '#5CCF90' }
/** Un paso de «Qué revisar», en su sitio. `en`: la pieza o el cable del dibujo; `k` y `j`, dónde dentro de él. */
export interface Marca { n: number; rot: string; tipo: TipoPaso; peligro?: boolean; en: Id; pieza: boolean; k?: number; j?: number; on?: boolean }
const GRUESO: Partial<Record<Clase, number>> = { bateria: 8, monitoreo: 2.4 }
const AC = 6
/** Por debajo de esto un panel no se distingue del de al lado: el string entero es un solo elemento. */
const CHICO = 18
export const grosor = (o: Tendido, h: Hilo) => { const c = o.e.grupos.find((g) => g.id === h.de)?.clase; return GRUESO[c!] ?? AC }

// ── Los cables ──
interface HiloP { une: string; id: Id; d: string[]; g: number; v: PinturaH; on: boolean; falta: boolean; dc?: boolean; nombre: string; toca: () => void }
function Hebra({ d, g, v, on, falta, dc, nombre, toca, id, une }: HiloP) {
  const dato = v.color === 'nada', hay = Math.abs(v.kw ?? 0) > 0.04, a = v.noEsta || (falta && v.falta), color = v.cortado || v.calla ? '#EA4C3A' : dato ? (v.noEsta ? '#8A96AA' : COLOR.nada) : v.abierto ? COLOR.calle : hay ? COLOR[v.color] : '#5E6B82'
  return <g role="button" tabIndex={-1} data-hilo={id} data-une={une} aria-label={nombre} className={`cable dm-h ${on ? 'on' : ''} ${v.mal ? 'mal' : ''}`} onClick={(e) => { e.stopPropagation(); toca() }}>
    {d.map((q, i) => <path key={i} d={q} stroke="transparent" strokeWidth={Math.max(26, g * 3)} />)}{d.map((q, i) => <path key={i} d={q} className="c-halo" strokeWidth={g + 5} />)}{!a && d.map((q, i) => <path key={i} d={q} className="c-sombra" strokeWidth={g} transform="translate(1.5 3)" />)}
    {d.map((q, i) => <g key={i}><path d={q} className="c-funda" strokeWidth={g} strokeDasharray={a ? '8 9' : undefined} /><path d={q} stroke={color} strokeWidth={dato ? 1.1 : g * 0.46} strokeDasharray={v.cortado ? '1.500 8' : v.calla ? '2 5' : dato ? '5 4' : a ? '8 9' : undefined} />{dc && !a && <path d={q} stroke="#fff" strokeOpacity=".28" strokeWidth=".7" />}</g>)}</g>
}
interface Comun { o: Tendido; pintura: Pintura; sel: Id | null; elegir: (id: Id | null) => void; falta: boolean }
/** Un string que no da se ve en su propio cable, no en el mazo entero. */
const delString = (o: Tendido, pintura: Pintura, id: Id, v: PinturaH): PinturaH => { const f = pintura.t['panel']?.filas?.find((q) => q.id === id); return f?.mal ? { ...v, kw: 0, cortado: true } : v }
export function Cables({ o, pintura, sel, elegir, falta, nombre }: Comun & { nombre: (h: Hilo) => string }) {
  return <>{o.trazos.flatMap(({ h, pts }) => {
    const v = pintura.h[h.id]!, on = sel === h.id, X = { v, falta, nombre: nombre(h), une: `${h.de} ${h.a}` }
    if (h.de === 'panel' && o.mazo.length) return o.mazo.map((m) => <Hebra key={m.id} id={h.id} {...X} v={delString(o, pintura, m.id, v)} d={[tubo(m.pts, 11)]} g={m.ancho} dc on={on || sel === m.id} toca={() => elegir(h.id)} />)
    return [<Hebra key={h.id} id={h.id} {...X} d={conRamales(o, h, pts)} g={grosor(o, h)} on={on} toca={() => elegir(h.id)} />]
  })}</>
}
/** El cable y, si son varias baterías, el de cada una hasta él. El de la última y el común son uno solo: dobla sin costura. */
function conRamales(o: Tendido, h: Hilo, pts: P[]): string[] { const R = o.ramales.filter((r) => r.h === h.id); if (!R.length) return [tubo(pts, 12)]; const u = R.at(-1)!; return [...R.slice(0, -1).map((r) => tubo(r.pts, 12)), tubo([...u.pts.slice(0, -1), ...pts], 12)] }
export function Corrientes({ o, pintura, falta }: Pick<Comun, 'o' | 'pintura' | 'falta'>) {
  return <>{o.trazos.flatMap(({ h, pts }) => {
    const v = pintura.h[h.id]!; if (v.cortado || v.abierto || v.color === 'nada' || (falta && v.falta)) return []
    const G = (k: string, d: string, r: number, kw: number | null) => <Corriente key={k} d={d} kw={kw} color={COLOR[v.color]} alReves={v.alReves} ancho={o.w} alto={o.h} r={r} cada={48} />
    if (h.de === 'panel' && o.mazo.length) return o.mazo.map((m) => G(m.id, tubo(m.pts, 11), Math.max(1.1, m.ancho * 0.38), delString(o, pintura, m.id, v).cortado ? 0 : v.kw === null ? null : v.kw / o.mazo.length))
    return conRamales(o, h, pts).map((d, i) => G(`${h.id}${i}`, d, grosor(o, h) * 0.36, v.kw))
  })}</>
}

// ── Los equipos ──
interface EquipoP { t: Tarjeta; p: Pintura['t'][string]; f: Foto; on: boolean; sel: Id | null; falta: boolean; elegir: (id: Id) => void; editar: boolean; aire: { px: number; py: number; mal: boolean } | null; nivel: number; manos: Record<string, unknown>; dice: string }
/** Un equipo como es: su foto con su sombra, apoyada en el lienzo. */
export function Equipo({ t, p, f, on, sel, falta, elegir, editar, aire, nivel, manos, dice }: EquipoP) {
  const { g, m } = t, marco: CSSProperties = { left: t.x, top: t.y, width: t.w, height: t.h, ...(aire && { transform: `translate(${aire.px - t.x}px, ${aire.py - t.y}px) scale(1.02)` }) }, U = m!.unidades, clase = `dm-e c-${g.clase} ${on ? 'on' : ''} ${p.mal ? 'mal' : ''} ${falta && p.falta ? 'falta' : ''} ${p.noEsta ? 'noesta' : ''} ${f.vacia ? 'porpon' : ''} ${aire ? 'aire' : ''} ${aire?.mal ? 'nocabe' : ''}`
  if (m!.que === 'strings') return <div className={`${clase} dm-techo`} style={{ ...marco, ['--luz' as string]: f.brillo ?? 1 }} data-id={g.id} tabIndex={editar ? 0 : -1} role="group" aria-label={p.nombre} {...manos}>{m!.cuerdas!.map((c) => { const q = p.filas!.find((x) => x.id === c.id)!; return <button type="button" key={c.id} data-id={c.id} className={`dg-string dm-string ${c.pw < CHICO ? 'chico' : ''} ${q.mal ? 'mal' : ''} ${sel === c.id ? 'on' : ''}`} style={{ left: c.x, top: c.y, width: c.w, height: c.h }} tabIndex={editar ? -1 : 0} aria-pressed={sel === c.id} aria-label={`String ${q.n}, ${q.paneles} paneles${q.v === null ? '' : `, ${num(q.v, q.dec)} ${q.u}`}`} onClick={() => elegir(c.id)}>{c.pw < CHICO ? <i style={{ left: 0, width: c.w, ['--pw' as string]: `${c.pw}px` }} /> : Array.from({ length: c.paneles }, (_, i) => <i key={i} style={{ left: i * c.pw, width: c.pw * 0.94 }} />)}</button> })}</div>
  const pieza = f.pieza ?? CON_FOTO[g.clase]
  return <button type="button" className={clase} style={marco} data-id={g.id} aria-pressed={on} aria-label={dice} onClick={() => elegir(g.id)} {...manos}>
    {[...U].reverse().map((u, i) => <span key={i} className="dm-u" style={{ left: u.x, top: u.y, width: u.w, height: u.h }}>{m!.que === 'casa' ? f.propia?.(u.h, u.w, true) : <FotoEstudio id={pieza!} vista="frontal" alto={u.h} estado={f.estado} nitida={nivel === 2} luz={f.luz} pantalla={f.pantalla} carga={f.carga} interior={pieza === 'bateria-pared'} />}</span>)}
  </button>
}

// ── Lo que se lee encima ──
const Eti = ({ x, y, clase = '', ancla = 'c', id, children }: { x: number; y: number; clase?: string; ancla?: 'c' | 'ii' | 'ia'; id?: string; children: ReactNode }) => <span className={`dg-e ${ancla} ${clase}`} data-e={id} style={{ left: x, top: y }}>{children}</span>
const dosLineas = (t: string) => { if (t.length < 15) return t; const E = [...t.matchAll(/ /g)].map((q) => q.index); if (!E.length) return t; const k = E.reduce((a, q) => (Math.abs(q - t.length / 2) < Math.abs(a - t.length / 2) ? q : a)); return `${t.slice(0, k)}\n${t.slice(k + 1)}` }
const anchoT = (t: string) => t.length * 7.6 + 20
const anchoN = (t: string) => [...t].reduce((s, q) => s + (q === ',' || q === '.' ? 4.4 : 8.9), 0)
const anchoC = (c: Cifra, icono = 0) => (c.texto ? anchoT(c.texto) + icono : (c.v === null ? 12 : anchoN(num(c.v, c.dec))) + (c.aprox ? 13 : 0) + (c.tope ? 22 : 0) + c.u.length * 8.7 + (c.van ? c.van.length * 7 + 6 : 0) + 30 + icono)
const TERMO: NombreIcono = 'termometro'
/** Se dibujan tres como mucho: si hay más, se dice cuántos. */
const cuantos = (t: Tarjeta): ReturnType<typeof lee> => { const U = t.m!.unidades, n = t.g.piezas.length; return U.length && n > U.length ? [{ x: t.x + U[0]!.x + U[0]!.w / 2, y: t.y + U[0]!.y + U[0]!.h * 0.2, w: 52, h: 26, ve: <b className="dm-modo">× {n}</b> }] : [] }
const encima = (...a: Parameters<typeof lee>) => [...lee(...a), ...cuantos(a[0])]
/** Lo que se lee sobre el propio equipo: su carga, lo que está haciendo, su temperatura. */
function lee(t: Tarjeta, p: Pintura['t'][string], l: Lente, z: number): { x: number; y: number; w: number; h: number; ve: ReactNode; mal?: boolean }[] {
  const C = (c: Cifra, k: number, icono?: NombreIcono) => t.m!.unidades.slice(0, t.g.clase === 'inversor' ? 1 : 9).map((u) => ({ x: t.x + u.x + u.w / 2, y: t.y + u.y + u.h * k, w: anchoC(c, icono ? 20 : 0), h: 26, mal: c.mal, ve: <>{icono && <Icono n={icono} t={15} />}<Valor c={c} /></> }))
  // Varias pegadas y con cifra ancha: una sola, en la del medio.
  const una = (L: ReturnType<typeof C>) => (L.length > 1 && Math.abs(L[1]!.x - L[0]!.x) < (L[0]!.w + 4) * z ? [L[Math.floor(L.length / 2)]!] : L)
  if (t.g.clase === 'bateria') return l === 'c' && p.cifra ? una(C(p.cifra, 0.5, TERMO)) : p.junto ? C({ v: +p.junto.replace(/\D/g, ''), dec: 0, u: '%' }, 0.5) : p.cifra?.tope ? C(p.cifra, 0.5) : []
  if (t.g.clase === 'inversor') { if (l === 'c' && p.cifra) return C(p.cifra, 0.72, TERMO); if (p.cifra?.texto || p.cifra?.tope || p.cifra?.van) return C(p.cifra, 0.72); if (!p.modo) return []; const L = dosLineas(p.modo).split('\n'); return C({ v: null, dec: 0, u: '' }, 0.72).map((q) => ({ ...q, w: Math.max(...L.map(anchoT)), h: L.length > 1 ? 44 : 26, ve: <b className="dm-modo">{L.join('\n')}</b> })) }
  if (t.g.clase === 'monitoreo' && p.cifra && (p.cifra.mal || p.noEsta)) return [{ x: t.x + t.w / 2, y: t.y + t.h * 0.66, w: anchoT(p.cifra.texto!), h: 26, mal: p.cifra.mal, ve: <b className="dm-modo">{p.cifra.texto}</b> }]
  return []
}
const NOMBRE_TRAMO = (L: Hilo[], o: Tendido, t: Pintura['t']): [string, string] => { const C = (id: Id) => o.e.grupos.find((g) => g.id === id)!.clase, ids = new Set(L.flatMap((h) => [h.de, h.a])), hay = (c: Clase) => [...ids].find((id) => C(id) === c); if (hay('bateria')) return ['Batería', 'var(--bateria)']; if (hay('calle')) return ['La calle', 'var(--calle)']; if (hay('generador')) return ['Generador', 'var(--calle)']; const c = hay('carga'); if (c) return [t[c]?.nombre ?? 'La casa', 'var(--casa)']; if (hay('medidor')) return ['La calle', 'var(--calle)']; return ['Salida', 'var(--sol)'] }

export interface RotulosP { o: Tendido; pintura: Pintura; lente: Lente; z: number; letra: number; nivel: number; marcas?: Marca[]; sel: Id | null; elegir: (id: Id | null) => void; falta: boolean; quietos: boolean; /** Lo que sobra a cada lado del dibujo cuando manda el alto: ahí también cabe un rótulo. */ holgura?: number }
/**
 * Las cifras, los símbolos de los cables, los nombres y los pasos: cada cosa busca un sitio donde no tape a otra. `z`, lo que mide en el plano un
 * píxel de rótulo a la distancia de ahora: al acercarse hay más sitio y salen los nombres y los calibres.
 */
export function Rotulos({ o, pintura, lente, z, letra, nivel, marcas, sel, elegir, falta, quietos, holgura = 0 }: RotulosP) {
  const zm = useDeferredValue(z), T = o.tarjetas.filter((t) => !t.g.union), dos = T.filter((t) => t.g.clase === 'tablero').length > 1, tec = T.find((t) => t.m!.que === 'strings'), filas = tec ? pintura.t['panel']!.filas! : []
  /** Lo que sería igual en todos los strings se dice una vez, en su cable. Con muchos, cada cifra sale al acercarse; el que no da, siempre. */
  const junto = useMemo(() => juntaStrings(filas, lente, pintura.t['panel']?.cifra), [pintura, lente]), calla = (q: Fila) => junto.calla(q) || (!q.mal && filas.length > MUCHOS && nivel < 2), rotulada = (q: Fila) => q.mal || filas.length <= MUCHOS || nivel > 1 || sel === q.id
  const dentro = useMemo(() => T.flatMap((t) => encima(t, pintura.t[t.g.id]!, lente, zm).map((q, i) => ({ ...q, id: `${t.g.id}${i}` }))), [o, pintura, lente, zm])
  /** Los tramos con lo que pasa por ellos y por dónde se puede poner. */
  const cifras = useMemo(() => { const X = tramos(o.e).flatMap((L) => {
    const largo = (h: Hilo) => mide(o.trazos.find((t) => t.h.id === h.id)?.pts ?? []), [nombre, color] = NOMBRE_TRAMO(L, o, pintura.t), mira = (h: Hilo) => pintura.h[h.id]!, corte = L.find((h) => mira(h).cortado), H = [...L].sort((a, b) => +!!mira(b).cortado - +!!mira(a).cortado || +(b.a === 'inversor' || b.de === 'inversor') - +(a.a === 'inversor' || a.de === 'inversor') || largo(b) - largo(a)), c0 = mira(H[0]!).cifra; if (!c0 || lente === 'c') return []
    const gen = L.some((h) => o.e.grupos.find((g) => g.id === h.de)!.clase === 'generador'), c: Cifra = corte ? { v: null, dec: 0, u: '', texto: 'Sin luz', mal: true } : gen && c0.v === 0 ? { v: null, dec: 0, u: '', texto: 'Parado' } : c0
    return [{ id: `c-${L[0]!.id}`, hilo: H[0]!.id, c, nombre, color, H }]
  }), P = o.e.hilos.find((h) => h.de === 'panel'); if (P) for (const c of junto.dice) X.push({ id: `p-${c.texto ?? 'total'}`, hilo: P.id, c, nombre: 'Paneles', color: 'var(--sol)', H: [P] })
    const sabe = X.some((q) => q.c.v !== null || q.c.texto); return X.filter((q) => !sabe || q.c.v !== null || q.c.texto) }, [o, pintura, lente, junto])
  const R = useMemo(() => {
    const caja = (x: number, y: number, w: number, h = 26): Caja => ({ x: x - (w / 2) * zm, y: y - (h / 2) * zm, w: w * zm, h: h * zm }), n1 = nivel > 0, S = simbolosDe(o, letra).map((s) => ({ x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h }))
    const ocupa: Caja[] = [...cuerposDe(o), ...S, ...dentro.map((d) => caja(d.x, d.y, d.w, d.h)), ...(tec?.m!.cuerdas ?? []).filter((c) => rotulada(filas.find((f) => f.id === c.id)!)).flatMap((c) => [{ x: tec!.x + c.x, y: tec!.y + c.y - 30 * zm, w: tec!.m!.etiqueta! * (zm / letra), h: 30 * zm }, ...(nivel > 1 ? [{ x: tec!.x + c.x + c.w - 178 * zm, y: tec!.y + c.y - 30 * zm, w: 178 * zm, h: 30 * zm }] : [])])]
    const otros = (id: Id[]) => [...o.trazos.filter((t) => !id.includes(t.h.id) && t.h.de !== 'panel').map((t) => t.pts), ...(id.some((q) => o.trazos.find((t) => t.h.id === q)?.h.de === 'panel') ? [] : o.mazo.map((m) => m.pts)), ...o.ramales.filter((r) => !id.includes(r.h)).map((r) => r.pts)], puesto: Record<string, P> = {}, lleno = [...ocupa]
    /** Primero, donde no tape a nadie ni pise un cable ajeno; si no hay, el hueco más cercano, y pasar por encima de un cable cuesta. */
    const pon = (id: string, w: number, h: number, sitios: P[], suyos: Id[], sobra: boolean) => {
      const X = otros(suyos), c = ([x, y]: P): Caja => ({ x: x - w / 2, y: y - h / 2, w, h }), cabe = ([x, y]: P) => x - w / 2 >= -0.5 - holgura && x + w / 2 <= o.w + 0.5 + holgura && y - h / 2 >= -4 * zm && y + h / 2 <= o.h + 6 * zm, cruza = (p: P) => X.some((k) => pisa(k, c(p), 2 * zm)), dentroDe = ([x, y]: P): P => [Math.max(w / 2 - holgura, Math.min(o.w - w / 2 + holgura, x)), y]
      let q = rotula([{ id, w, h, sitios: sitios.map(dentroDe).filter((p) => cabe(p) && !cruza(p)), sobra: true } as Rotulo], lleno, 3 * zm)[id]
      if (!q && !sobra) { const [x0, y0] = dentroDe(sitios[0]!); q = Array.from({ length: 41 * 41 }, (_, i): P => [x0 + ((i % 41) - 20) * 9, y0 + (Math.floor(i / 41) - 20) * 9]).filter((p) => cabe(p) && !lleno.some((k) => choca(c(p), k, 1.2 * zm))).map((p) => ({ p, m: Math.hypot(p[0] - x0, p[1] - y0) + (cruza(p) ? 50 : 0) })).reduce<{ p: P | null; m: number }>((a, b) => (b.m < a.m ? b : a), { p: null, m: Infinity }).p ?? [x0, y0] }
      if (q) { puesto[id] = q; lleno.push(c(q)) } return !!q
    }
    for (const q of cifras) {
      const w = (anchoC(q.c, 14) + (n1 ? q.nombre.length * 7.4 + 5 : 0)) * zm, h = 27 * zm, D = q.H.map((x) => { const p = o.trazos.find((t) => t.h.id === x.id)!.pts, r = o.ramales.filter((k) => k.h === x.id).at(-1); return r ? [...r.pts.slice(0, -1), ...p] : p }), cerca = D.flatMap((p, i) => { const l = mide(p), n = Math.max(6, Math.ceil(l / 12)); return Array.from({ length: n + 1 }, (_, k) => ({ q: enPts(p, k / n).q as P, m: Math.abs(k / n - 0.5) * 1.2 + i * 0.7 })) }).sort((a, b) => a.m - b.m).map((k) => k.q)
      pon(q.id, w, h, [...cerca, ...cerca.flatMap(([x, y]): P[] => [[x + w / 2 + 7 * zm, y], [x - w / 2 - 7 * zm, y], [x, y + 21 * zm], [x, y - 21 * zm], [x + w / 2 + 7 * zm, y + 20 * zm], [x - w / 2 - 7 * zm, y + 20 * zm]])], q.H.map((x) => x.id), false)
    }
    /** Alrededor de un equipo: debajo, encima y a los lados. */
    const vera = (t: Tarjeta, w: number, h: number): P[] => { const u = t.m!.unidades[0] ?? { x: 0, y: 0, w: t.w, h: t.h }, x0 = t.x + Math.min(...(t.m!.unidades.length ? t.m!.unidades : [u]).map((v) => v.x)), x1 = t.x + Math.max(...(t.m!.unidades.length ? t.m!.unidades : [u]).map((v) => v.x + v.w)), y0 = t.y + u.y, y1 = t.y + u.y + u.h, cx = (x0 + x1) / 2, a = 6 * zm; return [[cx, y1 + h / 2 + a], [cx, y0 - h / 2 - a], ...[0.5, 0.25, 0.75, 0.05, 0.95].flatMap((k): P[] => [[x1 + w / 2 + a, y0 + (y1 - y0) * k], [x0 - w / 2 - a, y0 + (y1 - y0) * k]]), ...[14, 28, 44].flatMap((d): P[] => [[cx, y1 + h / 2 + d], [cx, y0 - h / 2 - d], [cx + 8, y0 - h / 2 - d], [x1 + w / 2 + d, y1], [x0 - w / 2 - d, y1]])] }
    for (const t of T) { const c = pintura.t[t.g.id]!.cifra, l = lados(t, pintura, lente); if (l && c) { const w = l.w * zm, h = 27 * zm; pon(`l-${t.g.id}`, w, h, vera(t, w, h), o.trazos.filter((k) => k.h.de === t.g.id || k.h.a === t.g.id).map((k) => k.h.id), false) } }
    const nombres = T.filter((t) => t.m!.que !== 'carta' && t.m!.que !== 'strings' && (n1 || (dos && t.g.clase === 'tablero')))
    for (const t of nombres) { const w = anchoT(rotuloDe(t, pintura)) * zm, h = 24 * zm, [bajo, sobre, ...resto] = vera(t, w, h); pon(`n-${t.g.id}`, w, h, t.g.clase === 'tablero' ? [sobre!, bajo!, ...resto] : [bajo!, sobre!, ...resto], [], n1 || !dos) }
    if (nivel > 1) for (const t of o.trazos) { const k = pintura.h[t.h.id]!.conductor; if (!k) continue; const w = anchoT(k) * zm, h = 24 * zm, s = t.simbolo, l = mide(t.pts), F: P[] = [...(s ? [[s[0], s[1] + 28 * zm], [s[0], s[1] - 28 * zm], [s[0] + w / 2 + 18 * zm, s[1]], [s[0] - w / 2 - 18 * zm, s[1]]] as P[] : []), ...Array.from({ length: Math.ceil(l / 14) }, (_, i) => enPts(t.pts, (i * 14) / l).q as P).flatMap(([x, y]): P[] => [[x, y], [x, y + 20 * zm], [x, y - 20 * zm]])]; pon(`k-${t.h.id}`, w, h, F, [t.h.id], true) }
    return { puesto, lleno }
  }, [o, zm, nivel, cifras, dentro, letra, holgura]) // eslint-disable-line
  /** Los pasos de «Qué revisar», junto a lo que señalan. */
  const pasos = useMemo(() => {
    if (!marcas?.length) return []
    const entra = (id: Id): P => { const m = o.mazo.find((q) => q.id === id) ?? o.mazo[0], inv = T.find((t) => t.g.clase === 'inversor'); if (!m || !inv) return [0, 0]; const y = inv.y - 5, i = m.pts.findIndex((p, k) => k > 0 && Math.abs(p[0] - m.pts[k - 1]![0]) < 0.5 && Math.min(p[1], m.pts[k - 1]![1]) <= y && Math.max(p[1], m.pts[k - 1]![1]) >= y); return i > 0 ? [m.pts[i]![0], y] : enPts(m.pts, 0.6).q as P }
    const ancla = (q: Marca): P => {
      const cuerda = tec?.m!.cuerdas!.find((c) => c.id === q.en), hebra = o.mazo.find((m) => m.id === q.en), tr = o.trazos.find((t) => t.h.id === q.en), t = T.find((k) => k.g.id === q.en)
      if (cuerda && (q.pieza || !hebra || q.k === undefined)) return [tec!.x + cuerda.x + cuerda.w * (q.k ?? 0.5), tec!.y + cuerda.y + cuerda.h * (q.j ?? 0.5)]
      if (hebra) return q.k === ENTRA || q.k! > 0.9 ? entra(q.en) : enPts(hebra.pts, q.k!).q as P
      // Si cae bajo una cifra o un símbolo, se señala un poco más allá en el mismo cable.
      if (tr) { const k0 = Math.max(0.06, Math.min(0.94, q.k ?? 0.5)), en = (k: number) => enPts(tr.pts, k).q as P, tapado = (p: P) => R.lleno.some((c) => p[0] > c.x - 7 && p[0] < c.x + c.w + 7 && p[1] > c.y - 4 && p[1] < c.y + c.h + 4); if (tapado(en(k0))) for (let d = 0.02; d < 0.9; d += 0.02) for (const k of [k0 + d, k0 - d]) if (k > 0.03 && k < 0.97 && !tapado(en(k))) return en(k); return en(k0) }
      if (t) { const u = t.m!.unidades[0] ?? { x: 0, y: 0, w: t.w, h: t.h }; return [t.x + u.x + u.w * Math.max(0.1, Math.min(0.9, q.k ?? 0.5)), t.y + u.y + u.h * Math.max(0.1, Math.min(0.92, q.j ?? 0.5))] }
      return [0, 0]
    }
    const P2 = coloca(marcas.map((q) => ({ id: `${q.n}`, ancla: ancla(q) as Punto, w: 36 * zm, h: 36 * zm, cable: q.en })), R.lleno, [...o.trazos.map((t) => ({ id: t.h.id, pts: t.pts as Punto[] })), ...o.mazo.map((m) => ({ id: m.id, pts: m.pts as Punto[] }))], o.w, o.h, 4 * zm)
    return marcas.map((q) => ({ q, ...P2[q.n]! }))
  }, [marcas, R]) // eslint-disable-line
  const s0 = letra
  return <>
    {tec?.m!.cuerdas!.map((c) => { const q = filas.find((f) => f.id === c.id)!, x = tec.x + c.x, sola = calla(q) && sel !== c.id; if (!rotulada(q)) return null; const y = tec.y + c.y - 4; return <span key={c.id}><Eti id={c.id} x={x} y={y} ancla="ia" clase={q.mal ? 'mal' : q.u && !sola ? '' : 'solo'}><b className={tec.m!.larga ? 'nom' : 'nom num'}>{tec.m!.larga ? `String ${q.n}` : q.n}</b>{q.u && !sola ? <Valor c={q} /> : null}</Eti>{nivel > 1 && q.todo && c.w > 330 * zm && <Eti x={x + c.w} y={y} ancla="ii" clase="tenue"><span className="dg-tres">{q.todo.map((k) => <Valor key={k.u} c={k} />)}</span></Eti>}</span> })}
    {dentro.map((d) => <Eti key={d.id} id={d.id} x={d.x} y={d.y} clase={`dato ${d.mal ? 'mal' : ''}`}>{d.ve}</Eti>)}
    {o.trazos.map((t) => { const v = pintura.h[t.h.id]!, s = v.abierto ? t.simbolo ?? enPts(t.pts, 0.5).q : llevaSimbolo(t.h) ? t.simbolo : null; if (!s) return null; const on = sel === t.h.id, ancho = t.h.de === 'panel' && o.mazo.length > 1 ? Math.max(26, o.mazo.length * separa(o.mazo.length) + 12) : 26; return <button type="button" key={t.h.id} data-id={t.h.id} className={`dj-s dm-s ${on ? 'on' : ''} ${v.abierto ? 'abre' : v.mal ? 'mal' : (v.uso ?? 0) > 0.8 ? 'aviso' : ''} ${falta && v.falta ? 'falta' : v.duda ? 'duda' : ''}`} style={{ left: s[0], top: s[1], width: ancho, marginLeft: -ancho / 2, scale: String(s0) }} aria-label={`${v.abierto ? 'Suelto, con luz y sin corriente' : v.cuantas > 1 ? `${v.cuantas} protecciones` : 'Protección'}${v.uso !== null ? `, ${num(v.uso * 100, 0)} %` : ''}${falta && v.falta ? ', falta anotar' : ''}`} aria-pressed={on} onClick={() => elegir(t.h.id)}>{v.abierto ? <Icono n="suelto" t={20} /> : <Simbolo clase={v.clase!} t={18} />}</button> })}
    {!quietos && cifras.map((q) => { const p = R.puesto[q.id]; return p && <Eti key={q.id} id={q.id} x={p[0]} y={p[1]} clase={`val ${q.c.mal ? 'mal' : ''}`}><i style={{ background: q.c.mal ? 'var(--fallaViva)' : q.color }} />{nivel > 0 && <span>{q.nombre}</span>}<Valor c={q.c} /></Eti> })}
    {T.map((t) => { const l = lados(t, pintura, lente), a = R.puesto[`l-${t.g.id}`], b = R.puesto[`n-${t.g.id}`]; return <span key={t.g.id}>{l && a && <Eti id={`l-${t.g.id}`} x={a[0]} y={a[1]} clase={l.mal ? 'mal' : ''}>{l.ve}</Eti>}{b && <Eti id={`n-${t.g.id}`} x={b[0]} y={b[1]} clase="tenue">{rotuloDe(t, pintura)}</Eti>}</span> })}
    {nivel > 1 && o.trazos.map((t) => { const p = R.puesto[`k-${t.h.id}`]; return p && <Eti key={t.h.id} id={`k-${t.h.id}`} x={p[0]} y={p[1]} clase="tenue">{pintura.h[t.h.id]!.conductor}</Eti> })}
    {pasos.length > 0 && <svg className="dg-hilo" viewBox={`0 0 ${o.w} ${o.h}`} width={o.w} height={o.h} aria-hidden>{pasos.filter((q) => Math.hypot(q.at[0] - q.ancla[0], q.at[1] - q.ancla[1]) > 22 * zm).map((q) => <g key={q.q.n}><path d={`M${q.at[0]} ${q.at[1]}L${q.ancla[0]} ${q.ancla[1]}`} /><circle cx={q.ancla[0]} cy={q.ancla[1]} r={5 * zm} /></g>)}</svg>}
    {pasos.map(({ q, at }) => <button type="button" key={q.n} data-id={`marca${q.n}`} className={`dg-e c marca es-${q.tipo}`} style={{ left: at[0], top: at[1] }} aria-label={q.tipo === 'mide' ? `Paso ${q.rot}${q.peligro ? ', tensión peligrosa' : ''}` : q.tipo === 'corta' ? 'Cortar aquí' : 'Comprobar que no hay tensión'} data-on={q.on} onClick={() => elegir(q.en)}>{q.tipo === 'corta' ? <Icono n="corte" t={20} /> : q.rot}{q.peligro && <i className="m-pel"><Icono n="peligro" t={16} /></i>}</button>)}
  </>
}
/** Lo que se lee junto a un equipo y no pasa por un cable: lo que marca el medidor, la tensión de una calle suelta. */
function lados(t: Tarjeta, pintura: Pintura, l: Lente): { w: number; ve: ReactNode; mal?: boolean } | null {
  const p = pintura.t[t.g.id]!, c = p.cifra; if (!c || t.m!.que === 'carta') return null
  if (t.g.clase === 'medidor' && l === 'kw' && c.u === 'kWh' && c.v !== null) return { w: anchoC(c), ve: <Valor c={c} /> }
  if (t.g.clase === 'calle' && p.junto) return { w: anchoC(c) + anchoT(p.junto) - 8, ve: <><Valor c={c} /><b className="dm-modo">{p.junto}</b></> }
  return c.tope && ['tablero', 'medidor', 'generador'].includes(t.g.clase) ? { w: anchoC(c), ve: <Valor c={c} /> } : null
}
const rotuloDe = (t: Tarjeta, pintura: Pintura) => { const g: Grupo = t.g, p = g.piezas[0]!; return g.clase === 'tablero' && pintura.t[g.id]!.nombre !== p.nombre ? pintura.t[g.id]!.nombre : g.clase === 'calle' ? 'La calle' : g.clase === 'monitoreo' ? 'Electsun Link' : g.piezas.length > 1 || g.clase === 'carga' ? pintura.t[g.id]!.nombre : p.nombre }
