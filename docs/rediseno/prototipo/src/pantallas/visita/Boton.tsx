import { useState } from 'react'
import { usar } from '../../contexto'
import { comoLlegar } from '../../datos/flota.ts'
import { Icono } from '../../iconos'
import { Capa } from '../../ui/Navegacion'
import { VistaItem } from '../tecnico'
import { usePausadas } from './almacen.ts'
import type { Hoja } from './Campos'
import { usarVisita } from './datos.ts'
import { Problema } from './Hojas'

/** Un solo botón por momento: salgo, llegué o seguir. Al lado, cómo llegar mientras haga falta; debajo, «Tengo un problema». */
export function BotonVisita({ id, manana, corto, mapa = true }: { id: string; manana?: boolean; corto?: boolean; /** Sin él cuando «Cómo llegar» ya está al lado. */ mapa?: boolean }) {
  const { ir, avisar } = usar(), V = usarVisita(id), [hoja, abre] = useState<Hoja | null>(null); if (!V) return null
  const { d, hacer } = V, f = d.t.fase, entra = () => ir({ id: 'visita', de: id }), llamar = () => avisar(`Llamando a ${d.item.cliente}`), falta = d.faltan.length, donde = d.t.en && f === 'sitio' ? `, en ${d.t.en === 'teléfono' ? 'el' : 'la'} ${d.t.en}` : ''
  return <div className="vi-bot" data-fase={f}><div className="vi-bot-f">
    {f === 'enviada' ? <button type="button" className="bt tono" onClick={entra}><Icono n="documento" t={22} />Ver el informe</button>
      : f === 'sitio' ? <button type="button" className="bt sigue" style={{ ['--v' as string]: d.avance }} onClick={entra}><span><b>Seguir la visita</b><small>{falta ? `${falta === 1 ? 'Falta 1' : `Faltan ${falta}`}${donde}` : 'Lista para enviar'}</small></span><Icono n="derecha" t={24} /></button>
        : manana ? <button type="button" className="bt tono" onClick={entra}><Icono n="visita" t={22} />Ver la visita</button>
          : <button type="button" className="bt en-sol" onClick={() => { f === 'camino' ? hacer.llegue() : hacer.salgo(); entra() }}><Icono n={f === 'camino' ? 'chincheta' : 'ruta'} t={24} />{f === 'camino' ? 'Llegué' : 'Salgo'}</button>}
    {mapa && f !== 'sitio' && f !== 'enviada' && <a className="bt tono dos-b" aria-label="Cómo llegar, en el mapa" title="Cómo llegar" href={comoLlegar(d.item)} target="_blank" rel="noreferrer"><Icono n="chincheta" t={22} /></a>}</div>
    {!manana && f !== 'enviada' && !corto && <button type="button" className="bt tono chico vi-bot-p" onClick={() => abre({ q: 'problema' })}><Icono n="alerta" t={20} />Tengo un problema</button>}
    <Capa abierta={!!hoja} cerrar={() => abre(null)} lado={innerWidth >= 900 ? 'der' : 'abajo'} nombre="Tengo un problema" clase="vi-capa"><Problema d={d} hacer={hacer} abre={abre} cerrar={() => abre(null)} llamar={llamar} sale={() => abre(null)} /></Capa></div>
}
/** Lo que quedó abierto en este o en otro aparato y no es de lo de hoy. */
export function EnPausa() {
  const { ahora } = usar(), P = usePausadas(ahora)
  return P.length ? <section className="bloque" aria-label="En pausa">{P.map((id) => <Pausada key={id} id={id} />)}</section> : null
}
function Pausada({ id }: { id: string }) {
  const { ir } = usar(), V = usarVisita(id); if (!V) return null
  const { d } = V, n = d.faltan.length
  return <button type="button" className="celda vi-pau" onClick={() => ir({ id: 'visita', de: id })}><span className="vi-pau-e"><VistaItem x={d.item} zoom={1.35} ancho={360} /></span><span className="crece"><b className="subtitulo corta">{d.item.nombre}</b><small className="tinta2">{d.tipo === 'Preventiva' ? 'Mantenimiento' : d.tipo}{d.t.en ? `, en ${d.t.en === 'teléfono' ? 'el' : 'la'} ${d.t.en}` : ''}</small><span className="vi-celdas" aria-hidden>{d.L.map((q) => { const c = d.cuentas[q.id]!; return <i key={q.id} style={{ flexGrow: Math.max(2, c.de), ['--v' as string]: c.F.length ? (c.de ? c.hecho / c.de : 0) : 1 }} /> })}</span></span><span className="vi-pau-n"><b>{n || <Icono n="hecho" t={22} />}</b><small className="tinta2">{n === 1 ? 'falta' : n ? 'faltan' : 'lista'}</small></span></button>
}
