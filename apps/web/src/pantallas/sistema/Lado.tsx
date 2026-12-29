import { useMemo } from 'react'
import { usar, usarQuieto } from '../../contexto'
import { en, horaDe, numDe } from '../../datos/modelo.ts'
import { lecturasDia, parametrosDe, pistaDe, serie, type Param } from '../../datos/parametros.ts'
import { stringsDe } from '../../datos/sistemas.ts'
import { area, linea, Noches, useIds } from '../../graficas/comun'
import { puestaDe } from '../../graficas/puesta.ts'
import { useAncho } from '../../movimiento'
import { Llena } from '../../ui/base'
import { ListaInversores, usePlanta } from './Partes'

/** Lo que se sigue junto al dibujo. Paneles y casa no están: ya van en la barra del día, justo debajo del dibujo. */
const SIGUE: [string, string][] = [['soc', 'Batería'], ['calle', 'Red'], ['vca', 'Tensión de red'], ['tinv', 'Inversor'], ['v0', 'Tensión de los strings']]
const VENTANA: [number, number] = [0, 24]
interface Pulso { p: Param; nombre: string; v: (number | null)[]; de: number; a: number; bueno?: [number, number] }
/** Un dato y su día. La franja es lo normal; el cursor, el mismo de la barra. */
function Carril({ q, alto, abrir }: { q: Pulso; alto: number; abrir: () => void }) {
  const { h, ahora, estado, mirar, m } = usar(), [ref, { w }] = useAncho<HTMLSpanElement>(360), id = useIds(), fin = Math.round((estado === 'sindatos' ? ahora - 0.95 : ahora) * 6), x = (hh: number) => ((hh - VENTANA[0]) / (VENTANA[1] - VENTANA[0])) * w, y = (v: number) => 4 + (1 - (v - q.de) / (q.a - q.de || 1)) * (alto - 8), xi = (i: number) => x(horaDe(i)), aqui = h * 6 <= fin + 0.5 ? en(q.v, h) : null, b = q.bueno
  return <button type="button" className="pul-f" onClick={abrir} aria-label={`${q.nombre}, ${aqui === null ? 'sin lectura' : `${numDe(q.p.id, aqui, q.p.dec, m.sinLuz)} ${q.p.u}`}. Ver en Análisis`} onPointerMove={(e) => { if (e.pointerType === 'mouse') { const r = e.currentTarget.getBoundingClientRect(); mirar(Math.min(23.9, Math.max(0.05, ((e.clientX - r.left) / r.width) * 24))) } }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') mirar(puestaDe(mirar).h) }}>
    <span className="fila entre"><span className="etiqueta tinta2">{q.nombre}</span><b className="cifra-s">{aqui === null ? '—' : <>{numDe(q.p.id, aqui, q.p.dec, m.sinLuz)}<span className="u">{q.p.u}</span></>}</b></span>
    <span ref={ref}><svg width={w} height={alto} aria-hidden><defs><linearGradient id={id('g')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={q.p.color} stopOpacity=".28" /><stop offset="1" stopColor={q.p.color} stopOpacity=".02" /></linearGradient></defs><Noches x={x} y={0} alto={alto} />
      {b && <rect x="0" width={w} y={y(Math.min(q.a, b[1]))} height={Math.max(0, y(Math.max(q.de, b[0])) - y(Math.min(q.a, b[1])))} rx="6" fill="var(--bien)" opacity=".1" />}{!b && <path d={`M0 ${q.p.id === 'calle' ? y(0) : alto - 0.5}H${w}`} stroke="var(--rejilla)" strokeWidth="1.500" />}
      {q.p.id === 'soc' && <path d={area(q.v, xi, y, 0, fin)} fill={`url(#${id('g')})`} />}<path d={linea(q.v, xi, y, 0, fin)} fill="none" stroke={q.p.color} strokeWidth="2" strokeLinejoin="round" />
      <path d={`M${x(h)} 0V${alto}`} stroke="var(--tinta)" strokeWidth="1.5" opacity=".3" />{aqui !== null && <circle cx={x(h)} cy={y(aqui)} r="4.5" fill={q.p.color} stroke="var(--celda)" strokeWidth="2" />}</svg></span></button>
}
/** El día de lo que no está en la barra: batería, calle, temperatura y tensión. Tocar uno lo abre en Análisis. */
function ElDia({ abrir }: { abrir: (ids: string[]) => void }) {
  const { sistema: s, dia, estado, ahora } = usarQuieto()
  const P = useMemo<Pulso[]>(() => {
    const T = parametrosDe(s, estado), L = lecturasDia(s, dia, estado, `hoy${ahora}`), hay = SIGUE.filter(([id]) => T.some((p) => p.id === id) && !(id === 'v0' && T.some((p) => p.id === 'soc' || p.id === 'vca')))
    return hay.flatMap(([id, nombre]) => { const p = T.find((q) => q.id === id)!, k = pistaDe(s, p.pista), v = serie(p, L, dia), V = v.filter((q): q is number => q !== null); if (!V.length) return []; const lo = Math.min(...V), hi = Math.max(...V), m = (hi - lo) * 0.12 || 1; return [{ p, nombre, v, de: k.desde ?? (id === 'calle' ? Math.min(0, lo) - m : lo - m), a: k.hasta ?? (id === 'calle' ? Math.max(0, hi) + m : hi + m), bueno: id === 'soc' ? undefined : k.banda }] })
  }, [s, dia, estado, ahora])
  return <div className="bloque pul"><div className="celda pul-c"><div className="cabeza"><h3>Hoy</h3></div>{P.length ? <Llena min={200}>{(h) => <>{P.map((q) => <Carril key={q.p.id} q={q} alto={Math.max(28, Math.floor((h - 6 * (P.length - 1)) / P.length) - 42)} abrir={() => abrir(q.p.id === 'v0' ? Array.from({ length: Math.min(4, stringsDe(s).length) }, (_, i) => `v${i}`) : [q.p.id])} />)}</>}</Llena> : <p className="b-nada">Sin lecturas</p>}</div></div>
}
/**
 * La columna del medio, solo donde sobra ancho: en una planta, sus inversores, que siguen a la vista mientras al lado se abre el elegido;
 * en una casa, el día de lo que el dibujo solo enseña en su valor de ahora.
 */
export function Lado({ sel, elegir, abrir }: { sel: string | null; elegir: (id: string) => void; abrir: (ids: string[]) => void }) {
  const P = usePlanta(), k = P.inversores.find((q) => q.id === sel || q.strings.some((z) => z.id === sel))
  const n = P.inversores.length
  if (!P.sabe || n < 2) return <ElDia abrir={abrir} />
  const lista = <ListaInversores P={P} sel={k?.id} alta={n <= 6} elegir={elegir} />
  return n > 3 ? lista : <div className="lado-2">{lista}<ElDia abrir={abrir} /></div>
}
