/** Lo que se puede añadir, dibujado con los datos de ese sistema. Al tocar una se ve entera, como quedará, antes de ponerla; el «+» la pone sin más. */
import { CATALOGO, type ConfigGrafica } from '@electsun/vistas'
import { useEffect, useRef, useState } from 'react'
import { Icono } from '../iconos'
import { Capa } from '../ui/Navegacion'
import { AjustaGrafica } from './Ajusta'
import { iconoDe, Muestra, type Piezas } from './piezas'
import { Previa } from './Previa'
import { GRAFICA, seElige, type Editor } from './useEditor'

const GRUPO = new Map(CATALOGO.map((x) => [x.id, x.grupo]))
export function GaleriaHoja({ E, piezas, ancha, pagina, anadir }: { E: Editor; piezas: Piezas; ancha: boolean; /** Lo que mide la página: con eso se ven a su tamaño. */ pagina: number; anadir: (tipo: string, config?: ConfigGrafica) => void }) {
  const [mira, mirar] = useState<string | null>(null), ultima = useRef(''), puesta = useRef(-1e3), lado = ancha ? 'der' : 'abajo'
  if (mira) ultima.current = mira
  useEffect(() => { if (!E.galeria) mirar(null) }, [E.galeria])
  // Dos toques seguidos no la ponen dos veces.
  const pon = (t: string, c?: ConfigGrafica) => { if (performance.now() - puesta.current < 500) return; puesta.current = performance.now(); mirar(null); anadir(t, c) }
  const t = ultima.current, p = piezas[t], propia = !!mira && seElige(mira)
  return <><Capa abierta={E.galeria} cerrar={() => E.abreGaleria(false)} lado={lado} nombre="Añadir" clase="gh" entera><Dentro E={E} piezas={piezas} pagina={pagina} mirar={mirar} pon={(q) => (seElige(q) ? mirar(q) : pon(q))} /></Capa>
    <Previa abierta={!!mira && !propia} cerrar={() => mirar(null)} nombre={p ? E.nombre(t) : ''} icono={iconoDe(t)} ancha={ancha} sin={p?.sin || (p?.sinMuestra && (p.dato?.() ?? 'Se ve al ponerla'))} W={ancha ? Math.max(380, (pagina * (p?.w ?? 12)) / 12) : pagina} pinta={() => p?.ve({ id: t })} poner={() => pon(t)} />
    <AjustaGrafica config={propia ? GRAFICA : null} nueva cerrar={(c, hecho) => (hecho ? pon(t, c ?? GRAFICA) : mirar(null))} ancha={ancha} pinta={(c) => piezas[t]?.ve({ id: `${t}:muestra`, config: c })} /></>
}
function Dentro({ E, piezas, pagina, mirar, pon }: { E: Editor; piezas: Piezas; pagina: number; mirar: (tipo: string) => void; pon: (tipo: string) => void }) {
  const L = E.libres.filter((t) => piezas[t]), G = [...new Set(L.map((t) => GRUPO.get(t)!))]
  return <div className="gh-d"><h2 className="titular">Añadir</h2>{!G.length && <p className="etiqueta tinta2">Ya están todas puestas</p>}{G.map((g) => <section key={g} aria-label={g}><h3 className="etiqueta tinta2">{g}</h3><div className="gh-l">{L.filter((t) => GRUPO.get(t) === g).map((t) => { const p = piezas[t]!; return <div key={t} className="gh-i"><button type="button" className="gh-v" data-mira={t} aria-label={`Ver ${E.nombre(t)}`} onClick={() => mirar(t)}>
    {p.sin || p.sinMuestra ? <span className="gh-sin"><Icono n={iconoDe(t)} t={28} />{p.sin || p.dato?.()}</span> : <Muestra W={Math.min(420, pagina)} h={124}>{() => p.ve({ id: t, config: seElige(t) ? GRAFICA : undefined })}</Muestra>}<b>{E.nombre(t)}</b></button>
    <button type="button" className="gh-m" data-anade={t} aria-label={`Añadir ${E.nombre(t)}`} onClick={() => pon(t)}><i><Icono n="mas" t={18} /></i></button></div> })}</div></section>)}</div>
}
