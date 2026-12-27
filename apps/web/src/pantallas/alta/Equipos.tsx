import { useState } from 'react'
import { buscaEquipo, falloCatalogo, type QueEquipo } from '../../datos/alta.ts'
import { num, type Tipo } from '../../datos/modelo.ts'
import type { Equipo } from '../../datos/sistemas.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { FotoEstudio, piezaDe, usePiezas } from '../estudio'

export const Q: Record<QueEquipo, { t: string; cual: string; uno: string; varios: string; busca: string; u: string; id: Equipo['id'] }> = {
  inversor: { t: 'Inversor', cual: '¿Qué inversor?', uno: 'inversor', varios: 'inversores', busca: 'Marca, modelo o kW', u: 'kW', id: 'inversor' },
  panel: { t: 'Paneles', cual: '¿Qué paneles?', uno: 'panel', varios: 'paneles', busca: 'Marca, modelo o W', u: 'W', id: 'paneles' },
  bateria: { t: 'Batería', cual: '¿Qué batería?', uno: 'batería', varios: 'baterías', busca: 'Marca, modelo o kWh', u: 'kWh', id: 'bateria' },
}
export function Foto({ q, cat, tipo, alto }: { q: QueEquipo; cat: string | null; tipo: Tipo; alto: number }) { usePiezas(); return <FotoEstudio id={q === 'panel' ? 'panel-bifacial' : piezaDe({ cat: cat ?? undefined, id: Q[q].id, cantidad: 1 } as Equipo, tipo) ?? 'inversor-hibrido'} vista={q === 'panel' ? 'tres-cuartos' : 'frontal'} alto={alto} /> }

const TANDA = 24
/** Buscar en el catálogo: marca, modelo o tamaño. Si no está, se escribe. */
export function Elegir({ q, tipo, puesto, poner, cerrar }: { q: QueEquipo; tipo: Tipo; puesto: string | null; poner: (e: { catalogoId: string | null; modelo: string }) => void; cerrar?: () => void }) {
  const [t, escribir] = useState(''), [hasta, mas] = useState(TANDA), L = buscaEquipo(q, tipo, t), propio = t.trim()
  return <div className="bloque al-el"><div className="celda al-el-b"><label className="al-busca"><Icono n="buscar" t={20} /><span className="oculto">{Q[q].busca}</span><input type="search" value={t} placeholder={Q[q].busca} maxLength={120} onChange={(e) => { escribir(e.target.value); mas(TANDA) }} /></label>{cerrar && <button type="button" className="bt chico tono" onClick={cerrar}>Cancelar</button>}</div>
    {L?.slice(0, hasta).map((f) => <button type="button" key={f.id} className="celda al-fe" aria-pressed={f.id === puesto} onClick={() => poner({ catalogoId: f.id, modelo: f.modelo })}><span className="al-f-i"><Foto q={q} cat={f.id} tipo={tipo} alto={44} /></span><span className="crece"><b>{f.modelo}</b><small className="tinta2">{f.marca}{f.cabe ? '' : tipo === 'inyeccion' ? ', híbrido' : ', solo inyección'}</small></span>{f.v !== null && <b className="al-f-v">{num(f.v, f.v % 1 ? 1 : 0)} {Q[q].u}</b>}</button>)}
    {L && L.length > hasta && <button type="button" className="celda al-q-m" onClick={() => mas(hasta + 60)}>Ver más, quedan {L.length - hasta}</button>}
    {propio.length > 1 && <button type="button" className="celda al-fe" onClick={() => poner({ catalogoId: null, modelo: propio })}><span className="al-f-i"><Icono n="mas" t={22} /></span><span className="crece"><b>{propio}</b><small className="tinta2">Ponerlo así, sin sus datos</small></span></button>}
    {!L && <div className="celda ad-nada">{falloCatalogo() ? <p className="tinta2">{falloCatalogo()}</p> : <Carga />}</div>}</div>
}
/** Una cantidad: se toca o se escribe. */
export function Contador({ v, poner, nombre, max, min = 1 }: { v: number; poner: (v: number) => void; nombre: string; max: number; min?: number }) {
  const [t, escribir] = useState<string | null>(null), cabe = (n: number) => Math.max(min, Math.min(max, n || min))
  return <div className="al-n" role="group" aria-label={nombre}><BotonIcono n="menos" nombre={`Menos, ${nombre.toLowerCase()}`} disabled={v <= min} onClick={() => poner(cabe(v - 1))} /><input inputMode="numeric" aria-label={nombre} value={t ?? String(v)} onFocus={(e) => e.target.select()} onChange={(e) => { const s = e.target.value.replace(/\D/g, '').slice(0, 3); escribir(s); if (s) poner(cabe(+s)) }} onBlur={() => escribir(null)} /><BotonIcono n="mas" nombre={`Más, ${nombre.toLowerCase()}`} disabled={v >= max} onClick={() => poner(cabe(v + 1))} /></div>
}
