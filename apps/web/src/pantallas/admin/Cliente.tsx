import { marcable } from '../../telefono.ts'
import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { encendida } from '../../datos/funciones.ts'
import { falloFichaCliente, fichaDeCliente, mesDe, refresca, type Contacto, type Cuenta, type FichaCliente, type Marca, type SistemaCliente } from '../../datos/clientes.ts'
import { nombreEstado, NOMBRE_ESTADO, vivoDe } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { fecha, NOMBRE_COTIZACION, NOMBRE_SOLICITUD, tramoDe, type EstadoCotizacion } from '../../datos/negocio.ts'
import { Linea } from '../../graficas/Linea'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Carga, Cifra, Insignia, Llena } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { AroSalud, VistaItem } from '../tecnico'
import { Dinero, enDias, rd, Total, useNegocio, useOficina, verVisita } from './comun'
import { edadDe } from '../../edad'
import { ACCESO, Hablar, ListaPendiente, Mosaico, useHaz } from './Clientes'
import { abreAcceso, abreCliente, HojasCliente } from './ClienteHojas'
import { abreCotizar } from './CotizarHoja'
import { abreInforme } from '../cerrada/Cerrada'
import { MesesDinero } from './piezas'
import { DE_VISITA } from './Validar'

/** La ficha de un cliente: todo lo suyo en una página. Los datos llegan hechos en un solo objeto; aquí solo se pintan. */
export function Cliente() {
  const c = usar(), { ancha, ver, ir, ahora, ponerMenu } = c, S = useNegocio(), id = ver.de ?? '', F = useMemo(() => fichaDeCliente(id, S, rd), [id, S, ahora]) // eslint-disable-line
  const volver = () => (history.length > 1 && history.state !== null ? history.back() : ir({ id: 'clientes' }))
  const nombre = F?.nombre ?? 'Cliente', corregir = F && <BotonIcono n="personalizar" nombre="Corregir sus datos" chico claro onClick={() => abreCliente(F.id)} />
  const cuerpo = F ? <Cuerpo F={F} /> : <div className="bloque"><div className="celda ad-nada">{falloFichaCliente(id) ? <p className="tinta2">{falloFichaCliente(id)}</p> : <Carga />}</div></div>
  if (ancha) return <><Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver a la lista" onClick={volver} /><span className="migas-n quieta">{F && <Mosaico ids={F.sistemas.map((q) => q.id)} nombre={F.nombre} />}<b>{nombre}</b></span>{corregir}</span>} barra={F && F.sistemas.length > 0 ? <button type="button" className="bt chico tono" onClick={() => ir({ id: 'alta', de: F.id })}><Icono n="mas" t={18} />Otro sistema</button> : undefined}>{cuerpo}</Escritorio><HojasCliente /></>
  const t = F && marcable(F.contactos[0]!.telefono)
  return <div className="adm-m cl-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><h1 className={`titular ${nombre.length > 12 ? 'largo' : 'corta'}`}>{nombre}</h1>{t && <a className="ic" href={`tel:+${t}`} aria-label={`Llamar a ${F!.contactos[0]!.nombre}`}><Icono n="telefono" /></a>}{corregir}<BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className="cl-mc">{cuerpo}</main><HojasCliente /></div>
}
/** Lo que mide un cuaderno de `n` filas, y las filas que caben en un alto. */
const papel = (n: number, mas = false) => 74 + n * 57 + (mas ? 40 : 0), caben = (alto: number) => Math.floor((alto - 114) / 57)
function Cuerpo({ F }: { F: FichaCliente }) {
  const c = usar(), haz = useHaz(F.id), hay = F.sistemas.length > 0
  const abre = (m: Marca) => { if (!m.abre) return; if (m.abre.id === 'visita') abreVisita(c, F, m.abre.de!); else c.ir(m.abre) }
  // Las tres columnas miden lo suyo: las dos de papeles enseñan las filas que quepan al lado del dinero y los contratos.
  const alto = Math.max(1, F.cuentas.length) * 334 + papel(F.sistemas.length)
  // Las columnas con algo que enseñar. Sin nada de negocio, las visitas y las solicitudes se reparten las dos.
  const cobros = encendida('cobros'), cotiza = encendida('cotizaciones'), planes = encendida('planes')
  const visitas = <Visitas key="visitas" F={F} tope={Math.max(6, caben(alto - (cotiza ? 12 + papel(Math.max(1, Math.min(5, F.cotizaciones.length)), F.cotizaciones.length > 5) : 0)))} />
  const dinero = [...(cobros ? F.cuentas.map((k) => <CuentaC key={k.moneda} k={k} />) : []), ...(hay && planes ? [<Planes key="planes" F={F} />] : [])]
  const columnas = [
    ...(dinero.length ? [dinero] : []),
    ...(cobros ? [<Facturas key="facturas" F={F} tope={Math.max(6, caben(alto))} />] : []),
    ...(cotiza || cobros || planes ? [<Fragment key="papeles">{cotiza && <Cotizaciones F={F} />}{visitas}<Solicitudes F={F} /></Fragment>] : [visitas, <Solicitudes key="solicitudes" F={F} />]),
  ]
  return <div className="cl-f" data-n={Math.min(5, F.sistemas.length)}>
    <Sistemas F={F} /><Contactos F={F} />
    <section className="bloque cl-a-pen" aria-label="Por hacer"><div className="celda"><div className="cabeza"><Insignia n="alerta" de="galleta6" a="galleta9" t={36} /><h2>Por hacer</h2>{F.P.length > 0 && <span className="cifra-s"><Cifra v={F.P.length} dec={0} /></span>}</div>{F.P.length ? <ListaPendiente P={F.P} haz={haz} /> : <p className="b-nada"><Icono n="hecho" t={26} />Nada por hacer</p>}</div></section>
    {hay && <section className="bloque cl-a-lin" aria-label="El año"><Linea titulo="El año" L={F.linea} abrir={abre} vista={(q) => q.x && <span className="fil-v"><VistaItem x={q.x} zoom={1.4} ancho={360} /></span>} /></section>}
    <div className="cl-cols">{columnas.map((q, i) => <div key={i}>{q}</div>)}</div>
  </div>
}
const abreVisita = (c: ReturnType<typeof usar>, F: FichaCliente, id: string) => {
  const v = F.visitas.find((q) => q.id === id); if (!v) return
  if (v.estado === 'validar') c.ir({ id: 'solicitudes', de: DE_VISITA + id }); else if (v.estado === 'programada') verVisita(c, id); else if (v.estado === 'cerrada') abreInforme(id); else c.verSistema(v.sistema)
}

// ── Sus sistemas ──
const tonoE = (x: SistemaCliente['x']) => (x.estado === 'aviso' || x.estado === 'sinluz' ? 'aviso' : x.estado === 'sindatos' ? 'gris' : 'mal')
const proxima = (q: SistemaCliente) => (q.proxima ? (q.proxima.dia === 0 ? 'Hoy' : fecha(q.proxima.dia)) : '—')
const plan = (q: SistemaCliente) => (q.contrato ? (q.contrato.vence < 0 ? `venció ${fecha(q.contrato.vence)}` : `hasta ${fecha(q.contrato.vence)}`) : 'Sin plan')
function Sistemas({ F }: { F: FichaCliente }) {
  const { verSistema, ancha, ahora, ir } = usar(), uno = F.sistemas.length === 1 ? F.sistemas[0]! : null
  if (uno) { const { x } = uno, v = vivoDe(x, ahora); return <section className="bloque cl-a-sis cl-uno" aria-label="Su sistema"><button type="button" className="celda cl-uno-v" data-escena={x.id} aria-label={`Abrir la ficha de ${x.nombre}`} onClick={(e) => verSistema(x.id, e.currentTarget)}><VistaItem x={x} zoom={0.92} ancho={1080} /><span className="cl-uno-t"><b className="titular">{x.nombre}</b><small>{[x.sector, x.provincia].filter(Boolean).join(', ')}</small>{x.estado !== 'bien' && <span className={`pildora ${tonoE(x)}`}>{x.asunto ?? NOMBRE_ESTADO[x.estado]}</span>}</span><span className="cl-uno-i"><Icono n="diagonal" t={20} /></span></button>
    <div className="cl-uno-d"><div className="celda dato"><span className="cifra-m"><Cifra v={v.pv} u="kW" /></span><span className="etiqueta tinta2">ahora{Number.isFinite(x.kwp) ? `, de ${num(x.kwp, 1)} kWp` : ''}</span></div><div className="celda dato"><span className="cifra-m"><Cifra v={v.hoy} dec={0} u="kWh" /></span><span className="etiqueta tinta2">hoy</span></div><div className="celda dato fila-s"><AroSalud v={x.salud} /><span className="etiqueta tinta2">salud</span></div><div className="celda dato"><span className="cifra-m"><Cifra v={x.planta.bateriaKwh > 0 ? v.soc : v.rinde === null ? null : v.rinde * 100} dec={0} u="%" /></span><span className="etiqueta tinta2">{x.planta.bateriaKwh > 0 ? 'batería' : 'de lo posible, hoy'}</span></div><div className="celda dato"><b className="cifra-s">{proxima(uno)}</b><span className="etiqueta tinta2">próxima visita</span></div>{encendida('planes') && <div className={`celda dato ${uno.contrato && uno.contrato.vence <= 30 ? 'sol' : ''}`}><b className="cifra-s">{uno.contrato ? fecha(uno.contrato.vence) : 'Sin plan'}</b><span className="etiqueta tinta2">{uno.contrato ? `${uno.contrato.vence < 0 ? 'venció el plan' : 'vence el plan'}${Number.isFinite(uno.contrato.cuota) ? `, ${rd(uno.contrato.cuota, uno.contrato.moneda)} al mes` : ''}` : 'plan de cuidado'}</span></div>}</div></section> }
  if (F.sistemas.length) return <section className="bloque cl-a-sis cl-var" aria-label="Sus sistemas" style={{ ['--n' as string]: Math.min(5, F.sistemas.length) }}>{F.sistemas.map((q) => { const { x } = q, v = vivoDe(x, ahora); return <button type="button" key={x.id} className="celda cl-si" onClick={(e) => verSistema(x.id, e.currentTarget.querySelector('[data-escena]'))}><span className="cl-si-v" data-escena={x.id}><VistaItem x={x} zoom={!ancha ? 1 : F.sistemas.length > 3 ? 1.75 : F.sistemas.length > 2 ? 1.3 : 1} ancho={720} />{x.estado !== 'bien' && <span className={`pildora ${tonoE(x)}`}>{x.asunto ?? nombreEstado(x)}</span>}</span><span className="cl-si-t"><b className="subtitulo corta">{x.nombre}</b><small className="tinta2 corta">{x.sector}</small><span className="fila entre"><span className="cifra-m"><Cifra v={v.pv} u="kW" /></span>{x.planta.bateriaKwh > 0 && <span className="fila etiqueta" style={{ gap: 4 }}><Icono n="bateria" t={17} />{v.soc === null ? '—' : `${num(v.soc, 0)} %`}</span>}</span><span className="cl-si-p"><Icono n="llave" t={15} />{proxima(q)}</span>{encendida('planes') && <span className={`cl-si-p ${!q.contrato ? 'tinta2' : q.contrato.vence <= 30 ? 'ad-ojo' : ''}`}><Icono n="documento" t={15} />{plan(q)}</span>}</span></button> })}</section>
  return <section className="bloque cl-a-sis" aria-label="Su sistema"><div className="celda cl-sinsis"><Insignia n="casa" de="galleta9" a="flor" t={104} fondo="var(--solCaja)" tinta="var(--sobreSol)" /><b className="titular">Sin sistema todavía</b><button type="button" className="bt en-sol" onClick={() => ir({ id: 'alta', de: F.id })}><Icono n="mas" t={20} />Crear su sistema</button></div></section>
}

// ── Contactos y acceso ──
function Contactos({ F }: { F: FichaCliente }) {
  const a = F.acceso, [p, ...R] = F.contactos as [Contacto, ...Contacto[]], nom = (s: string | null) => F.sistemas.find((q) => q.id === s)?.x.nombre
  return <section className="bloque cl-a-con" aria-label="Contactos"><div className="celda cl-con-p"><b className="titular">{p.nombre}</b><span className="etiqueta tinta2">{[p.que ?? (p.nombre === F.nombre ? 'Titular' : null), F.desde !== null ? `cliente desde ${mesDe(F.desde)}` : null].filter(Boolean).join(', ')}</span><dl>{p.telefono && <div><dt className="oculto">Teléfono</dt><dd>{p.telefono}</dd></div>}<div><dt className="oculto">Correo</dt><dd className={p.correo ? '' : 'tinta2'}>{p.correo ?? 'Correo —'}</dd></div></dl><Hablar telefono={p.telefono} correo={p.correo} nombre={p.nombre} /></div>
    {R.length > 0 && <ul className="celda cl-con-l">{R.map((q) => { const t = marcable(q.telefono); return <li key={q.id}><span className="crece"><b className="corta">{q.nombre}</b><small className="tinta2 corta">{[q.que, nom(q.sistema)].filter(Boolean).join(', ') || q.correo}</small></span>{t && <><a className="ic chico claro" href={`https://wa.me/${t}`} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp a ${q.nombre}`}><Icono n="chat" t={20} /></a><a className="ic chico claro" href={`tel:+${t}`} aria-label={`Llamar a ${q.nombre}`}><Icono n="telefono" t={20} /></a></>}</li> })}</ul>}
    <div className="celda cl-acc"><span className={`cl-app ${a.estado}`}><Icono n={ACCESO[a.estado].n} t={17} /></span><span className="crece"><b>{a.estado === 'entra' ? 'Usa la app' : a.estado === 'invitado' ? 'Invitado' : 'Sin acceso a la app'}</b><small className="tinta2">{a.estado === 'entra' ? (a.hace === null ? a.correo : a.hace < 24 ? 'entró hoy' : `entró ${enDias(-Math.floor(a.hace / 24))}`) : a.estado === 'invitado' ? (a.vencido ? 'el enlace venció' : a.hace ? `${enDias(-a.hace)}, no ha entrado` : 'hoy, el enlace sirve 72 h') : a.correo ?? 'Sin correo'}</small></span><button type="button" className="bt chico tono" onClick={() => abreAcceso(F.id)}>{a.estado === 'sin' ? 'Invitar' : a.estado === 'invitado' ? 'Reenviar' : 'Clave nueva'}</button></div></section>
}

// ── Dinero ──
function CuentaC({ k }: { k: Cuenta }) {
  const [i, elegir] = useState<number | null>(null), m = i === null ? null : k.meses[i]!
  return <section className="bloque cl-cta" aria-label={k.moneda === 'USD' ? 'En dólares' : 'En pesos'}><div className="celda mar ad-din"><Dinero v={m ? m.cobrado : k.anio} de={k.moneda} className="cifra-l" /><p className="etiqueta tinta2">{m ? `cobrados en ${m.mes}` : 'cobrados en 12 meses'}</p><Llena min={110}>{(h) => <MesesDinero alto={h} elegida={i} elegir={elegir} suyo={{ M: k.meses, falta: k.debe, moneda: k.moneda }} />}</Llena></div>
    <div className={encendida('planes') ? 'dos' : 'bloque'}><div className={`celda dato ${k.vencido ? 'sol' : ''}`}><Dinero v={k.debe} de={k.moneda} className="cifra-s" /><span className="etiqueta tinta2">debe</span></div>{encendida('planes') && <div className="celda dato"><Dinero v={k.alMes} de={k.moneda} className="cifra-s" /><span className="etiqueta tinta2">en planes, al mes</span></div>}</div></section>
}
/** Un cuaderno de papeles: título, cuántos y las primeras filas; el resto se abre aquí mismo. */
function Papeles<T extends { id: string }>({ n, t, L, total, hay, fila, nada, mas, tope = 5 }: { n: NombreIcono; t: string; L: T[]; total?: ReactNode; /** En total, si aquí no vienen todas. */ hay?: number; /** Poner otro. */ mas?: ReactNode; fila: (x: T) => ReactNode; nada: string; tope?: number }) {
  const [todo, ver] = useState(false)
  return <section className="bloque cl-pap" aria-label={t}><div className="celda"><div className="cabeza"><Insignia n={n} de="cuadrado" a="galleta4" t={36} /><h2>{t}</h2>{L.length > 0 && (total ?? <span className="cifra-s">{hay ?? L.length}</span>)}{mas}</div>{L.length ? <ul>{(todo ? L : L.slice(0, tope)).map((x) => <li key={x.id}>{fila(x)}</li>)}</ul> : <p className="cl-sin etiqueta tinta2">{nada}</p>}{L.length > tope && <button type="button" className="cl-mas" onClick={() => ver(!todo)}>{todo ? 'Ver menos' : `Ver las ${L.length}`}<Icono n="abajo" t={18} style={{ rotate: todo ? '180deg' : undefined }} /></button>}</div></section>
}
const varios = (F: FichaCliente) => F.sistemas.length > 1, nom = (F: FichaCliente, id: string) => F.sistemas.find((q) => q.id === id)?.x.nombre
function Facturas({ F, tope }: { F: FichaCliente; tope: number }) {
  const { ir } = usar(), L = useMemo(() => [...F.facturas].sort((a, b) => +(a.pagada !== null) - +(b.pagada !== null) || (a.pagada === null ? a.emitida - b.emitida : b.emitida - a.emitida)), [F.facturas]), debe = L.filter((q) => q.pagada === null)
  return <Papeles n="billete" t="Facturas" L={L} tope={tope} hay={F.totales.facturas} nada="Ninguna factura" total={debe.length ? <Total L={debe} sabe className="cifra-s" /> : undefined} fila={(f) => <button type="button" onClick={() => ir({ id: 'cobros', de: f.id })}><span className="crece"><b className="corta">{f.concepto || f.numero}</b><small className="tinta2 corta">{varios(F) ? `${nom(F, f.sistema)}, ` : ''}{f.pagada === null ? edadDe(f) : fecha(f.emitida)}</small></span><span className="cl-imp"><b className="n">{rd(f.total, f.moneda)}</b>{f.pagada === null ? <span className={`pildora ${tramoDe(f) === 2 ? 'mal' : tramoDe(f) === 1 ? 'aviso' : 'gris'}`}>Debe</span> : <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} />}</span></button>} />
}
const T_COT: Record<EstadoCotizacion, string> = { borrador: 'gris', enviada: 'aviso', aceptada: 'bien', rechazada: 'gris', vencida: 'mal' }
function Cotizaciones({ F }: { F: FichaCliente }) {
  const { ir } = usar()
  return <Papeles n="factura" t="Cotizaciones" L={F.cotizaciones} hay={F.totales.cotizaciones} nada="Ninguna cotización" mas={<BotonIcono n="mas" nombre="Cotizar" chico claro onClick={() => abreCotizar({ cliente: F.id })} />} fila={(q) => <button type="button" onClick={() => ir({ id: 'cotizaciones', de: q.id })}><span className="crece"><b className="corta">{q.motivo}</b><small className="tinta2 corta">{varios(F) && q.sistema ? `${nom(F, q.sistema)}, ` : ''}{q.enviada === null ? 'sin enviar' : fecha(q.enviada)}</small></span><span className="cl-imp"><b className="n">{rd(q.total, q.moneda)}</b><span className={`pildora ${T_COT[q.estado]}`}>{NOMBRE_COTIZACION[q.estado]}</span></span></button>} />
}
function Visitas({ F, tope }: { F: FichaCliente; tope: number }) {
  const c = usar(), L = useMemo(() => { const V = F.visitas.filter((v) => v.estado !== 'cancelada'), va = V.filter((v) => v.estado !== 'cerrada').reverse(); return [...va, ...V.filter((v) => v.estado === 'cerrada')] }, [F.visitas])
  return <Papeles n="llave" t="Visitas" L={L} tope={tope} hay={F.totales.visitas} nada="Ninguna visita" fila={(v) => <button type="button" onClick={() => abreVisita(c, F, v.id)}><span className="cl-dia" data-e={v.estado}><b>{v.dia === null ? '—' : fecha(v.dia).split(' ')[0]}</b><small>{v.dia === null ? 'sin día' : fecha(v.dia).split(' ')[1]}</small></span><span className="crece"><b className="corta">{v.titulo}</b><small className="tinta2 corta">{[v.dia !== null ? fecha(v.dia).split(' ')[2] : null, varios(F) ? nom(F, v.sistema) : null, v.quien, v.porConfirmar ? 'sin confirmar' : null].filter(Boolean).join(', ')}</small></span>{v.estado === 'cerrada' ? <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} /> : v.estado === 'en_curso' ? <span className="pildora aviso">En curso</span> : v.estado === 'validar' ? <span className="pildora aviso">Por validar</span> : null}</button>} />
}
function Solicitudes({ F }: { F: FichaCliente }) {
  const { ir } = usar()
  return <Papeles n="ayuda" t="Solicitudes" L={F.solicitudes} nada="Ninguna solicitud" tope={3} fila={(q) => <button type="button" onClick={() => ir({ id: 'solicitudes', de: q.id })}><span className="crece"><b className="corta">{q.detalle}</b><small className="tinta2 corta">{[NOMBRE_SOLICITUD[q.tipo], varios(F) ? nom(F, q.sistema) : null].filter(Boolean).join(', ')}</small></span><span className={`pildora ${q.estado === 'enviada' ? 'aviso' : 'gris'}`}>{q.estado === 'enviada' ? 'Espera' : q.estado === 'en_proceso' ? 'Con visita' : 'Atendida'}</span></button>} />
}
function Planes({ F }: { F: FichaCliente }) {
  const { ir } = usar(), O = useOficina(), sin = F.sistemas.filter((q) => !q.contrato), t = marcable(F.contactos[0]!.telefono)
  return <Papeles n="documento" t={F.contratos.length === 1 && !varios(F) ? 'Contrato' : 'Contratos'} L={[...F.contratos.map((k) => ({ id: k.sistema, k, x: k.x })), ...sin.map((q) => ({ id: q.id, k: null, x: q.x }))]} total={<span />} nada="Sin plan" fila={({ k, x }) => (k ? <span className="cl-plan"><button type="button" onClick={() => ir({ id: 'contratos', de: x.id })}><span className="crece"><b className="corta">{varios(F) ? x.nombre : k.nombre}</b><small className={k.vence < 0 ? 'ad-mal' : k.vence <= 30 ? 'ad-ojo' : 'tinta2'}>{k.vence < 0 ? 'venció' : 'vence'} {fecha(k.vence)}</small></span>{Number.isFinite(k.cuota) && <span className="cl-imp"><b className="n">{rd(k.cuota, k.moneda)}</b><small className="tinta2">al mes</small></span>}</button>{k.vence <= 30 && <button type="button" className="cl-haz" onClick={() => { O.renovar(x.id); refresca(F.id) }}>Renovar</button>}</span> : <button type="button" onClick={() => { if (t) open(`https://wa.me/${t}?text=${encodeURIComponent(`Hola, ${F.contactos[0]!.nombre}. Le escribimos de Electsun por el mantenimiento de ${x.nombre}.`)}`, '_blank', 'noopener') }}><span className="crece"><b className="corta">{varios(F) ? x.nombre : 'Sin plan'}</b>{varios(F) && <small className="tinta2">Sin plan</small>}</span>{t && <span className="cl-haz">Ofrecer</span>}</button>)} />
}
