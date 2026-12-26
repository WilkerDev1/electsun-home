import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { abiertosDe, cambiadosDe, cortesDe, fechaHace, haceTexto, historialDe, linkDatos, NOMBRE_CORTE, puestosDe, REGISTROS, servicioDe, type Foto, type Hecho } from '../../datos/ficha.ts'
import { comoLlegar, type Item } from '../../datos/flota.ts'
import { duracion, num, reloj } from '../../datos/modelo.ts'
import { stringsDe } from '../../datos/sistemas.ts'
import { Vista } from '../../escena/Escena'
import type { Forma } from '../../formas'
import { horaEje } from '../../graficas/comun'
import { Icono, type NombreIcono } from '../../iconos'
import { quieto, useAncho } from '../../movimiento'
import { BotonIcono, Cifra, Insignia } from '../../ui/base'
import { FotoEstudio, piezaDe } from '../estudio'
import { Senal } from '../equipos'
import { Aro } from './piezas'

const pronto = (t: string) => `${t} llega en la próxima entrega`

// ── Equipos ──
/** Lo instalado, con su garantía sobre un mismo calendario: se ve de una vez qué vence primero. */
export function Equipos({ x, sel, elegir }: { x: Item; sel: string | null; elegir: (id: string) => void }) {
  const { sistema: s } = usar(), P = puestosDe(x), [ref, { w }] = useAncho<HTMLDivElement>(900), ancha = w > 760, ini = Math.max(...P.map((p) => p.dias)) / 365, fin = 11, X = (a: number) => Math.min(100, Math.max(0, ((a + ini) / (fin + ini)) * 100)), anio = (d: number) => new Date(Date.UTC(2027, 0, 12 + d)).getUTCFullYear(), al = { paneles: 's0', inversor: 'inversor', bateria: 'bateria', medidor: 'medidor', link: 'link' }
  return <div className="bloque eqs" ref={ref} data-ancha={ancha}>{P.map((p) => { const q = p.garantia.dias / 365, vencida = q <= 0, cerca = !vencida && p.garantia.dias < 90, propio = p.id === 'medidor' || p.id === 'link'; return <button type="button" key={p.id} className="celda eq-f" aria-pressed={!!sel && (sel === al[p.id as 'link'] || (p.id === 'paneles' && /^s\d/.test(sel)))} onClick={() => elegir(al[p.id as 'link'])}>
    <span className="eq-foto"><FotoEstudio id={piezaDe(p.e, s.tipo)} alto={ancha ? 62 : 70} vista="tres-cuartos" luz={x.estado === 'sindatos' ? (p.id === 'link' ? 'falla' : null) : 'bien'} pantalla={x.estado !== 'sindatos'} /></span>
    <span className="eq-n"><b className="subtitulo">{p.e.cantidad > 1 ? `${p.e.cantidad} × ` : ''}{propio ? p.e.nombre : p.e.modelo}</b><small className="tinta2">{propio ? p.e.modelo : p.e.marca}{p.firmware ? `, ${p.firmware}` : ''}</small></span>
    <span className="eq-s"><b>{p.serie}</b><small className="tinta2">Serie</small></span><span className="eq-s"><b>{p.quien}</b><small className="tinta2">{p.dias < 1 ? 'Hoy' : fechaHace(p.dias)}{p.nuevo ? ', cambiado' : ''}</small></span>
    <span className="eq-g"><span className="eq-b"><i style={{ left: `${X(-p.dias / 365)}%`, width: `${X(q) - X(-p.dias / 365)}%`, background: cerca ? 'var(--fallaViva)' : vencida ? 'var(--calle)' : undefined }} data-sigue={q > fin} /><em style={{ left: `${X(0)}%` }} /></span><b className={cerca ? 'mal-t' : ''}>{vencida ? 'Vencida' : cerca ? `${Math.round(p.garantia.dias)} días` : anio(p.garantia.dias)}</b></span></button> })}</div>
}

// ── Historial ──
const QUE: Record<Hecho['que'], [NombreIcono, Forma, string, string]> = { visita: ['visita', 'galleta4', 'var(--bienCaja)', 'var(--sobreBien)'], puesta: ['sol', 'soleada', 'var(--sol)', '#2B1700'], cambio: ['llave', 'galleta6', 'var(--bateriaCaja)', 'var(--sobreBateria)'], aviso: ['alerta', 'pentagono', 'var(--solCaja)', 'var(--sobreSol)'], cotizacion: ['factura', 'pentagono', 'var(--celda3)', 'var(--tinta)'] }
/** Foto de una visita. En el prototipo la hacen el estudio y la escena; en la app, las que subió el técnico. */
function FotoVisita({ f, x, alto }: { f: Foto; x: Item; alto: number }) {
  const { ahora } = usar()
  if (f.pieza) return <span className={`fv ${f.antes ? 'sucia' : ''}`} style={{ height: alto }}><FotoEstudio id={f.pieza} estado={f.estado} vista="tres-cuartos" alto={alto * 0.86} /></span>
  return <span className="fv" style={{ height: alto }}><Vista escena={x.escena} tipo={x.tipo} hora={Math.min(16, Math.max(8.5, ahora))} ancho={480} zoom={1.3} hacia={f.escena} cerca /></span>
}
/** Antes y después, con una sola mano: se arrastra el corte. */
function AntesDespues({ a, b, x, alto }: { a: Foto; b: Foto; x: Item; alto: number }) {
  const [k, poner] = useState(50), ref = useRef<HTMLDivElement>(null), va = (cx: number) => { const r = ref.current!.getBoundingClientRect(); poner(Math.min(96, Math.max(4, ((cx - r.left) / r.width) * 100))) }
  return <div ref={ref} className="ad" style={{ height: alto }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); va(e.clientX) }} onPointerMove={(e) => e.buttons && va(e.clientX)}><FotoVisita f={b} x={x} alto={alto} /><div style={{ clipPath: `inset(0 ${100 - k}% 0 0)` }}><FotoVisita f={a} x={x} alto={alto} /></div><span className="ad-t">Antes</span><span className="ad-t der">Después</span><button type="button" className="ad-b" role="slider" aria-label="Corte entre antes y después" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k)} style={{ left: `${k}%` }} onKeyDown={(e) => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (d) { e.preventDefault(); poner(Math.min(96, Math.max(4, k + d))) } }}><i><Icono n="comparar" t={18} /></i></button></div>
}
function Detalle({ q, x, elegir }: { q: Hecho; x: Item; elegir: (id: string) => void }) {
  const F = q.fotos ?? [], a = F.find((f) => f.antes), b = a && F.find((f) => !f.antes && f.pieza === a.pieza), resto = F.filter((f) => f !== a && f !== b), { avisar } = usar(), top = Math.max(...(q.strings ?? [1]))
  return <div className="bloque hist-d"><div className="celda"><div className="fila entre" style={{ alignItems: 'flex-start', gap: 12 }}><div className="crece"><h3 className="titular">{q.titulo}</h3><p className="etiqueta tinta2">{q.hace < 1 ? 'Hoy' : `${fechaHace(q.hace)}, ${haceTexto(q.hace)}`}</p></div>{q.salud && <span className="hist-s"><Aro f={q.salud / 100} t={40} c={q.salud > 84 ? 'var(--bien)' : 'var(--sol)'} /><b>{q.salud}</b></span>}</div><p className="fila hist-q"><Icono n={q.que === 'aviso' ? 'reloj' : 'personas'} t={18} />{q.quien}{q.dura ? `, ${duracion(Math.round(q.dura * 12) / 12)}` : ''}</p></div>
    {q.de && <div className="celda cambio"><span><small className="tinta2">Salió</small><b>{q.de}</b></span><Icono n="derecha" t={22} /><span><small className="tinta2">Entró</small><b>{q.a}</b></span></div>}
    {F.length > 0 && <div className="celda fotos">{a && b && <AntesDespues a={a} b={b} x={x} alto={190} />}<div className="fotos-r">{(a && b ? resto : F).map((f) => <figure key={f.t}><FotoVisita f={f} x={x} alto={a && b ? 190 : 190} /><figcaption>{f.t}</figcaption></figure>)}</div></div>}
    {q.medidas && <div className="celda med-c"><div className="med-v">{q.medidas.map((m) => <span key={m.t}><small className="tinta2">{m.t}</small><b>{m.v}</b></span>)}</div>{q.strings && <div className="med-s" role="img" aria-label={`Corriente por string: ${q.strings.map((v) => num(v)).join(', ')} A`}><small className="tinta2">Corriente por string, A</small><div>{q.strings.map((v, i) => <span key={i} className={v < top * 0.7 ? 'mal' : ''}><i style={{ height: `${(v / top) * 34}px` }} />{num(v, 0)}</span>)}</div></div>}</div>}
    {q.hallazgos?.map((h) => <button type="button" className="celda hall" key={h.titulo} onClick={() => elegir(h.eq === 'paneles' ? 's0' : h.eq)}><span className={`t-est ${h.estado === 'resuelto' ? 'bien' : 'aviso'}`}><Icono n={h.estado === 'resuelto' ? 'hecho' : 'alerta'} t={16} /></span><span className="crece">{h.titulo}</span><span className="pildora">{h.estado === 'resuelto' ? 'Resuelto' : 'Abierto'}</span></button>)}
    {(q.que === 'visita' || q.que === 'puesta') && <div className="celda" style={{ flexDirection: 'row', gap: 8 }}><button type="button" className="bt chico tono" onClick={() => avisar(pronto('El informe'))}><Icono n="documento" t={18} />Informe</button></div>}</div>
}
export function Historial({ x, elegir, pide }: { x: Item; elegir: (id: string) => void; pide?: string | null }) {
  const L = historialDe(x), [ref, { w }] = useAncho<HTMLDivElement>(900), ancha = w > 720, [id, abrir] = useState<string | null>(null), actual = L.find((q) => q.id === id) ?? (ancha ? L.find((q) => q.fotos) ?? L[0]! : null)
  useEffect(() => { if (pide) abrir(pide) }, [pide])
  return <div ref={ref} className="hist" data-ancha={ancha}><ol className="bloque hist-l"><li className="celda" style={{ padding: 8 }}>{L.map((q) => { const [n, f, c, t] = QUE[q.que], on = actual?.id === q.id, abiertos = q.hallazgos?.filter((h) => h.estado !== 'resuelto').length; return <div key={q.id}><button type="button" className="hecho-b" aria-pressed={on} aria-expanded={ancha ? undefined : on} onClick={() => abrir(on && !ancha ? null : q.id)}><Insignia n={n} de={f} a="circulo" t={40} fondo={c} tinta={t} icono={20} activa={on} /><span className="crece"><b>{q.titulo}</b><small className="tinta2">{q.hace < 1 ? 'Hoy' : fechaHace(q.hace)}</small></span>{!!abiertos && <span className="pildora aviso">{abiertos}<span className="ab-t"> abierto{abiertos > 1 && 's'}</span></span>}{q.salud && <span className="hist-n">{q.salud}</span>}</button>{!ancha && on && <Detalle q={q} x={x} elegir={elegir} />}</div> })}</li></ol>{ancha && actual && <Detalle key={actual.id} q={actual} x={x} elegir={elegir} />}</div>
}

// ── Servicio ──
export function Servicio({ x, llamar }: { x: Item; llamar: () => void }) {
  const { papel, avisar } = usar(), S = servicioDe(x), A = abiertosDe(x), admin = papel === 'admin', TONO = { aceptada: 'bien', enviada: 'aviso', vencida: 'gris' }
  return <div className="serv">
    <section className="bloque" aria-label="Contrato"><div className="celda mar serv-p"><div className="fila entre" style={{ alignItems: 'flex-start' }}><div><h3 className="titular">{S.plan}</h3><p className="etiqueta tinta2">hasta el {S.vence}</p></div><span className="serv-a"><Aro f={S.queda / 365} t={64} c={S.queda < 45 ? 'var(--sol)' : 'var(--bateria)'} /><b>{S.queda}<small>días</small></b></span></div><div className="serv-v" aria-label={`${S.usadas} de ${S.visitas} visitas usadas`}>{Array.from({ length: S.visitas }, (_, i) => <i key={i} className={i < S.usadas ? 'on' : ''}>{i < S.usadas && <Icono n="hecho" t={16} />}</i>)}<span>{S.visitas - S.usadas} visita{S.visitas - S.usadas === 1 ? '' : 's'} por usar</span></div></div>
      <div className="celda"><h3 className="etiqueta tinta2">Cliente</h3><b className="titular">{x.cliente}</b><p className="etiqueta tinta2">{x.sector}, {x.provincia}</p><div className="fsis-b"><button type="button" className="bt chico" onClick={llamar}><Icono n="telefono" t={18} />Llamar</button><button type="button" className="bt chico tono" onClick={() => avisar(`Abriendo WhatsApp con ${x.cliente}`)}>WhatsApp</button><a className="ic chico claro" aria-label="Cómo llegar, en el mapa" title="Cómo llegar" href={comoLlegar(x)} target="_blank" rel="noreferrer"><Icono n="ruta" t={20} /></a></div></div></section>
    <section className="bloque" aria-label="Pendiente"><div className="celda serv-l"><div className="cabeza"><h3>Cotizaciones</h3>{admin && <button type="button" className="bt chico tono" onClick={() => avisar(pronto('Cotizar'))}><Icono n="mas" t={18} />Nueva</button>}</div>{S.cotizaciones.map((q) => <div key={q.n} className="serv-f"><span className="crece"><b>{q.t}</b><small className="tinta2">{q.n}, {haceTexto(q.hace)}</small></span>{admin && <b className="cifra-s">RD${num(q.monto, 0)}</b>}<span className={`pildora ${TONO[q.estado]}`}>{q.estado[0]!.toUpperCase() + q.estado.slice(1)}</span></div>)}{!S.cotizaciones.length && <p className="vacia"><Icono n="factura" t={22} />Ninguna</p>}</div>
      <div className="celda serv-l"><div className="cabeza"><h3>Hallazgos abiertos</h3></div>{A.map((h) => <div key={h.titulo} className="serv-f"><span className="t-est aviso"><Icono n="alerta" t={16} /></span><span className="crece"><b>{h.titulo}</b><small className="tinta2">{haceTexto(h.hace)}</small></span></div>)}{!A.length && <p className="vacia"><Icono n="hecho" t={22} />Ninguno</p>}</div></section>
    <section className="bloque" aria-label="Documentos"><div className="celda serv-l"><div className="cabeza"><h3>Documentos</h3><BotonIcono n="mas" nombre="Subir un documento" chico claro onClick={() => avisar(pronto('Subir documentos'))} /></div>{S.documentos.map((d) => <button type="button" key={d.t} className="serv-f" onClick={() => avisar(pronto('Abrir documentos'))}><span className="doc-i"><Icono n={d.n} t={20} /></span><span className="crece"><b>{d.t}</b><small className="tinta2">{d.d < 1 ? 'Hoy' : fechaHace(d.d)}</small></span><Icono n="descargar" t={18} /></button>)}</div></section></div>
}

// ── Monitoreo ──
/** Un tramo de la cadena. Va fuera de `Cadena`: dentro sería otro componente en cada lectura, y su luz volvería a empezar. */
const Tramo = ({ t, v, mal, espera }: { t: string; v: ReactNode; mal?: boolean; espera?: boolean }) => <span className={`cad-t ${mal ? 'mal' : espera ? 'espera' : ''}`}><small>{t}</small><i>{!mal && !espera && <em />}</i><b>{v}</b></span>
/** Por dónde pasa cada lectura, y dónde se corta. Con el Link callado, lo de detrás no se sabe: va en gris, ni bien ni mal. */
function Cadena({ x }: { x: Item }) {
  const { sistema: s, ahora } = usar(), k = linkDatos(x), roto = !k.enLinea, inv = s.equipos.find((e) => e.id === 'inversor')!
  return <div className="celda cadena"><span className="cad-n"><FotoEstudio id={piezaDe(inv, s.tipo)} vista="frontal" alto={84} luz={roto ? null : 'bien'} pantalla={!roto} /><small>Inversor</small></span><Tramo t="RS485" v={roto ? 'No se sabe' : '19200, dirección 1'} espera={roto} /><span className="cad-n"><FotoEstudio id="electsun-link" vista="frontal" alto={74} luz={roto ? 'falla' : 'bien'} /><small>Electsun Link</small></span><Tramo t={k.via === 'Ethernet' ? 'Red' : k.via} v={roto ? 'Cortado' : k.dbm === null ? 'Cable' : <>{num(k.dbm, 0)} dBm <Senal n={k.barras} t={16} /></>} mal={roto} /><span className="cad-n"><Insignia n={k.via === 'LTE' ? 'poste' : 'nube'} de="galleta6" a="circulo" t={62} fondo="var(--celda3)" icono={30} /><small>{k.via === 'LTE' ? 'Antena' : 'Internet'}</small></span><Tramo t="Electsun" v={`hace ${k.hace(ahora)}`} espera={roto} /><span className="cad-n"><Insignia n="sol" de="galleta12" a="soleada" t={62} fondo="var(--sol)" tinta="#2B1700" icono={34} /><small>Panel</small></span></div>
}
/** Catorce días de lecturas, media hora por cuadro. */
function Llegada({ x }: { x: Item }) {
  const { ahora } = usar(), C = cortesDe(x, ahora), [ref, { w }] = useAncho<HTMLDivElement>(600), [q, mira] = useState<{ d: number; i: number } | null>(null), dias = 14, IZQ = 46, cw = (w - IZQ) / 48, ch = 17, H = dias * ch + 24, en = (d: number, h: number) => C.find((c) => c.dia === d && h + 0.25 > c.desde && h + 0.25 < c.hasta), sin = (d: number, h: number) => (d === 0 && h > ahora) || (x.desde !== undefined && (d > 0 || h + 0.5 < x.desde)), qc = q && !sin(q.d, q.i / 2) ? en(q.d, q.i / 2) : null
  return <div className="celda pru"><div className="fila entre"><h3 className="subtitulo">Lecturas de 14 días</h3><span className="ley-2"><i style={{ background: 'var(--bien)' }} />Llegó<i style={{ background: 'var(--bateria)' }} />Llegó tarde<i className="hueco" />No llegó</span></div>
    <div ref={ref} style={{ height: H, position: 'relative' }}><svg width={w} height={H} style={{ display: 'block' }} role="img" aria-label={`${C.length} cortes en 14 días`} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - IZQ) / cw), d = dias - 1 - Math.floor((e.clientY - r.top) / ch); mira(i >= 0 && i < 48 && d >= 0 && d < dias ? { d, i } : null) }} onPointerLeave={() => mira(null)}>
      {Array.from({ length: dias }, (_, j) => { const d = dias - 1 - j; return <g key={d}><text x="0" y={j * ch + 12.5} className="eje" fontWeight={q?.d === d ? 700 : 500}>{d === 0 ? 'Hoy' : d % 2 ? '' : fechaHace(d, false)}</text>{Array.from({ length: 48 }, (_, i) => { const h = i / 2, c = sin(d, h) ? null : en(d, h); return <rect key={i} x={IZQ + i * cw + 0.75} y={j * ch + 1} width={Math.max(1, cw - 1.5)} height={ch - 2.5} rx="3" fill={sin(d, h) ? 'currentColor' : c ? (c.tarde ? 'var(--bateria)' : 'transparent') : 'var(--bien)'} opacity={sin(d, h) ? 0.06 : c ? 1 : 0.5} stroke={c && !c.tarde ? 'var(--fallaViva)' : 'none'} strokeWidth="1.500" /> })}</g> })}
      {[0, 6, 12, 18].map((h) => <text key={h} x={IZQ + h * 2 * cw} y={H - 5} className="eje">{horaEje(h)}</text>)}</svg>{q && qc && <span className="globo" style={{ left: Math.min(w - 120, Math.max(120, IZQ + (q.i + 0.5) * cw)), top: (dias - 1 - q.d) * ch - 4 }}>{NOMBRE_CORTE[qc.que]} <b>{duracion(Math.round((qc.hasta - qc.desde) * 12) / 12)}</b></span>}</div>
    <ul className="cortes">{C.slice(0, 3).map((c, i) => <li key={i}><Icono n={c.que === 'inversor' ? 'inversor' : 'sindatos'} t={18} /><span className="crece">{NOMBRE_CORTE[c.que]}</span><span className="tinta2">{c.dia === 0 ? 'Hoy' : fechaHace(c.dia, false)}, {reloj(c.desde)}</span><b>{duracion(Math.round((c.hasta - c.desde) * 12) / 12)}</b></li>)}{!C.length && <li><Icono n="hecho" t={18} />Sin cortes</li>}</ul></div>
}
/** Lee todos los registros del inversor, uno por cuadro. Solo lectura: funciones 03 y 04. */
export function Escaner({ x, arranca, alAcabar }: { x: Item; arranca: number; alAcabar?: () => void }) {
  const { ahora } = usar(), [n, poner] = useState(0), [va, ir] = useState(false), roto = x.estado === 'sindatos', C = useMemo(() => cambiadosDe(x, ahora), [x, ahora]), fin = n >= REGISTROS, cols = 32
  useEffect(() => { if (arranca && !roto) { poner(0); ir(true) } }, [arranca]) // eslint-disable-line
  useEffect(() => { poner(0); ir(false) }, [x.id])
  useEffect(() => { if (!va) return; if (quieto()) { poner(REGISTROS); ir(false); return } const t = setInterval(() => poner((k) => { const z = Math.min(REGISTROS, k + 3); if (z >= REGISTROS) { clearInterval(t); ir(false); alAcabar?.() } return z }), 34); return () => clearInterval(t) }, [va]) // eslint-disable-line
  return <div className="celda escan"><div className="fila entre"><h3 className="subtitulo">Registros</h3><span className="etiqueta tinta2">{fin ? `${C.length} distintos` : va ? `${n} de ${REGISTROS}` : roto ? 'Sin conexión' : 'Último, 9 ene'}</span></div>
    <svg viewBox={`0 0 ${cols * 10} ${Math.ceil(REGISTROS / cols) * 10}`} role="img" aria-label={`${n} de ${REGISTROS} registros leídos`}>{Array.from({ length: REGISTROS }, (_, i) => { const cambia = fin && C.some((c) => c.r === i); return <rect key={i} x={(i % cols) * 10 + 1} y={Math.floor(i / cols) * 10 + 1} width="8" height="8" rx={cambia ? 4 : 2.4} fill={cambia ? 'var(--fallaViva)' : i < n ? 'var(--bateria)' : 'currentColor'} opacity={cambia ? 1 : i < n ? 0.75 : 0.14} /> })}</svg>
    {fin ? <ul className="regs">{C.map((c) => <li key={c.r}><b>{c.r}</b><span className="crece">{c.t}</span><span className="tinta2">{c.a}</span><Icono n="derecha" t={14} /><b>{c.b}</b></li>)}</ul> : null}
    <button type="button" className="bt chico tono" disabled={va || roto} onClick={() => { poner(0); ir(true) }}><Icono n="escanear" t={18} />{va ? 'Leyendo' : fin ? 'Leer otra vez' : 'Escanear'}</button></div>
}
export function Monitoreo({ x, arranca }: { x: Item; arranca: number }) {
  const { ahora } = usar(), k = linkDatos(x)
  return <div className="moni"><div className="bloque"><Cadena x={x} /></div><div className="moni-b"><div className="bloque"><Llegada x={x} /></div><div className="bloque moni-d"><div className="dos"><div className="celda dato"><Icono n="pulso" t={20} /><span className="cifra-s"><Cifra v={k.llegan} dec={1} u="%" /></span><span className="etiqueta tinta2">lecturas que llegan</span></div><div className={`celda dato ${k.cola(ahora) ? 'cal' : ''}`}><Icono n="link" t={20} /><span className="cifra-s"><Cifra v={k.cola(ahora)} dec={0} /></span><span className="etiqueta tinta2">guardadas en el Link</span></div></div><Escaner x={x} arranca={arranca} /></div></div></div>
}
export { stringsDe }
