/** Un filtro nuestro, nunca la ventana del sistema. Sin elegir dice qué filtra; elegido, dice qué y se quita de un toque. */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icono } from '../iconos'
import { Despliega } from './Despliega'

export interface Opcion { v: string; t: string; /** Cuántas hay. Con cero se ve apagada. */ n?: number; /** Su dibujo. */ dibujo?: ReactNode }
type Uno = { varios?: false; v: string; poner: (v: string) => void }
type Varios = { varios: true; v: string[]; poner: (v: string[]) => void }
/** «Red», «Red y batería», «Red y 2 más»: en el botón se lee sin abrirlo. */
export function diceElegido(T: string[]): string { const [a = '', b] = T; return !b ? a : T.length === 2 ? `${a} ${/^h?i/i.test(b) ? 'e' : 'y'} ${b.toLowerCase()}` : `${a} y ${T.length - 1} más` }
/** Con una sola opción no sale. `varios`: se puede elegir más de una, y se ve al momento sin cerrar. */
export function Elige({ que, de, ...p }: { que: string; de: Opcion[] } & (Uno | Varios)) {
  const [abierta, abrir] = useState(false), boton = useRef<HTMLButtonElement>(null), teclado = useRef(false), V = p.varios ? p.v : p.v ? [p.v] : [], on = V.length > 0, dice = diceElegido(de.filter((q) => V.includes(q.v)).map((q) => q.t)) || que
  if (de.length < 2 && !on) return null
  const vacia = () => (p.varios ? p.poner([]) : p.poner('')), toca = (v: string) => { if (!p.varios) { p.poner(v); abrir(false); return } if (!v) p.poner([]); else p.poner(V.includes(v) ? V.filter((q) => q !== v) : [...V, v]) }
  return <span className={`ca-elige ${on ? 'on' : ''}`}><button ref={boton} type="button" className="ca-eb" aria-haspopup="listbox" aria-expanded={abierta} aria-label={on ? `${que}: ${dice}` : que} onClick={(e) => { teclado.current = e.detail === 0; abrir(!abierta) }}><span className="corta">{dice}</span>{!on && <Icono n="abajo" t={16} />}</button>
    {on && <button type="button" className="ca-ex" aria-label={`Quitar ${dice}`} title="Quitar" onClick={() => { vacia(); boton.current?.focus({ preventScroll: true }) }}><Icono n="cerrar" t={15} /></button>}
    <Despliega abierta={abierta} cerrar={() => abrir(false)} ancla={boton} nombre={que} clase="el-c"><Lista que={que} de={de} V={V} varios={!!p.varios} toca={toca} enfoca={teclado.current} /></Despliega></span>
}
function Lista({ que, de, V, varios, toca, enfoca }: { que: string; de: Opcion[]; V: string[]; varios: boolean; toca: (v: string) => void; enfoca: boolean }) {
  const ref = useRef<HTMLUListElement>(null), O: Opcion[] = [{ v: '', t: 'Todo' }, ...de], elegida = (q: Opcion) => (q.v ? V.includes(q.v) : !V.length), [i, ir] = useState(() => Math.max(0, O.findIndex(elegida)))
  const pon = (k: number) => { const z = (k + O.length) % O.length; ir(z); ref.current?.querySelectorAll<HTMLElement>('[role=option]')[z]?.focus() }
  // Con teclado se entra ya en lo elegido. La hoja se lleva el foco al abrir: se espera a que lo haga.
  useEffect(() => { if (!enfoca) return; const t = setTimeout(() => pon(i), 60); return () => clearTimeout(t) }, []) // eslint-disable-line
  const tecla = (e: KeyboardEvent) => { const k = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: O.length - 1 }[e.key]; if (k === undefined) return; e.preventDefault(); pon(k) }
  return <ul ref={ref} className="el" role="listbox" aria-label={que} aria-multiselectable={varios || undefined} onKeyDown={tecla}>{O.map((q, k) => { const si = elegida(q), nada = q.n === 0 && !si; return <li key={q.v} role="presentation"><button type="button" role="option" aria-selected={si} aria-disabled={nada || undefined} tabIndex={k === i ? 0 : -1} onFocus={() => ir(k)} onClick={() => { if (!nada) toca(q.v) }}>
    {q.dibujo && <span className="el-d">{q.dibujo}</span>}<span className="crece">{q.t}</span>{q.n !== undefined && <span className="el-n">{q.n.toLocaleString('es-DO')}</span>}{varios && q.v ? <i className="el-i" /> : <span className="el-s">{si && <Icono n="hecho" t={20} />}</span>}</button></li> })}</ul>
}
