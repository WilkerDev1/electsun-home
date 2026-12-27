import { useMemo } from 'react'
import { usar, usarQuieto } from '../../contexto'
import type { Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { conTotales, plantaDe, porUrgencia, type InversorP, type Planta, type StringP } from '../../datos/plantas.ts'
import { deInversor, lecturas, limitesDe, mudoDesde, mudosDe, sinHoraDe, totalesDe } from '../../datos/sistemas.ts'
import { TALLER } from '../../datos/taller.ts'
import { circuito } from '../../diagrama/circuito'
import { Rango } from '../../graficas/Varias'
import { Icono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { BotonIcono, Cifra } from '../../ui/base'
import { tantosPaneles } from '../../ui/van.ts'

/** Lo que enseñan las listas: cada inversor con sus strings y contra lo normal de la planta. */
export interface PlantaV extends Planta { /** Se anotó qué string es de cuál. */ sabe: boolean; equipos: number; modelo: string; kwCada: number; temp: number | null; /** Otra hora con varios inversores, sin lo de cada uno: solo se sabe la suma. */ pasado: boolean }
export function usePlanta(): PlantaV {
  const { sistema: s, dia, h, estado, m } = usar()
  return useMemo(() => {
    const C = circuito(s, dia, h, estado, m), e = s.equipos.find((q) => q.id === 'inversor')!, D = deInversor(s), n = D ? e.cantidad : 1
    const P = plantaDe(C.strings.map((t) => ({ id: t.id, nombre: t.nombre, paneles: t.string!.n, kw: t.kw, v: t.v, a: t.a })), D ?? C.strings.map(() => 0), n, mudosDe(s, h)), pasado = sinHoraDe(s, h)
    // Sin lo de cada uno van sin cifra, que no es que callaran.
    return { ...conTotales(P, D && totalesDe(s, h), m.pv), ...(pasado && { leidos: P.inversores.length, inversores: P.inversores.map((q) => ({ ...q, leido: true })), kw: m.pv }), pasado, sabe: !!D, equipos: e.cantidad, modelo: e.modelo, kwCada: s.planta.inversorKw / e.cantidad, temp: m.pv === null ? null : lecturas(s, dia, h, estado).inversorTemp }
  }, [s, dia, h, estado, m])
}
const pct = (f: number) => { const q = Math.round((f - 1) * 100); return `${q > 0 ? '+' : q < 0 ? '−' : ''}${Math.abs(q)} %` }
/** La barra mide contra lo normal de ahora, que es la raya. */
const Barra = ({ f }: { f: number | null }) => <span className="pt-b" aria-hidden>{f !== null && <em style={{ width: `${Math.min(1, f / 1.15) * 100}%` }} />}<s /></span>
export function FilaString({ q, on, elegir, noche }: { q: StringP; on?: boolean; elegir: (id: string) => void; noche: boolean }) {
  return <button type="button" className={`pt-f n-${q.nota}`} aria-pressed={on} aria-label={`String ${q.nombre}, ${tantosPaneles(q.paneles)}, ${q.nota === 'sin' ? 'sin leer' : `${num(q.kw)} kW`}`} onClick={() => elegir(q.id)}><b className="pt-n">{q.nombre}</b><Barra f={q.f} />{q.nota === 'nada' || q.nota === 'bajo' ? <small>{pct(q.f!)}</small> : null}<b className="pt-v">{q.kw === null || noche ? '—' : <>{num(q.kw)}<span className="u">kW</span></>}</b></button>
}
/** `alta`: con sitio, debajo de su barra van las de sus strings, para ver de un vistazo cuál se queda atrás. */
function FilaInversor({ q, on, elegir, noche, alta }: { q: InversorP; on?: boolean; elegir: (id: string) => void; noche: boolean; alta?: boolean }) {
  return <button type="button" className={`pt-f ${alta ? 'alta' : ''} n-${q.leido ? (q.strings.some((s) => s.nota === 'nada') ? 'nada' : q.mal ? 'bajo' : 'bien') : 'sin'}`} aria-pressed={on} aria-label={`${q.nombre}, ${q.leido ? `${num(q.kw)} kW` : 'sin leer'}${q.mal ? `, ${q.mal} strings por revisar` : ''}`} onClick={() => elegir(q.id)}><b className="pt-n">{q.k + 1}</b><Barra f={q.f} />{q.mal ? <small><Icono n="alerta" t={13} />{q.mal}</small> : null}<b className="pt-v">{!q.leido ? 'Sin leer' : noche ? '—' : <>{num(q.kw, q.kw! >= 100 ? 0 : 1)}<span className="u">kW</span></>}</b>{alta && <span className="pt-s" aria-hidden>{q.strings.map((z) => <i key={z.id} className={`n-${z.nota}`}><em style={{ height: z.f === null || noche ? 0 : `${Math.min(1, z.f / 1.15) * 100}%` }} /></i>)}</span>}</button>
}
/** Los inversores de la planta. Los que piden ojo, primero; los demás, por su número. */
export function ListaInversores({ P, sel, elegir, alta }: { alta?: boolean; P: PlantaV; sel?: string | null; elegir: (id: string) => void }) {
  return <div className="bloque"><div className="celda pt-l"><div className="cabeza"><h3>Inversores</h3><span className="etiqueta tinta2">{P.leidos < P.inversores.length ? `${P.leidos} de ${P.inversores.length} leídos` : P.inversores.length}</span></div>{porUrgencia(P.inversores).map((q) => <FilaInversor key={q.id} q={q} on={sel === q.id} noche={P.noche} alta={alta} elegir={elegir} />)}</div></div>
}
const ORDEN = { nada: 0, bajo: 1, bien: 2, sin: 2 }
export function ListaStrings({ L, noche, sel, elegir }: { L: StringP[]; noche: boolean; sel?: string | null; elegir: (id: string) => void }) {
  return <div className="bloque"><div className="celda pt-l"><div className="cabeza"><h3>Strings</h3><span className="etiqueta tinta2">{L.length}, {tantosPaneles(L.reduce((a, q) => a + q.paneles, 0))}</span></div>{[...L].sort((a, b) => ORDEN[a.nota] - ORDEN[b.nota] || (a.f ?? 0) * +(ORDEN[a.nota] < 2) - (b.f ?? 0) * +(ORDEN[b.nota] < 2)).map((q) => <FilaString key={q.id} q={q} on={sel === q.id} noche={noche} elegir={elegir} />)}</div></div>
}
/** Lleva a corregir ese equipo en el taller. El cliente no lo ve. */
export function Corregir({ x, en }: { x: Item; en: string }) { const { papel, ir } = usarQuieto(); return !TALLER || papel === 'cliente' ? null : <button type="button" className="bt chico tono insp-corrige" onClick={() => ir({ id: 'taller', de: x.id, eq: en })}>Corregir</button> }
/** Un inversor de varios. Su foto ya está en el dibujo: aquí va cómo le va contra los demás y a qué string mirar. */
export function FichaInversor({ x, k, cerrar, elegir }: { x: Item; k: number; cerrar: () => void; elegir: (id: string) => void }) {
  const P = usePlanta(), { sistema: s, h } = usar(), q = P.inversores[k] ?? P.inversores[0]!, n = P.inversores.length, ve = (d: number) => elegir(`i${(k + d + n) % n}`), lim = limitesDe(s).mppt, mudo = q.leido ? null : mudoDesde(s, k, h), v = q.strings.find((z) => z.v)?.v ?? null
  return <div className="insp"><div className="bloque"><div className="celda pt-h"><span className="crece"><h2 className="titular">{q.nombre}</h2><p className="etiqueta tinta2">{P.modelo}, {num(P.kwCada, 0)} kW</p><Corregir x={x} en={`i${k}`} /></span><BotonIcono n="izquierda" nombre="Inversor anterior" chico onClick={() => ve(-1)} /><BotonIcono n="derecha" nombre="Inversor siguiente" chico onClick={() => ve(1)} /><BotonIcono n="cerrar" nombre="Volver a la planta" chico onClick={cerrar} /></div>
    {q.leido ? <><div className="celda lectura"><div className="fila entre"><span className="etiqueta tinta2">Entra de sus paneles</span><span className="cifra-s"><Cifra v={q.kw} dec={1} u="kW" /></span></div><Rango v={q.kw} a={0} b={Math.round(P.kwCada * 1.2)} bueno={[0, P.kwCada]} u="kW" /></div>
      <div className="dos pt-dos"><div className="celda dato"><span className="cifra-s">{q.f === null ? '—' : pct(q.f)}</span><span className="etiqueta tinta2">contra los demás</span></div><div className="celda dato"><span className="cifra-s"><Cifra v={v} dec={0} u="V" /></span><span className="etiqueta tinta2">{lim ? `de ${lim[0]} a ${lim[1]} V` : 'de sus strings'}</span></div></div></>
      : <div className="celda cal pt-sin"><Icono n="sindatos" t={24} /><span className="crece"><b>Sin leer</b><small className="tinta2">{mudo ? `${mudo.cuando}, ${mudo.lapso}` : 'Nunca se ha leído'}</small></span></div>}</div>
    <ListaStrings L={q.strings} noche={P.noche} elegir={elegir} /></div>
}
/** Todos los strings juntos, cuando nadie ha anotado a qué inversor llega cada uno. */
export function FichaTecho({ cerrar, elegir }: { cerrar: () => void; elegir: (id: string) => void }) {
  const P = usePlanta(), L = P.inversores.flatMap((q) => q.strings)
  return <div className="insp"><div className="bloque"><div className="celda pt-h"><span className="crece"><h2 className="titular">{L.length} strings</h2><p className="etiqueta tinta2">{tantosPaneles(P.paneles)}</p></span><span className="cifra-m"><Cifra v={P.kw} dec={1} u="kW" /></span><BotonIcono n="cerrar" nombre="Volver al diagnóstico" chico onClick={cerrar} /></div>
    {!P.sabe && <div className="celda pt-sin"><Icono n="alerta" t={22} /><b>Falta anotar a cuál de los {P.equipos} inversores llega cada string</b></div>}</div>
    {P.sabe && P.inversores.length > 1 ? <ListaInversores P={P} elegir={elegir} /> : <ListaStrings L={L} noche={P.noche} elegir={elegir} />}</div>
}
/** Dónde se está y cómo se vuelve: planta, inversor, string. Cada paso se toca. */
export function Ruta({ dentro, sel, elegir, clase = '' }: { dentro: number | null; sel: string | null; elegir: (id: string | null) => void; clase?: string }) {
  const { sistema: s } = usarQuieto(), P = usePlanta(); if (dentro === null) return null
  const n = P.inversores.length, q = P.inversores[dentro]!, str = q.strings.find((z) => z.id === sel)
  return <nav className={`pt-ruta ${clase}`} aria-label="Dónde estás"><button type="button" onClick={() => elegir(null)}><Icono n="izquierda" t={18} />{s.planta.negocio ? 'Planta' : 'Sistema'}</button><button type="button" aria-current={!str ? 'page' : undefined} onClick={() => elegir(`i${dentro}`)}>Inversor {dentro + 1}{!str && <small>de {n}</small>}</button>{str && <button type="button" aria-current="page">String {str.nombre}</button>}</nav>
}
/** Vatios por panel de cada string, inversor por inversor: los parejos se amontonan y el que falla queda solo. */
export function Nubes({ sel, elegir }: { sel: string | null; elegir: (id: string) => void }) {
  const P = usePlanta(), [ref, { w }] = useAncho<HTMLDivElement>(420), I = P.inversores, ch = I.length > 12 ? 24 : 32, IZQ = 34, W = w - IZQ - 14, wp = (q: StringP) => (q.kw === null ? null : (q.kw * 1000) / q.paneles), top = Math.max(100, Math.ceil(Math.max(0, ...I.flatMap((q) => q.strings.map((s) => wp(s) ?? 0))) / 100) * 100), X = (v: number) => IZQ + (v / top) * W, H = I.length * ch + 26
  return <div ref={ref} style={{ height: H }}><svg width={w} height={H} style={{ display: 'block' }} role="group" aria-label="Vatios por panel de cada string">
    {[0, top / 2, top].map((v) => <g key={v}><path d={`M${X(v)} 0V${H - 22}`} stroke="var(--rejilla)" /><text x={X(v)} y={H - 6} textAnchor={v === top ? 'end' : 'middle'} className="eje">{num(v, 0)}{v === top ? ' W' : ''}</text></g>)}
    {P.medio !== null && !P.noche && <path d={`M${X(P.medio * 1000)} 0V${H - 22}`} stroke="var(--tinta)" strokeWidth="1.600" opacity=".5" />}
    {I.map((q, i) => <g key={q.id} onClick={() => elegir(I.length > 1 ? q.id : q.strings[0]!.id)} style={{ cursor: 'pointer' }} role="button" aria-label={q.nombre}><rect x="0" y={i * ch} width={w} height={ch} rx="9" fill={sel === q.id ? 'var(--celda3)' : 'transparent'} /><text x="8" y={i * ch + ch / 2 + 4} className="eje" fontWeight="700" style={{ opacity: 1 }}>{I.length > 1 ? q.k + 1 : ''}</text>{!q.leido ? <text x={IZQ + 8} y={i * ch + ch / 2 + 4} className="eje">Sin leer</text> : q.strings.filter((s) => s.kw !== null).map((s) => { const v = wp(s)!, mal = s.nota === 'nada' || s.nota === 'bajo', x = X(v), cy = i * ch + ch / 2; return <g key={s.id} onClick={mal ? (e) => { e.stopPropagation(); elegir(s.id) } : undefined}><circle cx={x} cy={cy} r={mal ? 7 : 5.5} fill={s.nota === 'nada' ? 'var(--fallaViva)' : mal ? 'var(--solTrazo)' : 'var(--sol)'} fillOpacity={mal ? 1 : 0.55} stroke={mal || sel === s.id ? 'var(--tinta)' : 'var(--celda)'} strokeWidth="1.500" />{mal && <text x={x + 12} y={cy + 4.5} className="eje" fontWeight="700" style={{ opacity: 1 }}>{s.nombre}</text>}</g> })}</g>)}
  </svg></div>
}
