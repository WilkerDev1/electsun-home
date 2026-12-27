import { useMemo, useState } from 'react'
import { muelles } from '../../../tokens'
import { usar, useResumen } from '../contexto'
import { loDice, propiaDe } from '../datos/equipo.ts'
import { duracion, en, num, PONE, reloj, SALE, suma } from '../datos/modelo.ts'
import { caidoDe, stringsDe, ayerDe, calleDe, historiaDe, HOY, lecturas, linkDe, mesesDe } from '../datos/sistemas.ts'
import { enPalabras } from '../datos/dicho.ts'
import { energiaDe } from '../datos/cliente.ts'
import { hayDe, pendientesDe } from '../datos/inicio.ts'
import { NAV, navega } from '../ui/Navegacion'
import { Clima } from '../dibujos/clima'
import { trazo } from '../formas'
import { Balance } from '../graficas/Balance'
import { Arco, Chispa, horaEje, Onda } from '../graficas/comun'
import { FichasDia, GraficaDia, type Serie } from '../graficas/Dia'
import { Apagones, Barras, Calor, Rango, Tanque } from '../graficas/Varias'
import { Icono, type NombreIcono } from '../iconos'
import { useAncho, useMuelle, useVisto } from '../movimiento'
import { BotonIcono, Cambio, Cifra, Grupo, Insignia, Llena } from '../ui/base'
import { ImagenEquipo, resumenEquipo, Senal } from './equipos'
import { FotoEstudio, usePieza } from './estudio'

/** Celda pequeña: icono, cifra y nombre. Es la pieza más repetida; el nombre siempre va debajo de la cifra. */
export const Dato = ({ n, nombre, v, dec = 1, u, tono = '', children, texto, signo, aprox }: { n?: NombreIcono; nombre: string; v?: number | null; dec?: number; u?: string; tono?: string; children?: React.ReactNode; texto?: string; signo?: boolean; aprox?: boolean }) => (
  <div className={`celda dato ${tono}`}>{n && <Icono n={n} t={20} style={{ opacity: 0.85 }} />}<span className={`cifra-s ${aprox ? 'junto' : ''}`}>{aprox && v != null && '≈'}{texto ?? <Cifra v={v} dec={dec} u={u} signo={signo} />}</span><span className="etiqueta tinta2">{nombre}</span>{children}</div>
)
/** El nombre de una pieza del inicio, que lleva a su página. En cualquier otra pantalla es solo el nombre. */
export function Titulo({ t, a }: { t: string; a: string }) { const c = usar(); return <h2>{c.ver.id === 'inicio' ? <button type="button" className="tit-a" onClick={() => navega(c, a, NAV.cliente.flatMap((g) => g.de).find((q) => q.id === a)?.nombre ?? t)}>{t}<Icono n="derecha" t={16} /></button> : t}</h2> }
export function AvisoEstado() {
  const { estado, sistema: s, ahora, avisar } = usar(), { autonomia: a } = useResumen()
  if (estado === 'sinluz') return <div className="bloque aviso-b"><div className="celda mal grande"><Insignia n="sinluz" de="estallido" a="galleta9" t={56} fondo="var(--fallaViva)" tinta="#fff" /><div className="crece"><h2 className="titular">Se fue la luz</h2><p className="etiqueta tinta2">Hoy, {reloj(ahora - 0.783)}, lleva 47 min</p></div></div>
    <div className="celda bat grande"><span className="crece"><span className="cifra-m">{a === null ? '—' : duracion(Math.round(a * 2) / 2)}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>te dura la batería</span></span><button type="button" className="bt chico tono" onClick={() => avisar('Seguirás viendo el apagón en vivo')}>Ver consejos</button></div></div>
  if (estado === 'normal' && s.suelto) return <div className="bloque aviso-b"><div className="celda cal grande"><Insignia n="poste" de="gema" a="galleta6" t={56} fondo="var(--calle)" tinta="#fff" /><div className="crece"><h2 className="titular suelto-t">Hay luz en la calle, pero tu casa va con el sol y la batería</h2><p className="etiqueta tinta2">Hoy, {reloj(ahora - s.suelto)}, lleva {duracion(s.suelto)}</p></div></div>
    <div className="celda bat grande"><span className="crece"><span className="cifra-m">{a === null ? '—' : a > 47 ? 'Más de 2 días' : `≈ ${duracion(Math.round(a * 2) / 2)}`}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>te dura la batería, sin sol</span></span></div></div>
  if (estado === 'falla') return <div className="bloque aviso-b"><div className="celda mal grande"><Insignia n={s.averia ? 'inversor' : 'panel'} de="triangulo" a="galleta4" t={56} fondo="var(--fallaViva)" tinta="#fff" icono={26} /><div className="crece"><h2 className="titular">{s.averia ? 'El inversor está parado' : `${stringsDe(s).length === 2 ? 'Medio techo' : 'Parte del techo'} sin producir`}</h2><p className="etiqueta tinta2">{!s.averia && `Es el string ${caidoDe(s) + 1}. `}Hoy, 9:40 am, lleva {duracion(Math.max(0.1, ahora - 9.67))}</p></div></div>
    <div className="celda grande"><span className="crece etiqueta">Pide la revisión y va con las lecturas de hoy.</span><button type="button" className="bt chico" onClick={() => avisar('Revisión pedida')}>Pedir revisión</button></div></div>
  if (estado === 'sindatos') return <div className="bloque aviso-b"><div className="celda cal grande"><Insignia n="sindatos" de="gema" a="galleta6" t={56} fondo="var(--calle)" tinta="#fff" /><div className="crece"><h2 className="titular">Tu Link no responde</h2><p className="etiqueta tinta2">Hoy, {reloj(ahora - 0.95)}, lleva 57 min</p></div></div>
    <div className="celda grande"><span className="crece etiqueta">Mira si el wifi de {s.nombre} funciona.</span><button type="button" className="bt chico" onClick={() => avisar('Buscando el Link')}>Reconectar</button></div></div>
  return null
}
/** El día: energía contra lo esperado y la curva que mueve el sol. */
export function CeldaDia({ alto = 200 }: { alto?: number }) {
  const { b, previsto, corte } = useResumen(), { sistema: s } = usar(), [v, poner] = useState<Serie[]>(['pv', 'casa'])
  const ayer = suma(ayerDe(s).pv.slice(0, Math.round(corte * 6)))
  return <div className="celda dia"><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="cifra-l"><Cifra v={b.sol} dec={1} u="kWh" /></span></div>{ayer > 2 && <Cambio v={(b.sol / ayer - 1) * 100} con="ayer" />}</div>
    <div className="fila" style={{ gap: 12 }}><div className="crece"><Onda v={b.sol / previsto} /></div><span className="etiqueta tinta2">≈ {num(previsto, 0)} hoy</span></div>
    <FichasDia vistas={v} poner={poner} /><GraficaDia alto={alto} vistas={v} /></div>
}
export function CeldasHoy() {
  const { dia, sistema: s, ahora } = usar(), { b } = useResumen(), i = Math.round(ahora * 6), p = dia.pv.slice(0, i).reduce<{ v: number; i: number }>((a, v, k) => ((v ?? 0) > a.v ? { v: v ?? 0, i: k } : a), { v: 0, i: 0 })
  return <><Dato n="casa" nombre="Gastado" v={b.casa} u="kWh" aprox={loDice(s)} /><Dato n="rayo" nombre={p.v > 0.2 ? `Pico, ${reloj(p.i / 6)}` : 'Pico'} v={p.v > 0.2 ? p.v : null} u="kW" /><Dato n="sol" nombre="Sol pleno" v={b.sol / s.planta.kwp} u="h" /></>
}
/** `libre`: en un panel, la gráfica toma el alto que le deje su tarjeta en vez de `alto`. */
interface Alto { alto?: number; libre?: boolean }
const Hueco = ({ libre, alto, min, children }: { libre?: boolean; alto: number; min?: number; children: (h: number) => React.ReactNode }) => (libre ? <Llena min={min}>{children}</Llena> : <>{children(alto)}</>)
export function CeldaBalance({ alto = 236, libre }: Alto) { return <div className="celda"><div className="cabeza"><Insignia n="equipos" de="galleta4" a="galleta9" t={36} /><Titulo t="De dónde y adónde" a="energia" /><span className="etiqueta tinta2">kWh</span></div><div className="hueco" style={{ marginTop: 14 }}><Hueco libre={libre} alto={alto} min={130}>{(h) => <Balance alto={h} />}</Hueco></div></div> }
export function CeldaIndependencia({ alto = 112 }: Alto) { const { b } = useResumen(); return <div className="celda bien" style={{ justifyContent: 'center' }}><Arco v={b.independencia} color="var(--bien)" alto={alto}><span className="cifra-m" style={{ marginBottom: -4 }}><Cifra v={b.independencia === null ? null : b.independencia * 100} dec={0} u="%" /></span></Arco><span className="etiqueta tinta2" style={{ textAlign: 'center', marginTop: 6 }}>sin la calle</span></div> }
export function CeldaAhorro({ alto = 74, libre }: Alto) {
  const { sistema: s } = usar(), M = useMemo(() => mesesDe(s), [s]), [i, elegir] = useState<number | null>(null), x = M[i ?? 11]!, top = Math.max(...M.map((q) => q.ahorro)), [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento)
  return <div className="celda mar ahorro"><div className="cabeza"><Insignia n="billete" de="galleta7" a="galleta12" t={36} fondo="var(--sol)" tinta="#2B1700" /><h2>Ahorro de {{ ene: 'enero', dic: 'diciembre', nov: 'noviembre', oct: 'octubre', sep: 'septiembre', ago: 'agosto', jul: 'julio', jun: 'junio', may: 'mayo', abr: 'abril', mar: 'marzo', feb: 'febrero' }[x.mes]}</h2></div>
    <span className="cifra-l" style={{ marginTop: 6 }}><span className="rd">RD$</span><Cifra v={x.ahorro} dec={0} /></span>
    <div ref={ref} className="hueco"><Hueco libre={libre} alto={alto + 24} min={48}>{(H) => <div className="meses" onPointerLeave={() => elegir(null)}>{M.map((q, j) => <button type="button" key={q.mes} aria-label={`${q.mes}: RD$ ${num(q.ahorro, 0)}`} onPointerEnter={() => elegir(j)} onFocus={() => elegir(j)} onBlur={() => elegir(null)} onClick={() => elegir(j)}><i style={{ height: Math.max(6, (q.ahorro / top) * (H - 24) * k), background: (i ?? 11) === j ? 'var(--sol)' : 'color-mix(in srgb, var(--sobreMarino2) 42%, transparent)', borderRadius: (i ?? 11) === j ? 10 : 5 }} /><span>{q.mes[0]}</span></button>)}</div>}</Hueco></div></div>
}
/** Lo que va de mes: el dinero si hay tarifa, y si no la energía. Los días que faltan ya tienen su sitio. */
export function CeldaMes({ fuerte }: { /** Es la pieza de color de la pantalla. */ fuerte?: boolean }) {
  const { sistema: s, dia, ahora } = usar(), h = useMemo(() => hayDe(s), [s]), M = useMemo(() => energiaDe(s, dia, ahora, 'mes', 0, h.dias), [s, dia, ahora, h.dias]), rd = mesesDe(s).at(-1)!.ahorro, [i, elegir] = useState<number | null>(null), D = M.tramos, top = Math.max(1, ...D.map((q) => q.b.sol)), x = i === null ? null : D[i]
  return <div className={`celda c-mes ${fuerte ? 'mar' : ''}`}><div className="cabeza"><Insignia n={h.tarifa ? 'billete' : 'sol'} de="galleta7" a="galleta12" t={36} fondo={fuerte ? 'var(--sol)' : 'var(--solCaja)'} tinta={fuerte ? '#2B1700' : 'var(--sobreSol)'} /><Titulo t={x ? x.largo : `${h.tarifa ? 'Ahorro de' : 'Sol de'} ${M.titulo.toLowerCase()}`} a={h.tarifa ? 'dinero' : 'energia'} /></div>
    <div className="fila entre c-mes-v">{h.tarifa && <span className="cifra-l"><span className="rd">RD$</span><Cifra v={rd} dec={0} /></span>}<span className={h.tarifa ? 'cifra-s' : 'cifra-l'}><Cifra v={x ? x.b.sol : M.total.sol} dec={0} u="kWh" /></span></div>
    <Llena min={44}>{(H) => <div className="c-mes-b" style={{ height: H }} onPointerLeave={() => elegir(null)}>{Array.from({ length: 31 }, (_, j) => { const q = D[j], hoy = j === D.length - 1; return <i key={j} className={q ? (hoy ? 'hoy' : '') : 'falta'} onPointerEnter={() => elegir(q ? j : null)}><em style={{ height: q ? `${Math.max(4, (q.b.sol / top) * 100)}%` : undefined }} /></i> })}</div>}</Llena></div>
}
const DE_QUE = { cotizacion: 'factura', visita: 'visita', plan: 'documento', tarifa: 'billete', servicio: 'llave' } as const
/** Lo que espera respuesta y lo que viene. Solo lo que pide contestar lleva color. */
export function CeldaPendiente() {
  const c = usar(), L = useMemo(() => pendientesDe(c.sistema, hayDe(c.sistema)), [c.sistema]), n = L.filter((q) => q.pide).length
  return <div className="celda pend"><div className="cabeza"><Insignia n="campana" de="gema" a="galleta6" t={36} /><h2>Pendiente</h2>{n > 0 && <span className="pildora aviso">{n === 1 ? 'Espera tu respuesta' : `${n} esperan`}</span>}</div>{L.map((q) => <button type="button" key={q.id} className={q.pide ? 'pide' : ''} onClick={() => navega(c, q.ve, q.nombre)}><Icono n={DE_QUE[q.que]} t={22} /><span className="crece"><b>{q.t}</b><small>{q.d}</small></span>{q.v && <b className="cifra-s">{q.v}</b>}<Icono n="derecha" t={18} /></button>)}{L.length < 4 && !L.some((q) => q.que === 'servicio') && <button type="button" className="bt chico tono pend-s" onClick={() => navega(c, 'pedir', 'Pedir servicio')}><Icono n="llave" t={18} />Pedir servicio</button>}</div>
}
export function CeldaRetorno() {
  const { sistema: s } = usar(), M = mesesDe(s), anual = M.slice(0, 11).reduce((a, x) => a + x.ahorro, 0) * (12 / 11), queda = (s.costo - s.ahorrado) / anual
  return <div className="celda"><div className="fila entre"><span className="cifra-m"><Cifra v={(s.ahorrado / s.costo) * 100} dec={0} u="%" /></span><span className="etiqueta tinta2">≈ {num(queda, 1)} años</span></div><Onda v={s.ahorrado / s.costo} color="var(--bien)" /><span className="etiqueta tinta2">de tu inversión, recuperado</span></div>
}
/** kg por kWh: el mismo factor del SENI (2024) que usa la API en `consultas/analisis.ts`. En la app llega en `ahorro.factorCo2`. */
const CO2_KG_KWH = 0.6277
export function CeldaCO2() { const { sistema: s } = usar(), kwh = mesesDe(s).at(-1)!.kwh; return <Dato n="hoja" nombre="de CO₂ este mes" v={kwh * CO2_KG_KWH} dec={0} u="kg" aprox /> }

export function CeldaBateria({ compacta }: { compacta?: boolean }) {
  const [ref, { h: alto }] = useAncho<HTMLDivElement>(), { m, dia, ahora, h, mirada, sistema: s, estado } = usar(), { autonomia: a, llena } = useResumen(), pieza = usePieza('bateria'), kw = m.bateria, carga = (kw ?? 0) < -0.05, usa = (kw ?? 0) > 0.05
  return <div className={`celda bat bateria ${pieza ? 'con-foto' : ''}`}><div className="cabeza"><Insignia n="bateria" de="cuadrado" a="galleta4" t={36} /><Titulo t="Batería" a="equipos" /><span className="pildora">{kw === null ? 'Sin lectura' : carga ? <><Icono n="arriba" t={14} />{num(-kw)} kW</> : usa ? <><Icono n="abajo" t={14} />{num(kw)} kW</> : 'En reposo'}</span></div>
    <div className="bat-c" ref={ref}>{pieza ? <div className="bat-foto"><FotoEstudio id="bateria" alto={compacta ? Math.min(340, Math.max(170, alto - 14)) : 232} interior carga={m.soc} luz={estado === 'sindatos' ? null : 'bien'} /></div> : <Tanque v={m.soc} kw={kw} reserva={s.planta.reserva} w={compacta ? 78 : 104} h={compacta ? 132 : 176} />}<div className="crece bat-d"><span className="cifra-xl"><Cifra v={m.soc} dec={0} u="%" /></span>
      <div className="pares"><div><b className="cifra-s">{a === null ? '—' : a >= 47 ? '+2 días' : duracion(Math.round(a * 6) / 6)}</b><span className="etiqueta tinta2">de respaldo</span></div>{llena && carga ? <div><b className="cifra-s">{reloj(llena)}</b><span className="etiqueta tinta2">llena</span></div> : <div><b className="cifra-s"><Cifra v={m.soc === null ? null : (m.soc / 100) * s.planta.bateriaKwh} u="kWh" /></b><span className="etiqueta tinta2">guardados</span></div>}</div></div></div>
    <div className="bat-g"><Chispa v={dia.soc} esperado={dia.soc.map((x) => x ?? 0)} color="var(--bateriaTrazo)" relleno="var(--bateria)" alto={compacta ? 44 : 56} hasta={Math.round(ahora * 6)} marca={mirada ?? h} /></div></div>
}
export function CeldasBateria() {
  const { sistema: s, dia, h, estado, m } = usar(), { b } = useResumen(), L = lecturas(s, dia, h, estado), sin = m.soc === null
  return <><Dato n="entrada" nombre="Entró hoy" v={b.solBateria} u="kWh" /><Dato n="salida" nombre="Salió hoy" v={b.bateriaSale} u="kWh" /><Dato n="termometro" nombre="Temperatura" v={sin ? null : L.bateriaTemp} dec={0} u="°C" />
    <Dato n="corazon" nombre="Salud" v={s.soh} dec={0} u="%" /><Dato n="reloj" nombre="Ciclos" v={s.ciclos} dec={0} /><Dato n="onda" nombre="Entre celdas" v={sin || !L.celdaMax ? null : (L.celdaMax - L.celdaMin!) * 1000} dec={0} u="mV" /></>
}
/** Carrusel de equipos: la imagen manda, con su lectura viva y los años de garantía. El Link es uno más. */
export function CarruselEquipos() {
  const c = usar(), { sistema: s, abrir, estado } = c, { b } = useResumen(), k = linkDe(s, estado)
  return <div className="carrusel" role="list" aria-label="Tus equipos">{s.equipos.map((e) => { const r = resumenEquipo(e, c, b), falla = estado === 'falla' && e.id === (s.averia ?? 'paneles'), muda = e.id === 'link' && !k.enLinea; return (
    <button type="button" role="listitem" key={e.id} className={`celda eq ${e.id === 'bateria' ? 'bat' : e.id === 'paneles' ? 'sol' : e.id === 'link' ? 'mar' : ''}`} onClick={() => abrir({ tipo: 'equipo', id: e.id })} aria-label={`${e.nombre}, ${e.modelo}`}>
      <ImagenEquipo id={e.id} alto={164} /><span className="ic chico claro abre"><Icono n="diagonal" t={20} /></span>{e.id === 'link' && <i className={`luz-link ${muda ? '' : 'on'}`} />}
      <span className="eq-pie"><span className="subtitulo">{e.cantidad > 1 ? `${e.cantidad} ${e.id === 'paneles' ? 'paneles' : 'baterías'}` : e.nombre}</span><span className="etiqueta tinta2 corta">{e.modelo}</span><span className="fila entre" style={{ marginTop: 8 }}>{e.id === 'link' ? <span className="fila cifra-s">{muda ? 'Sin conexión' : <>{k.via}<Senal n={k.barras} t={20} /></>}</span> : <span className="cifra-s">{falla ? <span className="fila"><Icono n="alerta" t={20} /><Cifra v={r.v} dec={r.dec} u={r.u} /></span> : <Cifra v={r.v} dec={r.dec} u={r.u} />}</span>}<span className="etiqueta tinta2 fila" style={{ gap: 4 }}>{e.id === 'link' ? <><Icono n="reloj" t={16} />{k.hace}</> : <><Icono n="escudo" t={16} />{num(e.garantia, 0)} {Math.round(e.garantia) === 1 ? 'año' : 'años'}</>}</span></span></span>
    </button>) })}</div>
}
export function CeldaClima() {
  const { h } = usar(), { clima: c } = useResumen(), { sistema: s } = usar(), noche = c.cielo === 'noche', NOMBRE = { despejado: 'Despejado', parcial: 'Sol y nubes', nublado: 'Nublado', lluvia: 'Lluvia', tormenta: 'Tormenta', noche: 'Despejado' }
  const y = (q: number) => 46 - Math.sin(Math.min(1, Math.max(0, (q - SALE) / (PONE - SALE))) * Math.PI) * 38, x = (q: number) => 10 + ((q - SALE) / (PONE - SALE)) * 180, q = Math.min(PONE, Math.max(SALE, h))
  return <div className={`celda clima ${noche ? 'n' : ''}`}><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><span className="etiqueta" style={{ opacity: 0.85 }}>{s.sector}</span><span className="cifra-xl" style={{ display: 'block', marginTop: 2 }}><Cifra v={c.temp} dec={0} /><span className="grado">°</span></span><span className="subtitulo">{NOMBRE[c.cielo]}</span></div><div style={{ marginRight: -6 }}><Clima c={c.cielo} t={118} /></div></div>
    <svg viewBox="0 0 200 64" className="arco-sol" aria-label={`Sale ${reloj(SALE)}, se pone ${reloj(PONE)}`} role="img"><path d={`M${Array.from({ length: 41 }, (_, i) => { const z = SALE + ((PONE - SALE) * i) / 40; return `${x(z).toFixed(1)} ${y(z).toFixed(1)}` }).join('L')}`} fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray=".1 5" strokeLinecap="round" opacity=".55" /><path d="M0 47h200" stroke="currentColor" strokeWidth="1" opacity=".3" />{!noche && <g transform={`translate(${x(q)} ${y(q)})`}><path d={trazo('galleta12', 'galleta12', 0, 7)} fill="#FFC24F" stroke="#fff" strokeWidth="2" /></g>}<text x="0" y="61" fontSize="9.5" fontWeight="600" fill="currentColor">{reloj(SALE)}</text><text x="200" y="61" textAnchor="end" fontSize="9.5" fontWeight="600" fill="currentColor">{reloj(PONE)}</text></svg></div>
}
export function CeldasClima() {
  const { clima: c } = useResumen()
  return <><div className="celda dato"><Icono n="sol" t={20} /><span className="cifra-s junto">≈<Cifra v={c.irradiancia} dec={0} /></span><span className="etiqueta tinta2 junto">W/m²</span><i className="medio" style={{ ['--v' as string]: Math.min(1, c.irradiancia / 1000), ['--c' as string]: 'var(--sol)' }} /></div>
    <div className="celda dato"><Icono n="nube" t={20} /><span className="cifra-s"><Cifra v={c.nubes} dec={0} u="%" /></span><span className="etiqueta tinta2">Nubes</span><i className="medio" style={{ ['--v' as string]: c.nubes / 100, ['--c' as string]: 'var(--calle)' }} /></div>
    <div className="celda dato"><Icono n="gota" t={20} /><span className="cifra-s"><Cifra v={c.humedad} dec={0} u="%" /></span><span className="etiqueta tinta2">Humedad</span><i className="medio" style={{ ['--v' as string]: c.humedad / 100, ['--c' as string]: 'var(--bateria)' }} /></div>
    <div className="celda dato"><svg width="30" height="30" viewBox="-15 -15 30 30" aria-hidden style={{ margin: '-5px 0' }}><circle r="13" fill="none" stroke="currentColor" strokeWidth="1.500" strokeDasharray="1 3.080" opacity=".5" /><path d="M0-9 5 6 0 3-5 6Z" fill="currentColor" transform={`rotate(${c.rumbo + 180})`} /></svg><span className="cifra-s"><Cifra v={c.viento} dec={0} u="km/h" /></span><span className="etiqueta tinta2">Viento del este</span></div></>
}
export function CeldaHoras() { const { clima: c } = useResumen(); return <div className="celda horas-c"><div className="horas">{c.horas.slice(0, 14).map((x) => <div key={x.h}><span className="etiqueta tinta2">{horaEje(x.h).replace(' ', ' ')}</span><Clima c={x.cielo} t={36} /><b className="subtitulo">{num(x.temp, 0)}°</b><span className="lluvia">{x.lluvia}%</span></div>)}</div></div> }
/** Energía propia: cuánto de la casa no vino de la calle, y cuánto del sol se quedó en casa. Las ocho cifras a la vez. */
export function CeldaPropia() {
  const { sistema: s, estado } = usar(), { b } = useResumen(), P = useMemo(() => propiaDe(s, b, estado === 'sindatos'), [s, b, estado]), [ref, visto] = useVisto<HTMLDivElement>()
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="escudo" de="gema" a="galleta9" t={36} fondo="var(--bienCaja)" tinta="var(--sobreBien)" /><h2>Energía propia</h2>{!loDice(s) && <span className="etiqueta tinta2">% ≈</span>}</div><div className="propia">{([['casa', 'Consumo sin la calle'], ['sol', 'Sol que se queda']] as const).map(([k, t]) => <div key={k} className={`p-${k}`}><h3 className="etiqueta tinta2">{t}</h3><div>{P.map((q, i) => <span key={q.t}><b>{q[k] === null ? '—' : <>{num(q[k]! * 100, 0)}<small>%</small></>}</b><i><em style={{ height: visto ? `${(q[k] ?? 0) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /></i><small className="tinta2">{q.t}</small></span>)}</div></div>)}</div></div>
}
/** Siete días: temperatura y lo que se espera producir, con su margen a rayas. */
export function CeldaSemana() {
  const { clima, previsto } = useResumen(), c = { ...clima, dias: clima.dias.map((d, i) => (i ? d : { ...d, kwh: previsto })) }, top = Math.max(...c.dias.map((d) => d.kwh + d.margen)), [ref, visto] = useVisto<HTMLDivElement>()
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="sol" de="galleta12" a="flor" t={36} fondo="var(--solCaja)" tinta="var(--sobreSol)" /><Titulo t="Pronóstico de tu techo" a="clima" /><span className="etiqueta tinta2">kWh ≈</span></div><div className="semana">{c.dias.map((d, i) => <div key={d.nombre}><b className="cifra-s" style={{ fontSize: 17 }}>{num(d.kwh, 0)}</b><span className="tubo"><i style={{ height: visto ? `${((d.kwh + d.margen) / top) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /><i className="lleno" style={{ height: visto ? `${((d.kwh - d.margen) / top) * 100}%` : 0, transitionDelay: `${i * 45}ms` }} /></span><Clima c={d.cielo} t={34} /><span className="etiqueta" style={{ fontWeight: i ? 500 : 700 }}>{d.nombre}</span><span className="mini"><b>{d.max}°</b> <span className="tinta2">{d.min}°</span></span></div>)}</div></div>
}
const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'], SEM = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], semanaDe = (k: number) => (((2 - k) % 7) + 7) % 7, fecha = (k: number) => { const n = HOY - k; return n > 0 ? `${n} ene` : `${31 + n} dic` }
export function CeldaGeneracion({ alto = 158, libre }: Alto) {
  const { sistema: s } = usar(), { b, esperado } = useResumen(), [p, poner] = useState<'sem' | 'mes' | 'anio'>('mes'), [i, elegir] = useState<number | null>(null), H = historiaDe(s)
  const d = useMemo(() => p === 'anio' ? mesesDe(s).map((x) => ({ t: x.mes[0]!, largo: x.mes, v: x.kwh as number | null, e: x.esperado })) : [...H.dias.slice(p === 'sem' ? -6 : -29).map((x) => ({ t: p === 'sem' ? SEM[semanaDe(x.k)]! : String(HOY - x.k > 0 ? HOY - x.k : 31 + HOY - x.k), largo: fecha(x.k), v: x.pv as number | null, e: x.esperado })), { t: p === 'sem' ? 'hoy' : '12', largo: 'Hoy', v: b.sol, e: esperado }], [p, s, H, b.sol, esperado])
  const total = d.reduce((a, x) => a + (x.v ?? 0), 0), esp = d.reduce((a, x) => a + (x.e ?? 0), 0), q = i === null ? null : d[i]
  return <div className="celda"><div className="fila entre" style={{ flexWrap: 'wrap', rowGap: 12 }}><div><span className="cifra-l"><Cifra v={q ? q.v : total} dec={0} u="kWh" /></span><p className="etiqueta tinta2">{q ? `${q.largo}, ${num(((q.v ?? 0) / (q.e || 1)) * 100, 0)} % de lo esperado` : `${num((total / esp) * 100, 0)} % de lo esperado`}</p></div><Grupo bajo nombre="Periodo" v={p} poner={(v) => { poner(v); elegir(null) }} de={[['sem', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']]} /></div><div className="hueco" style={{ marginTop: 16 }}><Hueco libre={libre} alto={alto} min={90}>{(H) => <Barras key={p} d={d} alto={H} elegida={i} elegir={elegir} cada={p === 'mes' ? 5 : 1} />}</Hueco></div></div>
}
export function CeldaCalor({ alto = 196, dias = 14, libre }: Alto & { dias?: number }) { const { sistema: s } = usar(), H = historiaDe(s); return <div className="celda sol"><div className="cabeza"><Insignia n="reloj" de="galleta6" a="galleta9" t={36} /><h2>A qué hora produces más</h2></div><div className="hueco" style={{ marginTop: 12 }}><Hueco libre={libre} alto={alto} min={120}>{(A) => <Calor d={H.calor.slice(-dias)} dias={Array.from({ length: dias }, (_, j) => { const k = dias - j; return `${HOY - k > 0 ? HOY - k : 31 + HOY - k}` })} alto={A} />}</Hueco></div></div> }
export function CeldaCalle({ alto = 176, libre }: Alto) {
  const { sistema: s, estado, ahora } = usar(), hoy = estado === 'sinluz' ? [{ dia: HOY, desde: ahora - 0.783, hasta: 24 }] : [], A = [...s.apagones, ...hoy], horas = A.reduce((a, x) => a + (x.dia === HOY ? ahora : x.hasta) - x.desde, 0)
  return <div className="celda"><div className="cabeza"><Insignia n="poste" de="gema" a="galleta4" t={36} /><h2>La calle, 7 días</h2></div><div className="fila" style={{ gap: 18, margin: '6px 0 12px' }}><div><span className="cifra-m">{duracion(Math.round(horas * 60) / 60)}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>sin luz</span></div><div><span className="cifra-m">{A.length}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>{A.length === 1 ? 'apagón' : 'apagones'}</span></div>{s.planta.bateriaKwh > 0 && A.length > 0 && <div className="crece" style={{ textAlign: 'right' }}><span className="pildora" style={{ background: 'color-mix(in srgb, var(--bateria) 24%, transparent)' }}><Icono n="bateria" t={16} />Los cubrió todos</span></div>}</div>
    <div className="hueco"><Hueco libre={libre} alto={alto} min={110}>{(H) => <Apagones d={A} dias={Array.from({ length: 7 }, (_, i) => ({ n: HOY - 6 + i, t: i === 6 ? 'Hoy' : SEM[semanaDe(6 - i)]! }))} hoy={HOY} ahora={ahora} cubre={s.planta.bateriaKwh > 0} alto={H} />}</Hueco></div></div>
}
export function CeldaTension() { const { sistema: s, h, m } = usar(), r = calleDe(s, h, m.sinLuz, m.suelto), sin = m.calle === null && !m.sinLuz; return <><div className="celda"><div className="fila entre apila"><span className="etiqueta tinta2">Tensión</span><span className="cifra-s"><Cifra v={sin ? null : r.tension} dec={0} u="V" /></span></div><Rango v={sin ? null : r.tension} a={195} b={275} bueno={[216, 254]} visto={[r.min, r.max]} u="V" /></div><div className="celda"><div className="fila entre apila"><span className="etiqueta tinta2">Frecuencia</span><span className="cifra-s"><Cifra v={sin ? null : r.frecuencia} dec={2} u="Hz" /></span></div><Rango v={sin ? null : r.frecuencia} a={58.4} b={61.4} bueno={[59.3, 60.5]} dec={1} u="Hz" /></div></> }
export function CeldaSalud({ aro = 124 }: { aro?: number }) {
  const { sistema: s, estado } = usar(), t = estado === 'falla' ? 61 : s.salud.total, [ref, visto] = useVisto<HTMLDivElement>(), k = useMuelle(visto ? 1 : 0, muelles.espacio.lento), IC: NombreIcono[] = ['sol', 'equipos', 'bateria', 'llave']
  return <div className="celda" ref={ref}><div className="cabeza"><Insignia n="corazon" de="galleta9" a="flor" t={36} /><h2>Salud del sistema</h2></div><div className="fila salud" style={{ gap: 18, marginTop: 8 }}><div style={{ position: 'relative', width: aro, height: aro, flex: 'none', color: t > 80 ? 'var(--sobreBien)' : 'var(--sobreFalla)' }}><svg viewBox="-50 -50 100 100" width={aro} height={aro} aria-hidden><path d={trazo('circulo', 'galleta9', k * (t / 100) * 1.1, 50, k * 0.5)} fill={t > 80 ? 'var(--bienCaja)' : 'var(--fallaCaja)'} /></svg><span className="cifra-l centro"><Cifra v={t} dec={0} /></span></div>
    <div className="crece partes">{s.salud.partes.map((p, i) => { const v = estado === 'falla' && i === 0 ? 48 : p.valor; return <div key={p.id}><Icono n={IC[i]!} t={18} /><span className="etiqueta crece">{p.nombre}</span><i><em style={{ width: `${v * Math.min(1, k)}%`, background: v < 60 ? 'var(--fallaViva)' : v < 80 ? 'var(--sol)' : 'var(--bien)' }} /></i><b>{v}</b></div> })}</div></div></div>
}
export function CeldaVisita() {
  const { sistema: s, avisar } = usar(), v = s.visita
  return <button type="button" className="celda visita" onClick={() => avisar('El informe y las visitas llegan en la próxima entrega')}><span className="hoja"><i>{v.mes}</i><b>{v.dia}</b></span><span className="crece"><span className="subtitulo" style={{ display: 'block' }}>{v.semana[0]!.toUpperCase() + v.semana.slice(1)}{v.dicho ? `, ${enPalabras(v.dicho)}` : ''}</span><span className="etiqueta tinta2" style={{ display: 'block' }}>Mantenimiento con {v.tecnico}</span></span><span className="ic chico claro abre"><Icono n="diagonal" t={20} /></span></button>
}
export function CeldaContrato() { const { sistema: s } = usar(), c = s.contrato, poco = c.queda < 45; return <div className={`celda dato ${poco ? 'sol' : ''}`}><Icono n="documento" t={20} /><span className="cifra-s">{c.queda} días</span><span className="etiqueta tinta2">le quedan a tu {c.nombre}</span>{poco && <i className="medio" style={{ ['--v' as string]: c.queda / 365, ['--c' as string]: 'var(--sol)' }} />}</div> }
