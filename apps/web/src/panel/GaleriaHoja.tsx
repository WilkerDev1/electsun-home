/** Lo que se puede añadir, dibujado con los datos de ese sistema. En el teléfono sube desde abajo; en la computadora entra por el lado. */
import { CATALOGO } from '@electsun/vistas'
import { useRef } from 'react'
import { Icono } from '../iconos'
import { Capa } from '../ui/Navegacion'
import { iconoDe, Muestra, type Piezas } from './piezas'
import { GRAFICA, type Editor } from './useEditor'

const GRUPO = new Map(CATALOGO.map((x) => [x.id, x.grupo]))
export function GaleriaHoja({ E, piezas, ancha, anadir }: { E: Editor; piezas: Piezas; ancha: boolean; anadir: (tipo: string) => void }) {
  return <Capa abierta={E.galeria} cerrar={() => E.abreGaleria(false)} lado={ancha ? 'der' : 'abajo'} nombre="Añadir" clase="gh" entera><Dentro E={E} piezas={piezas} anadir={anadir} /></Capa>
}
function Dentro({ E, piezas, anadir }: { E: Editor; piezas: Piezas; anadir: (tipo: string) => void }) {
  const L = E.libres.filter((t) => piezas[t]), G = [...new Set(L.map((t) => GRUPO.get(t)!))], elegido = useRef(false)
  return <div className="gh-d"><h2 className="titular">Añadir</h2>{!G.length && <p className="etiqueta tinta2">Ya están todas puestas</p>}{G.map((g) => <section key={g} aria-label={g}><h3 className="etiqueta tinta2">{g}</h3><div className="gh-l">{L.filter((t) => GRUPO.get(t) === g).map((t) => { const p = piezas[t]!; return <button type="button" key={t} className="gh-i" data-anade={t} aria-label={`Añadir ${E.nombre(t)}`} onClick={() => { if (elegido.current) return; elegido.current = true; setTimeout(() => { elegido.current = false }, 500); anadir(t) }}>
    {p.sin || p.sinMuestra ? <span className="gh-sin"><Icono n={iconoDe(t)} t={28} />{p.sin || p.dato?.()}</span> : <Muestra W={380} h={124}>{() => p.ve({ id: t, config: t === 'grafica' ? GRAFICA : undefined })}</Muestra>}<span className="gh-n"><b>{E.nombre(t)}</b><i><Icono n="mas" t={18} /></i></span></button> })}</div></section>)}</div>
}
