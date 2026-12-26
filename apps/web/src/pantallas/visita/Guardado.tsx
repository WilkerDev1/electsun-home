import { useState } from 'react'
import { createPortal } from 'react-dom'
import { usar } from '../../contexto'
import { ponPuesto } from '../../datos/app.ts'
import { reloj } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import { useMedia } from '../../movimiento'
import { Capa } from '../../ui/Navegacion'
import { quitaRechazo, useSenal, type Rechazo } from './almacen.ts'

/** Siempre dice que está guardado. Sin señal no es un error: es lo normal, y lo que falta por subir se ve en pequeño. Solo se pone rojo si algo no entró o no cabe. */
export function Guardado({ siempre, claro, ir }: { /** Dentro de la visita se ve siempre; fuera, solo si hay algo por subir. */ siempre?: boolean; claro?: boolean; /** Lleva al puesto donde se corrige. */ ir?: (puesto: string) => void }) {
  const { senal, cola, rechazos: R, lleno, aqui } = useSenal(), { ver, ir: va } = usar(), [abierta, abrir] = useState(false), ancha = useMedia('(min-width: 720px)')
  /** Al puesto donde se corrige, esté o no abierta esa visita. */
  const corrige = (r: Rechazo) => { abrir(false); if (ir && (!r.visita || r.visita === ver.de)) ir(r.puesto!); else { ponPuesto(r.visita!, r.puesto!); va({ id: 'visita', de: r.visita }) } }
  if (R.length || lleno) return <><button type="button" className={`vi-guardado ${claro ? 'claro' : ''}`} data-estado="mal" aria-haspopup="dialog" onClick={() => abrir(true)}><Icono n="alerta" t={18} /><b>{R.length ? 'No entró' : 'Sin espacio'}</b><small>{R.length ? (R.length > 1 ? `${R.length} cosas` : R[0]!.que) : `${cola || ''} por subir`.trim()}</small></button>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre={R.length ? 'No entró' : 'Sin espacio'} clase="vi-capa"><div className="vi-hoja">{R.length ? <><h2 className="titular">No entró</h2>{R.map((r) => <section key={r.id} className="bloque"><div className="celda vi-rech"><span className="fila entre"><b>{r.que}</b>{r.h !== null && <span className="tinta2">{reloj(r.h)}</span>}</span><p>{r.dice}</p><div className="fila">{r.puesto && (ir || r.visita) && <button type="button" className="bt en-sol crece" onClick={() => corrige(r)}>Corregir</button>}<button type="button" className="bt tono crece" onClick={() => { quitaRechazo(r.id); if (R.length === 1) abrir(false) }}>Descartar</button></div></div></section>)}</>
      : <><h2 className="titular">Este aparato está lleno</h2><section className="bloque"><div className="celda vi-rech"><p>Lo que ya anotaste sigue guardado. Las fotos nuevas no caben hasta que suba lo pendiente o borres algo del aparato.</p><b>{senal ? 'Subiendo ahora' : 'Busca señal y no cierres la app'}</b></div></section></>}</div></Capa>, document.body)}</>
  if (!siempre && senal && !cola) return null
  return <span className={`vi-guardado ${claro ? 'claro' : ''}`} role="status" data-estado={!senal ? 'aqui' : cola ? 'sube' : 'listo'}><Icono n={senal && cola ? 'arriba' : 'hecho'} t={18} /><b>Guardado</b><small>{!senal ? (cola ? `Sin señal, ${cola} por subir` : 'Sin señal') : cola ? 'Subiendo' : aqui ? 'Sube al enviar' : 'Subido'}</small></span>
}
