/** El cobro del plan, para la oficina: cuánto es, si se apunta solo, si el cliente puede pararlo y lo que falta por apuntar. */
import { useEffect, useId, useState } from 'react'
import { usar } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { cuando, itemDe } from '../../datos/negocio.ts'
import { aceptadasSinCobro, apuntaAceptada, apuntaCuota, apuntadosDe, type AceptadaC, condicionesDe, creaPlan, cuotaDe, fechasDePlan, guardaCondiciones, guardaCuota, porApuntar, type CambioCuota, type Condiciones, type CuotaC, type PeriodoC } from '../../datos/plan.ts'
import { Icono } from '../../iconos'
import { rd } from './comun'

const elDia = (d: number) => { const t = cuando(d).toLowerCase(); return /^(hoy|mañana|ayer)$/.test(t) ? t : `el ${t}` }
const PUEDE: [boolean | null, string][] = [[true, 'Sí'], [false, 'No'], [null, 'Sin anotar']]
const CADAS: [Condiciones['cada'], string][] = [['mes', 'Mes'], ['trimestre', 'Trimestre'], ['semestre', 'Semestre'], ['anio', 'Año']]
const MONEDAS: [Condiciones['moneda'], string][] = [['DOP', 'RD$'], ['USD', 'US$']]
const fechaLarga = (iso: string) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso))

function Chips<T extends string>({ nombre, de, v, poner }: { nombre: string; de: [T, string][]; v: T; poner: (v: T) => void }) {
  return <div className="ad-chips" role="radiogroup" aria-label={nombre}>{de.map(([k, t]) => <button type="button" role="radio" key={k} aria-checked={k === v} onClick={() => poner(k)}>{t}</button>)}</div>
}
/** Anotar, cambiar o quitar la cuota. Lo que ya está apuntado no se toca: se dice antes de guardar. */
function Editar({ sistema, cerrar }: { sistema: string; cerrar: () => void }) {
  const { avisar } = usar(), antes = condicionesDe(sistema), apuntados = antes ? apuntadosDe(sistema) : 0, idImporte = useId(), idDesde = useId()
  const [importe, escribir] = useState(antes ? String(antes.total) : ''), [moneda, ponerMoneda] = useState<Condiciones['moneda']>(antes?.moneda ?? 'DOP'), [cada, ponerCada] = useState<Condiciones['cada']>(antes?.cada ?? 'mes'), [desde, ponerDesde] = useState(antes?.desde ?? '')
  const [pregunta, preguntar] = useState<'cambiar' | 'quitar' | null>(null), [va, ir] = useState(false)
  const total = Math.round(Number(importe) * 100) / 100, bien = total > 0 && total <= 1e8, otraFecha = !!desde && desde !== antes?.desde
  const cambiado = !antes || total !== antes.total || moneda !== antes.moneda || cada !== antes.cada || otraFecha
  const guarda = async (x: Condiciones | null, dicho: string) => { if (va) return; ir(true); const mal = await guardaCondiciones(sistema, x); ir(false); avisar(mal ?? dicho); if (!mal) cerrar() }
  const envia = () => { if (!bien || !cambiado || apuntados === null) return; if (apuntados > 0 && pregunta !== 'cambiar') return preguntar('cambiar'); void guarda({ total, moneda, cada, desde }, 'Cuota guardada') }
  return <form className="ad-cu-f" noValidate onSubmit={(e) => { e.preventDefault(); envia() }}><h3 className="subtitulo">Cuota</h3>
    <label htmlFor={idImporte}>Importe de cada cobro</label><div className="ad-cu-i"><input id={idImporte} className="ad-txt" type="number" inputMode="decimal" min="0" step="0.01" value={importe} onChange={(e) => { escribir(e.target.value); preguntar(null) }} /><Chips nombre="Moneda" de={MONEDAS} v={moneda} poner={(v) => { ponerMoneda(v); preguntar(null) }} /></div>
    <label>Cada</label><Chips nombre="Cada cuánto" de={CADAS} v={cada} poner={(v) => { ponerCada(v); preguntar(null) }} />
    <label htmlFor={idDesde}>{antes ? 'Desde' : 'Desde (vacío: este mes)'}</label><input id={idDesde} type="date" className="ad-txt" value={desde} onChange={(e) => { ponerDesde(e.target.value); preguntar(null) }} />
    {pregunta === 'cambiar' && <div className="ad-can" role="alert"><b className="subtitulo">{apuntados === 1 ? 'Ya hay un cobro apuntado' : `Ya hay ${apuntados} cobros apuntados`}</b><p className="etiqueta">{apuntados === 1 ? 'Ese no cambia' : 'Esos no cambian'}. {otraFecha ? `Lo nuevo rige desde el ${fechaLarga(desde)}; lo que falte por apuntar de antes de ese día sigue como estaba.` : 'Lo que falta por apuntar, incluido el período en curso, sigue como estaba.'}</p></div>}
    {pregunta === 'quitar' ? <div className="ad-can"><b className="subtitulo">¿Quitar la cuota?</b><p className="etiqueta">Lo apuntado se queda. Lo que faltaba por apuntar se borra.</p><div className="fila"><button type="button" className="bt chico tono crece" onClick={() => preguntar(null)}>Volver</button><button type="button" className="bt chico ad-roja crece" disabled={va} onClick={() => void guarda(null, 'Cuota quitada')}>Sí, quitar</button></div></div>
      : <div className="fila"><button type="button" className="bt chico tono crece" onClick={cerrar}>{cambiado && antes ? 'No cambiar' : 'Volver'}</button><button type="submit" className="bt chico en-sol crece" aria-busy={va} disabled={va || !bien || !cambiado || apuntados === null}>{!bien ? 'Falta el importe' : apuntados === null ? 'Comprobando' : pregunta === 'cambiar' ? 'Sí, cambiar' : 'Guardar'}</button></div>}
    {antes && pregunta !== 'quitar' && <button type="button" className="bt chico tono ad-cu-q" onClick={() => preguntar('quitar')}><Icono n="cerrar" t={16} />Quitar la cuota</button>}
  </form>
}

/** Un período empezado sin cobro. Apuntarlo no se deshace: se pregunta antes. */
function Periodo({ p, casa }: { p: PeriodoC; casa?: boolean }) {
  const { avisar } = usar(), [pide, pedir] = useState(false), [va, ir] = useState(false)
  const apunta = async () => { ir(true); const mal = await apuntaCuota(p); ir(false); pedir(false); avisar(mal ?? `${rd(p.total, p.moneda)} por cobrar a ${itemDe(p.sistema).nombre}`) }
  return <li className="ad-pa"><span className="crece"><b>{casa ? itemDe(p.sistema).nombre : p.concepto}</b><small className="tinta2">{casa ? `${p.concepto}, ` : ''}{rd(p.total, p.moneda)}</small></span>
    {pide ? <span className="fila ad-pa-b"><button type="button" className="bt chico tono" disabled={va} onClick={() => pedir(false)}>Volver</button><button type="button" className="bt chico en-sol" aria-busy={va} disabled={va} onClick={() => void apunta()}>Sí, apuntar</button></span>
      : <button type="button" className="bt chico tono" onClick={() => pedir(true)}>Apuntar cobro</button>}</li>
}

/** Una cotización aceptada que se quedó sin cobro. */
function Aceptada({ q }: { q: AceptadaC }) {
  const { avisar } = usar(), [pide, pedir] = useState(false), [va, ir] = useState(false)
  const apunta = async () => { ir(true); const mal = await apuntaAceptada(q); ir(false); pedir(false); avisar(mal ?? (q.cubierto ? `${q.numero} apuntada, sin cobrar` : `${rd(q.total, q.moneda)} por cobrar a ${itemDe(q.sistema).nombre}`)) }
  return <li className="ad-pa"><span className="crece"><b>{itemDe(q.sistema).nombre}</b><small className="tinta2">{q.concepto}, {q.cubierto ? 'cubierta' : rd(q.total, q.moneda)}</small></span>
    {pide ? <span className="fila ad-pa-b"><button type="button" className="bt chico tono" disabled={va} onClick={() => pedir(false)}>Volver</button><button type="button" className="bt chico en-sol" aria-busy={va} disabled={va} onClick={() => void apunta()}>Sí, apuntar</button></span>
      : <button type="button" className="bt chico tono" onClick={() => pedir(true)}>Apuntar cobro</button>}</li>
}
/** En Cobros: lo que falta por apuntar, de planes y de cotizaciones aceptadas. Sin nada, no está. */
export function PorApuntar() {
  usar(); const L = [...aceptadasSinCobro().map((q) => <Aceptada key={q.id} q={q} />), ...porApuntar().map((p) => <Periodo key={p.sistema + p.desde} p={p} casa />)], [todos, ver] = useState(false); if (!L.length) return null
  return <div className="bloque"><div className="celda ad-pa-c"><h2 className="subtitulo">{L.length === 1 ? 'Un cobro sin apuntar' : `${L.length} cobros sin apuntar`}</h2><ul>{todos ? L : L.slice(0, 3)}</ul>{L.length > 3 && <button type="button" className="bt chico tono" onClick={() => ver(!todos)}>{todos ? 'Ver menos' : `Ver los ${L.length}`}</button>}</div></div>
}

const SI_NO: ['si' | 'no', string][] = [['si', 'Sí'], ['no', 'No']]
/** Un plan para un sistema que no tiene: las condiciones y, si se quiere, la cuota. */
export function PlanNuevoForm({ sistema, cerrar, hecho = cerrar }: { sistema: string; cerrar: () => void; /** Ya se creó. */ hecho?: () => void }) {
  const { avisar } = usar(), [fechas] = useState(fechasDePlan), id = useId()
  const [nombre, llamar] = useState('Plan Cuidado'), [desde, ponerDesde] = useState(fechas.desde), [vence, ponerVence] = useState(fechas.vence), [visitas, ponerVisitas] = useState(''), [cubre, ponerCubre] = useState<'si' | 'no' | ''>('')
  const [conCuota, ponerConCuota] = useState(false), [importe, escribir] = useState(''), [moneda, ponerMoneda] = useState<Condiciones['moneda']>('DOP'), [cada, ponerCada] = useState<Condiciones['cada']>('mes'), [primero, ponerPrimero] = useState(''), [va, ir] = useState(false)
  const total = Math.round(Number(importe) * 100) / 100, n = visitas === '' ? null : Number(visitas)
  const falta = nombre.trim().length < 2 ? 'Falta el nombre' : !desde || !vence ? 'Faltan las fechas' : vence <= desde ? 'Revisa las fechas' : n !== null && !(Number.isInteger(n) && n >= 0 && n <= 100) ? 'Visitas: de 0 a 100' : !cubre ? 'Falta si lo cubre' : conCuota && !(total > 0 && total <= 1e8) ? 'Falta el importe' : null
  const envia = async () => { if (falta || va) return; ir(true); const mal = await creaPlan(sistema, { nombre, desde, vence, visitas: n, cubre: cubre === 'si', cuota: conCuota ? { total, moneda, cada, desde: primero } : null }); ir(false); avisar(mal ?? 'Plan creado'); if (!mal) hecho() }
  return <form className="ad-cu-f" noValidate onSubmit={(e) => { e.preventDefault(); void envia() }}><h3 className="subtitulo">Plan nuevo</h3>
    <label htmlFor={`${id}n`}>Nombre</label><input id={`${id}n`} className="ad-txt" maxLength={120} value={nombre} onChange={(e) => llamar(e.target.value)} />
    <div className="ad-cu-d"><label htmlFor={`${id}d`}>Desde<input id={`${id}d`} type="date" className="ad-txt" value={desde} onChange={(e) => ponerDesde(e.target.value)} /></label><label htmlFor={`${id}v`}>Vence<input id={`${id}v`} type="date" className="ad-txt" value={vence} onChange={(e) => ponerVence(e.target.value)} /></label></div>
    <label htmlFor={`${id}x`}>Visitas incluidas</label><input id={`${id}x`} type="number" inputMode="numeric" min="0" max="100" className="ad-txt" placeholder="Sin anotar" value={visitas} onChange={(e) => ponerVisitas(e.target.value)} />
    <label>¿Cubre el mantenimiento?</label><Chips nombre="Cubre el mantenimiento" de={SI_NO} v={cubre as 'si' | 'no'} poner={ponerCubre} />
    {encendida('cobros') && <div className="mas-m"><button type="button" role="switch" aria-checked={conCuota} onClick={() => ponerConCuota(!conCuota)}><Icono n="billete" /><span className="crece">Con cuota</span><i /></button></div>}
    {conCuota && <><label htmlFor={`${id}i`}>Importe de cada cobro</label><div className="ad-cu-i"><input id={`${id}i`} className="ad-txt" type="number" inputMode="decimal" min="0" step="0.01" value={importe} onChange={(e) => escribir(e.target.value)} /><Chips nombre="Moneda" de={MONEDAS} v={moneda} poner={ponerMoneda} /></div>
      <label>Cada</label><Chips nombre="Cada cuánto" de={CADAS} v={cada} poner={ponerCada} />
      <label htmlFor={`${id}p`}>Cobrar desde (vacío: este mes)</label><input id={`${id}p`} type="date" className="ad-txt" value={primero} onChange={(e) => ponerPrimero(e.target.value)} /></>}
    <div className="fila"><button type="button" className="bt chico tono crece" onClick={cerrar}>Volver</button><button type="submit" className="bt chico en-sol crece" aria-busy={va} disabled={va || !!falta}>{falta ?? 'Crear plan'}</button></div>
  </form>
}

/** En el contrato de un sistema. */
export const CuotaPlan = ({ sistema }: { sistema: string }) => <Plan key={sistema} sistema={sistema} />
function Plan({ sistema }: { sistema: string }) {
  usar(); const q = cuotaDe(sistema), [edita, editar] = useState(false)
  if (edita) return <div className="celda ad-cu"><Editar sistema={sistema} cerrar={() => editar(false)} /></div>
  if (q) return <Cuota sistema={sistema} q={q} editar={() => editar(true)} />
  // Con cuota anotada y aún sin cómo se cobra, no se ofrece anotar otra encima.
  return condicionesDe(sistema) || !encendida('cobros') ? null : <div className="celda ad-cu"><button type="button" className="bt chico tono" onClick={() => editar(true)}><Icono n="mas" t={18} />Anotar cuota</button></div>
}
function Cuota({ sistema, q, editar }: { sistema: string; q: CuotaC; editar: () => void }) {
  const { avisar } = usar(), [va, ir] = useState(false), [enciende, pedir] = useState(false), idHasta = useId()
  // Lo que se está escribiendo del compromiso. `no`: se tocó «No» y aún falta decir por qué o hasta cuándo.
  const [no, ponerNo] = useState(q.cancelable === false), [hasta, escribirHasta] = useState(q.hasta), [motivo, escribirMotivo] = useState(q.motivo)
  useEffect(() => { ponerNo(q.cancelable === false); escribirHasta(q.hasta); escribirMotivo(q.motivo) }, [q.cancelable, q.hasta, q.motivo])
  const guarda = async (x: CambioCuota, bien: string) => { if (va) return; ir(true); const mal = await guardaCuota(sistema, x); ir(false); pedir(false); avisar(mal ?? bien) }
  const alterna = () => (q.automatica ? void guarda({ automatica: false }, 'Ya no se apunta solo') : q.parado ? pedir(true) : void guarda({ automatica: true }, 'Se apunta solo'))
  const elige = (v: boolean | null) => { if (v === false) return ponerNo(true); ponerNo(false); if (v !== q.cancelable) void guarda({ cancelable: v }, 'Guardado') }
  const cambiado = no && (q.cancelable !== false || hasta !== q.hasta || motivo.trim() !== q.motivo)
  return <><div className="celda ad-cu"><div className="fila entre"><h3 className="subtitulo">Cuota</h3><button type="button" className="bt chico tono" onClick={editar}>Cambiar</button></div>
    <b className="cifra-s">{rd(q.total, q.moneda)} {q.cada}</b>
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
