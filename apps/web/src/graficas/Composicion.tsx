import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { usar } from '../contexto'
import { num, PONE, reloj, SALE } from '../datos/modelo.ts'
import { compuestoDe, nombreDe, type Compuesto } from '../datos/periodos.ts'
import { Icono } from '../iconos'
import { useAncho } from '../movimiento'
import { BotonIcono, Carga, Cifra, Faltan, Llena } from '../ui/base'
import { diasFaltan } from '../ui/van.ts'
import { Balance } from './Balance'
import { area, linea, useIds } from './comun'
import { compara, repartoCasa } from './reparto.ts'

const dec = (v: number | null) => (v !== null && v >= 100 ? 0 : 1)
/** La forma de ese día, o los días de ese mes, en pequeño: el sol lleno y la casa en línea. */
function Forma({ c, alto }: { c: Compuesto; alto: number }) {
  const [ref, { w }] = useAncho<HTMLDivElement>(320), id = useIds(), H = alto - 18, D = c.dias, P = c.curvas ? [...c.curvas.pv, ...c.curvas.casa] : (D ?? []).flatMap((d) => [d.pv, d.casa]), top = Math.max(0.1, ...P.map((v) => v ?? 0)) * 1.06, y = (v: number) => 2 + (1 - v / top) * (H - 2)
  if (!P.some((v) => v !== null)) return null
  if (D) { const p = w / D.length, a = p * 0.66; return <div ref={ref} style={{ height: alto }}><svg width={w} height={alto} role="img" aria-label="Los días de ese mes" style={{ display: 'block' }}>{D.map((d, i) => <g key={i}>{d.pv !== null && <rect x={i * p + (p - a) / 2} y={y(d.pv)} width={a} height={Math.max(1.5, H - y(d.pv))} rx={Math.min(3, a / 3)} fill="var(--sol)" />}{d.casa !== null && <path d={`M${i * p + p * 0.08} ${y(d.casa)}h${p * 0.84}`} stroke="var(--casa)" strokeWidth="2.200" strokeLinecap="round" />}{(i % 7 === 0) && <text x={i * p + p / 2} y={alto - 3} textAnchor="middle" className="eje">{d.t}</text>}</g>)}</svg></div> }
  const x = (i: number) => (i / 144) * w, { pv, casa, hasta } = c.curvas!
  return <div ref={ref} style={{ height: alto }}><svg width={w} height={alto} role="img" aria-label="Paneles y casa a lo largo del día" style={{ display: 'block' }}>
    <linearGradient id={id('s')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sol)" stopOpacity=".9" /><stop offset="1" stopColor="var(--sol)" stopOpacity=".25" /></linearGradient>
    {[[0, SALE], [PONE, 24]].map(([a, b]) => <rect key={a} x={x(a! * 6)} y="0" width={x((b! - a!) * 6)} height={H} rx="8" fill="currentColor" opacity=".05" />)}
    <path d={area(pv, x, y, 0, hasta)} fill={`url(#${id('s')})`} /><path d={linea(pv, x, y, 0, hasta)} fill="none" stroke="var(--solTrazo)" strokeWidth="1.800" strokeLinejoin="round" /><path d={linea(casa, x, y, 0, hasta)} fill="none" stroke="var(--casa)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    {[6, 12, 18].map((h) => <text key={h} x={x(h * 6)} y={alto - 3} textAnchor="middle" className="eje">{h === 12 ? '12 pm' : `6 ${h < 12 ? 'am' : 'pm'}`}</text>)}
  </svg></div>
}
/** Al recorrer las barras con el dedo no se pide cada día por el que se pasa: solo donde se para. */
function useAsienta(k: number) { const [v, poner] = useState(k); useEffect(() => { if (v === k) return; const t = setTimeout(() => poner(k), 180); return () => clearTimeout(t) }, [k, v]); return v }

export interface PComposicion { que: 'dia' | 'mes'; /** Hace cuántos días o meses. */ k: number; /** Lo que se esperaba de los paneles; el de hoy, hasta ahora. */ esperado: number | null; cerrar: () => void; /** Al de antes o al de después. Falta si no hay. */ antes?: () => void; despues?: () => void; entrar?: () => void; /** Al lado de la gráfica, no debajo. */ lado?: boolean }
/**
 * De qué está hecha una barra: lo que dieron los paneles contra lo esperado, de dónde salió lo que gastó la casa, adónde fue todo y cómo fue el día.
 * Uno a medias dice cuánto se leyó y no se compara con uno entero.
 */
export function Composicion({ que, k, esperado, cerrar, antes, despues, entrar, lado }: PComposicion) {
  const { sistema: s, estado } = usar(), fijo = useAsienta(k), llega = compuestoDe(s, estado, que, fijo), ultimo = useRef<Compuesto | null>(null), listo = typeof llega === 'string' ? null : llega; if (listo) ultimo.current = listo
  const c = listo ?? (llega === 'cargando' ? ultimo.current : null), viejo = !listo || fijo !== k, n = nombreDe(que, k), b = c?.b ?? null, van = b?.van ?? null, r = c && b ? compara({ pv: b.sol, esperado, leido: c.leido, van: !!van || c.faltan > 0 }) : null, partes = b ? repartoCasa(b, { bateria: s.tipo !== 'inyeccion', calle: s.tipo !== 'aislado' }) : [], tope = Math.max(0.1, b?.sol ?? 0, r?.esperado ?? 0)
  const pie = !viejo && c && (c.hasta !== null || c.leido !== null || c.faltan > 0) ? <span className="etiqueta tinta2 cmp-pie">{[c.hasta !== null && `${que === 'mes' ? 'Hasta hoy' : `Hasta la${/^1:/.test(reloj(c.hasta)) ? '' : 's'} ${reloj(c.hasta)}`}`, c.leido !== null && `Leído el ${num(c.leido * 100, 0)} %`, c.faltan > 0 && diasFaltan(c.faltan)].filter(Boolean).join(', ')}</span> : null
  return <section className={`celda cmp ${lado ? 'lado' : ''}`} aria-label={`De qué está hecho: ${n.largo}`} aria-busy={viejo}>
    <div className="cmp-h"><BotonIcono n="izquierda" nombre={que === 'dia' ? 'Día anterior' : 'Mes anterior'} chico claro disabled={!antes} onClick={antes} /><div className="cmp-t"><b aria-live="polite">{n.largo}</b>{pie}</div><BotonIcono n="derecha" nombre={que === 'dia' ? 'Día siguiente' : 'Mes siguiente'} chico claro disabled={!despues} onClick={despues} /><BotonIcono n="cerrar" nombre="Cerrar" chico claro onClick={cerrar} /></div>
    {!c ? <div className="cmp-0">{llega === 'cargando' ? <Carga /> : <span className="etiqueta tinta2">{llega === 'sinred' ? 'Sin guardar en este aparato' : llega === 'nada' ? 'Aún no hay lecturas' : 'No se pudo cargar'}</span>}</div>
      : !b ? <div className="cmp-0"><Icono n="sindatos" t={26} /><span className="etiqueta tinta2">Sin lecturas</span></div>
      : <div className="cmp-c" data-viejo={viejo || undefined}>
        <div className="cmp-2">
          <div><span className="etiqueta tinta2">Paneles</span><span className="cifra-m"><Cifra v={b.sol} dec={dec(b.sol)} u={b.sol === null ? undefined : 'kWh'} van={van} /></span>
            <span className="cmp-b" style={{ ['--v' as string]: (b.sol ?? 0) / tope, ['--e' as string]: r?.esperado == null ? 0 : r.esperado / tope } as CSSProperties}>{r?.esperado != null && <i className="esp" />}<i className="es" /></span>
            {r?.esperado != null && <small className="tinta2"><b>{num(r.parte! * 100, 0)} %</b> de ≈ {num(r.esperado, dec(r.esperado))}</small>}</div>
          <div><span className="etiqueta tinta2">Casa</span><span className="cifra-m junto">{c.calculada && b.casa !== null && '≈'}<Cifra v={b.casa} dec={dec(b.casa)} u={b.casa === null ? undefined : 'kWh'} /></span>
            <span className="cmp-b casa">{partes.filter((p) => p.v !== null && p.v > 0.005).map((p) => <i key={p.id} className={p.id} style={{ flexGrow: p.v! }} />)}</span></div>
        </div>
        {partes.length > 0 && <div className="cmp-l">{partes.map((p) => <span key={p.id}><i className={p.id} />{p.t}<b>{num(p.v, dec(p.v))}</b></span>)}{b.casa === null && van && <Faltan van={van} />}</div>}
        {lado ? <Llena min={150}>{(h) => <Balance alto={h} de={b} />}</Llena> : <Balance alto={196} de={b} />}
        <div className="cmp-d"><Forma c={c} alto={lado ? 72 : 88} />{entrar && <button type="button" className="enlace" onClick={entrar}>{que === 'dia' ? 'Ver el día' : 'Ver el mes'}<Icono n="derecha" t={16} /></button>}</div>
      </div>}
  </section>
}
