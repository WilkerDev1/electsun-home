import { Reorder, useDragControls } from 'motion/react'
import { tarjetaApagada } from '../datos/funciones.ts'
import { useSigue } from '../ui/foco'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { muelles } from '../../tokens'
import { usarQuieto } from '../contexto'
import { Icono, type NombreIcono } from '../iconos'
import { quieto } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { Brota } from '../ui/base'
import { Capa } from '../ui/Navegacion'
import { useGuardado } from './guardado'
import { conserva, ordenDe } from './rejilla.ts'

export interface BloqueM { id: string; nombre: string; n: NombreIcono; ve: ReactNode; /** De fábrica no sale: se enciende en «Ordenar el inicio». */ aparte?: boolean }
interface Guardado { orden: string[]; fuera: string[] }

function Fila({ b, puesta, alterna, suelta, mueve }: { b: BloqueM; puesta: boolean; alterna: () => void; suelta: () => void; mueve: (d: 1 | -1) => void }) {
  const tira = useDragControls(), tecla = (e: KeyboardEvent) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); mueve(d) } }
  return <Reorder.Item as="li" value={b.id} dragListener={false} dragControls={tira} onDragEnd={suelta} className="or-f" data-puesta={puesta} whileDrag={quieto() ? undefined : { scale: 1.03 }} transition={quieto() ? { duration: 0 } : { type: 'spring', ...muelles.espacio.rapido }}>
    <button type="button" className="or-a" data-asa={b.id} aria-label={`Mover ${b.nombre}. Flechas arriba y abajo`} onPointerDown={(e) => { tacto('largo'); tira.start(e) }} onKeyDown={tecla}><Icono n="asa" t={22} /></button>
    <button type="button" className="or-b" role="switch" aria-checked={puesta} aria-label={b.nombre} onClick={alterna}><Icono n={b.n} t={22} /><b>{b.nombre}</b><i /></button></Reorder.Item>
}
/**
 * El inicio en el teléfono: los mismos bloques de fábrica, en el orden que quiera cada quien y sin los que no use.
 * Se ordena desde el botón del final o desde el menú.
 */
export function Bloques({ L: todos }: { L: readonly BloqueM[] }) {
  const L = todos.filter((b) => !tarjetaApagada(b.id))
  const { papel, avisar } = usarQuieto(), [g, guarda] = useGuardado<Guardado>(`bloques-${papel}`), [abierta, abrir] = useState(false), F = useMemo(() => L.map((b) => b.id), [L]), M = new Map(L.map((b) => [b.id, b]))
  const orden = ordenDe(F, g?.orden), deF = L.filter((b) => b.aparte).map((b) => b.id), fuera = (g?.fuera ?? deF).filter((q) => M.has(q)), igual = (a: string[]) => [...a].sort().join() === [...deF].sort().join(), [mano, llevar] = useState<string[] | null>(null), O = mano ?? orden, tocado = orden.join() !== F.join() || !igual(fuera)
  useEffect(() => { const f = () => abrir(true); addEventListener('ordenar-inicio', f); return () => removeEventListener('ordenar-inicio', f) }, [])
  // Se guarda con todas, también las de una función apagada: conservan su sitio y si estaban quitadas.
  const pon = (n: Partial<Guardado>) => {
    const T = todos.map((b) => b.id), quitadas = todos.filter((b) => b.aparte).map((b) => b.id), sale = (q: string) => M.has(q)
    const q = { orden: conserva(n.orden ?? orden, ordenDe(T, g?.orden), (x) => x, sale), fuera: [...(n.fuera ?? fuera), ...(g?.fuera ?? quitadas).filter((x) => !sale(x))] }
    guarda(q.orden.join() === T.join() && [...q.fuera].sort().join() === [...quitadas].sort().join() ? null : q)
  }
  const suelta = () => { if (mano) pon({ orden: mano }); llevar(null) }
  const mueve = (id: string, d: 1 | -1) => { const i = orden.indexOf(id), j = i + d; if (j < 0 || j >= orden.length) return; const n = [...orden]; n.splice(i, 1); n.splice(j, 0, id); cual.current = id; sigue(); pon({ orden: n }) }, cual = useRef(''), sigue = useSigue(orden.join(), () => document.querySelector<HTMLElement>(`[data-asa="${cual.current}"]`))
  return <>{orden.filter((q) => !fuera.includes(q)).map((q) => <Brota key={q}><div data-bloque={q}>{M.get(q)!.ve}</div></Brota>)}
    <button type="button" className="bt tono or-pie" onClick={() => abrir(true)}><Icono n="personalizar" t={20} />Ordenar el inicio</button>
    {/* Fuera del inicio: al tirar para refrescar, él se desplaza y se llevaría la hoja. */}
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado="abajo" nombre="Ordenar el inicio" clase="or"><div className="or-c"><h2 className="titular crece">Tu inicio</h2><button type="button" className="bt chico tono" disabled={!tocado} onClick={() => { const antes = g; guarda(null); avisar('Como venía de fábrica', () => guarda(antes)) }}>Original</button><button type="button" className="bt chico en-sol" onClick={() => abrir(false)}>Listo</button></div>
      <Reorder.Group as="ul" axis="y" values={O} onReorder={(q) => { tacto('paso'); llevar(q) }} className="or-l">{O.map((q) => <Fila key={q} b={M.get(q)!} puesta={!fuera.includes(q)} suelta={suelta} mueve={(d) => mueve(q, d)} alterna={() => pon({ fuera: fuera.includes(q) ? fuera.filter((x) => x !== q) : [...fuera, q] })} />)}</Reorder.Group></Capa>, document.body)}</>
}
