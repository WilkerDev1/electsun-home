import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { ponPuesto, segunFalla } from '../../datos/app.ts'
import { reloj } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import { useMedia } from '../../movimiento'
import { Capa } from '../../ui/Navegacion'
import { quitaRechazo, reintenta, useSenal, vistoLlego, type Rechazo } from './almacen.ts'

/** Siempre dice que está guardado. Sin señal no es un error: es lo normal, y lo que falta por subir se ve en pequeño. Solo se pone rojo si algo no entró o no cabe. */
export function Guardado({ siempre, claro, ir }: { /** Dentro de la visita se ve siempre; fuera, solo si hay algo por subir. */ siempre?: boolean; claro?: boolean; /** Lleva al puesto donde se corrige. */ ir?: (puesto: string) => void }) {
  const { senal, cola, rechazos: R, lleno, llego: G = [] } = useSenal(), { ver, ir: va } = usar(), [abierta, abrir] = useState(false), ancha = useMedia('(min-width: 720px)')
  /** Al puesto donde se corrige, esté o no abierta esa visita. */
  const corrige = (r: Rechazo) => { abrir(false); if (ir && (!r.visita || r.visita === ver.de)) ir(r.puesto!); else { ponPuesto(r.visita!, r.puesto!); va({ id: 'visita', de: r.visita }) } }
  if (G.length && !R.length && !lleno) return <><button type="button" className={`vi-guardado ${claro ? 'claro' : ''}`} data-estado="listo" aria-haspopup="dialog" onClick={() => abrir(true)}><Icono n="hecho" t={18} /><b>Guardado</b><small>{G[0]!.que}</small></button>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre={G[0]!.que} clase="vi-capa"><div className="vi-hoja"><h2 className="titular">{G[0]!.que}</h2>{G.map((g) => <section key={g.id} className="bloque"><div className="celda vi-rech"><p>{g.dice}</p></div></section>)}<div className="vi-hb"><button type="button" className="bt en-sol crece" onClick={() => { abrir(false); G.forEach((g) => vistoLlego(g.id)) }}>Entendido</button></div></div></Capa>, document.body)}</>
  if (R.length || lleno) return <><button type="button" className={`vi-guardado ${claro ? 'claro' : ''}`} data-estado="mal" aria-haspopup="dialog" onClick={() => abrir(true)}><Icono n="alerta" t={18} /><b>{R.length ? 'No entró' : 'Sin espacio'}</b><small>{R.length ? (R.length > 1 ? `${R.length} cosas` : R[0]!.que) : `${cola || ''} por subir`.trim()}</small></button>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre={R.length ? 'No entró' : 'Sin espacio'} clase="vi-capa"><div className="vi-hoja">{R.length ? <><h2 className="titular">No entró</h2>{R.length > 1 && <button type="button" className="bt en-sol vi-ancho" onClick={() => reintenta()}><Icono n="arriba" t={22} />Reintentar todo</button>}{R.map((r) => <NoEntro key={r.id} r={r} corrige={r.puesto && (ir || r.visita) ? () => corrige(r) : undefined} fuera={() => { quitaRechazo(r.id); if (R.length === 1) abrir(false) }} />)}</>
      : <><h2 className="titular">Este aparato está lleno</h2><section className="bloque"><div className="celda vi-rech"><p>Lo que ya anotaste sigue guardado. Las fotos nuevas no caben hasta que suba lo pendiente o borres algo del aparato.</p><b>{senal ? 'Subiendo ahora' : segunFalla('Busca señal y no cierres la app', 'Electsun no responde. No cierres la app')}</b></div></section></>}</div></Capa>, document.body)}</>
  if (!siempre && senal && !cola) return null
  return <span className={`vi-guardado ${claro ? 'claro' : ''}`} role="status" data-estado={!senal ? 'aqui' : cola ? 'sube' : 'listo'}><Icono n={senal && cola ? 'arriba' : 'hecho'} t={18} /><b>Guardado</b><small>{!senal ? (cola ? `${segunFalla('Sin señal')}, ${cola} por subir` : segunFalla('Sin señal')) : cola ? 'Subiendo' : 'Subido'}</small></span>
}
/** Lo que no entró: se corrige, se vuelve a mandar o se descarta. Si con ello se va algo que no se puede rehacer, antes se pregunta. */
function NoEntro({ r, corrige, fuera }: { r: Rechazo; corrige?: () => void; fuera: () => void }) {
  const [seguro, pregunta] = useState(false)
  return <section className="bloque"><div className="celda vi-rech"><span className="fila entre"><b>{r.que}</b>{r.h !== null && <span className="tinta2">{reloj(r.h)}</span>}</span>{r.foto && <img src={r.foto} alt="" onError={(e) => { e.currentTarget.hidden = true }} />}
    {r.firme ? <><p>{r.dice}</p><button type="button" className="bt en-sol" onClick={fuera}>Entendido</button></> : seguro ? <><p>{r.pierde}</p><div className="fila"><button type="button" className="bt tono crece" onClick={() => pregunta(false)}>Conservar</button><button type="button" className="bt mal crece" onClick={fuera}>Descartar</button></div></>
      : <><p>{r.dice}</p><div className="fila">{corrige && <button type="button" className="bt en-sol crece" onClick={corrige}>Corregir</button>}<button type="button" className={`bt crece ${corrige ? 'tono' : 'en-sol'}`} onClick={() => reintenta(r.id)}>Reintentar</button><button type="button" className="bt tono crece" onClick={() => (r.pierde ? pregunta(true) : fuera())}>Descartar</button></div></>}</div></section>
}
