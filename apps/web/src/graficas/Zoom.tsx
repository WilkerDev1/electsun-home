import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { reloj } from '../datos/modelo.ts'
import { Icono } from '../iconos'
import { BotonIcono, Llena } from '../ui/base'
import { useBarra } from '../nativo/barras.ts'
import { useAtrapa } from '../ui/Hoja'
import { anima } from './useZoom'
import { esDia, todo, type Ventana } from './ventana.ts'

/** «9:30 – 11 am»: con el am una vez si es el mismo. */
export const tramo = ([a, b]: Ventana) => { const x = reloj(a, false), y = b >= 23.99 ? reloj(0, false) : reloj(b, false); return `${x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x} – ${y}` }
/** Qué trozo del día se ve, y volver. Con el día entero a la vista no sale. */
export function Ventanita({ v, pon, clase = '', total = 24, dice, entero = 'al día entero' }: { v: Ventana; pon: (v: Ventana) => void; clase?: string; /** Cuántas horas mide lo entero. */ total?: number; /** Qué se ve, si no son horas de un día. */ dice?: string; /** Adónde vuelve. */ entero?: string }) {
  if (esDia(v, total)) return null
  return <button type="button" className={`vtn ${clase}`} onClick={() => anima(v, todo(total), pon)} aria-label={`Se ve ${dice ?? `de ${reloj(v[0], false)} a ${reloj(v[1] % 24, false)}`}. Volver ${entero}`}><i aria-hidden><em style={{ left: `${(v[0] / total) * 100}%`, width: `${Math.max(9, ((v[1] - v[0]) / total) * 100)}%` }} /></i>{dice ?? tramo(v)}<Icono n="cerrar" t={16} /></button>
}
/** Abre la gráfica a pantalla completa, con sus series y su lectura arriba. Con el teléfono acostado, todo el alto es para ella. */
export function BotonGrande({ titulo, lectura, children }: { titulo: string; lectura?: ReactNode; children: (alto: number) => ReactNode }) {
  const [abierta, abrir] = useState(false)
  return <><BotonIcono n="ampliar" nombre={`${titulo} a pantalla completa`} chico claro onClick={() => abrir(true)} />{abierta && createPortal(<Grande titulo={titulo} lectura={lectura} cerrar={() => abrir(false)}>{children}</Grande>, document.body)}</>
}
function Grande({ titulo, lectura, cerrar, children }: { titulo: string; lectura?: ReactNode; cerrar: () => void; children: (alto: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); useAtrapa(true, ref, cerrar); useBarra('tema', 2)
  return <div ref={ref} className="gr-llena" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}><header><h2 className="titular">{titulo}</h2><div className="gr-llena-l">{lectura}</div><BotonIcono n="cerrar" nombre="Cerrar" onClick={cerrar} /></header><div className="gr-llena-g"><Llena min={120}>{children}</Llena></div></div>
}
