import { muelles } from '../../tokens'
import type { TramoE } from '../datos/secciones.ts'
import { num } from '../datos/modelo.ts'
import { useMuelle, useVisto } from '../movimiento'
import { CifraBarra, Columnas, type Rotulo } from './Columnas'
import { redondo, Trama, useIds } from './comun'
import type { Tramo } from './useZoom'

/** Un rectángulo con las esquinas redondeadas solo por arriba o solo por abajo. */
export const punta = (x: number, y: number, a: number, h: number, r: number, sube: boolean) => { const q = Math.min(r, h, a / 2); return sube ? `M${x} ${y + h}V${y + q}Q${x} ${y} ${x + q} ${y}H${x + a - q}Q${x + a} ${y} ${x + a} ${y + q}V${y + h}Z` : `M${x} ${y}V${y + h - q}Q${x} ${y + h} ${x + q} ${y + h}H${x + a - q}Q${x + a} ${y + h} ${x + a} ${y + h - q}V${y}Z` }
/**
 * Hacia arriba, lo producido contra lo esperado; hacia abajo, lo gastado y de dónde salió. Las dos con la misma escala, así una barra más larga que la otra
 * dice sola si sobró o faltó. Lo que no se midió queda en blanco.
 */
export function Doble({ d, alto, sel, elegir, sobre, mirar, tramo, rotulo, calle, bateria, nombre = 'Producción y consumo', tinte }: { /** Para otra pareja: qué es y el color de cada lado; el de abajo va a rayas. */ nombre?: string; tinte?: { arriba: string }; /** Con `calculada`, lo gastado lleva «≈»; con `van`, faltó un inversor y su suma no se escribe como si fuera el total. */ d: (Pick<TramoE, 'id' | 't' | 'largo' | 'pv' | 'casa' | 'origen' | 'esperado'> & Partial<Pick<TramoE, 'calculada' | 'van'>>)[]; alto: number; sel: number | null; elegir: (i: number | null) => void; sobre?: number | null; mirar?: (i: number | null) => void; tramo?: Tramo; /** Cómo se llama cada una cuando cabe más que `t`. */ rotulo?: (i: number) => Rotulo; calle: boolean; bateria: boolean }) {
  const [vis, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), id = useIds(), n = d.length
  const largo = (i: number) => Math.min(1, k * (1 + (0.5 * (n - i)) / n)), kwh = (v: number) => num(v, v >= 9.95 ? 0 : 1), ca = (x: { calculada?: boolean }) => (x.calculada ? '≈' : '')
  return <div ref={vis}><Columnas n={n} rotulo={rotulo ?? ((i) => ({ corto: d[i]!.t, medio: d[i]!.t }))} alto={alto} izq={36} der={4} arriba={12} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} nombre={nombre} llena={0.72} dice={(i) => `${d[i]!.largo}: ${num(d[i]!.pv)} y ${d[i]!.casa === null ? '' : ca(d[i]!)}${num(d[i]!.casa)} kilovatios hora`}
    defs={<><Trama id={id('e')} color="currentColor" paso={5} grueso={1.3} /><Trama id={id('c')} color="var(--calle)" paso={6} grueso={3} /><Trama id={id('s')} color="var(--tinta2)" paso={6} grueso={1.6} giro={-45} /></>}>{(m) => {
      // La escala es la del periodo entero: al correrlas, las barras no cambian de alto. Con cifras encima hace falta sitio arriba y abajo.
      const V = d.slice(m.de, m.hasta + 1), aire = m.cabe ? 1.1 : 1, arriba = redondo(Math.max(0.5, ...d.map((x) => Math.max(x.pv ?? 0, x.esperado ?? 0))) * aire), abajo = redondo(Math.max(0.5, ...d.map((x) => x.casa ?? 0)) * aire), u = (m.aba - m.arr) / (arriba + abajo), cero = m.arr + arriba * u, a = m.a, r = Math.min(7, a / 2.6)
      return { eje: [arriba, arriba / 2, 0, -abajo].map((v) => <g key={v}><path d={`M${m.izq} ${cero - v * u}H${m.w}`} stroke={v ? 'var(--rejilla)' : 'var(--linea)'} strokeWidth={v ? 1 : 1.5} /><text x={m.izq - 8} y={cero - v * u + 4} textAnchor="end" className="eje">{v < 0 && abajo * u < 15 ? '' : num(Math.abs(v), Math.abs(v) % 1 ? 1 : 0)}</text></g>),
        barras: V.map((x, j) => { const i = m.de + j, X = m.x(i), z = largo(i), P = [['var(--sol)', x.origen?.sol ?? 0], ...(bateria ? [['var(--bateria)', x.origen?.bateria ?? 0]] : []), ...(calle ? [[`url(#${id('c')})`, x.origen?.calle ?? 0]] : []), ['var(--casa)', x.origen?.planta ?? 0], [`url(#${id('s')})`, x.origen?.sin ?? 0]].filter(([, v]) => (v as number) * u > 0.6) as [string, number][]; let y = cero + 2
          return <g key={x.id} opacity={m.on(i) ? 1 : 0.42} style={{ transition: 'opacity .15s' }}>
            {x.esperado ? <><path d={punta(X, cero - x.esperado * u, a, x.esperado * u - 1, r, true)} fill={`url(#${id('e')})`} opacity=".26" /><path d={`M${X} ${cero - x.esperado * u}h${a}`} stroke="currentColor" strokeWidth="1.500" opacity=".5" /></> : null}
            {x.pv !== null && <path d={punta(X, cero - Math.max(2, x.pv * u * z), a, Math.max(2, x.pv * u * z) - 1, r, true)} fill={tinte?.arriba ?? 'var(--sol)'} />}
            {x.casa !== null && (x.origen ? P.map(([c, v], q) => { const h = Math.max(1, v * u * z - (q < P.length - 1 ? 1.5 : 0)), t = <path key={q} d={q === P.length - 1 ? punta(X, y, a, h, r, false) : `M${X} ${y}h${a}v${h}h${-a}Z`} fill={c} opacity={q ? 1 : 0.62} />; y += h + 1.5; return t }) : <path d={punta(X, y, a, Math.max(2, x.casa * u * z), r, false)} fill={tinte ? `url(#${id('c')})` : 'var(--casa)'} />)}
            {x.pv !== null && !x.van && <CifraBarra m={m} i={i} y={cero - Math.max(x.pv, x.esperado ?? 0) * u - 5}>{kwh(x.pv)}</CifraBarra>}{x.casa !== null && abajo * u > 34 && <CifraBarra m={m} i={i} y={Math.min(m.aba - 1, cero + x.casa * u + 15)}>{ca(x)}{kwh(x.casa)}</CifraBarra>}
          </g> }) } }}</Columnas></div>
}
