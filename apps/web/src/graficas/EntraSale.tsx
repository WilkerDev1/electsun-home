import { muelles } from '../../tokens'
import type { BarraH } from '../datos/historial.ts'
import { num } from '../datos/modelo.ts'
import { useMuelle, useVisto } from '../movimiento'
import { CifraBarra, Columnas, type Rotulo } from './Columnas'
import { redondo, Trama, useIds } from './comun'
import { punta } from './Doble'
import { aprox } from './records.ts'
import type { Tramo } from './useZoom'

export type Cual = 'sol' | 'casa' | 'bateria' | 'red'
/** De qué está hecha cada mitad. El color dice quién; hacia arriba entra y hacia abajo sale. */
const ENTRA = [['sol', 'sol'], ['bateria', 'descarga'], ['red', 'comprado']] as const, SALE = [['casa', 'casa'], ['bateria', 'carga'], ['red', 'vendido']] as const
/** Los números de una escala: desde diez mil, en MWh, que si no ni caben ni se leen. */
export const enEje = (tope: number) => { const M = tope >= 10_000 ? 1000 : 1; return { u: M > 1 ? 'MWh' : 'kWh', eje: (v: number) => num(Math.abs(v) / M, (Math.abs(v) / M) % 1 ? 1 : 0), cifra: (v: number) => num(v / M, v === 0 || v / M >= 9.95 ? 0 : 1) } }
/** Lo de una barra, dicho. */
export const cuenta = (x: BarraH, ve: readonly Cual[]): string => { const L = ([['producido', 'sol', 'sol'], ['consumido', 'casa', 'casa'], ['comprado', 'comprado', 'red'], ['vendido', 'vendido', 'red'], ['de la batería', 'descarga', 'bateria'], ['a la batería', 'carga', 'bateria']] as const).filter(([, c, q]) => x[c] !== null && ve.includes(q)); return `${x.largo}: ${x.futuro ? 'aún no llega' : L.length ? L.map(([t, c]) => `${aprox(x, c) ? '≈ ' : ''}${num(x[c]!, 1)} kWh ${t}`).join(', ') : 'sin lecturas'}` }
/**
 * La energía de cada día, mes o año en una sola columna: arriba lo que entró (paneles, batería, comprado) y abajo adónde fue (consumo, batería, vendido).
 * Las dos mitades llevan la misma escala. Con una sola cosa elegida se ve sola, desde el suelo. Lo que no se leyó queda en blanco, con una raya en el suelo.
 */
export function EntraSale({ d, ve, alto, sel, elegir, sobre, mirar, tramo, rotulo, nombre }: { d: BarraH[]; ve: readonly Cual[]; alto: number; sel: number | null; elegir: (i: number | null) => void; sobre?: number | null; mirar?: (i: number | null) => void; tramo?: Tramo; rotulo: (i: number) => Rotulo; nombre: string }) {
  const [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), n = d.length, C = { sol: 'var(--sol)', casa: 'var(--casa)', bateria: 'var(--bateria)', red: `url(#${id('r')})` } as const
  const de = (x: BarraH, L: typeof ENTRA | typeof SALE) => L.flatMap(([q, c]) => (ve.includes(q) && x[c] !== null && x[c]! > 0 ? [[C[q], x[c]!] as [string, number]] : [])), ca = (x: BarraH, L: typeof ENTRA | typeof SALE) => (L.some(([q, c]) => ve.includes(q) && (x[c] ?? 0) > 0 && aprox(x, c)) ? '≈' : ''), suma = (P: [string, number][]) => P.reduce((a, [, v]) => a + v, 0)
  // Solo el consumo: no cuelga del techo, sale del suelo como los demás.
  const sola = ve.length === 1 && ve[0] === 'casa', X = d.map((x) => { const a = de(x, ENTRA), b = de(x, SALE), P = sola ? { a: b, b: [] } : { a, b }; return { ...P, sa: suma(P.a), sb: suma(P.b), leida: ve.some((q) => (q === 'sol' ? x.sol : q === 'casa' ? x.casa : q === 'bateria' ? x.carga ?? x.descarga : x.comprado ?? x.vendido) !== null) } })
  const largo = (i: number) => Math.min(1, k * (1 + (0.5 * (n - i)) / n))
  return <div ref={vis}><Columnas n={n} rotulo={rotulo} alto={alto} izq={38} der={4} arriba={12} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} nombre={nombre} llena={0.74} max={54} dice={(i) => cuenta(d[i]!, ve)} defs={<Trama id={id('r')} color="var(--calle)" paso={6} grueso={3} />}>{(m) => {
    const aire = m.cabe ? 1.1 : 1, dos = X.some((x) => x.sb > 0), arriba = redondo(Math.max(0.5, ...X.map((x) => x.sa)) * aire), abajo = dos ? redondo(Math.max(0.5, ...X.map((x) => x.sb)) * aire) : 0, u = (m.aba - m.arr) / (arriba + abajo), cero = m.arr + arriba * u, a = m.a, r = Math.min(8, a / 2.6), E = enEje(Math.max(arriba, abajo))
    /** Las partes una sobre otra, de dentro afuera; la de fuera lleva la punta redonda. */
    const pila = (P: [string, number][], z: number, sube: boolean) => { let y = cero + (sube ? -1 : 2); return P.map(([c, v], q) => { const fuera = q === P.length - 1, h = Math.max(1.2, v * u * z - (fuera ? 0 : 1.5)), y0 = sube ? y - h : y, x0 = sube ? y0 : y; y += (sube ? -1 : 1) * (h + 1.5); return (px: number) => <path key={`${sube}${q}`} d={fuera ? punta(px, x0, a, h, r, sube) : `M${px} ${x0}h${a}v${h}h${-a}Z`} fill={c} /> }) }
    return { eje: <>{[arriba, arriba / 2, 0, ...(dos ? [-abajo] : [])].map((v) => <g key={v}><path d={`M${m.izq} ${cero - v * u}H${m.w}`} stroke={v ? 'var(--rejilla)' : 'var(--linea)'} strokeWidth={v ? 1 : 1.5} /><text x={m.izq - 8} y={cero - v * u + 4} textAnchor="end" className="eje">{v < 0 && abajo * u < 15 ? '' : E.eje(v)}</text></g>)}<text x={m.izq - 8} y={alto - 6} textAnchor="end" className="eje">{E.u}</text></>,
      barras: X.slice(m.de, m.hasta + 1).map((x, j) => { const i = m.de + j, px = m.x(i), z = largo(i), q = d[i]!; return <g key={q.id} opacity={m.on(i) ? 1 : 0.4} style={{ transition: 'opacity .15s' }}>
        {!x.leida && !q.futuro && <path d={`M${px + 1} ${cero}h${Math.max(1, a - 2)}`} stroke="var(--tinta2)" strokeWidth="2.500" strokeLinecap="round" opacity=".45" />}
        {pila(x.a, z, true).map((f) => f(px))}{pila(x.b, z, false).map((f) => f(px))}
        {x.sa > 0 && <CifraBarra m={m} i={i} y={cero - x.sa * u - 5}>{ca(q, sola ? SALE : ENTRA)}{E.cifra(x.sa)}</CifraBarra>}{x.sb > 0 && abajo * u > 34 && <CifraBarra m={m} i={i} y={Math.min(m.aba - 1, cero + x.sb * u + 15)}>{ca(q, SALE)}{E.cifra(x.sb)}</CifraBarra>}
      </g> }) } }}</Columnas></div>
}
