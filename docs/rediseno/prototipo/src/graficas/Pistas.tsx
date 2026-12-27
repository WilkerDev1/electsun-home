import { useMemo, useState } from 'react'
import { usar } from '../contexto'
import { en, horaDe, num } from '../datos/modelo.ts'
import { ayerDe, calleDe, lecturas, serieDe } from '../datos/sistemas.ts'
import { useAncho } from '../movimiento'
import { BotonIcono, Llena } from '../ui/base'
import { bajarCsv } from '../ui/csv'
import { area, linea, useIds } from './comun'
import { FichasDia, GraficaDia, type Serie } from './Dia'

const IZQ = 118, DER = 6
interface Pista { id: string; nombre: string; u: string; dec: number; color: string; v: (number | null)[]; min?: number; max?: number; limite?: [number, number] }
/** Un carril: mismo eje de tiempo y mismo cursor que la gráfica grande. */
function Carril({ p, zona, alto }: { p: Pista; zona: [number, number]; alto: number }) {
  const { h, ahora, mirar, estado } = usar(), [ref, { w }] = useAncho<HTMLDivElement>(600), id = useIds(), corte = Math.round((estado === 'sindatos' ? ahora - 0.95 : ahora) * 6), W = w - IZQ - DER
  const L = p.v.slice(0, corte).filter((x): x is number => x !== null), a = p.min ?? Math.min(...L), b = p.max ?? Math.max(...L), m = (b - a) * 0.12 || 1, xh = (q: number) => IZQ + ((q - zona[0]) / (zona[1] - zona[0])) * W, y = (v: number) => 4 + (1 - (v - a + m) / (b - a + 2 * m)) * (alto - 8), x = (i: number) => xh(horaDe(i)), aqui = h * 6 <= corte + 0.5 ? en(p.v, h) : null
  return <div ref={ref} className="carril" style={{ height: alto }} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), q = zona[0] + ((e.clientX - r.left - IZQ) / W) * (zona[1] - zona[0]); mirar(q >= zona[0] && q <= zona[1] ? Math.min(23.9, Math.max(0.05, q)) : null) }} onPointerLeave={() => mirar(null)}>
    <svg width={w} height={alto} aria-hidden><defs><linearGradient id={id('g')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.color} stopOpacity=".35" /><stop offset="1" stopColor={p.color} stopOpacity=".03" /></linearGradient><clipPath id={id('c')}><rect x={IZQ} y="0" width={W} height={alto} /></clipPath></defs>
      <path d={`M${IZQ} ${alto - 0.5}H${w - DER}`} stroke="var(--rejilla)" /><g clipPath={`url(#${id('c')})`}><path d={area(p.v, x, (v) => (v === 0 && a > 0 ? alto : y(v)), 0, corte)} fill={`url(#${id('g')})`} /><path d={linea(p.v, x, y, 0, corte)} fill="none" stroke={p.color} strokeWidth="2" strokeLinejoin="round" /></g>
      <path d={`M${xh(h)} 0V${alto}`} stroke="var(--tinta)" strokeWidth="1.500" opacity=".3" />{aqui !== null && aqui !== undefined && <circle cx={xh(h)} cy={y(aqui)} r="4.500" fill={p.color} stroke="var(--celda)" strokeWidth="2" />}</svg>
    <span className="carril-n"><b>{num(aqui, p.dec)}<span className="u">{p.u}</span></b><small className="tinta2">{p.nombre}</small></span></div>
}
/** `libre`: toma el alto de su tarjeta; con poco sitio quita carriles antes que gráfica. */
export function Pistas({ alto = 180, libre, sola }: { alto?: number; libre?: boolean; /** Sin carriles: solo la curva. */ sola?: boolean }) {
  const c = usar(), { sistema: s, dia, estado } = c, [v, poner] = useState<Serie[]>(['pv', 'casa']), [zona, ponerZona] = useState<[number, number]>([0, 24]), [conAyer, comparar] = useState(false)
  const ayer = ayerDe(s).pv
  const P = useMemo<Pista[]>(() => {
    const r = calleDe(s, 23.9, false).serie, L = (f: (l: ReturnType<typeof lecturas>) => number | null) => serieDe(s, dia, f, estado)
    return [
      ...(s.tipo !== 'inyeccion' ? [{ id: 'soc', nombre: 'Batería', u: '%', dec: 0, color: 'var(--bateria)', v: dia.soc, min: 0, max: 100 }] : []),
      { id: 'temp', nombre: 'Inversor', u: '°C', dec: 0, color: 'var(--solTrazo)', v: L((l) => l.inversorTemp) },
      ...(s.tipo !== 'aislado' ? [{ id: 'red', nombre: 'La calle', u: 'V', dec: 0, color: 'var(--calle)', v: Array.from({ length: 144 }, (_, i) => (dia.sinLuz[i] ? 0 : r[Math.floor(i / 3)]! + ((r[Math.min(47, Math.floor(i / 3) + 1)]! - r[Math.floor(i / 3)]!) * (i % 3)) / 3))}] : [{ id: 'batv', nombre: 'Batería', u: 'V', dec: 1, color: 'var(--bateriaTrazo)', v: L((l) => l.bateriaV) }]),
    ]
  }, [s, dia, estado]) // eslint-disable-line
  const cuerpo = (h: number, n: number) => <><GraficaDia alto={h} vistas={v} acercar izq={IZQ} zona={zona} ponerZona={ponerZona} ayer={conAyer ? ayer : null} />{P.slice(0, n).map((p) => <Carril key={p.id} p={p} zona={zona} alto={42} />)}</>
  return <div className="celda pistas"><div className="fila p-cabeza"><FichasDia vistas={v} poner={poner} /><span className="crece" /><BotonIcono n="comparar" chico claro nombre="Comparar con ayer" aria-pressed={conAyer} className={conAyer ? 'puesto' : ''} onClick={() => comparar(!conAyer)} /><BotonIcono n="descargar" chico claro nombre="Descargar CSV" onClick={() => bajarCsv('cliente', c)} /></div>
    {libre ? <Llena min={90}>{(h) => { const n = sola ? 0 : Math.max(0, Math.min(3, Math.floor((h - 128) / 42))); return cuerpo(h - n * 42, n) }}</Llena> : cuerpo(alto, 3)}</div>
}
