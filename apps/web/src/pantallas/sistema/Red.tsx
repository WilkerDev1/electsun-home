import { createPortal } from 'react-dom'
import { useId, useState, useSyncExternalStore } from 'react'
import { usarQuieto } from '../../contexto'
import { quienAnota } from '../../datos/app.ts'
import { fechaHace } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { anotaRed, enElBreaker, idDe, nombreRed, oyeRed, PARES, reconoce, redDe, SERVICIOS, tipoRed, type Par, type Red, type Servicio } from '../../datos/red.ts'
import { Rango } from '../../graficas/Varias'
import { Icono } from '../../iconos'
import { Grupo } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'

export const useRed = (x: Item) => useSyncExternalStore(oyeRed, () => redDe(x))

/** Las fases como las ve quien mide: cada punta, el neutro en medio y cuánto hay entre ellas. `toca`: el par que se está midiendo. */
export function Fases({ s, toca, alto = 92 }: { s: Servicio; toca?: Par | null; alto?: number }) {
  const { tensionFasesV: f, tensionNeutroV: n } = s, V = 200, H = 104
  const punta = (x: number, y: number, t: string, neutro?: boolean) => <g key={t}><circle cx={x} cy={y} r="12" fill={neutro ? 'var(--celda)' : 'currentColor'} stroke="currentColor" strokeWidth="2.500" /><text x={x} y={y + 4} textAnchor="middle" className="fs-p" fill={neutro ? 'currentColor' : 'var(--celda)'}>{t}</text></g>
  const volt = (x: number, y: number, v: number, par: Par) => <text x={x} y={y} textAnchor="middle" className="fs-v" data-on={toca === par}>{v}</text>, hilo = (d: string, par: Par) => <path key={d} d={d} className="fs-h" data-on={toca === par} />
  return <svg className="fases" viewBox={`0 0 ${V} ${H}`} style={{ height: alto }} aria-hidden>{s.fases === 3
    ? <>{f !== null && <>{hilo('M100 14L38 88', 'll')}{hilo('M38 88H162', 'll')}{hilo('M162 88L100 14', 'll')}{volt(48, 48, f, 'll')}</>}{n !== null && <>{hilo('M100 62V14', 'ln')}{hilo('M100 62L38 88', 'ln')}{hilo('M100 62L162 88', 'ln')}{volt(130, 57, n, 'ln')}{punta(100, 62, 'N', true)}</>}{punta(100, 14, 'L1')}{punta(38, 88, 'L2')}{punta(162, 88, 'L3')}</>
    : f === null ? <>{hilo('M50 58H150', 'ln')}{n !== null && volt(100, 48, n, 'ln')}{punta(50, 58, 'L1')}{punta(150, 58, 'N', true)}</>
    : <>{hilo('M26 70C40 14 160 14 174 70', 'll')}{volt(100, 21, f, 'll')}{n !== null && <>{hilo('M26 70H100', 'ln')}{hilo('M100 70H174', 'ln')}{volt(63, 61, n, 'ln')}{volt(137, 61, n, 'ln')}{punta(100, 70, 'N', true)}</>}{punta(26, 70, 'L1')}{punta(174, 70, 'L2')}</>}</svg>
}
const NUEVA: Servicio = SERVICIOS[0]!.s
/** Lo que se pregunta en la casa: cuál es y, si se midió, cuánto dio. Lo medido no se guarda como red: sirve para no equivocarse. */
function Editor({ x, r, cerrar }: { x: Item; r: Red | null; cerrar: () => void }) {
  const { avisar, papel } = usarQuieto(), ini: Servicio | null = r && { tensionFasesV: r.tensionFasesV, tensionNeutroV: r.tensionNeutroV, fases: r.fases, frecuenciaHz: r.frecuenciaHz }, [e, poner] = useState<Servicio | null>(ini), [otra, abrir] = useState(!!ini && !idDe(ini)), [m, medir] = useState<Record<Par, string>>({ ll: '', ln: '' }), [toca, tocar] = useState<Par | null>(null), id = useId()
  const dio = (p: Par) => { const v = parseFloat(m[p].replace(',', '.')); return Number.isFinite(v) ? v : null }, es = reconoce({ ll: dio('ll'), ln: dio('ln') }), propia = e && !otra ? idDe(e) : null, B = e ? enElBreaker(e) : [], hz = e?.frecuenciaHz ?? 60
  const pares: Par[] = B.length ? B.map((q) => q.par) : ['ll', 'ln'], mal = B.some((q) => { const v = dio(q.par); return v !== null && (v < q.de || v > q.a) }), listo = !!e && (e.tensionFasesV !== null || e.tensionNeutroV !== null)
  const entero = (t: string, a: number, b: number) => { const v = parseInt(t, 10); return v >= a && v <= b ? v : null }
  const guarda = () => { if (!e) return; const d = anotaRed(x, e, quienAnota(papel), avisar); avisar(`Red anotada, ${nombreRed(e)}`, d); cerrar() }
  return <div className="vi-hoja red-e"><h2 className="titular">Red de la casa</h2>
    <div className="red-l" role="radiogroup" aria-label="Tipo de servicio eléctrico">{SERVICIOS.map((q) => <button type="button" role="radio" key={q.id} aria-checked={propia === q.id} onClick={() => { abrir(false); poner({ ...q.s, frecuenciaHz: hz }) }}><Fases s={q.s} alto={74} toca={propia === q.id ? toca : null} /><b>{q.id} V</b><small>{q.nombre}</small>{r?.origen === 'propuesta' && idDe(r) === q.id && <em className="pildora aviso">≈ Lo que mide</em>}</button>)}
      <button type="button" role="radio" className="red-o" aria-checked={otra} onClick={() => { abrir(true); poner(e ?? NUEVA) }}>Otra</button></div>
    {otra && e && <div className="bloque"><div className="celda red-n"><Grupo bajo nombre="Fases" v={String(e.fases)} poner={(v) => poner({ ...e, fases: v === '3' ? 3 : 1 })} de={[['1', 'Una o dos fases'], ['3', 'Tres fases']]} /><div className="dos"><label htmlFor={`${id}f`}><span>Entre fases</span><i><input id={`${id}f`} inputMode="numeric" defaultValue={e.tensionFasesV ?? ''} onChange={(q) => poner({ ...e, tensionFasesV: entero(q.target.value, 100, 600) })} />V</i></label><label htmlFor={`${id}n`}><span>A neutro</span><i><input id={`${id}n`} inputMode="numeric" defaultValue={e.tensionNeutroV ?? ''} onChange={(q) => poner({ ...e, tensionNeutroV: entero(q.target.value, 90, 350) })} />V</i></label></div></div></div>}
    <div className="bloque"><div className="celda red-m"><div className="fila entre"><h3 className="subtitulo">En el breaker de entrada</h3><span className="pildora mal"><Icono n="peligro" t={14} />Con tensión</span></div>
      {pares.map((p) => { const q = B.find((z) => z.par === p), v = dio(p); return <div key={p} className="red-p"><label htmlFor={id + p}>{PARES[p]}</label><i data-mal={!!q && v !== null && (v < q.de || v > q.a)}><input id={id + p} inputMode="decimal" placeholder="—" value={m[p]} onChange={(z) => medir({ ...m, [p]: z.target.value.replace(/[^\d.,]/g, '').slice(0, 5) })} onFocus={() => tocar(p)} onBlur={() => tocar(null)} />V</i>{q && <Rango v={v} a={Math.round(q.nominal * 0.75)} b={Math.round(q.nominal * 1.25)} bueno={[q.de, q.a]} u="V" />}</div> })}
      {es && es !== propia && <button type="button" className="bt chico en-sol" onClick={() => { abrir(false); poner({ ...SERVICIOS.find((q) => q.id === es)!.s, frecuenciaHz: hz }) }}>Con eso es {es} V</button>}
      {mal && !es && <p className="etiqueta mal-t">No cuadra con {e ? nombreRed(e) : 'ninguna'}</p>}</div>
      <div className="celda red-h"><span className="crece">Frecuencia</span><Grupo bajo nombre="Frecuencia" v={String(hz)} poner={(v) => poner({ ...(e ?? NUEVA), frecuenciaHz: v === '50' ? 50 : 60 })} de={[['60', '60 Hz'], ['50', '50 Hz']]} /></div></div>
    <div className="vi-hb"><button type="button" className="bt en-sol crece" disabled={!listo} onClick={guarda}>{!listo ? 'Di cuál es' : r?.origen === 'propuesta' && ini && idDe(ini) === idDe(e!) ? `Confirmar ${nombreRed(e!)}` : `Anotar ${nombreRed(e!)}`}</button></div></div>
}
/** La red en la ficha de «La calle»: lo anotado y por quién, lo que se propone para confirmar, o que falta. */
export function RedDeCasa({ x }: { x: Item }) {
  const r = useRed(x), { ancha, avisar, papel } = usarQuieto(), [abierta, abrir] = useState(false), prop = r?.origen === 'propuesta'
  const confirma = () => { const d = anotaRed(x, { tensionFasesV: r!.tensionFasesV, tensionNeutroV: r!.tensionNeutroV, fases: r!.fases, frecuenciaHz: r!.frecuenciaHz }, quienAnota(papel), avisar); avisar(`Red confirmada, ${nombreRed(r!)}`, d) }
  return <><div className="bloque"><div className={`celda red ${prop ? 'dudosa' : r ? '' : 'falta'}`}>
    {r ? <Fases s={r} alto={86} /> : <svg className="fases" viewBox="0 0 200 104" style={{ height: 86 }} aria-hidden><path d="M26 70H174M26 70C40 14 160 14 174 70" className="fs-h" /><circle cx="26" cy="70" r="12" className="fs-x" /><circle cx="100" cy="70" r="12" className="fs-x" /><circle cx="174" cy="70" r="12" className="fs-x" /></svg>}
    <div className="red-t"><b className="titular">{r ? `${prop ? '≈ ' : ''}${nombreRed(r)}` : 'Red sin anotar'}</b><p className="etiqueta tinta2">{r ? `${tipoRed(r)}, ${r.frecuenciaHz} Hz` : 'La tensión no se puede juzgar'}</p>{r && !prop && r.anotadaPor && <p className="etiqueta tinta2">{r.anotadaPor}{r.hace !== null && `, ${r.hace ? fechaHace(r.hace) : 'hoy'}`}</p>}{prop && <span className="pildora aviso">Sin confirmar</span>}</div></div>
    {prop && r.duda && <p className="celda red-d etiqueta">{r.duda}</p>}
    <div className="celda red-b">{prop && <button type="button" className="bt chico en-sol crece" onClick={confirma}><Icono n="hecho" t={18} />Confirmar</button>}<button type="button" className={`bt chico crece ${r ? 'tono' : 'en-sol'}`} onClick={() => abrir(true)}>{prop ? 'Medir o cambiar' : r ? 'Cambiar' : 'Anotar'}</button></div></div>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} entera lado={ancha ? 'der' : 'abajo'} nombre="Red de la casa" clase="red-c"><Editor x={x} r={r} cerrar={() => abrir(false)} /></Capa>, document.body)}</>
}
