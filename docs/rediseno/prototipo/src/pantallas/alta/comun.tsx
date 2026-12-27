import { useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { num } from '../../datos/modelo.ts'
import { useSenal } from '../visita/almacen.ts'
import { Icono } from '../../iconos'
import { BotonIcono } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'

/** Todo lo que se escribe aquí ya está guardado: se dice, y dónde. */
export function Guardado() { const { senal } = useSenal(); return <span className="al-g" role="status" data-sin={!senal}><Icono n="hecho" t={16} />Guardado{senal ? '' : ' aquí, sin señal'}</span> }
/** Una cantidad: se toca, se escribe o se mantiene pulsado. */
export function Contador({ v, poner, u, nombre, min = 0, max = 999 }: { v: number; poner: (v: number) => void; u?: string; nombre: string; min?: number; max?: number }) {
  const [t, escribir] = useState<string | null>(null), cabe = (n: number) => Math.max(min, Math.min(max, n)), listo = () => { if (t !== null && t !== '') poner(cabe(parseInt(t, 10))); escribir(null) }
  return <div className="al-n" role="group" aria-label={nombre}><BotonIcono n="menos" nombre={`Menos ${nombre.toLowerCase()}`} disabled={v <= min} onClick={() => poner(cabe(v - 1))} /><label><span className="oculto">{nombre}</span><input inputMode="numeric" value={t ?? num(v, 0).replace(/\D/g, '')} style={{ width: `${Math.max(2, (t ?? String(v)).length) + 0.4}ch` }} onFocus={(e) => e.target.select()} onChange={(e) => escribir(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={listo} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); escribir(null); poner(cabe(v + (e.key === 'ArrowUp' ? 1 : -1))) } }} />{u && <small>{u}</small>}</label><BotonIcono n="mas" nombre={`Más ${nombre.toLowerCase()}`} disabled={v >= max} onClick={() => poner(cabe(v + 1))} /></div>
}
export function Texto({ t, v, poner, ...r }: { t: string; v: string; poner: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) { return <label className="al-c"><span>{t}</span><input value={v} onChange={(e) => poner(e.target.value)} {...r} /></label> }
export const Campo = ({ t, children }: { t: string; children: ReactNode }) => <div className="al-c"><span>{t}</span>{children}</div>

/** El armazón de los pasos de antes del dibujo: el mismo título y la misma vuelta en los dos tamaños. */
export function Paso({ titulo, sub, volver, barra, children }: { titulo: string; sub?: string; volver: () => void; barra?: ReactNode; children: ReactNode }) {
  const { ancha } = usar(), t = <span className="al-tit"><h1 className="titular corta">{titulo}</h1>{sub && <small className="tinta2 corta">{sub}</small>}</span>
  if (ancha) return <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} />{t}</span>} barra={barra}>{children}</Escritorio>
  return <div className="adm-m al-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} />{t}{barra}</header><main>{children}</main></div>
}
/** Atrás de verdad si se llegó desde otra pantalla; si se abrió por un enlace, a donde toca. */
export function useVolver(a: { id: string; de?: string }) { const { ir } = usar(); return () => (history.length > 1 && history.state !== null ? history.back() : ir(a)) }
