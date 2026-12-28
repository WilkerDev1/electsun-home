import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { muelles } from '../../tokens'
import { useAncho, useMedia, useMuelle } from '../movimiento'
import { Asas, useIds } from './comun'
import type { Tono } from '../datos/ficha.ts'
import { TONO_SUCESO } from './tono.ts'
import { nuevoTramo, useTramo, useZoom, type Tramo } from './useZoom'
import { BARRA, barraEn, barrasDe, cadaBarra, esDia, minimoBarras } from './ventana.ts'
import { Ventanita } from './Zoom'

/** `corto`: bajo la barra cuando son muchas. `medio`: cuando cabe, y en la ventanita. */
export interface Rotulo { corto: string; medio: string }
/** Lo que necesita quien pinta: dónde está cada barra, cuánto mide y cuánto alto hay. */
export interface Marco { w: number; W: number; izq: number; /** Lo que ocupa cada una, con su hueco. */ paso: number; /** El ancho de la barra. */ a: number; /** Dónde empieza la barra `i`. */ x: (i: number) => number; /** Donde empieza y acaba lo que se pinta. */ arr: number; aba: number; /** Las que asoman. */ de: number; hasta: number; /** Falso: hay otra elegida y esta se aparta. */ on: (i: number) => boolean; /** Cabe su cifra encima. */ cabe: boolean; cerca: boolean }
/** Qué barras tienen alertas, y la más grave: un punto debajo de cada una. Lo pone la pantalla. */
export const MarcasDias = createContext<((i: number) => { g: Tono; n: number } | undefined) | null>(null)
export const nuevoPeriodo = (n: number) => nuevoTramo([0, n * BARRA])
/** Los rótulos de los días o meses que nombra `de`. En una semana, bajo la barra va el día de la semana; en un mes, el número. */
export const rotulos = (n: number, de: (i: number) => Rotulo) => (i: number): Rotulo => { const q = de(i); return q.medio === 'hoy' ? { ...q, corto: 'hoy' } : n > 12 || !/^\S+ \d+$/.test(q.medio) ? q : { ...q, corto: q.medio.slice(0, 3) } }
/** Su cifra, encima de la barra. */
export const CifraBarra = ({ m, i, y, children }: { m: Marco; i: number; y: number; children: ReactNode }) => (m.cabe ? <text x={m.x(i) + m.a / 2} y={y} textAnchor="middle" className="eje cifra-b">{children}</text> : null)

/**
 * El marco de cualquier gráfica de barras por días o por meses: los gestos de la de 24 h, los rótulos, la elegida y qué trozo se ve. Cómo es cada barra lo dice quien la usa.
 * Con el dedo, tocar o recorrer de lado elige y se queda; arriba y abajo desplaza la página sin elegir nada. Con el ratón, pasar mira y un clic elige.
 */
export function Columnas({ n, rotulo, alto, izq = 38, der = 6, sel, elegir, sobre = null, mirar, tramo: suyo, nombre, dice, max = 40, llena = 0.68, clase = '', arriba = 8, sinTramo, fija, children, defs }: {
  n: number; rotulo: (i: number) => Rotulo; alto: number; izq?: number; der?: number; sel: number | null; elegir: (i: number | null) => void; /** La que está debajo del ratón. */ sobre?: number | null; mirar?: (i: number | null) => void
  /** Compartido: todas las tiras van juntas. */ tramo?: Tramo; nombre: string; dice: (i: number) => string; max?: number; llena?: number; clase?: string; arriba?: number; /** Otra pieza dice qué trozo se ve. */ sinTramo?: boolean; /** En una tarjeta pequeña: se elige, pero no se acerca. */ fija?: boolean; children: (m: Marco) => { /** Los números y la rejilla: no se corren ni se recortan. */ eje?: ReactNode; barras: ReactNode }; defs?: ReactNode
}) {
  const marcas = useContext(MarcasDias), [ref, { w }] = useAncho<HTMLDivElement>(340), propio = useMemo(() => nuevoPeriodo(n), [n]), T = n * BARRA, [vista, pon] = useTramo(suyo ?? propio), [va, vb] = vista, cerca = !esDia(vista, T), id = useIds(), asas = useMedia('(pointer: coarse)') && cerca, W = Math.max(10, w - izq - der), [cojo, coge] = useState(true)
  const paso = (W * BARRA) / (vb - va), X = (i: number) => izq + ((i * BARRA - va) / BARRA) * paso, arr = useMuelle(cerca && !sinTramo ? 40 : arriba, muelles.efecto.normal, 0.1), visto = sobre ?? sel, mia = sel === null ? null : (sel + 0.5) * BARRA
  // Un toque en los números del eje no es un toque en la primera barra.
  const da = (f: ((i: number | null) => void) | undefined, h: number | null, ya: number | null) => { const i = h === null ? null : barraEn(h, n); if (i !== ya) f?.(i) }
  const Z = useZoom<SVGSVGElement>({ v: vista, pon, izq, W, total: T, minimo: fija ? T : minimoBarras(n), tope: T - 0.05, ahora: T - 0.05, salto: BARRA, mirada: mia, cursor: mia ?? undefined, mirar: (h) => da(mirar ?? elegir, h, mirar ? sobre : sel), elegir: (h) => { if (h === null || cojo) da(elegir, h, sel) } })
  const largo = paso >= 58, rot = (i: number) => { const r = rotulo(i); return largo ? r.medio : r.corto }, ancho = Math.max(...[0, n - 1].map((i) => rot(i).length)) * 7 + 10, cada = cadaBarra(paso, ancho), m: Marco = { w, W, izq, paso, a: Math.min(max, paso * llena), x: (i) => X(i) + (paso - Math.min(max, paso * llena)) / 2, arr, aba: alto - 24, de: Math.max(0, Math.floor(va / BARRA)), hasta: Math.min(n - 1, Math.ceil(vb / BARRA) - 1), on: (i) => visto === null || visto === i, cabe: paso >= 46, cerca }
  const marca = visto !== null && visto >= m.de && visto <= m.hasta ? visto : null, texto = marca === null ? '' : rotulo(marca).medio, pill = texto.length * 3.6 + (asas ? 20 : 9), xm = marca === null ? 0 : Math.min(w - pill - 1, Math.max(izq + pill - 8, X(marca) + paso / 2)), Q = [...Array(m.hasta - m.de + 1).keys()].map((j) => m.de + j), P = children(m)
  return <div ref={ref} className={`cols ${clase}`} style={{ height: alto }} onPointerDownCapture={(e) => coge(e.clientX - e.currentTarget.getBoundingClientRect().left >= izq - 6)}>
    <svg ref={Z.ref} width={w} height={alto} role="slider" tabIndex={0} className="gs" aria-label={nombre} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={sel ?? n - 1} aria-valuetext={dice(visto ?? n - 1)} data-tramo={`${va.toFixed(2)}-${vb.toFixed(2)}`} data-n={n} {...Z.raton} onKeyDown={(e) => { delete e.currentTarget.dataset.dedo; coge(true); /* Con el ratón quieto encima, manda el teclado. */ mirar?.(null); Z.tecla(e) }} onPointerDownCapture={(e) => { e.currentTarget.dataset.dedo = '' }} onBlur={(e) => { delete e.currentTarget.dataset.dedo }}>
      <defs><clipPath id={id('c')}><rect x={izq - 1} y="0" width={W + der + 1} height={alto} /></clipPath>{defs}</defs>
      {P.eje}
      <g clipPath={cerca ? `url(#${id('c')})` : undefined}>
        {marca !== null && <rect x={X(marca)} y={arr - 4} width={paso} height={m.aba - arr + 6} rx={Math.min(10, paso / 3)} fill="currentColor" opacity=".07" />}
        {P.barras}
        {Z.marco && <rect x={izq + ((Math.min(...Z.marco) - va) / (vb - va)) * W} y={arr} width={(Math.abs(Z.marco[1] - Z.marco[0]) / (vb - va)) * W} height={m.aba - arr} rx="6" fill="var(--bateria)" opacity=".22" />}
      </g>
      {marcas && <g clipPath={cerca ? `url(#${id('c')})` : undefined}>{Q.map((i) => { const q = marcas(i); return q && <circle key={i} cx={X(i) + paso / 2} cy={m.aba + 4.5} r={Math.min(3, paso / 3)} fill={TONO_SUCESO[q.g]}><title>{q.n === 1 ? '1 alerta' : `${q.n} alertas`}</title></circle> })}</g>}
      {Q.filter((i) => (n - 1 - i) % cada === 0 && i !== marca).map((i) => { const c = X(i) + paso / 2, z = (rot(i).length * 7) / 2; return c - z < izq - 14 || c + z > w + 3 || (marca !== null && Math.abs(c - xm) < pill + z + 3) ? null : <text key={i} x={c} y={alto - 6} textAnchor="middle" className="eje">{rot(i)}</text> })}
      {marca !== null && <g transform={`translate(${xm} ${alto - 11})`} style={{ pointerEvents: 'none' }}><rect x={-pill} y="-11" width={pill * 2} height="22" rx="11" fill="var(--flotante)" />{asas && marca === sel && <Asas x={pill - 7} />}<text textAnchor="middle" y="4.500" fontSize="12" fontWeight="600" fill="var(--sobreFlotante)">{texto}</text></g>}
    </svg>{!sinTramo && <QueBarras n={n} rotulo={rotulo} tramo={suyo ?? propio} clase="encima" />}</div>
}
/** Qué barras se ven, y volver a todas. */
export function QueBarras({ n, rotulo, tramo, clase }: { n: number; rotulo: (i: number) => Rotulo; tramo: Tramo; clase?: string }) { const [v, pon] = useTramo(tramo), [a, b] = barrasDe(v, n); return <Ventanita v={v} pon={pon} total={n * BARRA} clase={clase} entero="al periodo entero" dice={a === b ? rotulo(a).medio : `${rotulo(a).medio} – ${rotulo(b).medio}`} /> }
