import { useMemo, useState } from 'react'
import { DeElCliente, tapado } from '../ui/DeElCliente.tsx'
import { muelles } from '../../tokens'
import { usar, usarQuieto, useResumen } from '../contexto'
import { respaldoSupuesto, siSeVaLaLuz, usoDe } from '../datos/bateria.ts'
import { casaDeducida, loDice, propiaDe } from '../datos/equipo.ts'
import { puedeOcultar } from '../datos/alerta.ts'
import { duracion, num, PONE, reloj, SALE, suma, type Van } from '../datos/modelo.ts'
import { origenDe } from '../datos/dinero.ts'
import { ayerDe, calleDe, linkDe, mesesDe } from '../datos/sistemas.ts'
import { Aparte, enKwh } from './cliente/Dinero'
import { avisoDe, calleSemana, calorDe, citaDe, co2De, faltaTarifa, firmaClima, inversionDe, malo, mirarLink, pedirRevision, produccionDe, rangoRed, saludDe } from '../datos/hogar.ts'
import { Clima } from '../dibujos/clima'
import { trazo } from '../formas'
import { nombreDe } from '../datos/periodos.ts'
import { Balance } from '../graficas/Balance'
import { Columnas, nuevoPeriodo, rotulos } from '../graficas/Columnas'
import { Composicion } from '../graficas/Composicion'
import { DiasSeguidos, useDiasSeguidos } from '../graficas/DiasCliente'
import { Arco, Chispa, horaEje, Onda } from '../graficas/comun'
import { FichasDia, GraficaDia, type Serie } from '../graficas/Dia'
import { Apagones, Barras, Calor, Rango, Tanque } from '../graficas/Varias'
import { Icono, type NombreIcono } from '../iconos'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { BotonIcono, Cambio, Cifra, Grupo, Insignia, Llena, ModoGrafica } from '../ui/base'
import { useForma } from '../ui/forma.ts'
import { garantia, ImagenEquipo, resumenEquipo, Senal } from './equipos'
import { FotoEstudio, piezaDe, usePieza } from './estudio'
import { abreAlerta } from './alerta/abre.ts'
import { useOcultar } from './alerta/Sucesos'
import { diasFaltan } from '../ui/van.ts'
import { hayDe, mesDe, pendientesDe } from '../datos/inicio.ts'
import { NAV, navega } from '../ui/Navegacion'
import { fijo } from '../nativo/letra.ts'

/** Celda pequeña: icono, cifra y nombre. Es la pieza más repetida; el nombre siempre va debajo de la cifra. */
const Dato = ({ n, nombre, v, dec = 1, u, tono = '', children, texto, signo, aprox, van }: { n?: NombreIcono; nombre: string; v?: number | null; dec?: number; u?: string; tono?: string; children?: React.ReactNode; texto?: string; signo?: boolean; aprox?: boolean; van?: Van | null }) => (
  <div className={`celda dato ${tono}`}>{n && <Icono n={n} t={20} style={{ opacity: 0.85 }} />}<span className={`cifra-s ${aprox ? 'junto' : ''}`}>{aprox && v != null && '≈'}{texto ?? <Cifra v={v} dec={dec} u={u} signo={signo} van={van} />}</span><span className="etiqueta tinta2">{nombre}</span>{children}</div>
)
/** El nombre de una pieza del inicio, que lleva a su página. En cualquier otra pantalla es solo el nombre. */
function Titulo({ t, a }: { t: string; a: string }) { const c = usar(); return <h2>{c.ver.id === 'inicio' ? <button type="button" className="tit-a" onClick={() => navega(c, a, NAV.cliente.flatMap((g) => g.de).find((q) => q.id === a)?.nombre ?? t)}>{t}<Icono n="derecha" t={16} /></button> : t}</h2> }
const FORMA = { sinluz: ['estallido', 'galleta9'], sindatos: ['gema', 'galleta6'] } as const
export function AvisoEstado() {
  const { estado, sistema: s, ahora, avisar } = usarQuieto(), { autonomia: a } = useResumen(), q = avisoDe(s, estado, ahora), [va, ir] = useState(false), ocultar = useOcultar(); if (!q) return null
  const pedir = async () => { ir(true); const mal = await pedirRevision(s); ir(false); avisar(mal ?? 'Revisión pedida') }, [de, z] = FORMA[q.icono as 'sinluz'] ?? (q.tono === 'mal' ? ['triangulo', 'galleta4'] : ['gema', 'galleta6'])
  return <div className={`bloque aviso-b ${q.lado ? '' : 'solo'}`}><div className={`celda ${q.tono} grande`}><Insignia n={q.icono} de={de} a={z} t={56} fondo={q.tono === 'mal' ? 'var(--fallaViva)' : 'var(--calle)'} tinta="#fff" icono={q.icono === 'inversor' || q.icono === 'panel' ? 26 : undefined} /><div className="crece"><h2 className="titular">{q.titulo}</h2>{q.detalle && <p className="etiqueta tinta2">{q.detalle}</p>}{q.alerta && <button type="button" className="alt-ver" onClick={() => abreAlerta(s.id!, q.alerta!)}>Qué pasó<Icono n="derecha" t={16} /></button>}</div>{q.alerta && q.cierra && puedeOcultar() && <BotonIcono n="cerrar" nombre={`Ocultar ${q.titulo}`} claro onClick={() => ocultar(s.id!, q.alerta!)} />}</div>
    {q.lado === 'dura' ? <div className="celda bat grande"><span className="crece"><span className="cifra-m">{a === null ? '—' : `${respaldoSupuesto(s) ? '≈ ' : ''}${duracion(Math.round(a * 2) / 2)}`}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>de autonomía</span></span>{q.consejos && <button type="button" className="bt chico tono" onClick={() => avisar('Seguirás viendo el corte en vivo')}>Ver consejos</button>}</div>
      : q.lado && <div className="celda grande"><span className="crece etiqueta">{q.lado.t}</span><button type="button" className="bt chico" disabled={va} onClick={() => { if (q.lado !== 'dura' && q.lado?.hace === 'pedir') void pedir(); else { mirarLink(s); avisar('Buscando el Link') } }}>{q.lado.boton}</button></div>}</div>
}
/** El día: energía contra lo esperado y la curva que mueve el sol. */
export function CeldaDia({ alto = 200 }: { alto?: number }) {
  const { b, previsto, corte } = useResumen(), { sistema: s } = usarQuieto(), [v, poner] = useState<Serie[]>(['pv', 'casa'])
  const ayer = suma(ayerDe(s).pv.slice(0, Math.round(corte * 6)))
  return <div className="celda dia"><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="cifra-l"><Cifra v={b.sol} dec={1} u="kWh" van={b.van} /></span></div>{ayer > 2 && b.sol !== null && !b.van && <Cambio v={(b.sol / ayer - 1) * 100} con="ayer" />}</div>
    <div className="fila" style={{ gap: 12 }}><div className="crece"><Onda v={b.sol === null || b.van || !previsto ? null : b.sol / previsto} /></div>{previsto !== null && <span className="etiqueta tinta2">≈ {num(previsto, 0)} hoy</span>}</div>
    <FichasDia vistas={v} poner={poner} /><GraficaDia alto={alto} vistas={v} /></div>
}
export function CeldasHoy() {
  const { dia, sistema: s, ahora } = usarQuieto(), { b } = useResumen(), i = Math.round(ahora * 6), p = dia.pv.slice(0, i).reduce<{ v: number; i: number }>((a, v, k) => ((v ?? 0) > a.v ? { v: v ?? 0, i: k } : a), { v: 0, i: 0 })
  return <><Dato n="casa" nombre="Consumido" v={b.casa} u="kWh" aprox={casaDeducida(s)} /><Dato n="rayo" nombre={p.v > 0.2 ? `Pico, ${reloj(p.i / 6)}` : 'Pico'} v={p.v > 0.2 ? p.v : null} u="kW" /><Dato n="sol" nombre="Sol pleno" v={b.sol === null ? null : b.sol / s.planta.kwp} u="h" van={b.van} /></>
}
/** `libre`: en un panel, la gráfica toma el alto que le deje su tarjeta en vez de `alto`. */
interface Alto { alto?: number; libre?: boolean }
const Hueco = ({ libre, alto, min, children }: { libre?: boolean; alto: number; min?: number; children: (h: number) => React.ReactNode }) => (libre ? <Llena min={min}>{children}</Llena> : <>{children(alto)}</>)
export function CeldaBalance({ alto = 236, libre }: Alto) { return <div className="celda"><div className="cabeza"><Insignia n="equipos" de="galleta4" a="galleta9" t={36} /><Titulo t="De dónde y adónde" a="energia" /><span className="etiqueta tinta2">kWh</span></div><div className="hueco" style={{ marginTop: 14 }}><Hueco libre={libre} alto={alto} min={130}>{(h) => <Balance alto={h} />}</Hueco></div></div> }
export function CeldaIndependencia({ alto = 112 }: Alto) { const { b } = useResumen(); return <div className="celda bien" style={{ justifyContent: 'center' }}><Arco v={b.independencia} color="var(--bien)" alto={alto}><span className="cifra-m" style={{ marginBottom: -4 }}><Cifra v={b.independencia === null ? null : b.independencia * 100} dec={0} u="%" /></span></Arco><span className="etiqueta tinta2" style={{ textAlign: 'center', marginTop: 6 }}>sin la red</span></div> }
export const CeldaAhorro = (p: Alto) => (tapado() ? <Suyo t="Ahorro" /> : <Ahorro {...p} />)
/** La tarjeta entera cuando lo que iba en ella no llega. */
const Suyo = ({ t }: { t: string }) => <div className="celda"><h2 className="subtitulo">{t}</h2><DeElCliente /></div>
function Ahorro({ alto = 74, libre }: Alto) {
  const { sistema: s } = usarQuieto(), M = useMemo(() => mesesDe(s), [s]), [i, elegir] = useState<number | null>(null), x = M[i ?? 11]!, top = Math.max(1, ...M.map((q) => q.ahorro ?? 0)), falta = faltaTarifa(s), o = origenDe(s), [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento)
  return <div className="celda mar ahorro"><div className="cabeza"><Insignia n="billete" de="galleta7" a="galleta12" t={36} fondo="var(--sol)" tinta="#2B1700" /><h2>Ahorro de {{ ene: 'enero', dic: 'diciembre', nov: 'noviembre', oct: 'octubre', sep: 'septiembre', ago: 'agosto', jul: 'julio', jun: 'junio', may: 'mayo', abr: 'abril', mar: 'marzo', feb: 'febrero' }[x.mes]}</h2></div>
    {falta && <Anotar t={falta.vieja === null ? s.tipo === 'aislado' ? 'Anota lo que pagas por kWh y verás lo que ahorras.' : 'Di quién te cobra la luz y verás lo que ahorras.' : `¿Sigues pagando RD$ ${num(falta.vieja, 2)} por kWh?`} boton={falta.vieja === null ? 'Anotar' : 'Confirmar la tarifa'} />}{!falta && <>
    <span className="cifra-l" style={{ marginTop: 6 }}><span className="rd">{x.ahorro !== null && '≈ '}RD$</span><Cifra v={x.ahorro} dec={0} /></span>
    {/* Los kWh son de este mes: mirando otro, no se enseñan. */}{o && (i ?? 11) === 11 && <div className="ahorro-o"><span className="fila entre dn-ap"><span className="etiqueta tinta2">De tus paneles</span><b>{enKwh(o.propio)}</b></span><Aparte o={o} planta={s.tipo === 'aislado'} /></div>}
    <div ref={ref} className="hueco"><Hueco libre={libre} alto={alto + 24} min={48}>{(H) => <div className="meses" onPointerLeave={(e) => { if (e.pointerType === 'mouse') elegir(null) }}>{M.map((q, j) => <button type="button" key={q.mes} aria-label={`${q.mes}: ${q.ahorro === null ? 'sin dato' : `≈ RD$ ${num(q.ahorro, 0)}`}`} onPointerEnter={() => elegir(j)} onFocus={() => elegir(j)} onBlur={() => elegir(null)} onClick={() => elegir(j)}><i style={{ height: q.ahorro === null ? 0 : Math.max(6, (q.ahorro / top) * (H - 24) * k), background: (i ?? 11) === j ? 'var(--sol)' : 'color-mix(in srgb, var(--sobreMarino2) 42%, transparent)', borderRadius: (i ?? 11) === j ? 10 : 5 }} /><span>{q.mes[0]}</span></button>)}</div>}</Hueco></div></>}</div>
}
/** Falta una cifra que solo sabe el dueño: se dice qué se gana y se anota en Ahorro. */
function Anotar({ t, boton }: { t: string; boton: string }) { const c = usar(); return <div className="anotar"><p className="etiqueta tinta2">{t}</p><button type="button" className="bt chico en-sol" onClick={() => navega(c, 'dinero', 'Ahorro')}>{boton}</button></div> }
/** Lo que va de mes: el dinero si hay tarifa, y si no la energía. Los días que faltan ya tienen su sitio; el que no se leyó va rayado. */
export function CeldaMes({ fuerte, libre, alto = 124 }: Alto & { /** Es la pieza de color de la pantalla. */ fuerte?: boolean }) {
  const { sistema: s } = usarQuieto(), { b } = useResumen(), M = useMemo(() => mesDe(s, { v: b.sol, van: b.van }), [s, b]), [sel, elegir] = useState<number | null>(null), [sobre, mirar] = useState<number | null>(null), D = M.dias, n = D.length, top = Math.max(1, ...D.map((q) => q.v ?? 0)), i = sobre ?? sel, x = i === null ? null : D[i] ?? null, rd = M.ahorro !== null && !x
  // Los que no han llegado no se eligen: se queda en hoy.
  const pon = (f: (i: number | null) => void) => (j: number | null) => f(j === null ? null : Math.min(j, n - 1)), rotulo = (j: number) => nombreDe('dia', n - 1 - j)
  return <div className={`celda c-mes ${fuerte ? 'mar' : ''}`}><div className="cabeza"><Insignia n={rd ? 'billete' : 'sol'} de="galleta7" a="galleta12" t={36} fondo={fuerte ? 'var(--sol)' : 'var(--solCaja)'} tinta={fuerte ? '#2B1700' : 'var(--sobreSol)'} /><Titulo t={x ? x.largo : `${rd ? 'Ahorro de' : 'Sol de'} ${M.titulo}`} a={rd ? 'dinero' : 'energia'} />{sel !== null && <BotonIcono n="cerrar" nombre="Ver el mes entero" chico claro onClick={() => elegir(null)} />}</div>
    <div className="fila entre c-mes-v">{rd && <span className="cifra-l"><span className="rd">≈ RD$</span><Cifra v={M.ahorro} dec={0} /></span>}{x && x.v === null ? <span className="cifra-s tinta2">Sin lecturas</span> : <span className={rd ? 'cifra-s' : 'cifra-l'}><Cifra v={x ? x.v : M.total} dec={x ? 1 : 0} u="kWh" /></span>}</div>{!x && M.faltan > 0 && <span className="etiqueta tinta2">{diasFaltan(M.faltan)}</span>}
    <Hueco libre={libre} alto={alto} min={72}>{(H) => <Columnas fija sinTramo n={M.de} rotulo={rotulo} alto={H} izq={0} der={0} arriba={4} llena={0.72} max={22} sel={sel} elegir={pon(elegir)} sobre={sobre} mirar={pon(mirar)} nombre={`Lo producido cada día de ${M.titulo}`} dice={(j) => { const q = D[Math.min(j, n - 1)]!; return `${q.largo}: ${q.v === null ? 'sin lecturas' : `${num(q.v, 1)} kWh`}` }}>{(m) => ({ barras: Array.from({ length: M.de }, (_, j) => { const v = D[j]?.v ?? null, h = v === null ? 3 : Math.max(4, (v / top) * (m.aba - m.arr)); return <rect key={j} x={m.x(j)} y={m.aba - h} width={m.a} height={h} rx={Math.min(5, m.a / 2.4, h / 2)} fill={v === null ? 'currentColor' : 'var(--sol)'} opacity={v === null ? 0.16 : i === null ? (j === n - 1 ? 1 : fuerte ? 0.72 : 0.62) : i === j ? 1 : 0.4} style={{ transition: 'opacity .15s' }} /> }) })}</Columnas>}</Hueco></div>
}
const DE_QUE = { cotizacion: 'factura', factura: 'billete', visita: 'visita', plan: 'documento', tarifa: 'billete', servicio: 'llave' } as const
/** Lo que espera respuesta y lo que viene. Solo lo que pide contestar lleva color. */
export function CeldaPendiente() {
  const c = usar(), L = pendientesDe(c.sistema, hayDe(c.sistema)), abre = (q: (typeof L)[number]) => (q.de ? c.ir({ id: q.ve, de: q.de }) : navega(c, q.ve, q.nombre)), n = L.filter((q) => q.pide).length
  return <div className="celda pend"><div className="cabeza"><Insignia n="campana" de="gema" a="galleta6" t={36} /><h2>Pendiente</h2>{n > 0 && <span className="pildora aviso">{n === 1 ? 'Espera tu respuesta' : `${n} esperan`}</span>}</div>{L.map((q) => <button type="button" key={q.id} className={q.pide ? 'pide' : ''} onClick={() => abre(q)}><Icono n={DE_QUE[q.que]} t={22} /><span className="crece"><b>{q.t}</b><small>{q.d}</small></span>{q.v && <b className="cifra-s">{q.v}</b>}<Icono n="derecha" t={18} /></button>)}{tapado() && <DeElCliente />}{L.length < 4 && !L.some((q) => q.que === 'servicio') && <button type="button" className="bt chico tono pend-s" onClick={() => navega(c, 'pedir', 'Pedir servicio')}><Icono n="llave" t={18} />Pedir servicio</button>}</div>
}
export const CeldaRetorno = () => (tapado() ? <Suyo t="Tu inversión" /> : <Retorno />)
function Retorno() {
  const { sistema: s } = usarQuieto(), q = inversionDe(s)
  // La tarifa la pide «Ahorro», una sola vez.
  if (q.falta === 'tarifa') return null
  if (q.falta) return <div className="celda"><Anotar t="Tu inversión" boton="Anotar costo" /></div>
  return <div className="celda"><div className="fila entre"><span className="cifra-m"><Cifra v={q.parte === null ? null : q.parte * 100} dec={0} u="%" /></span>{q.anios !== null && <span className="etiqueta tinta2">≈ {num(q.anios, 1)} años</span>}</div><Onda v={q.parte} color="var(--bien)" /><span className="etiqueta tinta2">de tu inversión, recuperado</span></div>
}
export function CeldaCO2() { const { sistema: s } = usarQuieto(); return <Dato n="hoja" nombre="de CO₂ este mes" v={co2De(s)} dec={0} u="kg" aprox /> }

/** Las horas sin luz de los últimos siete días: en una batería de respaldo, ese es su trabajo. */
function Cubrio({ alto }: { alto: number }) {
  const { sistema: s, ahora, estado } = usarQuieto(), C = calleSemana(s, estado, ahora), D = C.dias.map((d) => ({ ...d, h: C.cortes.filter((a) => a.dia === d.n).reduce((t, a) => t + Math.min(a.hasta, d.n === C.hoy ? ahora : 24) - a.desde, 0) })), top = Math.max(2, ...D.map((q) => q.h))
  return <div className="cubrio"><div className="fila entre"><span className="etiqueta tinta2">Sin red, {C.dice ?? 'en 7 días'}</span><b className="cifra-s">{C.horas === null ? '—' : C.veces ? duracion(C.horas) : 'Ninguna vez'}</b></div>{!!C.horas && <div className="cubrio-b" role="img" aria-label={D.filter((q) => q.h).map((q) => `${q.t}, ${duracion(q.h)}`).join('; ')}>{D.map((q) => <span key={q.n}><i style={{ height: alto }}>{q.h > 0 && <em style={{ height: `${Math.max(14, (q.h / top) * 100)}%` }} />}</i><small>{q.t}</small></span>)}</div>}</div>
}
export function CeldaBateria({ compacta }: { compacta?: boolean }) {
  const [ref, { h: alto }] = useAncho<HTMLDivElement>(), { m, dia, ahora, h, mirada, sistema: s, estado } = usar(), { autonomia: a, llena } = useResumen(), hay = usePieza('bateria'), eq = s.equipos.find((e) => e.id === 'bateria'), pieza = hay && ((eq && piezaDe(eq, s.tipo)) ?? hay[0]), kw = m.bateria, carga = (kw ?? 0) < -0.05, usa = (kw ?? 0) > 0.05
  // De respaldo, quieta es lo normal: lo que cuenta es para cuánto da si se va la luz.
  const respaldo = usoDe(s) === 'respaldo', luz = respaldo && !m.sinLuz && kw !== null ? siSeVaLaLuz(s) : null, lista = respaldo && kw !== null && !carga && !usa && (m.soc ?? 0) >= 90, dura = luz ? luz.horas : respaldo && !m.sinLuz ? null : a
  return <div className={`celda bat bateria ${pieza ? 'con-foto' : ''}`}><div className="cabeza"><Insignia n="bateria" de="cuadrado" a="galleta4" t={36} /><Titulo t="Batería" a="equipos" /><span className="pildora">{kw === null ? 'Sin lectura' : carga ? <><Icono n="arriba" t={14} />{num(-kw)} kW</> : usa ? <><Icono n="abajo" t={14} />{num(kw)} kW</> : lista ? <><Icono n="escudo" t={14} />Lista</> : 'En reposo'}</span></div>
    <div className="bat-c" ref={ref}>{pieza ? <div className="bat-foto"><FotoEstudio id={pieza} alto={compacta ? Math.min(340, Math.max(170, alto - 14)) : 232} carga={m.soc} luz={estado === 'sindatos' ? null : 'bien'} /></div> : <Tanque v={m.soc} kw={kw} reserva={s.planta.reserva} w={compacta ? 78 : 104} h={compacta ? 132 : 176} />}<div className="crece bat-d"><span className="cifra-xl"><Cifra v={m.soc} dec={0} u="%" /></span>
      <div className="pares"><div><b className={respaldo ? 'cifra-m' : 'cifra-s'}>{dura === null ? '—' : dura >= 47 ? '+2 días' : `${luz || respaldoSupuesto(s) ? '≈ ' : ''}${duracion(luz ? Math.round(dura * 2) / 2 : Math.round(dura * 6) / 6)}`}</b><span className="etiqueta tinta2">{respaldo && !m.sinLuz ? 'ante un corte' : 'de respaldo'}</span></div>{llena && carga ? <div><b className="cifra-s">{reloj(llena)}</b><span className="etiqueta tinta2">llena</span></div> : <div><b className="cifra-s"><Cifra v={m.soc === null ? null : (m.soc / 100) * s.planta.bateriaKwh} u="kWh" /></b><span className="etiqueta tinta2">almacenados</span></div>}</div></div></div>
    <div className="bat-g">{respaldo && s.tipo !== 'aislado' ? <Cubrio alto={compacta ? 34 : 48} /> : <Chispa v={dia.soc} esperado={dia.soc} color="var(--bateriaTrazo)" relleno="var(--bateria)" alto={compacta ? 44 : 56} hasta={Math.round(ahora * 6)} marca={mirada ?? h} />}</div></div>
}
export function CeldasBateria() {
  const { sistema: s } = usarQuieto(), { b } = useResumen()
  return <><Dato n="entrada" nombre="Cargado hoy" v={b.solBateria} u="kWh" /><Dato n="salida" nombre="Descargado hoy" v={b.bateriaSale} u="kWh" /><Dato n="corazon" nombre="Salud" v={s.soh} dec={0} u="%" /></>
}
/** Carrusel de equipos: la imagen manda, con su lectura viva y los años de garantía. El Link es uno más. */
export function CarruselEquipos() {
  const c = usar(), { sistema: s, abrir, estado } = c, { b } = useResumen(), k = linkDe(s, estado)
  return <div className="carrusel" role="list" aria-label="Tus equipos">{s.equipos.map((e) => { const r = resumenEquipo(e, c, b), falla = e.id === malo(s, estado), muda = e.id === 'link' && !k.enLinea; return (
    <button type="button" role="listitem" key={e.id} className={`celda eq ${e.id === 'bateria' ? 'bat' : e.id === 'paneles' ? 'sol' : e.id === 'link' ? 'mar' : ''}`} onClick={() => abrir({ tipo: 'equipo', id: e.id })} aria-label={`${e.nombre}, ${e.modelo}`}>
      <ImagenEquipo id={e.id} alto={164} /><span className="ic chico claro abre"><Icono n="diagonal" t={20} /></span>{e.id === 'link' && <i className={`luz-link ${muda ? '' : 'on'}`} />}
      <span className="eq-pie"><span className="subtitulo">{e.cantidad > 1 ? `${e.cantidad} ${e.id === 'paneles' ? 'paneles' : e.id === 'inversor' ? 'inversores' : 'baterías'}` : e.nombre}</span>{e.modelos ? e.modelos.map((q, i) => <span key={i} className="etiqueta tinta2 corta">{q.n} × {q.modelo}</span>) : <span className="etiqueta tinta2 corta">{e.modelo === e.nombre ? e.marca : e.modelo}</span>}<span className="fila entre" style={{ marginTop: 8 }}>{e.id === 'link' ? <span className="fila cifra-s">{muda ? 'Sin conexión' : <>{k.via ?? 'En línea'}<Senal n={k.barras} t={20} /></>}</span> : <span className="cifra-s">{falla ? <span className="fila"><Icono n="alerta" t={20} /><Cifra v={r.v} dec={r.dec} u={r.u} van={r.van} /></span> : <Cifra v={r.v} dec={r.dec} u={r.u} van={r.van} />}</span>}<span className="etiqueta tinta2 fila" style={{ gap: 4 }}>{e.id === 'link' ? <><Icono n="reloj" t={16} />{k.hace}</> : <><Icono n="escudo" t={16} />{garantia(e)}</>}</span></span></span>
    </button>) })}</div>
}
export function CeldaClima() {
  const { h } = usar(), { clima: c } = useResumen(), { sistema: s } = usarQuieto(), noche = c.cielo === 'noche' || h < SALE || h > PONE, NOMBRE = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
  const y = (q: number) => 46 - Math.sin(Math.min(1, Math.max(0, (q - SALE) / (PONE - SALE))) * Math.PI) * 38, x = (q: number) => 10 + ((q - SALE) / (PONE - SALE)) * 180, q = Math.min(PONE, Math.max(SALE, h))
  return <div className={`celda clima ${noche ? 'n' : ''}`}><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="etiqueta" style={{ opacity: 0.85 }}>{s.sector}</span><span className="cifra-xl" style={{ display: 'block', marginTop: 2 }}><Cifra v={c.temp} dec={0} /><span className="grado">°</span></span><span className="subtitulo">{c.temp === null ? 'Sin pronóstico' : NOMBRE[c.cielo]}</span></div><div style={{ marginRight: -6 }}><Clima c={c.cielo} t={118} /></div></div>
    <svg viewBox="0 0 200 64" className="arco-sol" aria-label={`Sale ${reloj(SALE)}, se pone ${reloj(PONE)}`} role="img"><path d={`M${Array.from({ length: 41 }, (_, i) => { const z = SALE + ((PONE - SALE) * i) / 40; return `${x(z).toFixed(1)} ${y(z).toFixed(1)}` }).join('L')}`} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray=".1 5" strokeLinecap="round" opacity=".55" /><path d="M0 47h200" stroke="currentColor" strokeWidth="1" opacity=".3" />{!noche && <g transform={`translate(${x(q)} ${y(q)})`}><path d={trazo('galleta12', 'galleta12', 0, 7)} fill="#FFC24F" stroke="#fff" strokeWidth="2" /></g>}<text x="0" y="61" fontSize="9.5" fontWeight="600" fill="currentColor">{reloj(SALE)}</text><text x="200" y="61" textAnchor="end" fontSize="9.5" fontWeight="600" fill="currentColor">{reloj(PONE)}</text></svg></div>
}
const RUMBO = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste']
export function CeldasClima() {
  const { clima: c } = useResumen()
  return <><div className="celda dato"><Icono n="sol" t={20} /><span className="cifra-s junto">{c.irradiancia !== null && '≈'}<Cifra v={c.irradiancia} dec={0} /></span><span className="etiqueta tinta2 junto">W/m²</span><i className="medio" style={{ ['--v' as string]: Math.min(1, (c.irradiancia ?? 0) / 1000), ['--c' as string]: 'var(--sol)' }} /></div>
    <div className="celda dato"><Icono n="nube" t={20} /><span className="cifra-s"><Cifra v={c.nubes} dec={0} u="%" /></span><span className="etiqueta tinta2">Nubes</span><i className="medio" style={{ ['--v' as string]: (c.nubes ?? 0) / 100, ['--c' as string]: 'var(--calle)' }} /></div>
    <div className="celda dato"><Icono n="gota" t={20} /><span className="cifra-s"><Cifra v={c.humedad} dec={0} u="%" /></span><span className="etiqueta tinta2">Humedad</span><i className="medio" style={{ ['--v' as string]: (c.humedad ?? 0) / 100, ['--c' as string]: 'var(--bateria)' }} /></div>
    <div className="celda dato"><svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden style={{ margin: '-5px 0' }}><circle r="13" fill="none" stroke="currentColor" strokeWidth="1.500" strokeDasharray="1 3.080" opacity=".5" /><path d="M0-9 5 6 0 3-5 6Z" fill="currentColor" opacity={c.rumbo === null ? 0 : 1} transform={`rotate(${(c.rumbo ?? 0) + 180})`} /></svg><span className="cifra-s"><Cifra v={c.viento} dec={0} u="km/h" /></span><span className="etiqueta tinta2">Viento{c.rumbo === null ? '' : ` del ${RUMBO[Math.round(c.rumbo / 45) % 8]}`}</span></div></>
}
export function CeldaHoras() { const { clima: c } = useResumen(); if (!c.horas.length) return null; return <div className="celda horas-c"><div className="horas">{c.horas.slice(0, 14).map((x) => <div key={x.h}><span className="etiqueta tinta2">{horaEje(x.h).replace(' ', ' ')}</span><Clima c={x.cielo} t={36} /><b className="subtitulo">{num(x.temp, 0)}°</b><span className="lluvia">{x.lluvia}</span></div>)}</div></div> }
/** Energía propia: cuánto de la casa no vino de la calle, y cuánto del sol se quedó en casa. Las ocho cifras a la vez. */
export function CeldaPropia() {
  const { sistema: s, estado } = usarQuieto(), { b } = useResumen(), P = useMemo(() => propiaDe(s, b, estado === 'sindatos'), [s, b, estado]), [ref, visto] = useVisto<HTMLDivElement>()
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="escudo" de="gema" a="galleta9" t={36} fondo="var(--bienCaja)" tinta="var(--sobreBien)" /><h2>Energía propia</h2>{!loDice(s) && <span className="etiqueta tinta2">% ≈</span>}</div><div className="propia">{([['casa', 'Consumo sin la red'], ['sol', 'Sol que se queda']] as const).map(([k, t]) => <div key={k} className={`p-${k}`}><h3 className="etiqueta tinta2">{t}</h3><div>{P.map((q, i) => <span key={q.t}><b>{q[k] === null ? '—' : <>{num(q[k]! * 100, 0)}<small>%</small></>}</b><i><em style={{ height: visto ? `${(q[k] ?? 0) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /></i><small className="tinta2">{q.t}</small></span>)}</div></div>)}</div></div>
}
/** Siete días: temperatura y lo que se espera producir, con su margen a rayas. */
export function CeldaSemana() {
  const { clima, previsto } = useResumen(), c = { ...clima, dias: clima.dias.map((d, i) => (i ? d : { ...d, kwh: previsto ?? d.kwh })) }, top = Math.max(1, ...c.dias.map((d) => (d.kwh ?? 0) + d.mas)), { sistema: s } = usarQuieto(), firma = firmaClima(s), [ref, visto] = useVisto<HTMLDivElement>()
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="sol" de="galleta12" a="flor" t={36} fondo="var(--solCaja)" tinta="var(--sobreSol)" /><Titulo t="Pronóstico de producción" a="clima" /><span className="etiqueta tinta2">kWh ≈</span></div><div className="semana">{c.dias.map((d, i) => <div key={d.nombre}><b className="cifra-s" style={{ fontSize: fijo(17, 1.3) }}>{num(d.kwh, 0)}</b><span className="tubo"><i style={{ height: visto && d.kwh !== null ? `${((d.kwh + d.mas) / top) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /><i className="lleno" style={{ height: visto && d.kwh !== null ? `${(Math.max(0, d.kwh - d.menos) / top) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /></span><Clima c={d.cielo} t={34} /><span className="etiqueta" style={{ fontWeight: i ? 500 : 700 }}>{d.nombre}</span><span className="mini"><b>{num(d.max, 0)}°</b> <span className="tinta2">{num(d.min, 0)}°</span></span></div>)}</div>{!c.dias.length && <p className="etiqueta tinta2">Sin pronóstico por ahora</p>}{firma && <p className="mini tinta2" style={{ marginTop: 8 }}>{firma}</p>}</div>
}
const SOL: Serie[] = ['pv']
export function CeldaGeneracion({ alto = 158, libre }: Alto) {
  const { sistema: s, ir } = usarQuieto(), { b, esperado } = useResumen(), [p, poner] = useState<'sem' | 'mes' | 'anio'>('mes'), [abierta, elegir] = useState<number | null>(null), [sobre, mirar] = useState<number | null>(null), [forma] = useForma(), dias = p !== 'anio', seguidos = dias && forma === 'lineas'
  const { d, total, parte, faltan } = useMemo(() => produccionDe(s, p, { v: b.sol, e: esperado, van: b.van }), [p, s, b, esperado]), n = d.length, tramo = useMemo(() => nuevoPeriodo(n), [p, n]), S = useDiasSeguidos(s.id, n - 1, n, tramo, SOL, seguidos, SOL), sel = seguidos ? null : abierta, i = seguidos ? null : sobre ?? sel, q = i === null ? null : d[i], que = dias ? 'dia' as const : 'mes' as const // eslint-disable-line react/exhaustive-deps
  return <div className="celda"><div className="fila entre" style={{ flexWrap: 'wrap', rowGap: 12 }}><div><span className="cifra-l"><Cifra v={q ? q.v : total} dec={0} u="kWh" van={q?.van} /></span><p className="etiqueta tinta2">{q ? `${q.largo}${q.rinde === null ? '' : `, ${num(q.rinde * 100, 0)} % de lo esperado`}` : parte === null ? 'producidos' : `${num(parte * 100, 0)} % de lo esperado`}{!q && faltan > 0 && `, ${diasFaltan(faltan)}`}</p></div><div className="per-b"><Grupo bajo nombre="Periodo" v={p} poner={(v) => { poner(v); elegir(null) }} de={[['sem', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']]} />{dias && <ModoGrafica bajo />}</div></div><div className="hueco" style={{ marginTop: 16 }}><Hueco libre={libre} alto={alto} min={90}>{(H) => seguidos ? <DiasSeguidos S={S} alto={H} /> : <Barras key={p} d={d} alto={H} elegida={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} rotulo={rotulos(n, (j) => nombreDe(que, n - 1 - j))} />}</Hueco></div>{!libre && sel !== null && <div className="cmp-en"><Composicion que={que} k={n - 1 - sel} esperado={dias || sel < n - 1 ? d[sel]!.e : null} cerrar={() => elegir(null)} antes={sel ? () => elegir(sel - 1) : undefined} despues={sel < n - 1 ? () => elegir(sel + 1) : undefined} entrar={() => ir({ id: 'energia', de: que, eq: n - 1 - sel ? String(n - 1 - sel) : undefined })} /></div>}</div>
}
export function CeldaCalor({ alto = 196, dias = 14, libre }: Alto & { dias?: number }) { const { sistema: s } = usarQuieto(), F = calorDe(s, dias); return <div className="celda sol"><div className="cabeza"><Insignia n="reloj" de="galleta6" a="galleta9" t={36} /><h2>Producción por hora</h2></div><div className="hueco" style={{ marginTop: 12 }}><Hueco libre={libre} alto={alto} min={120}>{(A) => <Calor d={F.map((f) => f.horas)} dias={F.map((f) => f.t)} alto={A} />}</Hueco></div></div> }
export function CeldaCalle({ alto = 176, libre }: Alto) {
  const { sistema: s, estado, ahora } = usarQuieto(), Q = calleSemana(s, estado, ahora)
  return <div className="celda"><div className="cabeza"><Insignia n="poste" de="gema" a="galleta4" t={36} /><Titulo t="Red eléctrica, 7 días" a="calle" /></div><div className="fila" style={{ flexWrap: 'wrap', gap: '8px 18px', margin: '6px 0 12px' }}><div><span className="cifra-m">{Q.horas === null ? '—' : duracion(Math.round(Q.horas * 60) / 60)}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>sin red</span></div><div><span className="cifra-m">{Q.veces ?? '—'}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>{Q.veces === 1 ? 'corte' : 'cortes'}</span></div>{Q.dice && <span className="etiqueta tinta2">{Q.dice}</span>}{Q.cubrio && <div style={{ flex: '1 0 auto', textAlign: 'right' }}><span className="pildora" style={{ background: 'color-mix(in srgb, var(--bateria) 24%, transparent)' }}><Icono n="bateria" t={16} />{Q.cubrio}</span></div>}</div>
    <div className="hueco"><Hueco libre={libre} alto={alto} min={110}>{(H) => <Apagones d={Q.cortes} dias={Q.dias} hoy={Q.hoy} ahora={ahora} cubre={Q.todos} alto={H} />}</Hueco></div></div>
}
export function CeldaTension() { const { sistema: s, h, m } = usar(), r = calleDe(s, h, m.sinLuz, m.suelto), sin = m.calle === null && !m.sinLuz; return <><div className="celda"><div className="fila entre apila"><span className="etiqueta tinta2">Tensión</span><span className="cifra-s"><Cifra v={sin ? null : r.tension} dec={0} u="V" /></span></div><Rango v={sin ? null : r.tension} a={195} b={275} bueno={[216, 254]} {...rangoRed(s, h)} visto={r.min === null || r.max === null ? undefined : [r.min, r.max]} u="V" /></div><div className="celda"><div className="fila entre apila"><span className="etiqueta tinta2">Frecuencia</span><span className="cifra-s"><Cifra v={sin ? null : r.frecuencia} dec={2} u="Hz" /></span></div><Rango v={sin ? null : r.frecuencia} a={58.4} b={61.4} bueno={[59.3, 60.5]} dec={1} u="Hz" /></div></> }
export function CeldaSalud({ aro = 124 }: { aro?: number }) {
  const { sistema: s, estado } = usarQuieto(), { total: t, partes } = saludDe(s, estado), mal = t !== null && t <= 80, [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), IC: Record<string, NombreIcono> = { produccion: 'sol', equipos: 'equipos', bateria: 'bateria', mantenimiento: 'llave' }
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="corazon" de="galleta9" a="flor" t={36} /><h2>Salud del sistema</h2></div><div className="fila salud" style={{ gap: 18, margin: 'auto 0', paddingTop: 8 }}><div style={{ position: 'relative', width: aro, height: aro, flex: 'none', color: t === null ? 'var(--tinta2)' : mal ? 'var(--sobreFalla)' : 'var(--sobreBien)' }}><svg viewBox="-50 -50 100 100" width={aro} height={aro} aria-hidden><path d={trazo('circulo', 'galleta9', k * ((t ?? 100) / 100) * 1.1, 50, k * 0.5)} fill={t === null ? 'var(--celda3)' : mal ? 'var(--fallaCaja)' : 'var(--bienCaja)'} /></svg><span className="cifra-l centro"><Cifra v={t} dec={0} /></span></div>
    <div className="crece partes">{partes.map((p) => { const v = p.valor; return <div key={p.id}><Icono n={IC[p.id] ?? 'corazon'} t={18} /><span className="etiqueta crece">{p.nombre}</span><b>{v ?? '—'}</b><i><em style={{ width: `${(v ?? 0) * Math.min(1, k)}%`, background: (v ?? 0) < 60 ? 'var(--fallaViva)' : (v ?? 0) < 80 ? 'var(--sol)' : 'var(--bien)' }} /></i></div> })}</div></div></div>
}
export function CeldaVisita() {
  const c = usar(), v = citaDe(c.sistema)
  if (!v) return <div className="celda visita"><Icono n="visita" /><span className="crece"><span className="subtitulo">Sin visita por delante</span></span></div>
  return <button type="button" className="celda visita" onClick={() => navega(c, 'visitas', 'Visitas e informes')}><span className="hoja"><i>{v.mes}</i><b>{v.dia}</b></span><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>{v.titulo}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>{v.detalle}</span></span><span className="ic chico claro abre"><Icono n="diagonal" t={20} /></span></button>
}
export const CeldaContrato = () => (tapado() ? <Suyo t="Tu plan" /> : <Contrato />)
function Contrato() { const { sistema: s } = usarQuieto(), c = s.contrato, sin = !c.nombre, ido = c.queda < 0, poco = c.queda < 45; return <div className={`celda dato ${poco ? 'sol' : ''}`}><Icono n="documento" t={20} /><span className="cifra-s">{sin ? 'Sin plan' : ido ? 'Vencido' : c.queda === 1 ? '1 día' : `${c.queda} días`}</span><span className="etiqueta tinta2">{sin ? 'de mantenimiento' : ido ? `tu ${c.nombre}` : `${c.queda === 1 ? 'le queda' : 'le quedan'} a tu ${c.nombre}`}</span>{poco && !ido && <i className="medio" style={{ ['--v' as string]: c.queda / 365, ['--c' as string]: 'var(--sol)' }} />}</div> }
