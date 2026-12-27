import { useMemo, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { borradorDe } from '../../datos/alta.ts'
import { CLIENTES, fichaCliente, type Contacto, type Cuenta, type FichaCliente, type Marca, type SistemaCliente } from '../../datos/clientes.ts'
import { NOMBRE_ESTADO } from '../../datos/flota.ts'
import { num, reloj } from '../../datos/modelo.ts'
import { fecha, impuestoDe, NOMBRE_COTIZACION, subtotalDe, tramoDe, type Cotizacion, type EstadoCotizacion } from '../../datos/negocio.ts'
import { Linea } from '../../graficas/Linea'
import { Icono, type NombreIcono } from '../../iconos'
import { BotonIcono, Cifra, Insignia, Llena } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { AroSalud, CuandoAviso, VistaItem } from '../tecnico'
import { Avatar, Dinero, enDias, rd, Total, useNegocio, useOficina } from './comun'
import { ACCESO, Hablar, ListaPendiente, Mosaico, useHaz } from './Clientes'
import { MesesDinero } from './piezas'

/** La ficha de un cliente: todo lo suyo en una página. Los datos llegan hechos en un solo objeto; aquí solo se pintan. */
export function Cliente() {
  const c = usar(), { ancha, ver, ir, ahora, ponerMenu } = c, S = useNegocio(), F = useMemo(() => fichaCliente(ver.de ?? '', S, ahora, rd), [ver.de, S, ahora]), i = CLIENTES.findIndex((q) => q.id === ver.de)
  const volver = () => (history.length > 1 && history.state !== null ? history.back() : ir({ id: 'clientes' })), pasa = (d: number) => ir({ id: 'cliente', de: CLIENTES[(i + d + CLIENTES.length) % CLIENTES.length]!.id }, true)
  if (!F) return null
  const t = F.c.contactos[0]!
  if (ancha) return <Escritorio recogida titulo={<span className="migas"><BotonIcono n="izquierda" nombre="Volver a la lista" onClick={volver} /><span className="migas-n quieta"><Mosaico L={F.sistemas.map((q) => q.x)} lotes={F.lotes.map((q) => q.x)} nombre={F.c.nombre} /><b>{F.c.nombre}</b></span><span className="migas-v"><BotonIcono n="arriba" nombre="Cliente anterior" chico claro onClick={() => pasa(-1)} /><BotonIcono n="abajo" nombre="Cliente siguiente" chico claro onClick={() => pasa(1)} /></span></span>}><Cuerpo F={F} /></Escritorio>
  return <div className="adm-m cl-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><h1 className={`titular ${F.c.nombre.length > 12 ? 'largo' : 'corta'}`}>{F.c.nombre}</h1><BotonIcono n="telefono" nombre={`Llamar a ${t.nombre}`} onClick={() => c.avisar(`Llamando a ${t.nombre}`)} /><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className="cl-mc"><Cuerpo F={F} /></main></div>
}
/** Lo que mide un cuaderno de `n` filas, y las filas que caben en un alto. */
const papel = (n: number, mas = false) => 74 + n * 57 + (mas ? 40 : 0), caben = (alto: number) => Math.floor((alto - 114) / 57)
function Cuerpo({ F }: { F: FichaCliente }) {
  const { ir, verSistema } = usar(), haz = useHaz(F.c), abre = (m: Marca) => m.abre && (m.abre.id === 'sistema' ? verSistema(m.abre.de!) : ir(m.abre)), hay = F.sistemas.length > 0
  // Las tres columnas miden lo suyo: las dos de papeles enseñan las filas que quepan al lado del dinero y los contratos.
  const cuentas = F.cuentas.filter((k) => k.debe > 0 || k.anio > 0 || k.alMes > 0 || F.cuentas.length === 1), alto = cuentas.length * 334 + papel(F.sistemas.length)
  return <div className="cl-f" data-n={Math.min(5, F.sistemas.length)}>
    <Sistemas F={F} /><Contactos F={F} />
    <section className="bloque cl-a-pen" aria-label="Por hacer"><div className="celda"><div className="cabeza"><Insignia n="alerta" de="galleta6" a="galleta9" t={36} /><h2>Por hacer</h2>{F.P.length > 0 && <span className="cifra-s"><Cifra v={F.P.length} dec={0} /></span>}</div>{F.P.length ? <ListaPendiente P={F.P} haz={haz} /> : <p className="b-nada"><Icono n="hecho" t={26} />Nada por hacer</p>}</div></section>
    {F.lotes[0]?.q && !hay && <Propuesta q={F.lotes[0].q} />}
    {hay && <section className="bloque cl-a-lin" aria-label="El año"><Linea titulo="El año" L={F.linea} abrir={abre} vista={(q) => q.x && <span className="fil-v"><VistaItem x={q.x} zoom={1.4} ancho={360} /></span>} /></section>}
    {hay && <div className="cl-cols">
      <div>{cuentas.map((k) => <CuentaC key={k.moneda} k={k} F={F} />)}<Planes F={F} /></div>
      <div><Facturas F={F} tope={Math.max(9, caben(alto))} /></div>
      <div><Cotizaciones F={F} /><Visitas F={F} tope={Math.max(6, caben(alto - 12 - papel(Math.max(1, Math.min(5, F.cotizaciones.length)), F.cotizaciones.length > 5)))} /></div></div>}
  </div>
}

// ── Sus sistemas ──
const tonoE = (x: SistemaCliente['x']) => (x.estado === 'aviso' || x.estado === 'sinluz' ? 'aviso' : x.estado === 'sindatos' ? 'gris' : 'mal')
const proxima = (q: SistemaCliente) => (q.proxima ? (q.proxima.dia === 0 ? 'Hoy' : fecha(q.proxima.dia)) : '—')
const plan = (q: SistemaCliente) => (q.contrato ? (q.contrato.vence < 0 ? `venció ${fecha(q.contrato.vence)}` : `hasta ${fecha(q.contrato.vence)}`) : 'Sin plan')
function Sistemas({ F }: { F: FichaCliente }) {
  const { verSistema, ir, ancha } = usar(), uno = F.sistemas.length === 1 ? F.sistemas[0]! : null
  if (uno) { const { x, v } = uno; return <section className="bloque cl-a-sis cl-uno" aria-label="Su sistema"><button type="button" className="celda cl-uno-v" data-escena={x.id} aria-label={`Abrir la ficha de ${x.nombre}`} onClick={(e) => verSistema(x.id, e.currentTarget)}><VistaItem x={x} zoom={0.92} ancho={1080} /><span className="cl-uno-t"><b className="titular">{x.nombre}</b><small>{x.sector}, {x.provincia}</small>{x.estado !== 'bien' && <span className={`pildora ${tonoE(x)}`}>{x.asunto ?? NOMBRE_ESTADO[x.estado]}</span>}<CuandoAviso x={x} clase="" /></span><span className="cl-uno-i"><Icono n="diagonal" t={20} /></span></button>
    <div className="cl-uno-d"><div className="celda dato"><span className="cifra-m"><Cifra v={v.pv} u="kW" /></span><span className="etiqueta tinta2">ahora, de {num(x.kwp, 1)} kWp</span></div><div className="celda dato"><span className="cifra-m"><Cifra v={v.hoy} dec={0} u="kWh" /></span><span className="etiqueta tinta2">hoy</span></div><div className="celda dato fila-s"><AroSalud v={x.salud} /><span className="etiqueta tinta2">salud</span></div><div className="celda dato"><span className="cifra-m"><Cifra v={x.planta.bateriaKwh > 0 ? v.soc : v.rinde === null ? null : v.rinde * 100} dec={0} u="%" /></span><span className="etiqueta tinta2">{x.planta.bateriaKwh > 0 ? 'batería' : 'de lo posible, hoy'}</span></div><div className="celda dato"><b className="cifra-s">{proxima(uno)}</b><span className="etiqueta tinta2">próxima visita</span></div><div className={`celda dato ${uno.contrato && uno.contrato.vence <= 30 ? 'sol' : ''}`}><b className="cifra-s">{uno.contrato ? fecha(uno.contrato.vence) : 'Sin plan'}</b><span className="etiqueta tinta2">{uno.contrato ? `${uno.contrato.vence < 0 ? 'venció el plan' : 'vence el plan'}, ${rd(uno.contrato.cuota, uno.contrato.moneda)}` : 'plan de cuidado'}</span></div></div></section> }
  if (F.sistemas.length) return <section className="bloque cl-a-sis cl-var" aria-label="Sus sistemas" style={{ ['--n' as string]: F.sistemas.length }}>{F.sistemas.map((q) => { const { x, v } = q; return <button type="button" key={x.id} className="celda cl-si" onClick={(e) => verSistema(x.id, e.currentTarget.querySelector('[data-escena]'))}><span className="cl-si-v" data-escena={x.id}><VistaItem x={x} zoom={!ancha ? 1 : F.sistemas.length > 3 ? 1.75 : F.sistemas.length > 2 ? 1.3 : 1} ancho={720} />{x.estado !== 'bien' && <span className={`pildora ${tonoE(x)}`}>{x.asunto ?? NOMBRE_ESTADO[x.estado]}</span>}</span><span className="cl-si-t"><b className="subtitulo corta">{x.nombre}</b><small className="tinta2 corta">{x.sector}</small><CuandoAviso x={x} /><span className="fila entre"><span className="cifra-m"><Cifra v={v.pv} u="kW" /></span>{x.planta.bateriaKwh > 0 && <span className="fila etiqueta" style={{ gap: 4 }}><Icono n="bateria" t={17} />{v.soc === null ? '—' : `${num(v.soc, 0)} %`}</span>}</span><span className="cl-si-p"><Icono n="llave" t={15} />{proxima(q)}</span><span className={`cl-si-p ${!q.contrato ? 'tinta2' : q.contrato.vence <= 30 ? 'ad-ojo' : ''}`}><Icono n="documento" t={15} />{plan(q)}</span></span></button> })}</section>
  const l = F.lotes[0]
  if (l) { const e = l.q?.estado === 'aceptada' ? 2 : 1; return <section className="bloque cl-a-sis cl-uno cl-lote" aria-label="Su sistema"><div className="celda cl-uno-v por"><VistaItem x={l.x} zoom={0.92} ancho={1080} /><span className="cl-uno-t"><b className="titular">{l.x.nombre}</b><small>{l.x.sector}, {l.x.provincia}</small></span></div>
    <div className="cl-uno-d"><div className="celda dato"><span className="cifra-m"><Cifra v={l.x.kwp} u="kWp" /></span><span className="etiqueta tinta2">por instalar</span></div><div className="celda dato"><span className="cifra-m"><Cifra v={l.x.planta.bateriaKwh} u="kWh" /></span><span className="etiqueta tinta2">en baterías</span></div><ol className="celda cl-pasos" aria-label="Cómo va">{['Cotizado', 'Aceptado', 'Instalado', 'En línea'].map((t, i) => <li key={t} data-e={i < e ? 'ya' : i === e ? 'toca' : undefined}><i>{i < e && <Icono n="hecho" t={14} />}</i>{t}</li>)}</ol>{l.q?.estado !== 'enviada' && l.q?.estado !== 'borrador' && <button type="button" className="celda al-fila al-sigue" onClick={() => ir({ id: 'alta', de: F.c.id })}><b className="crece">{borradorDe(l.x.id) ? 'Seguir con su dibujo' : 'Crear su sistema'}</b><Icono n="derecha" t={20} /></button>}</div></section> }
  return <section className="bloque cl-a-sis" aria-label="Su sistema"><div className="celda cl-nada"><Insignia n="casa" de="galleta9" a="flor" t={104} fondo="var(--solCaja)" tinta="var(--sobreSol)" /><b className="titular">Sin sistema todavía</b><button type="button" className="bt en-sol" onClick={() => ir({ id: 'alta', de: F.c.id })}><Icono n="mas" t={20} />Crear su sistema</button></div></section>
}

/** Lo que se le ofreció a quien aún no tiene sistema, entero: es todo lo que hay entre los dos. */
function Propuesta({ q }: { q: Cotizacion }) {
  const { ir } = usar()
  return <section className="bloque cl-a-lin" aria-label="Cotización"><div className="celda cl-prop"><div className="cabeza"><Insignia n="factura" de="cuadrado" a="galleta4" t={36} /><h2>{q.numero}</h2><span className={`pildora ${T_COT[q.estado]}`}>{NOMBRE_COTIZACION[q.estado]}</span></div><h3 className="titular">{q.motivo}</h3>
    <table className="ad-lin"><thead className="oculto"><tr><th>Concepto</th><th>Cantidad</th><th>Importe</th></tr></thead><tbody>{q.lineas.map((l) => <tr key={l.concepto}><td>{l.concepto}</td><td className="tinta2">{l.cantidad > 1 ? `${num(l.cantidad, 0)} × ${num(l.precio, 0)}` : ''}</td><td>{num(l.cantidad * l.precio, 2)}</td></tr>)}</tbody><tfoot><tr><td>Subtotal</td><td /><td>{num(subtotalDe(q.lineas), 2)}</td></tr><tr><td>ITBIS, 18 %</td><td /><td>{num(impuestoDe(q.lineas), 2)}</td></tr></tfoot></table>
    <div className="ad-tot"><span className="etiqueta tinta2">{q.enviada === null ? 'Sin enviar' : `Enviada ${fecha(q.enviada)}`}, vence {enDias(q.vence)}</span><Dinero v={q.total} de={q.moneda} className="cifra-l" /></div><button type="button" className="bt chico tono" onClick={() => ir({ id: 'cotizaciones', de: q.id })}>Abrir la cotización<Icono n="derecha" t={18} /></button></div></section>
}

// ── Contactos y acceso ──
function Contactos({ F }: { F: FichaCliente }) {
  const { avisar } = usar(), O = useOficina(), a = F.c.acceso, [p, ...R] = F.c.contactos as [Contacto, ...Contacto[]]
  return <section className="bloque cl-a-con" aria-label="Contactos"><div className="celda cl-con-p"><b className="titular">{p.nombre}</b><span className="etiqueta tinta2">{p.que}{F.c.desde > 0 && F.sistemas.length > 0 ? `, cliente desde ${mes(F.c.desde)}` : ''}</span><dl>{p.telefono && <div><dt className="oculto">Teléfono</dt><dd>{p.telefono}</dd></div>}<div><dt className="oculto">Correo</dt><dd className={p.correo ? '' : 'tinta2'}>{p.correo ?? 'Correo —'}</dd></div></dl><Hablar c={F.c} avisar={avisar} /></div>
    {R.length > 0 && <ul className="celda cl-con-l">{R.map((q) => <li key={q.id}><span className="crece"><b className="corta">{q.nombre}</b><small className="tinta2 corta">{q.que}</small></span>{q.telefono && <><BotonIcono n="chat" nombre={`WhatsApp a ${q.nombre}`} chico claro onClick={() => avisar(`WhatsApp a ${q.nombre}`)} /><BotonIcono n="telefono" nombre={`Llamar a ${q.nombre}`} chico claro onClick={() => avisar(`Llamando a ${q.nombre}`)} /></>}</li>)}</ul>}
    <div className="celda cl-acc"><span className={`cl-app ${a.estado}`}><Icono n={ACCESO[a.estado].n} t={17} /></span><span className="crece"><b>{a.estado === 'entra' ? 'Usa la app' : a.estado === 'invitado' ? 'Invitado' : 'Sin acceso a la app'}</b><small className="tinta2">{a.estado === 'entra' ? `entró ${a.hace < 12 ? `hoy, ${reloj(11.6 - a.hace)}` : enDias(-Math.max(1, Math.round(a.hace / 24)))}` : a.estado === 'invitado' ? (a.hace ? `${enDias(-a.hace)}, no ha entrado` : 'hoy, el enlace sirve 72 h') : p.correo ?? 'el enlace va por WhatsApp'}</small></span>{a.estado !== 'entra' && !F.P.some((q) => q.que === 'acceso') && <button type="button" className="bt chico tono" onClick={() => O.invitar(F.c.id, p.nombre)}>{a.estado === 'sin' ? 'Invitar' : 'Reenviar'}</button>}</div></section>
}
const mes = (d: number) => { const f = new Date(Date.UTC(2027, 0, 12 - d)); return `${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][f.getUTCMonth()]} de ${f.getUTCFullYear()}` }

// ── Dinero ──
function CuentaC({ k, F }: { k: Cuenta; F: FichaCliente }) {
  const [i, elegir] = useState<number | null>(null), L = useMemo(() => F.facturas.filter((q) => (q.moneda ?? 'DOP') === k.moneda), [F, k.moneda]), m = i === null ? null : k.meses[i]!
  return <section className="bloque cl-cta" aria-label={k.moneda === 'USD' ? 'En dólares' : 'En pesos'}><div className="celda mar ad-din"><Dinero v={m ? m.cobrado : k.anio} de={k.moneda} className="cifra-l" /><p className="etiqueta tinta2">{m ? `cobrados en ${m.mes}` : 'cobrados en 12 meses'}</p><Llena min={110}>{(h) => <MesesDinero alto={h} elegida={i} elegir={elegir} F={L} />}</Llena></div>
    <div className="dos"><div className={`celda dato ${k.tramos[2]!.v ? 'mal' : k.tramos[1]!.v ? 'sol' : ''}`}><Dinero v={k.debe} de={k.moneda} className="cifra-s" /><span className="etiqueta tinta2">debe</span></div><div className="celda dato"><Dinero v={k.alMes} de={k.moneda} className="cifra-s" /><span className="etiqueta tinta2">en planes, al mes</span></div></div></section>
}
/** Un cuaderno de papeles: título, cuántos y las primeras filas; el resto se abre aquí mismo. */
function Papeles<T extends { id: string }>({ n, t, L, total, fila, nada, tope = 5 }: { n: NombreIcono; t: string; L: T[]; total?: ReactNode; fila: (x: T) => ReactNode; nada: string; tope?: number }) {
  const [todo, ver] = useState(false)
  return <section className="bloque cl-pap" aria-label={t}><div className="celda"><div className="cabeza"><Insignia n={n} de="cuadrado" a="galleta4" t={36} /><h2>{t}</h2>{L.length > 0 && (total ?? <span className="cifra-s">{L.length}</span>)}</div>{L.length ? <ul>{(todo ? L : L.slice(0, tope)).map((x) => <li key={x.id}>{fila(x)}</li>)}</ul> : <p className="cl-sin etiqueta tinta2">{nada}</p>}{L.length > tope && <button type="button" className="cl-mas" onClick={() => ver(!todo)}>{todo ? 'Ver menos' : `Ver las ${L.length}`}<Icono n="abajo" t={18} style={{ rotate: todo ? '180deg' : undefined }} /></button>}</div></section>
}
const varios = (F: FichaCliente) => F.sistemas.length + F.lotes.length > 1, nom = (F: FichaCliente, id: string) => [...F.sistemas, ...F.lotes].find((q) => q.x.id === id)?.x.nombre
function Facturas({ F, tope }: { F: FichaCliente; tope: number }) {
  const { ir } = usar(), L = useMemo(() => [...F.facturas].sort((a, b) => +(a.pagada !== null) - +(b.pagada !== null) || (a.pagada === null ? a.emitida - b.emitida : b.emitida - a.emitida)), [F.facturas]), debe = L.filter((q) => q.pagada === null)
  return <Papeles n="billete" t="Facturas" L={L} tope={tope} nada="Ninguna factura" total={debe.length ? <Total L={debe} className="cifra-s" /> : undefined} fila={(f) => <button type="button" onClick={() => ir({ id: 'cobros', de: f.id })}><span className="crece"><b className="corta">{f.concepto}</b><small className="tinta2 corta">{varios(F) ? `${nom(F, f.sistema)}, ` : ''}{f.pagada === null ? enDias(f.emitida) : fecha(f.emitida)}</small></span><span className="cl-imp"><b className="n">{rd(f.total, f.moneda)}</b>{f.pagada === null ? <span className={`pildora ${tramoDe(f) === 2 ? 'mal' : tramoDe(f) === 1 ? 'aviso' : 'gris'}`}>Debe</span> : <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} />}</span></button>} />
}
const T_COT: Record<EstadoCotizacion, string> = { borrador: 'gris', enviada: 'aviso', aceptada: 'bien', rechazada: 'gris', vencida: 'mal' }
function Cotizaciones({ F }: { F: FichaCliente }) {
  const { ir } = usar()
  return <Papeles n="factura" t="Cotizaciones" L={F.cotizaciones} nada="Ninguna cotización" fila={(q) => <button type="button" onClick={() => ir({ id: 'cotizaciones', de: q.id })}><span className="crece"><b className="corta">{q.motivo}</b><small className="tinta2 corta">{varios(F) ? `${nom(F, q.sistema)}, ` : ''}{q.enviada === null ? 'sin enviar' : fecha(q.enviada)}</small></span><span className="cl-imp"><b className="n">{rd(q.total, q.moneda)}</b><span className={`pildora ${T_COT[q.estado]}`}>{NOMBRE_COTIZACION[q.estado]}</span></span></button>} />
}
function Visitas({ F, tope }: { F: FichaCliente; tope: number }) {
  const { ir, verSistema } = usar(), L = useMemo(() => { const V = F.visitas.filter((v) => v.estado !== 'cancelada'), va = V.filter((v) => v.estado !== 'cerrada').reverse(); return [...va, ...V.filter((v) => v.estado === 'cerrada')] }, [F.visitas])
  return <Papeles n="llave" t="Visitas" L={L} tope={tope} nada="Ninguna visita" fila={(v) => <button type="button" onClick={() => (v.enAgenda ? ir({ id: 'agenda', de: v.id }) : verSistema(v.sistema))}><span className="cl-dia" data-e={v.estado}><b>{fecha(v.dia).split(' ')[0]}</b><small>{fecha(v.dia).split(' ')[1]}</small></span><span className="crece"><b className="corta">{v.titulo}</b><small className="tinta2 corta">{fecha(v.dia).split(' ')[2] ? `${fecha(v.dia).split(' ')[2]}, ` : ''}{varios(F) ? `${nom(F, v.sistema)}, ` : ''}{v.quien}{v.porConfirmar ? ', sin confirmar' : ''}</small></span>{v.estado === 'cerrada' ? <Icono n="hecho" t={18} style={{ color: 'var(--bien)' }} /> : v.estado === 'en_curso' ? <span className="pildora aviso">En curso</span> : v.tecnico ? <Avatar id={v.tecnico} t={32} /> : null}</button>} />
}
function Planes({ F }: { F: FichaCliente }) {
  const { ir, avisar } = usar(), sin = F.sistemas.filter((q) => !q.contrato)
  return <Papeles n="documento" t={F.contratos.length === 1 && !varios(F) ? 'Contrato' : 'Contratos'} L={[...F.contratos.map((k) => ({ id: k.sistema, k, x: k.x })), ...sin.map((q) => ({ id: q.x.id, k: null, x: q.x }))]} total={<span />} nada="Sin plan" fila={({ k, x }) => (k ? <button type="button" onClick={() => ir({ id: 'contratos', de: x.id })}><span className="crece"><b className="corta">{varios(F) ? x.nombre : k.nombre}</b><small className={k.vence < 0 ? 'ad-mal' : k.vence <= 30 ? 'ad-ojo' : 'tinta2'}>{k.vence < 0 ? 'venció' : 'vence'} {fecha(k.vence)}</small></span><span className="cl-imp"><b className="n">{rd(k.cuota, k.moneda)}</b><small className="tinta2">al mes</small></span></button> : <button type="button" onClick={() => avisar(`Oferta del Plan Cuidado lista para ${x.nombre}`)}><span className="crece"><b className="corta">{varios(F) ? x.nombre : 'Sin plan'}</b>{varios(F) && <small className="tinta2">Sin plan</small>}</span><span className="cl-haz">Ofrecer</span></button>)} />
}
