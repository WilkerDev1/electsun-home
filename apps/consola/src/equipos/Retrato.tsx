import type { ReactNode } from 'react'
import { useCaja } from '../ui/piezas'
import { anclaDe, Equipo, vistaDe, type Manifiesto } from './Equipo'

export interface Llamada { /** Punto del equipo al que se refiere, o su sitio en fracción de la imagen. */ ancla: string | readonly [number, number]; /** Dónde ponerlo si esta imagen no lo señala. */ si_no?: readonly [number, number]; lado: 'izq' | 'der'; nombre: string; valor: ReactNode; vivo?: boolean; /** El equipo lo tiene, pero aquí no se usa. */ apagada?: boolean }
interface Props { m: Manifiesto | null; pieza: string | null; estado?: string; vista?: string; capas?: readonly (string | false | null)[]; nivel?: number | null; modulos?: number; /** Lo que se pinta encima de la imagen, en sus medidas. */ encima?: ReactNode; llamadas: readonly Llamada[]; alto?: number; etiqueta?: string }

const CHAPA = 46
/** Reparte las chapas de un lado: cada una lo más cerca posible de su punto, sin pisarse. */
function repartir(ys: number[], alto: number): number[] {
  const n = ys.length, r: number[] = []
  ys.forEach((y, i) => r.push(Math.max(i ? r[i - 1]! + CHAPA : CHAPA / 2, Math.min(y, alto - CHAPA / 2 - (n - 1 - i) * CHAPA))))
  return r
}

/** El equipo en grande, con lo que está pasando en cada una de sus partes. Si es más ancho que alto, las chapas van arriba y abajo. */
export function Retrato({ m, pieza, estado, vista, capas, nivel, modulos, encima, llamadas, alto = 268, etiqueta }: Props) {
  const [ref, { ancho: W }] = useCaja<HTMLDivElement>(), v = vistaDe(m, pieza, estado, vista)
  const prop = v ? (v.ancho * (v.caja[2] - v.caja[0])) / (v.alto * (v.caja[3] - v.caja[1])) : 0.62, tumbado = prop > 1.02 && llamadas.length > 3
  const lado = Math.max(84, Math.min(150, W * 0.27)), w = tumbado ? Math.min((alto - CHAPA * 2 - 20) * prop, W) : Math.min(alto * prop, Math.max(80, W - lado * 2 - 28)), h = w / prop, x0 = (W - w) / 2, y0 = (alto - h) / 2
  const puestas = llamadas.flatMap((l) => { const p = typeof l.ancla === 'string' ? (v ? anclaDe(v, l.ancla) ?? l.si_no : null) : l.ancla; return p ? [{ ...l, id: String(l.ancla) + l.nombre, x: x0 + p[0] * w, y: y0 + p[1] * h }] : [] })
  const dibuja = (p: (typeof puestas)[number], camino: string, sitio: object, donde: string) => (
    <div key={p.id} className="llamada" data-lado={donde} data-vivo={p.vivo || undefined} data-apagada={p.apagada || undefined}>
      <svg aria-hidden><path d={camino} /><circle cx={p.x} cy={p.y} r="4" /></svg>
      <span style={sitio}><span><small>{p.nombre}</small><b>{p.valor}</b></span></span>
    </div>
  )
  const porAlto = [...puestas].sort((a, b) => a.y - b.y), mitad = Math.ceil(porAlto.length / 2)
  return (
    <div ref={ref} className="retrato" style={{ height: alto }} role={etiqueta ? 'img' : undefined} aria-label={etiqueta}>
      <span className="figura" style={{ left: x0, top: y0, width: w, height: h }}><Equipo m={m} pieza={pieza} {...(estado && { estado })} {...(vista && { vista })} capas={capas} nivel={nivel} {...(modulos && { modulos })} grande={w * devicePixelRatio > 420}>{encima}</Equipo></span>
      {!W ? null : tumbado ? ([['arriba', porAlto.slice(0, mitad)], ['abajo', porAlto.slice(mitad)]] as const).map(([s, l]) => [...l].sort((a, b) => a.x - b.x).map((p, i) => {
        const col = W / l.length, x = col * (i + 0.5), y = s === 'arriba' ? CHAPA - 6 : alto - CHAPA + 6
        return dibuja(p, `M${x} ${y}V${s === 'arriba' ? y + 8 : y - 8}L${p.x} ${p.y}`, { left: col * i, width: col, top: s === 'arriba' ? 0 : alto - 36 }, s)
      })) : (['izq', 'der'] as const).map((s) => {
        const l = porAlto.filter((p) => p.lado === s), ys = repartir(l.map((p) => p.y), alto)
        return l.map((p, i) => { const y = ys[i]!, x = s === 'izq' ? lado : W - lado, medio = s === 'izq' ? x + 12 : x - 12; return dibuja(p, `M${x} ${y}H${medio}L${p.x} ${p.y}`, { top: y, [s === 'izq' ? 'left' : 'right']: 0, width: lado }, s) })
      })}
    </div>
  )
}
