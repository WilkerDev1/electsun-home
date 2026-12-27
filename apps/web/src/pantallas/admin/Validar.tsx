/** Lo que el técnico envió, antes de que lo lea el cliente. Primero lo que no quedó y lo que pasó con la visita; después, lo que se hizo. */
import { useState } from 'react'
import { usar } from '../../contexto'
import { num, reloj } from '../../datos/modelo.ts'
import { cuando } from '../../datos/negocio.ts'
import { porValidar, publicaVisita, validacionDe, type PorValidar, type Validacion } from '../../datos/validar.ts'
import { Icono } from '../../iconos'
import { saludEscrita } from '../../ui/cifraEscrita.ts'
import { VistaItem } from '../tecnico'
import { SelloNivel } from '../visita/Campos'
import { useNegocio } from './comun'
import { FotoApi } from '../../ui/FotoApi.tsx'

/** Lo elegido va en la dirección con esta marca, para no confundirlo con una solicitud. */
export const DE_VISITA = 'v:'
export const usePorValidar = (): PorValidar[] => { useNegocio(); return porValidar() }
export function ListaValidar({ L, sel, abrir }: { L: PorValidar[]; sel?: string | null; abrir: (id: string) => void }) {
  return <ul className="ad-sol">{L.map((q) => <li key={q.id}><button type="button" aria-pressed={sel === q.id} onClick={() => abrir(DE_VISITA + q.id)}><span className="fil-v"><VistaItem x={q.x} zoom={1.3} ancho={360} /></span><span className="crece"><b>{q.x.nombre}</b><small className="tinta2">{q.tecnico}</small></span>{q.tarde ? <span className="pildora aviso">{q.tarde === 'cancelada' ? 'Cancelada' : 'Reasignada'}</span> : <span className="pildora gris">{cuando(q.dia)}</span>}</button></li>)}</ul>
}
/** En el inicio: cuántas esperan. Sin ninguna no sale. */
export function AvisoValidar({ abrir }: { abrir: (id: string) => void }) { const L = usePorValidar(); return L.length ? <button type="button" className="ad-ya-va" onClick={() => abrir(DE_VISITA + L[0]!.id)}><span className="crece"><b>{L.length === 1 ? 'Una visita por validar' : `${L.length} visitas por validar`}</b><small className="tinta2 corta">{L.map((q) => q.x.nombre).join(', ')}</small></span><Icono n="derecha" t={20} /></button> : null }

/** «Llegada: Cielo» → Llegada, con lo suyo junto. */
function porParte(L: string[]): [string, string[]][] { const M = new Map<string, string[]>(); for (const x of L) { const i = x.indexOf(': '), k = i > 0 ? x.slice(0, i) : 'Otras', q = M.get(k) ?? []; q.push(i > 0 ? x.slice(i + 2) : x); M.set(k, q) } return [...M] }

export function Validar({ q, hecha }: { q: PorValidar; hecha: () => void }) {
  useNegocio(); const v = validacionDe(q.id)
  return <div className="bloque ad-val">{v ? <Cuerpo key={q.id} q={q} v={v} hecha={hecha} /> : <div className="celda ad-val-t"><h2 className="titular">{q.x.nombre}</h2><p className="tinta2 etiqueta">Cargando</p></div>}</div>
}
function Cuerpo({ q, v, hecha }: { q: PorValidar; v: Validacion; hecha: () => void }) {
  const { avisar } = usar(), M = [...v.pendientes, ...v.resueltos], [sin, poner] = useState(() => new Set(v.pendientes.map((m) => m.id))), [texto, escribir] = useState(v.resumen), [seguro, pregunta] = useState(false), [va, ir] = useState(false), [puesta, ponSalud] = useState(v.salud === null ? '' : String(Math.round(v.salud))), [porque, explica] = useState('')
  const salud = saludEscrita(puesta), mala = salud === undefined, otra = salud !== (v.salud === null ? null : Math.round(v.salud)), falta = mala || (otra && porque.trim().length < 3)
  const cambio = sin.size !== v.pendientes.length || v.pendientes.some((m) => !sin.has(m.id)), alterna = (id: string) => { const n = new Set(sin); n.has(id) ? n.delete(id) : n.add(id); poner(n) }
  const publica = async () => { if (mala) return; ir(true); const mal = await publicaVisita(q.id, { resumen: texto, salud: otra ? salud : v.salud, motivo: otra ? porque : undefined, resueltos: cambio ? M.filter((m) => !sin.has(m.id)).map((m) => m.id) : undefined }); ir(false); if (mal) { pregunta(false); return avisar(mal) } avisar(`Visita a ${q.x.nombre}, publicada`); hecha() }
  return <><div className="celda ad-val-t"><h2 className="titular">{q.x.nombre}</h2><p className="tinta2 etiqueta">{q.tecnico}, {cuando(q.dia).toLowerCase()} a las {reloj(q.hora)}</p></div>
    {v.tarde && <div className="celda ad-val-a"><Icono n="alerta" t={22} /><p>{v.tarde}</p></div>}
    {(M.length > 0 || v.nota) && <div className="celda ad-val-m"><h3 className="subtitulo">{sin.size ? 'Quedó sin resolver' : 'Todo resuelto'}</h3>{v.quien && <p className="tinta2 etiqueta">Según {v.quien}</p>}{v.nota && <blockquote>{v.nota}</blockquote>}{M.map((m) => { const no = sin.has(m.id); return <button type="button" key={m.id} role="switch" aria-checked={!no} className={no ? 'no' : ''} onClick={() => alterna(m.id)}><i><Icono n={no ? 'reloj' : 'hecho'} t={18} /></i><span className="crece">{m.texto}</span><small>{no ? 'Sigue pendiente' : 'Resuelto'}</small></button> })}{v.dicho === false && <p className="tinta2 etiqueta">El técnico no dijo qué quedó resuelto.</p>}</div>}
    {v.otros.map((o, i) => <div className="celda ad-val-h" key={i}><h3 className="subtitulo">{o.quien}, {reloj(o.hora)}</h3>{o.nota && <p>{o.nota}</p>}{[...o.pendientes.map((m) => ({ ...m, no: true })), ...o.resueltos.map((m) => ({ ...m, no: false }))].map((m) => <div className="fila" key={m.id}><b className="crece">{m.texto}</b><span className={`pildora ${m.no ? 'aviso' : 'bien'}`}>{m.no ? 'Pendiente' : 'Resuelto'}</span></div>)}</div>)}
    {v.faltan.length > 0 && <details className="celda ad-val-s"><summary><h3 className="subtitulo crece">{v.faltan.length} sin contestar</h3><Icono n="abajo" t={20} /></summary>{porParte(v.faltan).map(([parte, L]) => <p key={parte}><b>{parte}</b> <span className="tinta2">{L.join(', ')}</span></p>)}</details>}
    {v.averias.length > 0 && <div className="celda ad-val-h"><h3 className="subtitulo">Averías</h3>{v.averias.map((h) => <div className="fila" key={h.id}><SelloNivel n={h.severidad} t={34} /><span className="crece"><b>{h.titulo}</b>{h.nota && <small className="tinta2">{h.nota}</small>}</span><span className={`pildora ${h.queda === 'aqui' ? 'bien' : 'aviso'}`}>{h.queda === 'aqui' ? 'Arreglada' : 'Pendiente'}</span></div>)}</div>}
    {v.fotos.length > 0 && <div className="celda ad-val-f">{v.fotos.map((f) => <a key={f.id} href={f.url} target="_blank" rel="noreferrer"><FotoApi src={f.url} alt={f.rotulo || 'Foto de la visita'} loading="lazy" onError={(e) => { e.currentTarget.hidden = true }} /></a>)}</div>}
    <div className="celda ad-val-salud"><div className="fila"><label className="subtitulo crece" htmlFor="ad-val-s">Salud</label><input id="ad-val-s" className="ad-txt" inputMode="numeric" autoComplete="off" maxLength={6} value={puesta} placeholder="—" aria-invalid={mala} aria-describedby={mala ? 'ad-val-s-m' : undefined} onChange={(e) => { ponSalud(e.target.value); pregunta(false) }} /></div>
      {mala && <p id="ad-val-s-m" className="etiqueta mal-t" role="alert">De 0 a 100, sin decimales</p>}
      {otra && <><p className="etiqueta tinta2 fila"><span className="crece">{v.salud === null ? 'No se calculó ninguna' : `La calculada es ${num(v.salud, 0)}`}</span><button type="button" className="bt chico tono" onClick={() => { ponSalud(v.salud === null ? '' : String(Math.round(v.salud))); explica('') }}>Volver a ella</button></p><label className="cl-c"><span>Por qué la cambias</span><input className="ad-txt" value={porque} maxLength={300} onChange={(e) => explica(e.target.value)} /></label></>}</div>
    <div className="celda ad-val-r"><label className="subtitulo" htmlFor="ad-val-r">Lo que lee el cliente</label><textarea id="ad-val-r" className="ad-txt" rows={5} value={texto} onChange={(e) => escribir(e.target.value)} />
      {seguro ? <><p className="etiqueta">El cliente la recibe ahora y ya no se puede corregir.</p><div className="fila"><button type="button" className="bt tono crece" onClick={() => pregunta(false)}>Volver</button><button type="button" className="bt en-sol crece" disabled={va} onClick={() => void publica()}>{va ? 'Publicando' : 'Publicar'}</button></div></> : <button type="button" className="bt en-sol" disabled={!texto.trim() || falta} onClick={() => pregunta(true)}>Publicar al cliente</button>}</div></>
}
