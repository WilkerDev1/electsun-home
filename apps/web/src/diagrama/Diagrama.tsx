import { useDeferredValue, useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { usar, usarQuieto } from '../contexto'
import type { Donde, Vivo } from '../datos/corte.ts'
import { limiteBateria, nombresDe, textoConductor } from '../datos/app.ts'
import { ENTRA, type TipoPaso } from '../datos/ficha.ts'
import { fraccionDia, num, sol } from '../datos/modelo.ts'
import { ConVida, Corriente, useVida } from '../escena/Corriente'
import { esNoche, Luces, usePaquete } from '../escena/Escena'
import { Icono, type NombreIcono } from '../iconos'
import { FotoEstudio, usePiezas } from '../pantallas/estudio'
import { Cifra } from '../ui/base'
import { circuito, type Circuito, type Tramo } from './circuito'
import { coloca, dentroDe, rotula, type Rotulo } from './coloca'
import { enPts, pedazo, planoDe, tubo, type Cable, type Cuerda, type Nodo, type P, type Plano } from './plano'
import { deCable, Unifilar } from './Unifilar'
import { useLienzo, type Margen } from './useLienzo'

export type Lente = 'kw' | 'v' | 'a' | 'c'
export const LENTES: [Lente, string][] = [['kw', 'kW'], ['v', 'V'], ['a', 'A'], ['c', '°C']]
/** Punto que hay que medir, con su número. `en` es el equipo o cable; el diagrama lo pinta donde toca. */
export interface Marca { n: number; rot: string; tipo: TipoPaso; peligro?: boolean; en: string; k?: number; j?: number; on?: boolean }
export interface Mando { encaja: () => void; acerca: (f: number) => void; centra: (id: string) => void }
/** Un breaker del corte, puesto donde está de verdad: su número de orden, abierto, o lo que marcó el multímetro. */
export interface MarcaCorte { en: Donde; rot: string; estado: 'puesto' | 'abierto' | 'cero' | 'vivo'; nombre: string }
/** Con el corte en marcha: qué cables siguen con tensión. Nulo si todavía no se ha abierto nada. */
export interface CorteD { vivos: Vivo[] | null; marcas: MarcaCorte[] }
/** Por dónde va el breaker en su cable, contando desde el principio del trazo. La parte de la fuente es la que nunca se apaga. */
const BREAKER: Record<string, { k: number; fuente: [number, number] }> = { bateria: { k: 0.2, fuente: [0, 0.2] }, bateria1: { k: 0.2, fuente: [0, 0.2] }, calle: { k: 0.82, fuente: [0.82, 1] }, generador: { k: 0.82, fuente: [0.82, 1] } }
interface Props { corte?: CorteD; alta: boolean; margen: Margen; sel: string | null; elegir: (id: string | null) => void; lente: Lente; modo: 'real' | 'plano'; marcas?: Marca[]; mando?: (m: Mando) => void; svg?: (n: SVGSVGElement | null) => void; children?: ReactNode; mini?: boolean; quieto?: boolean; /** Lo que se pone encima de cada equipo sin cambiar de tamaño al acercar: en la visita, lo que le falta. */ chapas?: { id: string; en: string; k?: number; j?: number; ve: ReactNode }[]; /** Elegir un equipo no mueve el plano. */ fijo?: boolean }

const COLOR = { sol: '#F7A230', bateria: '#31B6EF', calle: '#9AA8BE' }
/** Color y sentido de cada cable: lo que lleva dentro manda. */
function vida(k: Cable, t: Tramo | undefined, c: Circuito) {
  const kw = t?.kw ?? null, fuente = (c.T.bateria!.kw ?? 0) > Math.max(c.strings.reduce((a, s) => a + (s.kw ?? 0), 0), Math.max(0, c.T.calle!.kw ?? 0)) ? COLOR.bateria : (c.T.calle!.kw ?? 0) > c.strings.reduce((a, s) => a + (s.kw ?? 0), 0) ? COLOR.calle : COLOR.sol
  if (/^s\d/.test(k.tramo) || k.tramo === 'inversor') return { kw, color: COLOR.sol, alReves: false }
  if (k.tramo === 'bateria') return { kw: kw === null ? null : kw / Math.max(1, Math.min(2, c.baterias)), color: COLOR.bateria, alReves: (kw ?? 0) < 0 }
  if (k.tramo === 'casa') return { kw, color: fuente, alReves: false }
  if (k.tramo === 'calle') return { kw, color: (kw ?? 0) < 0 ? COLOR.sol : COLOR.calle, alReves: k.id === 'acometida' ? (kw ?? 0) < 0 : (kw ?? 0) > 0 }
  return { kw: 0, color: COLOR.calle, alReves: false }
}
const Eti = ({ x, y, n = 0, clase = '', ancla = 'c', children }: { x: number; y: number; n?: 0 | 1 | 2; clase?: string; ancla?: 'c' | 'ii' | 'ia'; children: ReactNode }) => <span className={`dg-e n${n} ${ancla} ${clase}`} style={{ left: x, top: y }}>{children}</span>
const lee = (t: Tramo | undefined, l: Lente): [number | null, number, string] | null => (!t ? null : l === 'kw' ? [t.kw === null ? null : Math.abs(t.kw), 1, 'kW'] : l === 'v' ? [t.v, t.v !== null && t.v < 100 ? 1 : 0, 'V'] : l === 'a' ? [t.a === null ? null : Math.abs(t.a), 1, 'A'] : null)
const Tres = ({ t }: { t: Tramo }) => <span className="dg-tres">{(['v', 'a', 'kw'] as const).map((l) => { const [v, d, u] = lee(t, l)!; return <span key={l}><b>{num(v, d)}</b> {u}</span> })}</span>

/** Un string dibujado con sus paneles de verdad, en fila y conectados. */
function Fila({ q, t, on, elegir, lente, g, gris, larga, z }: { /** Lo que mide un píxel de rótulo en el plano: sin sitio para los tres datos, no salen. */ z: number; larga: boolean; q: Cuerda; t: Tramo | undefined; on: boolean; elegir: () => void; lente: Lente; g: number; gris: boolean }) {
  const mal = !!t?.string?.caido, r = lee(t, lente)
  return <><button type="button" className={`dg-string ${mal ? 'mal' : ''} ${on ? 'on' : ''}`} data-id={`s${q.i}`} style={{ left: q.x, top: q.y, width: q.w, height: q.h, ['--luz' as string]: gris ? 0.62 : 0.5 + 0.5 * g }} aria-pressed={on} aria-label={`${t?.nombre}: ${num(t?.kw ?? null)} kW, ${num(t?.v ?? null, 0)} V, ${num(t?.a ?? null)} A`} onClick={elegir}>
    {Array.from({ length: q.n }, (_, i) => <i key={i} style={{ left: i * q.pw, width: q.pw * 0.94 }} />)}</button>
    <Eti x={q.x} y={q.y - 5} ancla="ia" clase={mal ? 'mal' : ''}><b className={larga ? 'nom' : 'nom num'}>{larga ? t?.nombre : t?.nombre.replace(/^Strings? /, '') ?? q.i + 1}</b>{r && <Cifra v={r[0]} dec={r[1]} u={r[2]} />}</Eti>
    {t && q.w > (larga ? 310 : 268) * z && <Eti x={q.x + q.w} y={q.y - 5} n={2} ancla="ii" clase="tenue"><Tres t={t} /></Eti>}</>
}
export function Diagrama(q: Props) {
  const { sistema: s } = usarQuieto(), piezas = usePiezas(), caja = usePaquete(s.escena)?.caja, p = useMemo(() => caja && planoDe(s, piezas, q.alta, caja), [s, piezas, q.alta, caja])
  return p ? <Listo key={`${s.id}${q.alta}`} {...q} p={p} /> : <div className="dg" />
}
/** Los cables que llevan su cifra al lado. */
const conCifra = (id: string) => !['datos', 'casa2', 'acometida', 'bateria1'].includes(id) && !/^s\d/.test(id)
function Listo({ p, alta, corte, margen, sel, elegir, lente, modo, marcas, mando, svg, children, mini, quieto: fijo, chapas, fijo: suelto }: Props & { p: Plano }) {
  const { sistema: s, dia, h, estado, m } = usar(), c = useMemo(() => circuito(s, dia, h, estado, m), [s, dia, h, estado, m]), [vis, viva] = useVida<HTMLDivElement>()
  const W = p.w, H = p.h, L = useLienzo(W, H, margen, [1.55, 2.7]), sin = m.pv === null, g = Math.max(0, Math.min(1, sol(h).altura / 30)), /** La farola del poste, encendida a la hora que se mira. */ noche = esNoche(h)
  const zona = (id: string) => { if (id === 'paneles') { const X = p.cuerdas, x = Math.min(...X.map((q) => q.x)), y = Math.min(...X.map((q) => q.y)); return { x, y, w: Math.max(...X.map((q) => q.x + q.w)) - x, h: Math.max(...X.map((q) => q.y + q.h)) - y } } const q = /^s\d/.test(id) ? p.cuerdas[+id.slice(1)] : null; if (q) return { x: q.x, y: q.y - 30, w: q.w, h: q.h + 60 }; const n = p.nodos.find((x) => x.id === id || (id === 'bateria' && x.id === 'bateria')); if (n) return { x: n.x, y: n.y, w: n.w, h: n.alto }; const k = p.cables.find((x) => x.id === id || x.tramo === id); return k ? { x: k.et[0] - 160, y: k.et[1] - 120, w: 320, h: 240 } : null }
  useEffect(() => { mando?.({ encaja: () => L.encaja(), acerca: (f) => L.acerca(f), centra: (id) => { const n = /^marca(\d)/.exec(id), q = n && marcas?.find((k) => k.n === +n[1]!), P = q && marca(q), z = P ? { x: P[0]! - 170, y: P[1]! - 120, w: 340, h: 240 } : zona(id); if (z) L.centra(z, alta ? 0.5 : 0.4) } }) }, [p, L.encaja, alta]) // eslint-disable-line
  const antes = useRef<string | null>(null)
  // En el móvil el equipo elegido se acerca solo; en el escritorio ya se ve y no se mueve el plano bajo el ratón.
  useEffect(() => { if (alta && !mini && !suelto && sel && sel !== antes.current) { const z = zona(sel); if (z) L.centra(z, 0.5) } if (alta && !suelto && !sel && antes.current) L.encaja(); antes.current = sel }, [sel, p]) // eslint-disable-line
  // Con el foco en un equipo, las flechas van al más cercano en esa dirección.
  const tecla = (e: KeyboardEvent) => {
    if (e.key === '+' || e.key === '=') return L.acerca(1.35); if (e.key === '-') return L.acerca(1 / 1.35); if (e.key === '0') return L.encaja()
    if (e.key === 'Escape' && sel) { e.stopPropagation(); return elegir(null) }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d || (e.target as Element).closest('[role=slider]')) return; e.preventDefault()
    const yo = (e.target as HTMLElement).closest<HTMLElement>('[data-id]'); if (!yo) return L.desplaza(-d[0]! * 80, -d[1]! * 80)
    const a = yo.getBoundingClientRect(), o = { x: a.x + a.width / 2, y: a.y + a.height / 2 }; let mejor: HTMLElement | null = null, md = 1e9
    for (const n of L.mundo.current!.querySelectorAll<HTMLElement>('button[data-id]')) { if (n === yo) continue; const r = n.getBoundingClientRect(), x = r.x + r.width / 2 - o.x, y = r.y + r.height / 2 - o.y, av = x * d[0]! + y * d[1]!, lat = Math.abs(x * d[1]!) + Math.abs(y * d[0]!); if (av > 8) { const q = av + lat * 2.2; if (q < md) { md = q; mejor = n } } }
    mejor?.focus({ preventScroll: true })
  }
  // O todos los strings llevan su nombre o todos llevan solo el número: manda el más corto.
  const larga = Math.min(...p.cuerdas.map((q) => q.w)) >= (alta ? 330 : 360)
  const real = modo === 'real', cab = (k: Cable) => { const t = deCable(k, c); return { k, t, v: vida(k, t, c), corto: (m.sinLuz && k.tramo === 'calle') || (!!t?.string?.caido), calla: k.id === 'datos' && !c.link.enLinea } }, C = p.cables.map(cab)
  const luz = (n: Nodo): 'bien' | 'aviso' | 'falla' | null => (sin ? (n.id === 'link' ? 'falla' : null) : n.id === 'inversor' && estado === 'falla' ? 'aviso' : n.id === 'medidor' && m.sinLuz ? null : 'bien')
  const sitio = (q: Marca) => { const id = q.en.replace('!', ''), z = zona(id), k = q.en.endsWith('!') ? undefined : p.cables.find((x) => x.id === id); if (q.k === ENTRA && k) { const P = k.pts, inv = p.nodos.find((n) => n.id === 'inversor')!; return [P.at(-4)![0], inv.y - (alta ? 34 : 30)] } if (q.k !== undefined && k) return enPts(k.pts, q.k).q; return z ? [z.x + z.w * (q.k ?? 0.5), z.y + z.h * (q.j ?? (/^s\d/.test(id) || q.k === undefined ? 0.5 : 0.24))] : [0, 0] }
  // En el corte manda lo que tiene tensión: esos tramos se quedan encendidos en rojo y todo lo demás, sin color ni corriente.
  const V = corte?.vivos ?? null, trozo = (v: Vivo) => { const k = p.cables.find((q) => q.id === v.cable); return !k ? null : v.parte === 'todo' ? { d: k.d, g: k.grueso, pts: k.pts } : (() => { const pts = pedazo(k.pts, ...BREAKER[k.id]!.fuente); return { d: tubo(pts, alta ? 18 : 24), g: k.grueso, pts } })() }
  const enCorte = (d: Donde): P => (d === 'bat' ? enPts(p.cables.find((k) => k.id === 'bateria')!.pts, BREAKER.bateria!.k).q : d === 'calle' ? enPts(p.cables.find((k) => k.id === 'calle' || k.id === 'generador')!.pts, BREAKER.calle!.k).q : d === 'salida' ? sitio({ en: 'tablero!', k: 0.5, j: 0.44 } as Marca) as P : d === 'dc' ? sitio({ en: 'inversor!', k: 0.3, j: 0.9 } as Marca) as P : sitio({ en: d, k: ENTRA } as Marca) as P)
  /** Lo del corte busca su hueco junto a lo que señala: no tapa piezas, cifras ni otra marca. Cuánta tensión hay en cada fuente se dice una vez. */
  const notas = useMemo(() => {
    if (!corte || !L.escala) return []
    const z = 1 / L.escala, nodo = (id: string) => p.nodos.find((n) => n.id === id)!, med = (id: string, k = 0.5): P => enPts(p.cables.find((q) => q.id === id)!.pts, k).q
    const desde = { paneles: (i: number): P => [p.cuerdas[i]!.x + p.cuerdas[i]!.w * 0.15, p.cuerdas[i]!.y + p.cuerdas[i]!.h], batería: (): P => [nodo('bateria').x + nodo('bateria').w / 2, nodo('bateria').y], calle: (): P => med('acometida', 0.7), generador: (): P => [nodo('generador').x + nodo('generador').w / 2, nodo('generador').y + nodo('generador').alto] }
    const M = corte.marcas.map((q) => ({ id: q.en as string, ancla: enCorte(q.en), w: (q.rot.length > 1 ? 42 + q.rot.length * 10.5 : 44) * z, h: 44 * z, cable: q.en === 'bat' ? 'bateria' : q.en === 'calle' ? (p.cables.some((k) => k.id === 'calle') ? 'calle' : 'generador') : undefined, marca: q, v: null as number | null }))
    const T = V ? (['batería', 'calle', 'generador', 'paneles'] as const).flatMap((de) => { const v = V.filter((q) => q.de === de && q.v), i = Math.max(0, v.findIndex((q) => q.v === Math.max(...v.map((y) => y.v!)))); return v[i] ? [{ id: `v-${de}`, ancla: desde[de](i), otras: de === 'paneles' ? [...p.cuerdas.map((_, j) => desde.paneles(j)), sitio({ en: `s${i}`, k: ENTRA } as Marca) as P, med(`s${i}`, 0.9)] : de === 'calle' ? [med('acometida', 0.3), med('calle', 0.95)] : undefined, w: (76 + String(v[i]!.v).length * 10) * z, h: 34 * z, cable: de === 'calle' ? 'acometida' : undefined, marca: null as MarcaCorte | null, v: v[i]!.v }] : [] }) : []
    const todas = [...M, ...T], C2 = coloca(todas, [...(chapas ?? []).map((q) => { const [x, y] = sitio({ en: q.en, k: q.k, j: q.j } as Marca) as P; return { x: x - 29 * z, y: y - 29 * z, w: 58 * z, h: 58 * z } }), ...p.nodos.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.alto })), ...p.cuerdas.map((q) => ({ x: q.x, y: q.y, w: q.w, h: q.h }))], p.cables.map((k) => ({ id: k.id, pts: k.pts })), W, H, 5 * z)
    return todas.map((q) => { const { at, ancla } = C2[q.id]!; return { ...q, at, ancla, lejos: Math.hypot(at[0] - ancla[0], at[1] - ancla[1]) > 26 * z } })
  }, [corte, L.escala, p]) // eslint-disable-line
  // Al acercarse, cada paso vuelve a pegarse a lo que señala; el cálculo espera a que el dedo termine.
  const zm = useDeferredValue(L.z)
  const largo = (t: string) => t.length * 7.5 + 20
  /** Dónde queda cada cifra a esta distancia: se corre por su propio cable, o a su lado, hasta no tapar nada. Va antes que los pasos, que la esquivan. */
  const cifrasEn = (z: number) => {
    const caja = (cx: number, cy: number, w: number, h = 26) => ({ x: cx - (w / 2) * z, y: cy - (h / 2) * z, w: w * z, h: h * z }), n1 = L.nivel > 0, n2 = L.nivel > 1
    const ocupa = [...p.nodos.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.alto })), ...p.cuerdas.flatMap((q) => [{ x: q.x, y: q.y, w: q.w, h: q.h }, { x: q.x, y: q.y - 5 - 26 * z, w: (larga ? 134 : 92) * z, h: 26 * z }, ...(n2 ? [{ x: q.x + q.w - 170 * z, y: q.y - 5 - 26 * z, w: 170 * z, h: 26 * z }] : [])]), ...notas.map((q) => ({ x: q.at[0] - q.w / 2, y: q.at[1] - q.h / 2, w: q.w, h: q.h })),
      // Lo que se lee encima de un equipo sale un poco por los lados si es pequeño: también cuenta.
      ...p.nodos.flatMap((n) => { const d = dentro(n, c, lente, m.soc, limiteBateria(s)); return d ? [caja(d.x ?? n.x + n.w / 2, d.y ?? n.y + n.alto * 0.5, d.t ? Math.max(...d.t.split('\n').map(largo)) : 66, d.t?.includes('\n') ? 44 : 26)] : [] })]
    const deCifra = (k: Cable): Rotulo => { const t = deCable(k, c), nom = k.tramo === 'casa' ? (s.tipo === 'hibrido' ? 'Respaldo' : 'Consumo') : k.tramo === 'calle' ? 'Red' : k.tramo === 'inversor' ? 'Salida' : t?.nombre ?? '', et = k.et as P, F = Array.from({ length: 29 }, (_, i) => enPts(k.pts, 0.02 + i * 0.034).q as P).sort((a, b) => Math.hypot(a[0] - et[0], a[1] - et[1]) - Math.hypot(b[0] - et[0], b[1] - et[1])), w = 84 + (n1 ? nom.length * 7.5 + 4 : 0), alLado = F.flatMap(([x, y]): P[] => [[x + (w / 2 + 8) * z, y], [x - (w / 2 + 8) * z, y], [x, y + 22 * z], [x, y - 22 * z], [x + (w / 2 + 8) * z, y + 24 * z], [x - (w / 2 + 8) * z, y + 24 * z], [x + (w / 2 + 8) * z, y - 24 * z], [x - (w / 2 + 8) * z, y - 24 * z]]); return { id: `c-${k.id}`, w: w * z, h: 27 * z, sitios: [et, ...F, ...alLado] } }
    const V = lente === 'c' ? {} : rotula(p.cables.filter((k) => conCifra(k.id)).map(deCifra), ocupa, 3 * z), cifras = Object.entries(V).map(([id, q]) => { const k = p.cables.find((y) => `c-${y.id}` === id)!; return { x: q![0] - deCifra(k).w / 2, y: q![1] - 13.5 * z, w: deCifra(k).w, h: 27 * z } })
    return { V, ocupa, cifras }
  }
  // Los pasos de «Qué revisar», con la misma regla: junto a lo que señalan, sin tapar piezas, cifras ni otro paso.
  const pasos = useMemo(() => {
    if (!marcas?.length || !L.escala) return null
    const z = zm, { cifras } = cifrasEn(z), filas = p.cuerdas.map((q) => ({ x: q.x, y: q.y - 29 * z, w: (larga ? 124 : 92) * z, h: 29 * z })), cuerdas = p.cuerdas.map((q) => ({ x: q.x, y: q.y, w: q.w, h: q.h }))
    // Si lo que señala cae justo debajo de una cifra, se señala un poco más allá, en el mismo cable.
    const libre = (q: Marca): P => { const a = sitio(q) as P, k = q.en.endsWith('!') || q.k === undefined || q.k === ENTRA ? undefined : p.cables.find((c) => c.id === q.en); if (!k || !cifras.some((c) => dentroDe(a, c))) return a; for (let d = 0.04; d < 0.6; d += 0.04) for (const f of [q.k! + d, q.k! - d]) { if (f < 0.04 || f > 0.96) continue; const b = enPts(k.pts, f).q; if (![...cifras, ...p.nodos.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.alto }))].some((c) => dentroDe(b, c))) return b } return a }
    return coloca(marcas.map((q) => ({ id: `${q.n}`, ancla: libre(q), w: 34 * z, h: 34 * z, cable: q.en.replace('!', '') })), [...p.nodos.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.alto })), ...cuerdas, ...filas, ...cifras], p.cables.map((k) => ({ id: k.id, pts: k.pts })), W, H, 4 * z)
  }, [marcas, zm, L.nivel, L.escala, lente, notas, s, larga, c.modo, c.link.enLinea, p]) // eslint-disable-line
  const marca = (q: Marca) => pasos?.[q.n]?.at ?? sitio(q), hilos = [...notas.filter((q) => q.lejos).map((q) => ({ id: q.id, at: q.at, ancla: q.ancla, rojo: !q.marca })), ...(pasos ? marcas!.map((q) => ({ id: `p${q.n}`, ...pasos[q.n]!, rojo: false })).filter((q) => Math.hypot(q.at[0] - q.ancla[0], q.at[1] - q.ancla[1]) > 22 * zm) : [])]
  /** Cada cifra se corre por su propio cable y cada nombre se pone abajo, arriba o al lado: lo que haga falta para no taparse. Lo que no cabe espera a que uno se acerque. */
  const R = useMemo(() => {
    if (!L.escala) return {}
    const z = L.z, caja = (cx: number, cy: number, w: number, h = 26) => ({ x: cx - (w / 2) * z, y: cy - (h / 2) * z, w: w * z, h: h * z }), n1 = L.nivel > 0, n2 = L.nivel > 1
    const { V: V1, ocupa: deAntes, cifras } = cifrasEn(z), ocupa = [...deAntes, ...(pasos ? Object.values(pasos).map((q) => caja(q.at[0], q.at[1], 36, 36)) : [])]
    const nombre = (n: Nodo): Rotulo => { const cx = n.x + n.w / 2, w = largo(n.nombre) * z, cerca = alta ? 14 : 18; return { id: `n-${n.id}`, w, h: 24 * z, sobra: true, sitios: [[cx, n.y + n.alto + cerca], [cx, n.y + n.alto + 16 * z], [cx, n.y - 14 * z], [n.x + n.w + w / 2 + 4 * z, n.y + n.alto - 12 * z], [n.x - w / 2 - 4 * z, n.y + n.alto - 12 * z], [n.x + n.w + w / 2 + 4 * z, n.y + 12 * z], [n.x - w / 2 - 4 * z, n.y + 12 * z]] } }
    const V2 = n1 ? rotula(p.nodos.map(nombre), [...ocupa, ...cifras], 2 * z) : {}, nombres = p.nodos.flatMap((n) => { const q = V2[`n-${n.id}`]; return q ? [{ x: q[0] - (largo(n.nombre) / 2) * z, y: q[1] - 12 * z, w: largo(n.nombre) * z, h: 24 * z }] : [] })
    const V3 = n2 ? rotula(p.cables.flatMap((k): Rotulo[] => { const t = deCable(k, c), q = V1[`c-${k.id}`] ?? (k.et as P); return t?.conductor && conCifra(k.id) ? [{ id: `k-${k.id}`, w: largo(`${t.conductor.calibre}, ${t.conductor.proteccion} A`) * z, h: 24 * z, sobra: true, sitios: [[q[0], q[1] + 28 * z], [q[0], q[1] - 28 * z]] }] : [] }), [...ocupa, ...cifras, ...nombres], 2 * z) : {}
    return { ...V1, ...V2, ...V3 }
  }, [p, L.z, L.nivel, L.escala, lente, pasos, notas, s, larga, c.modo, c.link.enLinea]) // eslint-disable-line
  const en = (id: string, si: readonly [number, number]) => R[id] ?? si
  return (
    <ConVida value={viva && !fijo}><div ref={(n) => { L.caja.current = n; vis.current = n }} className={`dg ${mini ? 'mini' : ''}`} data-nivel={mini ? 0 : L.nivel} data-modo={modo} data-vida={viva ? 'si' : 'no'} data-lente={lente} tabIndex={mini ? -1 : 0} role="application" aria-label={`Diagrama eléctrico de ${s.nombre}. Flechas para moverse, más y menos para acercar.`} onKeyDown={tecla} onClick={(e) => { if (!(e.target as Element).closest('button, [role=button], .dg-ui')) elegir(null) }}>
      <div ref={L.mundo} className={`dg-mundo ${sin ? 'gris' : ''}`} style={{ width: W, height: H, ['--panel' as string]: `url(${new URL(`${import.meta.env.BASE_URL}escenas/equipos/panel-bifacial/480/frontal.webp`, location.href)})` }} inert={mini}>
        <div className="dg-real" aria-hidden={!real} inert={!real}>
          <svg viewBox={`0 0 ${W} ${H}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {C.map(({ k, t, v, corto, calla }) => { const dc = !t?.ca && k.id !== 'datos', hay = Math.abs(v.kw ?? 0) > 0.05, on = sel === k.id || sel === k.tramo, g1 = k.grueso; return <g key={k.id} role="button" tabIndex={-1} aria-label={`Cable, ${t?.nombre ?? ''}`} className={`cable ${on ? 'on' : ''}`} onClick={() => elegir(k.tramo === 'inversor' ? 'inversor' : k.tramo)}>
              <path d={k.d} stroke="transparent" strokeWidth={Math.max(46, g1 * 3)} /><path d={k.d} className="c-halo" strokeWidth={g1 + 9} /><path d={k.d} className="c-sombra" strokeWidth={g1} transform="translate(3 6)" />
              {!(k.id === 'datos' && c.aire) && <path d={k.d} className="c-funda" strokeWidth={g1} />}{k.id === 'datos' ? <path d={k.d} stroke={calla ? '#EA4C3A' : '#5CCF90'} strokeWidth="1.8" strokeDasharray={calla ? '3 9' : '9 7'} /> : <><path d={k.d} stroke={V ? '#5E6B82' : corto ? '#EA4C3A' : hay ? v.color : '#5E6B82'} strokeWidth={g1 * 0.46} strokeDasharray={corto && !V ? '2 14' : undefined} />{dc && k.tramo !== 'bateria' && <path d={k.d} stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" />}</>}</g> })}
            {V?.map((v) => { const z = trozo(v); return z && <g key={v.cable} className="c-vivo"><path d={z.d} strokeWidth={z.g + 16} className="luz" /><path d={z.d} strokeWidth={z.g + 1} /><path d={z.d} strokeWidth={Math.max(1.6, z.g * 0.2)} className="alma" /></g> })}
          </svg>
          {!V && C.map(({ k, v, corto }) => !corto && k.id !== 'datos' && <Corriente key={k.id} d={k.d} kw={v.kw} color={v.color} alReves={v.alReves} ancho={W} alto={H} r={k.grueso * 0.4} cada={alta ? 66 : 88} />)}
          {p.cuerdas.map((q) => <Fila key={q.i} q={q} t={c.strings[q.i]} on={sel === `s${q.i}`} elegir={() => elegir(`s${q.i}`)} lente={lente} g={g} gris={sin} larga={larga} z={L.z} />)}
          {p.nodos.map((n) => <button type="button" key={n.id} data-id={n.id} className={`dg-n ${sel === n.id || (sel?.startsWith('bateria') && n.id.startsWith('bateria')) ? 'on' : ''}`} style={{ left: n.x, top: n.y, width: n.w, height: n.alto }} aria-pressed={sel === n.id} aria-label={rotulo(n, c, s.nombre)} onClick={() => elegir(n.id)}>
            {n.caja ? <span className="dg-edif" style={{ left: `${(-n.caja[0]! / (n.caja[2]! - n.caja[0]!)) * 100}%`, top: `${(-n.caja[1]! / (n.caja[3]! - n.caja[1]!)) * 100}%`, width: n.w / (n.caja[2]! - n.caja[0]!), height: n.alto / (n.caja[3]! - n.caja[1]!) }}><Luces escena={s.escena} tipo={s.tipo} d={fraccionDia(h)} nubes={0.15} luces={sin || m.casa === null || m.casa > 0 ? 1 : 0} gris={sin ? 0.85 : 0} ancho={mini ? 480 : 960} /></span> : <FotoEstudio id={n.pieza} estado={n.estado} vista="frontal" alto={n.alto} nitida={L.nivel === 2} luz={luz(n)} pantalla={!sin && (n.id === 'poste' ? noche && !m.sinLuz : n.id === 'medidor' ? !m.sinLuz : true)} carga={n.id.startsWith('bateria') ? m.soc : null} interior={n.pieza === 'bateria-pared'} />}</button>)}
          {lente !== 'c' && C.filter(({ k }) => conCifra(k.id)).map(({ k, t, corto }) => { const r = lee(t, lente); return r && <Eti key={k.id} x={en(`c-${k.id}`, k.et)[0]} y={en(`c-${k.id}`, k.et)[1]} clase={`val ${corto ? 'mal' : ''}`}><i style={{ background: corto ? 'var(--fallaViva)' : k.tramo === 'bateria' ? 'var(--bateria)' : k.tramo === 'calle' || k.tramo === 'generador' ? 'var(--calle)' : k.tramo === 'casa' ? 'var(--casa)' : 'var(--sol)' }} /><span className="n1x">{k.tramo === 'casa' ? (s.tipo === 'hibrido' ? 'Respaldo' : 'Consumo') : k.tramo === 'calle' ? 'Red' : k.tramo === 'inversor' ? 'Salida' : t!.nombre}</span>{corto && k.tramo === 'calle' ? <b>Sin red</b> : k.tramo === 'generador' && t!.kw === 0 ? <b>Parado</b> : <>{lente === 'a' && t!.calc && r[0] !== null && <b>≈</b>}<Cifra v={r[0]} dec={r[1]} u={r[2]} /></>}</Eti> })}
          {p.nodos.map((n) => { const cx = n.x + n.w / 2, d = dentro(n, c, lente, m.soc, limiteBateria(s)), y = n.y + n.alto; return <span key={n.id}>{d && <Eti x={d.x ?? cx} y={d.y ?? n.y + n.alto * 0.5} clase={`dato ${d.mal ? 'mal' : ''} ${(d.t?.length ?? 0) > 14 ? 'dos' : ''}`}>{d.n && <Icono n={d.n} t={15} />}{d.t ? <b>{d.t}</b> : <Cifra v={d.v} dec={d.dec ?? 0} u={d.u} />}</Eti>}{(L.nivel === 0 || R[`n-${n.id}`]) && <Eti x={en(`n-${n.id}`, [cx, y + (alta ? 14 : 18)])[0]} y={en(`n-${n.id}`, [cx, y + (alta ? 14 : 18)])[1]} n={1} clase="tenue">{n.nombre}</Eti>}</span> })}
          {C.filter(({ k, t }) => t?.conductor && textoConductor(t.conductor) && !['casa2', 'acometida', 'bateria1'].includes(k.id) && !/^s\d/.test(k.id) && k.id !== 'datos').map(({ k, t }) => (L.nivel < 2 || R[`k-${k.id}`]) && <Eti key={k.id} x={en(`k-${k.id}`, k.et)[0]} y={en(`k-${k.id}`, [k.et[0], k.et[1] + 30])[1]} n={2} clase="tenue">{textoConductor(t!.conductor)}</Eti>)}
          {m.sinLuz && p.cables.filter((k) => k.corte).map((k) => <Eti key={k.id} x={k.corte![0]} y={k.corte![1]} clase="corte"><Icono n="cerrar" t={16} /></Eti>)}
        </div>
        <div className="dg-plano" aria-hidden={real} inert={real}><Unifilar p={p} s={s} c={c} sel={sel} alta={alta} refer={(n) => svg?.(n)} />
          {!real && [...p.nodos.map((n) => ({ id: n.id, nombre: n.nombre, x: n.x + n.w / 2 - 70, y: n.y + n.alto / 2 - 70, w: 140, h: 140 })), ...p.cuerdas.map((q) => ({ id: `s${q.i}`, nombre: nombresDe(s)[q.i] ?? '', x: q.x, y: q.y, w: q.w, h: q.h }))].map((n) => <button type="button" key={n.id} data-id={n.id} className="dg-n" aria-label={n.nombre} aria-pressed={sel === n.id} style={{ left: n.x, top: n.y, width: n.w, height: n.h }} onClick={() => elegir(n.id)} />)}</div>
        {marcas?.map((q) => { const [x, y] = marca(q); return <button type="button" key={q.n} data-id={`marca${q.n}`} className={`dg-e c marca es-${q.tipo}`} style={{ left: x, top: y } as CSSProperties} aria-label={q.tipo === 'mide' ? `Paso ${q.rot}${q.peligro ? ', tensión peligrosa' : ''}` : q.tipo === 'corta' ? 'Cortar aquí' : 'Comprobar que no hay tensión'} data-on={q.on} onClick={() => elegir(q.en.replace('!', ''))}>{q.tipo === 'corta' ? <Icono n="corte" t={20} /> : q.rot}{q.peligro && <i className="m-pel"><Icono n="peligro" t={16} /></i>}</button> })}
        {hilos.length > 0 && <svg className="dg-hilo" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden>{hilos.map((q) => <g key={q.id} className={q.rojo ? 'rojo' : undefined}><path d={`M${q.at[0]} ${q.at[1]}L${q.ancla[0]} ${q.ancla[1]}`} /><circle cx={q.ancla[0]} cy={q.ancla[1]} r={5 * L.z} /></g>)}</svg>}
        {notas.map((q) => (q.marca ? <span key={q.id} role="img" className={`dg-e c m-corte ${q.marca.estado}`} style={{ left: q.at[0], top: q.at[1] }} aria-label={`${q.marca.nombre}: ${{ puesto: 'sin abrir', abierto: 'abierto', cero: q.marca.rot, vivo: q.marca.rot }[q.marca.estado]}`}>{q.marca.estado !== 'puesto' && <Icono n={q.marca.estado === 'vivo' ? 'peligro' : 'corte'} t={20} />}{q.marca.rot}</span> : <span key={q.id} className="dg-e c vivo" style={{ left: q.at[0], top: q.at[1] }}><Icono n="peligro" t={17} />≈ {num(q.v, 0)} V</span>))}
        {chapas?.map((q) => { const [x, y] = sitio({ en: q.en, k: q.k, j: q.j } as Marca); return <span key={q.id} className="dg-e c chapa" style={{ left: x, top: y } as CSSProperties}>{q.ve}</span> })}
      </div>
      {!mini && !L.lejos && <svg className="dg-mapa dg-ui" viewBox={`0 0 ${W} ${H}`} aria-hidden>{p.cables.map((k) => <path key={k.id} d={k.d} fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="10" />)}{p.cuerdas.map((q) => <rect key={q.i} x={q.x} y={q.y} width={q.w} height={q.h} rx="8" fill="currentColor" opacity=".5" />)}{p.nodos.map((n) => <rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.alto} rx="20" fill="currentColor" opacity=".5" />)}<rect ref={L.visor} rx="20" fill="var(--sol)" fillOpacity=".16" stroke="var(--sol)" strokeWidth="14" /></svg>}
      {children}
    </div></ConVida>
  )
}
const rotulo = (n: Nodo, c: Circuito, casa: string) => ({ inversor: `Inversor ${n.nombre}, ${c.sin ? 'sin lectura' : c.modo ?? ''}`.replace(/, $/, ''), casa: `${casa}, ${num(c.T.casa!.kw)} kW`, link: `Electsun Link, ${c.link.enLinea ? 'en línea' : 'sin conexión'}` }[n.id] ?? n.nombre)
/** Un modo largo va en dos líneas, partido por el espacio más cercano a la mitad. */
const dosLineas = (t: string) => { if (t.length < 15) return t; const E = [...t.matchAll(/ /g)].map((q) => q.index); if (!E.length) return t; const k = E.reduce((a, q) => (Math.abs(q - t.length / 2) < Math.abs(a - t.length / 2) ? q : a)); return `${t.slice(0, k)}\n${t.slice(k + 1)}` }
/** Lo que se lee encima de cada equipo sin acercarse. */
function dentro(n: Nodo, c: Circuito, l: Lente, soc: number | null, tope: number): { v?: number | null; dec?: number; u?: string; t?: string; n?: NombreIcono; mal?: boolean; x?: number; y?: number } | null {
  const sin = c.sin
  if (n.id.startsWith('bateria')) return l === 'c' ? { v: sin ? null : c.L.bateriaTemp, u: '°C', n: 'termometro', mal: (c.L.bateriaTemp ?? 0) > tope } : { v: soc, u: '%' }
  if (n.id === 'inversor') return l === 'c' ? { v: sin ? null : c.L.inversorTemp, u: '°C', n: 'termometro', y: n.y + n.alto * 0.72 } : !sin && !c.modo ? null : { t: dosLineas(c.modo ?? (c.duerme ? 'En reposo' : 'Sin lectura')), y: n.y + n.alto * 0.72 }
  if (n.id === 'link') return c.link.enLinea ? null : { t: c.sinLink ? 'Sin Link' : 'Sin respuesta', mal: true }
  return null
}
export type { Plano }
