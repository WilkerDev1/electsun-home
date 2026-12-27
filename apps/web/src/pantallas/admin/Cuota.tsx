/** El cobro del plan, para la oficina: si se apunta solo, si el cliente puede pararlo y lo que falta por apuntar. */
import { useEffect, useId, useState } from 'react'
import { usar } from '../../contexto'
import { cuando, itemDe } from '../../datos/negocio.ts'
import { apuntaCuota, cuotaDe, guardaCuota, porApuntar, type CambioCuota, type CuotaC, type PeriodoC } from '../../datos/plan.ts'
import { Icono } from '../../iconos'
import { rd } from './comun'

const elDia = (d: number) => { const t = cuando(d).toLowerCase(); return /^(hoy|mañana|ayer)$/.test(t) ? t : `el ${t}` }
const PUEDE: [boolean | null, string][] = [[true, 'Sí'], [false, 'No'], [null, 'Sin anotar']]

/** Un período empezado sin cobro. Apuntarlo no se deshace: se pregunta antes. */
function Periodo({ p, casa }: { p: PeriodoC; casa?: boolean }) {
  const { avisar } = usar(), [pide, pedir] = useState(false), [va, ir] = useState(false)
  const apunta = async () => { ir(true); const mal = await apuntaCuota(p); ir(false); pedir(false); avisar(mal ?? `${rd(p.total, p.moneda)} por cobrar a ${itemDe(p.sistema).nombre}`) }
  return <li className="ad-pa"><span className="crece"><b>{casa ? itemDe(p.sistema).nombre : p.concepto}</b><small className="tinta2">{casa ? `${p.concepto}, ` : ''}{rd(p.total, p.moneda)}</small></span>
    {pide ? <span className="fila ad-pa-b"><button type="button" className="bt chico tono" disabled={va} onClick={() => pedir(false)}>Volver</button><button type="button" className="bt chico en-sol" aria-busy={va} disabled={va} onClick={() => void apunta()}>Sí, apuntar</button></span>
      : <button type="button" className="bt chico tono" onClick={() => pedir(true)}>Apuntar cobro</button>}</li>
}

/** En Cobros: lo que falta por apuntar en todos los planes. Sin nada, no está. */
export function PorApuntar() {
  usar(); const L = porApuntar(), [todos, ver] = useState(false); if (!L.length) return null
  return <div className="bloque"><div className="celda ad-pa-c"><h2 className="subtitulo">{L.length === 1 ? 'Un cobro sin apuntar' : `${L.length} cobros sin apuntar`}</h2><ul>{(todos ? L : L.slice(0, 3)).map((p) => <Periodo key={p.sistema + p.desde} p={p} casa />)}</ul>{L.length > 3 && <button type="button" className="bt chico tono" onClick={() => ver(!todos)}>{todos ? 'Ver menos' : `Ver los ${L.length}`}</button>}</div></div>
}

/** En el contrato de un sistema. */
export function CuotaPlan({ sistema }: { sistema: string }) {
  usar(); const q = cuotaDe(sistema)
  return q ? <Cuota key={sistema} sistema={sistema} q={q} /> : <p className="celda etiqueta tinta2">Sin cuota anotada</p>
}
function Cuota({ sistema, q }: { sistema: string; q: CuotaC }) {
  const { avisar } = usar(), [va, ir] = useState(false), [enciende, pedir] = useState(false), idHasta = useId()
  // Lo que se está escribiendo del compromiso. `no`: se tocó «No» y aún falta decir por qué o hasta cuándo.
  const [no, ponerNo] = useState(q.cancelable === false), [hasta, escribirHasta] = useState(q.hasta), [motivo, escribirMotivo] = useState(q.motivo)
  useEffect(() => { ponerNo(q.cancelable === false); escribirHasta(q.hasta); escribirMotivo(q.motivo) }, [q.cancelable, q.hasta, q.motivo])
  const guarda = async (x: CambioCuota, bien: string) => { if (va) return; ir(true); const mal = await guardaCuota(sistema, x); ir(false); pedir(false); avisar(mal ?? bien) }
  const alterna = () => (q.automatica ? void guarda({ automatica: false }, 'Ya no se apunta solo') : q.parado ? pedir(true) : void guarda({ automatica: true }, 'Se apunta solo'))
  const elige = (v: boolean | null) => { if (v === false) return ponerNo(true); ponerNo(false); if (v !== q.cancelable) void guarda({ cancelable: v }, 'Guardado') }
  const cambiado = no && (q.cancelable !== false || hasta !== q.hasta || motivo.trim() !== q.motivo)
  return <><div className="celda ad-cu"><div className="fila entre"><h3 className="subtitulo">Cuota</h3><b className="n">{rd(q.total, q.moneda)} {q.cada}</b></div>
    <div className="mas-m"><button type="button" role="switch" aria-checked={q.automatica} disabled={va} onClick={alterna}><Icono n="billete" /><span className="crece">Apuntar cada cobro solo</span><i /></button></div>
    <p className="etiqueta tinta2">Queda pendiente de pago: no se le saca dinero a nadie{q.automatica && q.proximo !== null ? `. El próximo, ${elDia(q.proximo)}` : ''}</p>
    {q.parado && <p className="pildora aviso"><Icono n="alerta" t={14} />{q.parado.quien} lo paró {elDia(q.parado.dia)}</p>}
    {enciende && <div className="ad-can"><b className="subtitulo">El cliente lo paró. ¿Volver a encenderlo?</b><div className="fila"><button type="button" className="bt chico tono crece" onClick={() => pedir(false)}>Volver</button><button type="button" className="bt chico en-sol crece" disabled={va} onClick={() => void guarda({ automatica: true, reactivar: true }, 'Se apunta solo')}>Sí, encender</button></div></div>}
    <p className="etiqueta tinta2">¿El cliente puede pararlo?</p>
    <div className="ad-chips" role="radiogroup" aria-label="El cliente puede pararlo">{PUEDE.map(([v, t]) => <button type="button" role="radio" key={t} aria-checked={no ? v === false : v === q.cancelable} disabled={va} onClick={() => elige(v)}>{t}</button>)}</div>
    {no && <form className="ad-cu-no" onSubmit={(e) => { e.preventDefault(); void guarda({ cancelable: false, hasta, motivo }, 'Guardado') }}><label htmlFor={idHasta}>Comprometido hasta</label><input id={idHasta} type="date" className="ad-txt" value={hasta} onChange={(e) => escribirHasta(e.target.value)} /><input className="ad-txt" value={motivo} maxLength={300} placeholder="Por qué" aria-label="Por qué" onChange={(e) => escribirMotivo(e.target.value)} />
      <p className="etiqueta tinta2"><Icono n="alerta" t={14} /> El cliente lee este motivo</p>
      {cambiado && <button type="submit" className="bt chico en-sol" disabled={va || (!hasta && !motivo.trim())}>{!hasta && !motivo.trim() ? 'Falta el motivo o la fecha' : 'Guardar'}</button>}</form>}
    </div>
    {q.sinCobro.length > 0 && <div className="celda ad-pa-c"><h3 className="subtitulo">Sin apuntar</h3><ul>{q.sinCobro.map((p) => <Periodo key={p.desde} p={p} />)}</ul></div>}</>
}
