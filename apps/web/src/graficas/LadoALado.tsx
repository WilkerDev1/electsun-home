import { useLayoutEffect, useRef } from 'react'
import { muelles } from '../../tokens'
import type { BarraH } from '../datos/historial.ts'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { Columnas, type Rotulo } from './Columnas'
import { redondo, Trama, useIds } from './comun'
import { punta } from './Doble'
import { cuenta, enEje, type Cual } from './EntraSale'
import { aprox } from './records.ts'
import type { Tramo } from './useZoom'
import { BARRA, trozoBarras } from './ventana.ts'

/** Una barra por cosa, en el orden de las fichas. Lo que entra va lleno; de la batería y de la red, lo que sale va a rayas. */
const TODAS = [['sol', 'sol', false], ['casa', 'casa', false], ['bateria', 'descarga', false], ['bateria', 'carga', true], ['red', 'comprado', false], ['red', 'vendido', true]] as const
const COLOR = { sol: 'var(--sol)', casa: 'var(--casa)', bateria: 'var(--bateria)', red: 'var(--calle)' } as const
/** Lo que necesita cada barra para distinguirse, y el aire entre grupos. Los de un año van más finos: verlos todos a la vez es de lo que se trata. */
const FINA = 4.4, ANCHA = 5, AIRE = 8

/**
 * La energía de cada día, mes o año con sus barras juntas y desde el mismo suelo: a simple vista, cuál pesa más. Si no caben todas sin volverse hilos,
 * empieza por lo último y se corre de lado. Lo que no se leyó no tiene barra; el día entero sin leer, una raya en el suelo.
 */
export function LadoALado({ d, ve, alto, sel, elegir, sobre, mirar, tramo, rotulo, nombre }: { d: BarraH[]; ve: readonly Cual[]; alto: number; sel: number | null; elegir: (i: number | null) => void; sobre?: number | null; mirar?: (i: number | null) => void; tramo: Tramo; rotulo: (i: number) => Rotulo; nombre: string }) {
  const [vis, visto] = useVisto<HTMLDivElement>(), [ref, { w }] = useAncho<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), n = d.length, S = TODAS.filter(([q]) => ve.includes(q)), c = S.length
  const caben = n <= 13 && w - 42 >= n * (c * 3 + 4) ? n : Math.floor((w - 42) / (c * (w < 700 ? ANCHA : FINA) + AIRE)), ultima = d.findLastIndex((x) => !x.futuro), puesto = useRef<Tramo | null>(null)
  // Al llegar, lo último o lo elegido; al quitar o poner una cosa, sin moverse de donde estaba.
  useLayoutEffect(() => { if (w < 60) return; const fin = puesto.current === tramo ? tramo.v[1] / BARRA : sel === null ? ultima + 1 : sel + Math.ceil(caben / 2); puesto.current = tramo; tramo.pon(trozoBarras(n, caben, fin)) }, [tramo, caben, n]) // eslint-disable-line
  const tope = redondo(Math.max(0.5, ...d.flatMap((x) => S.map(([, q]) => x[q] ?? 0)))), largo = (i: number) => Math.min(1, k * (1 + (0.5 * (n - i)) / n)), E = enEje(tope), cifras = d.flatMap((x) => S.map(([, q]) => (x[q] === null ? '' : `${aprox(x, q) ? '≈' : ''}${E.cifra(x[q]!)}`))), mayor = Math.max(0, ...cifras.map((t) => t.length))
  return <div ref={vis}><div ref={ref}><Columnas n={n} rotulo={rotulo} alto={alto} izq={38} der={4} arriba={18} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} nombre={nombre} llena={0.8} max={c * 54} dice={(i) => cuenta(d[i]!, ve)} defs={<><Trama id={id('bateria')} color="var(--bateria)" paso={5} grueso={2.6} /><Trama id={id('red')} color="var(--calle)" paso={5} grueso={2.6} /></>}>{(m) => {
    const u = (m.aba - m.arr) / tope, hueco = m.a / c > 9 ? 2 : 1, a = Math.max(1, (m.a - hueco * (c - 1)) / c), r = Math.min(8, a / 2.6), P = tope % 4 ? [1, 0.5, 0] : [1, 0.75, 0.5, 0.25, 0], /** O en todas, o en ninguna. */ caben = a >= mayor * 7 + 2
    return { eje: <>{P.map((p) => <g key={p}><path d={`M${m.izq} ${m.aba - p * tope * u}H${m.w}`} stroke={p ? 'var(--rejilla)' : 'var(--linea)'} strokeWidth={p ? 1 : 1.5} /><text x={m.izq - 8} y={m.aba - p * tope * u + 4} textAnchor="end" className="eje">{E.eje(p * tope)}</text></g>)}<text x={m.izq - 8} y={alto - 6} textAnchor="end" className="eje">{E.u}</text></>,
      barras: d.slice(m.de, m.hasta + 1).map((x, j) => { const i = m.de + j, X = m.x(i), z = largo(i); return <g key={x.id} opacity={m.on(i) ? 1 : 0.4} style={{ transition: 'opacity .15s' }}>
        {!x.futuro && S.every(([, q]) => x[q] === null) && <path d={`M${X + 1} ${m.aba}h${Math.max(1, m.a - 2)}`} stroke="var(--tinta2)" strokeWidth="2.500" strokeLinecap="round" opacity=".45" />}
        {S.map(([q, de, rayas], e) => { const v = x[de]; if (v === null) return null; const px = X + e * (a + hueco), h = Math.max(1.5, v * u * z), f = punta(px, m.aba - h, a, h - 0.75, r, true)
          return <g key={de}><path d={f} fill={COLOR[q]} opacity={rayas ? 0.3 : 1} />{rayas && <path d={f} fill={`url(#${id(q)})`} />}{caben && <text x={px + a / 2} y={m.aba - v * u - 5} textAnchor="middle" className="eje cifra-b">{cifras[i * c + e]}</text>}</g> })}
      </g> }) } }}</Columnas></div></div>
}
