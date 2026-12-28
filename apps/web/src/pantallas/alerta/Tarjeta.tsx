/** Una cosa que le pasó al sistema. Cerrada dice qué, cuándo y un dato; se toca y se amplía ahí mismo. La misma en la lista y en la línea. */
import { useState, type ReactNode } from 'react'
import { usarQuieto } from '../../contexto'
import { claveMomento, type EventoL } from '../../datos/alerta.ts'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { Icono } from '../../iconos'
import { abreInforme } from '../cerrada/Cerrada'
import { abreAlerta, ICONO_CARRIL } from './abre.ts'
import { Corta, Ficha } from './Ficha'
import { cuandoFila, rato, type Fila } from './historia.ts'

/** Lo que pone quien la usa: por dentro, lo que no es una alerta (una visita con sus fotos); por fuera, su marca (lo que dejó abierto). Nulo: nada propio. */
export interface Propio { dentro: (e: EventoL, ancho: number) => ReactNode; marca: (e: EventoL) => ReactNode }
export function Tarjeta({ sistema, q, on, toca, propio, panel }: { sistema: string; q: Fila; on: boolean; toca: (en: HTMLElement) => void; propio?: Propio; /** Lo de dentro va a un lado, no aquí. */ panel?: boolean }) {
  const { e, E } = q, sigue = e.abierto && E.length === 1
  return <article className="ht" data-id={q.id} data-on={on || undefined}>
    <button type="button" className="celda ht-h" aria-expanded={panel ? undefined : on} aria-pressed={panel ? on : undefined} onClick={(ev) => toca(ev.currentTarget)}><span className={`ht-i alt-g ${q.g ?? e.carril}`}><Icono n={ICONO_CARRIL[e.carril]} t={21} /></span>
      <span className="crece"><b>{q.g && <span className="li-q">{NOMBRE_TONO[q.g]}: </span>}<span className="corta">{e.t}</span>{E.length > 1 && <span className="ht-v">, {E.length} veces</span>}</b><small>{cuandoFila(q) && <span className={sigue ? 'ht-s' : ''}>{cuandoFila(q)}</span>}{E.length === 1 && e.dato && <em className="corta">{e.dato}</em>}</small></span>{propio?.marca(e)}{!panel && <Icono n={on ? 'arriba' : 'abajo'} t={18} className="ht-f" />}</button>
    {on && !panel && <div className="ht-d"><div><Dentro sistema={sistema} q={q} propio={propio} ancho={0} /></div></div>}</article>
}
const DE_UNA = 8
/** Lo de dentro. Con sitio (`ancho`), la ficha entera; en la tarjeta, lo justo y el botón que lleva a ella. */
export function Dentro({ sistema, q, propio, ancho }: { sistema: string; q: Fila; propio?: Propio; ancho: number }) {
  const [todas, ver] = useState(false), [cual, elegir] = useState<string | null>(null), { ir } = usarQuieto(), { e, E } = q, lado = ancho > 0
  if (E.length > 1) {
    const V = todas || E.length <= DE_UNA + 2 ? E : E.slice(0, DE_UNA), id = cual ?? e.alerta!, toca = (a: string) => (lado ? elegir(a) : abreAlerta(sistema, a))
    return <><div className="celda ht-c"><ul className="alt-l ht-l">{V.map((x) => <li key={x.id}><button type="button" aria-pressed={lado ? id === x.alerta : undefined} onClick={() => toca(x.alerta!)}><b>{x.hora}</b><span className="tinta2">{rato(x)}</span><span className="crece corta">{x.dato}</span>{!lado && <Icono n="derecha" t={16} />}</button></li>)}</ul>{V.length < E.length && <button type="button" className="ver-mas" onClick={() => ver(true)}>Ver las {E.length}<Icono n="abajo" t={18} /></button>}</div>{lado && <Ficha key={id} sistema={sistema} id={id} elegir={elegir} dentro />}</>
  }
  if (e.alerta) return lado ? <Ficha key={cual ?? e.alerta} sistema={sistema} id={cual ?? e.alerta} elegir={elegir} dentro /> : <Corta sistema={sistema} id={e.alerta} />
  const suyo = propio?.dentro(e, ancho); if (suyo) return <>{suyo}</>
  const informe = e.visita && e.carril === 'visitas', hace = informe || e.carril === 'conexion'
  return <div className="celda ht-c">{lado && <h3 className="titular">{e.t}</h3>}{(lado || !hace) && <p>{[e.cuando, e.lapso, e.dato].filter(Boolean).join(', ')}</p>}{hace && <div className="ht-b">{informe ? <button type="button" className="bt chico tono" onClick={() => abreInforme(e.visita!)}><Icono n="documento" t={18} />Informe</button> : <button type="button" className="bt chico tono" onClick={() => ir({ id: 'momento', de: sistema, eq: claveMomento(e.desde, sistema) })}><Icono n="grafica" t={18} />Ver en la gráfica</button>}</div>}</div>
}
