import { useState } from 'react'
import { usar } from '../../contexto'
import { buscaEquipo, falloCatalogo, tipoDe, type Borrador, type Elegido, type QueEquipo } from '../../datos/alta.ts'
import { num, type Tipo } from '../../datos/modelo.ts'
import type { Equipo } from '../../datos/sistemas.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga, Cifra, Grupo } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { FotoEstudio, piezaDe, usePiezas } from '../estudio'

const Q: Record<QueEquipo, { t: string; cual: string; uno: string; varios: string; busca: string; u: string; tope: number; id: Equipo['id'] }> = {
  inversor: { t: 'Inversor', cual: '¿Qué inversor?', uno: 'inversor', varios: 'inversores', busca: 'Marca, modelo o kW', u: 'kW', tope: 60, id: 'inversor' },
  panel: { t: 'Paneles', cual: '¿Qué paneles?', uno: 'panel', varios: 'paneles', busca: 'Marca, modelo o W', u: 'W', tope: 500, id: 'paneles' },
  bateria: { t: 'Batería', cual: '¿Qué batería?', uno: 'batería', varios: 'baterías', busca: 'Marca, modelo o kWh', u: 'kWh', tope: 100, id: 'bateria' },
}
function Foto({ q, cat, tipo, alto }: { q: QueEquipo; cat: string | null; tipo: Tipo; alto: number }) { usePiezas(); return <FotoEstudio id={q === 'panel' ? 'panel-bifacial' : piezaDe({ cat: cat ?? undefined, id: Q[q].id, cantidad: 1 } as Equipo, tipo) ?? 'inversor-hibrido'} vista={q === 'panel' ? 'tres-cuartos' : 'frontal'} alto={alto} /> }
/** El total de lo puesto: lo que dan, no lo que da uno. */
const total = (q: QueEquipo, e: Elegido): [number | null, string] => [e.v === null ? null : (e.v * e.cantidad) / (q === 'panel' ? 1000 : 1), q === 'panel' ? 'kWp' : Q[q].u]

export function Equipos({ b, pon }: { b: Borrador; pon: (q: Partial<Borrador>) => void }) {
  const { ancha } = usar(), [elige, elegir] = useState<QueEquipo | null>(null), tipo = b.plantilla ? tipoDe(b.plantilla) : 'hibrido', L: QueEquipo[] = tipo === 'inyeccion' ? ['inversor', 'panel'] : ['inversor', 'panel', 'bateria']
  return <><div className="al-eq" data-n={L.length}>{L.map((q) => { const e = b[q]; if (!e) return <button type="button" key={q} className="al-e sin" onClick={() => elegir(q)}><Foto q={q} cat={null} tipo={tipo} alto={84} /><b>{Q[q].t}</b><small className="tinta2">Elegir</small></button>
    const [v, u] = total(q, e); return <div key={q} className="al-e" role="group" aria-label={Q[q].t}><button type="button" className="al-e-b" aria-label={`Cambiar ${e.modelo}`} onClick={() => elegir(q)}><Foto q={q} cat={e.catalogoId} tipo={tipo} alto={84} /><b className="corta">{e.modelo}</b><small className="tinta2 corta">{e.marca ?? 'Sin datos de catálogo'}</small></button>
      <Contador nombre={Q[q].varios} v={e.cantidad} max={Q[q].tope} poner={(cantidad) => pon({ [q]: { ...e, cantidad } })} /><span className="al-e-v"><Cifra v={v} dec={v !== null && v % 1 ? 1 : 0} u={u} /></span>
      {q === 'bateria' && <div className="al-uso"><Grupo bajo nombre="La batería es" v={b.uso ?? ''} poner={(uso) => pon({ uso: uso === b.uso ? null : (uso as 'respaldo') })} de={[['respaldo', 'Para apagones'], ['diario', 'De diario']]} /></div>}
      <BotonIcono n="cerrar" chico claro className="al-e-x" nombre={`Quitar ${Q[q].t.toLowerCase()}`} onClick={() => pon({ [q]: null })} /></div> })}</div>
    <Capa abierta={!!elige} cerrar={() => elegir(null)} lado={ancha ? 'der' : 'abajo'} entera nombre={elige ? Q[elige].cual : 'Equipo'} clase="al-capa">{elige && <Elegir key={elige} q={elige} tipo={tipo} puesto={b[elige]?.catalogoId ?? null} poner={(e) => { pon({ [elige]: { ...e, cantidad: b[elige]?.cantidad ?? 1 } }); elegir(null) }} />}</Capa></>
}
/** Buscar en el catálogo: marca, modelo o tamaño. Si no está, se escribe. */
function Elegir({ q, tipo, puesto, poner }: { q: QueEquipo; tipo: Tipo; puesto: string | null; poner: (e: Omit<Elegido, 'cantidad'>) => void }) {
  const [t, escribir] = useState(''), L = buscaEquipo(q, tipo, t), propio = t.trim()
  return <div className="al-h"><h2 className="titular">{Q[q].cual}</h2><label className="al-busca"><Icono n="buscar" t={20} /><span className="oculto">{Q[q].busca}</span><input type="search" value={t} placeholder={Q[q].busca} maxLength={120} onChange={(e) => escribir(e.target.value)} /></label>
    <div className="bloque al-el">{L?.map((f) => <button type="button" key={f.id} className="celda al-fe" aria-pressed={f.id === puesto} onClick={() => poner({ catalogoId: f.id, modelo: f.modelo, marca: f.marca, v: f.v })}><span className="al-f-i"><Foto q={q} cat={f.id} tipo={tipo} alto={44} /></span><span className="crece"><b>{f.modelo}</b><small className="tinta2">{f.marca}{f.cabe ? '' : tipo === 'inyeccion' ? ', híbrido' : ', solo inyección'}</small></span>{f.v !== null && <b className="al-f-v">{num(f.v, f.v % 1 ? 1 : 0)} {Q[q].u}</b>}</button>)}
      {propio.length > 1 && <button type="button" className="celda al-fe" onClick={() => poner({ catalogoId: null, modelo: propio, marca: null, v: null })}><span className="al-f-i"><Icono n="mas" t={22} /></span><span className="crece"><b>{propio}</b><small className="tinta2">Ponerlo así, sin sus datos</small></span></button>}
      {!L && <div className="celda ad-nada">{falloCatalogo() ? <p className="tinta2">{falloCatalogo()}</p> : <Carga />}</div>}</div></div>
}
/** Una cantidad: se toca o se escribe. */
function Contador({ v, poner, nombre, max }: { v: number; poner: (v: number) => void; nombre: string; max: number }) {
  const [t, escribir] = useState<string | null>(null), cabe = (n: number) => Math.max(1, Math.min(max, n || 1))
  return <div className="al-n" role="group" aria-label={`Cuántos ${nombre}`}><BotonIcono n="menos" nombre={`Menos ${nombre}`} disabled={v <= 1} onClick={() => poner(cabe(v - 1))} /><input inputMode="numeric" aria-label={`Cuántos ${nombre}`} value={t ?? String(v)} onFocus={(e) => e.target.select()} onChange={(e) => { const s = e.target.value.replace(/\D/g, '').slice(0, 3); escribir(s); if (s) poner(cabe(+s)) }} onBlur={() => escribir(null)} /><BotonIcono n="mas" nombre={`Más ${nombre}`} disabled={v >= max} onClick={() => poner(cabe(v + 1))} /></div>
}
