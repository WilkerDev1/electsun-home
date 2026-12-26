import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { usar } from '../contexto'
import { ENTRA, type TipoPaso } from '../datos/ficha.ts'
import { fraccionDia, num, sol } from '../datos/modelo.ts'
import { ConVida, Corriente, useVida } from '../escena/Corriente'
import { Luces, usePaquete } from '../escena/Escena'
import { Icono, type NombreIcono } from '../iconos'
import { FotoEstudio, usePiezas } from '../pantallas/estudio'
import { Cifra } from '../ui/base'
import { circuito, type Circuito, type Tramo } from './circuito'
import { planoDe, separa, type Cable, type Cuerda, type Nodo, type P, type Plano } from './plano'
import { deCable, Unifilar } from './Unifilar'
import { useLienzo, type Margen } from './useLienzo'

export type Lente = 'kw' | 'v' | 'a' | 'c'
export const LENTES: [Lente, string][] = [['kw', 'kW'], ['v', 'V'], ['a', 'A'], ['c', '°C']]
/** Punto que hay que medir, con su número. `en` es el equipo o cable; el diagrama lo pinta donde toca. */
export interface Marca { n: number; rot: string; tipo: TipoPaso; peligro?: boolean; en: string; k?: number; j?: number; on?: boolean }
export interface Mando { encaja: () => void; acerca: (f: number) => void; centra: (id: string) => void }
interface Props { alta: boolean; margen: Margen; sel: string | null; elegir: (id: string | null) => void; lente: Lente; modo: 'real' | 'plano'; marcas?: Marca[]; mando?: (m: Mando) => void; svg?: (n: SVGSVGElement | null) => void; children?: ReactNode; mini?: boolean; quieto?: boolean; /** Lo que se pone encima de cada equipo sin cambiar de tamaño al acercar: en la visita, lo que le falta. */ chapas?: { id: string; en: string; k?: number; j?: number; ve: ReactNode }[]; /** Elegir un equipo no mueve el plano. */ fijo?: boolean }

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
function Fila({ q, t, on, elegir, lente, g, gris, larga }: { larga: boolean; q: Cuerda; t: Tramo | undefined; on: boolean; elegir: () => void; lente: Lente; g: number; gris: boolean }) {
  const mal = !!t?.string?.caido, r = lee(t, lente)
  return <><button type="button" className={`dg-string ${mal ? 'mal' : ''} ${on ? 'on' : ''}`} data-id={`s${q.i}`} style={{ left: q.x, top: q.y, width: q.w, height: q.h, ['--luz' as string]: gris ? 0.62 : 0.5 + 0.5 * g }} aria-pressed={on} aria-label={`${t?.nombre}: ${num(t?.kw ?? null)} kW, ${num(t?.v ?? null, 0)} V, ${num(t?.a ?? null)} A`} onClick={elegir}>
    {Array.from({ length: q.n }, (_, i) => <i key={i} style={{ left: i * q.pw, width: q.pw * 0.94 }} />)}</button>
    <Eti x={q.x} y={q.y - 5} ancla="ia" clase={mal ? 'mal' : ''}><b className={larga ? 'nom' : 'nom num'}>{larga ? t?.nombre : q.i + 1}</b>{r && <Cifra v={r[0]} dec={r[1]} u={r[2]} />}</Eti>
    {t && <Eti x={q.x + q.w} y={q.y - 5} n={2} ancla="ii" clase="tenue"><Tres t={t} /></Eti>}</>
}
export function Diagrama(q: Props) {
  const { sistema: s } = usar(), piezas = usePiezas(), caja = usePaquete(s.escena)?.caja, p = useMemo(() => caja && planoDe(s, piezas, q.alta, caja), [s, piezas, q.alta, caja])
  return p ? <Listo key={`${s.id}${q.alta}`} {...q} p={p} /> : <div className="dg" />
}
function Listo({ p, alta, margen, sel, elegir, lente, modo, marcas, mando, svg, children, mini, quieto: fijo, chapas, fijo: suelto }: Props & { p: Plano }) {
  const { sistema: s, dia, h, estado, m, tema } = usar(), c = useMemo(() => circuito(s, dia, h, estado, m), [s, dia, h, estado, m]), [vis, viva] = useVida<HTMLDivElement>()
  const W = p.w, H = p.h, L = useLienzo(W, H, margen, [1.55, 2.7]), sin = m.pv === null, g = Math.max(0, Math.min(1, sol(h).altura / 30)), noche = tema === 'noche'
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
  const sitio = (q: Marca) => { const id = q.en.replace('!', ''), z = zona(id), k = q.en.endsWith('!') ? undefined : p.cables.find((x) => x.id === id); if (q.k === ENTRA && k) { const P = k.pts, inv = p.nodos.find((n) => n.id === 'inversor')!; return [P.at(-4)![0], inv.y - (alta ? 34 : 30)] } if (q.k !== undefined && k) { const P = k.pts, L2 = P.map((a, i) => (i ? Math.hypot(a[0] - P[i - 1]![0], a[1] - P[i - 1]![1]) : 0)), tot = L2.reduce((a, b) => a + b, 0); let d = q.k * tot, i = 1; while (i < P.length - 1 && d > L2[i]!) { d -= L2[i]!; i++ } const f = d / (L2[i] || 1), a = P[i - 1]!, b = P[i]!; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] } return z ? [z.x + z.w * (q.k ?? 0.5), z.y + z.h * (q.j ?? (/^s\d/.test(id) || q.k === undefined ? 0.5 : 0.24))] : [0, 0] }
  // Dos pasos nunca se tapan, y si uno cae encima del valor de un cable, el valor baja.
  const pisan = separa((marcas ?? []).map((q) => sitio(q) as P), alta ? 80 : 74), marca = (q: Marca) => pisan[marcas!.indexOf(q)] ?? sitio(q), cede = (k: Cable) => (pisan.some(([x, y]) => Math.abs(x! - k.et[0]) < 96 && Math.abs(y! - k.et[1]) < 40) ? 64 : 0)
  return (
    <ConVida value={viva && !fijo}><div ref={(n) => { L.caja.current = n; vis.current = n }} className={`dg ${mini ? 'mini' : ''}`} data-nivel={mini ? 0 : L.nivel} data-modo={modo} data-vida={viva ? 'si' : 'no'} data-lente={lente} tabIndex={mini ? -1 : 0} role="application" aria-label={`Diagrama eléctrico de ${s.nombre}. Flechas para moverse, más y menos para acercar.`} onKeyDown={tecla} onClick={(e) => { if (!(e.target as Element).closest('button, [role=button], .dg-ui')) elegir(null) }}>
      <div ref={L.mundo} className={`dg-mundo ${sin ? 'gris' : ''}`} style={{ width: W, height: H, ['--panel' as string]: `url(${new URL('escenas/equipos/panel-bifacial/480/frontal.webp', document.baseURI)})` }} inert={mini}>
        <div className="dg-real" aria-hidden={!real} inert={!real}>
          <svg viewBox={`0 0 ${W} ${H}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {C.map(({ k, t, v, corto, calla }) => { const dc = !t?.ca && k.id !== 'datos', hay = Math.abs(v.kw ?? 0) > 0.05, on = sel === k.id || sel === k.tramo, g1 = k.grueso; return <g key={k.id} role="button" tabIndex={-1} aria-label={`Cable, ${t?.nombre ?? ''}`} className={`cable ${on ? 'on' : ''}`} onClick={() => elegir(k.tramo === 'inversor' ? 'inversor' : k.tramo)}>
              <path d={k.d} stroke="transparent" strokeWidth={Math.max(46, g1 * 3)} /><path d={k.d} className="c-halo" strokeWidth={g1 + 9} /><path d={k.d} className="c-sombra" strokeWidth={g1} transform="translate(3 6)" />
              <path d={k.d} className="c-funda" strokeWidth={g1} />{k.id === 'datos' ? <path d={k.d} stroke={calla ? '#EA4C3A' : '#5CCF90'} strokeWidth="1.8" strokeDasharray={calla ? '3 9' : '9 7'} /> : <><path d={k.d} stroke={corto ? '#EA4C3A' : hay ? v.color : '#5E6B82'} strokeWidth={g1 * 0.46} strokeDasharray={corto ? '2 14' : undefined} />{dc && k.tramo !== 'bateria' && <path d={k.d} stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" />}</>}</g> })}
          </svg>
          {C.map(({ k, v, corto }) => !corto && k.id !== 'datos' && <Corriente key={k.id} d={k.d} kw={v.kw} color={v.color} alReves={v.alReves} ancho={W} alto={H} r={k.grueso * 0.4} cada={alta ? 66 : 88} />)}
          {p.cuerdas.map((q) => <Fila key={q.i} q={q} t={c.strings[q.i]} on={sel === `s${q.i}`} elegir={() => elegir(`s${q.i}`)} lente={lente} g={g} gris={sin} larga={larga} />)}
          {p.nodos.map((n) => <button type="button" key={n.id} data-id={n.id} className={`dg-n ${sel === n.id || (sel?.startsWith('bateria') && n.id.startsWith('bateria')) ? 'on' : ''}`} style={{ left: n.x, top: n.y, width: n.w, height: n.alto }} aria-pressed={sel === n.id} aria-label={rotulo(n, c, s.nombre)} onClick={() => elegir(n.id)}>
            {n.caja ? <span className="dg-edif" style={{ left: `${(-n.caja[0]! / (n.caja[2]! - n.caja[0]!)) * 100}%`, top: `${(-n.caja[1]! / (n.caja[3]! - n.caja[1]!)) * 100}%`, width: n.w / (n.caja[2]! - n.caja[0]!), height: n.alto / (n.caja[3]! - n.caja[1]!) }}><Luces escena={s.escena} tipo={s.tipo} d={fraccionDia(h)} nubes={0.15} luces={sin ? 1 : (m.casa ?? 0) > 0 ? 1 : 0} gris={sin ? 0.85 : 0} ancho={mini ? 480 : 960} /></span> : <FotoEstudio id={n.pieza} estado={n.estado} vista="frontal" alto={n.alto} nitida={L.nivel === 2} luz={luz(n)} pantalla={!sin && (n.id === 'poste' ? noche && !m.sinLuz : n.id === 'medidor' ? !m.sinLuz : true)} carga={n.id.startsWith('bateria') ? m.soc : null} interior={n.pieza === 'bateria-pared'} />}</button>)}
          {lente !== 'c' && C.filter(({ k }) => !['datos', 'casa2', 'acometida', 'bateria1'].includes(k.id) && !/^s\d/.test(k.id)).map(({ k, t, corto }) => { const r = lee(t, lente); return r && <Eti key={k.id} x={k.et[0]} y={k.et[1] + cede(k)} clase={`val ${corto ? 'mal' : ''}`}><i style={{ background: corto ? 'var(--fallaViva)' : k.tramo === 'bateria' ? 'var(--bateria)' : k.tramo === 'calle' || k.tramo === 'generador' ? 'var(--calle)' : k.tramo === 'casa' ? 'var(--casa)' : 'var(--sol)' }} /><span className="n1x">{k.tramo === 'casa' ? (s.tipo === 'hibrido' ? 'Respaldo' : 'Casa') : k.tramo === 'calle' ? 'La calle' : k.tramo === 'inversor' ? 'Salida' : t!.nombre}</span>{corto && k.tramo === 'calle' ? <b>Sin luz</b> : k.tramo === 'generador' && t!.kw === 0 ? <b>Parado</b> : <Cifra v={r[0]} dec={r[1]} u={r[2]} />}</Eti> })}
          {p.nodos.map((n) => { const cx = n.x + n.w / 2, d = dentro(n, c, lente, m.soc), y = n.y + n.alto; return <span key={n.id}>{d && <Eti x={d.x ?? cx} y={d.y ?? n.y + n.alto * 0.5} clase={`dato ${d.mal ? 'mal' : ''}`}>{d.n && <Icono n={d.n} t={15} />}{d.t ? <b>{d.t}</b> : <Cifra v={d.v} dec={d.dec ?? 0} u={d.u} />}</Eti>}<Eti x={cx} y={y + (alta ? 14 : 18)} n={1} clase="tenue">{n.nombre}</Eti></span> })}
          {C.filter(({ k, t }) => t?.conductor && !['casa2', 'acometida', 'bateria1'].includes(k.id) && !/^s\d/.test(k.id) && k.id !== 'datos').map(({ k, t }) => <Eti key={k.id} x={k.et[0]} y={k.et[1] + 30 + cede(k)} n={2} clase="tenue">{t!.conductor!.calibre}, {t!.conductor!.proteccion} A</Eti>)}
          {m.sinLuz && p.cables.filter((k) => k.corte).map((k) => <Eti key={k.id} x={k.corte![0]} y={k.corte![1]} clase="corte"><Icono n="cerrar" t={16} /></Eti>)}
        </div>
        <div className="dg-plano" aria-hidden={real} inert={real}><Unifilar p={p} s={s} c={c} sel={sel} alta={alta} refer={(n) => svg?.(n)} />
          {!real && [...p.nodos.map((n) => ({ id: n.id, nombre: n.nombre, x: n.x + n.w / 2 - 70, y: n.y + n.alto / 2 - 70, w: 140, h: 140 })), ...p.cuerdas.map((q) => ({ id: `s${q.i}`, nombre: `String ${q.i + 1}`, x: q.x, y: q.y, w: q.w, h: q.h }))].map((n) => <button type="button" key={n.id} data-id={n.id} className="dg-n" aria-label={n.nombre} aria-pressed={sel === n.id} style={{ left: n.x, top: n.y, width: n.w, height: n.h }} onClick={() => elegir(n.id)} />)}</div>
        {marcas?.map((q) => { const [x, y] = marca(q); return <button type="button" key={q.n} data-id={`marca${q.n}`} className={`dg-e c marca es-${q.tipo}`} style={{ left: x, top: y } as CSSProperties} aria-label={q.tipo === 'mide' ? `Paso ${q.rot}${q.peligro ? ', tensión peligrosa' : ''}` : q.tipo === 'corta' ? 'Cortar aquí' : 'Comprobar que no hay corriente'} data-on={q.on} onClick={() => elegir(q.en.replace('!', ''))}>{q.tipo === 'corta' ? <Icono n="corte" t={20} /> : q.rot}{q.peligro && <i className="m-pel"><Icono n="peligro" t={16} /></i>}</button> })}
        {chapas?.map((q) => { const [x, y] = sitio({ en: q.en, k: q.k, j: q.j } as Marca); return <span key={q.id} className="dg-e c chapa" style={{ left: x, top: y } as CSSProperties}>{q.ve}</span> })}
      </div>
      {!mini && !L.lejos && <svg className="dg-mapa dg-ui" viewBox={`0 0 ${W} ${H}`} aria-hidden>{p.cables.map((k) => <path key={k.id} d={k.d} fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="10" />)}{p.cuerdas.map((q) => <rect key={q.i} x={q.x} y={q.y} width={q.w} height={q.h} rx="8" fill="currentColor" opacity=".5" />)}{p.nodos.map((n) => <rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.alto} rx="20" fill="currentColor" opacity=".5" />)}<rect ref={L.visor} rx="20" fill="var(--sol)" fillOpacity=".16" stroke="var(--sol)" strokeWidth="14" /></svg>}
      {children}
    </div></ConVida>
  )
}
const rotulo = (n: Nodo, c: Circuito, casa: string) => ({ inversor: `Inversor ${n.nombre}, ${c.modo ?? 'sin lectura'}`, casa: `${casa}, ${num(c.T.casa!.kw)} kW`, link: `Electsun Link, ${c.link.enLinea ? 'en línea' : 'sin conexión'}` }[n.id] ?? n.nombre)
/** Lo que se lee encima de cada equipo sin acercarse. */
function dentro(n: Nodo, c: Circuito, l: Lente, soc: number | null): { v?: number | null; dec?: number; u?: string; t?: string; n?: NombreIcono; mal?: boolean; x?: number; y?: number } | null {
  const sin = c.modo === null
  if (n.id.startsWith('bateria')) return l === 'c' ? { v: sin ? null : c.L.bateriaTemp, u: '°C', n: 'termometro', mal: c.L.bateriaTemp > 45 } : { v: soc, u: '%' }
  if (n.id === 'inversor') return l === 'c' ? { v: sin ? null : c.L.inversorTemp, u: '°C', n: 'termometro', y: n.y + n.alto * 0.72 } : { t: c.modo ?? 'Sin lectura', y: n.y + n.alto * 0.72 }
  if (n.id === 'link') return c.link.enLinea ? null : { t: 'Callado', mal: true }
  return null
}
export type { Plano }
