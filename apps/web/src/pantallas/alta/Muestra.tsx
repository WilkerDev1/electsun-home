import type { ReactNode } from 'react'
import { usar } from '../../contexto'
import { tipoDe, type PlantillaId } from '../../datos/alta.ts'
import type { EscenaId } from '../../datos/modelo.ts'
import { Vista } from '../../escena/Escena'
import { useAncho } from '../../movimiento'
import { FotoEstudio } from '../estudio'

const W = 320, H = 300
type Tinta = 'sol' | 'bateria' | 'calle' | 'casa'
const Hilo = ({ d, c, raya }: { d: string; c: Tinta; raya?: boolean }) => <path d={d} fill="none" stroke={c === 'casa' ? 'var(--bien)' : `var(--${c})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={raya ? '1 10' : undefined} />
/** Por dónde va la corriente en cada clase de sistema, con sus equipos. Es una muestra, no su diagrama. */
export function Muestra({ id, generador, bypass, escena }: { id: PlantillaId; generador: boolean; bypass: boolean; escena: EscenaId }) {
  const { ahora } = usar(), [ref, { w }] = useAncho<HTMLSpanElement>(300), k = w / W, tipo = tipoDe(id), bat = id !== 'inyeccion', calle = id !== 'aislado', resp = id === 'respaldo', gx = id === 'inyeccion' ? 52 : 46
  const En = ({ x, y, h, children }: { x: number; y: number; h: number; children: (alto: number) => ReactNode }) => <span style={{ position: 'absolute', left: x * k, top: y * k, translate: '-50% -50%' }}>{children(h * k)}</span>
  return <span ref={ref} className="al-mu" style={{ height: H * k }} aria-hidden>{w > 40 && <>
    <svg viewBox={`0 0 ${W} ${H}`} width={w} height={H * k}>
      <Hilo c="sol" d="M160 56V128" />{bat && <Hilo c="bateria" d="M56 142H140" />}
      {calle && (id === 'toda' ? <Hilo c="calle" d="M262 62V142H180" /> : <><Hilo c="calle" d="M262 62V236" />{id === 'inyeccion' ? <Hilo c="sol" d="M180 142H262" /> : <Hilo c="calle" d="M180 142H262" />}</>)}
      {(id === 'toda' || id === 'aislado') && <Hilo c="casa" d="M160 160V240" />}{resp && <Hilo c="casa" d="M150 160V240" />}
      {generador && <Hilo c="calle" d={id === 'inyeccion' ? 'M52 200V216H262' : 'M46 56V96Q46 104 54 104H140Q148 104 148 112V128'} />}
      {bypass && tipo === 'hibrido' && <Hilo c="calle" raya d={id === 'toda' ? 'M262 150V206H168' : 'M254 206H158'} />}</svg>
    <En x={160} y={40} h={62}>{(a) => <FotoEstudio id="panel-grupo" alto={a} />}</En><En x={160} y={142} h={64}>{(a) => <FotoEstudio id={tipo === 'inyeccion' ? 'inversor-red' : 'inversor-hibrido'} vista="frontal" alto={a} />}</En>
    {bat && <En x={46} y={148} h={70}>{(a) => <FotoEstudio id="bateria-pared" vista="frontal" alto={a} />}</En>}{calle && <En x={262} y={48} h={60}>{(a) => <FotoEstudio id="medidor" vista="frontal" alto={a} />}</En>}
    {generador && <En x={gx} y={id === 'inyeccion' ? 176 : 44} h={48}>{(a) => <FotoEstudio id="generador" alto={a} />}</En>}{resp && <En x={150} y={244} h={62}>{(a) => <FotoEstudio id="tablero" estado="cerrado" vista="frontal" alto={a} />}</En>}
    <span className="al-mu-c" style={{ left: (id === 'toda' || id === 'aislado' ? 160 : 262) * k, top: 250 * k, width: 96 * k, height: 74 * k }}><Vista escena={escena} tipo={tipo} hora={ahora} ancho={360} zoom={1.3} /></span></>}</span>
}
