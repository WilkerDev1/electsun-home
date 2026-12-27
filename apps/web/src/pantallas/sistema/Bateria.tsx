import { useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { usar, usarQuieto, useResumen } from '../../contexto'
import { rangoTemp, rangoV } from '../../datos/app.ts'
import { anotaReserva, anotaUso, bateriaDe, reservaDe, usoDe, type Uso } from '../../datos/bateria.ts'
import type { Item } from '../../datos/flota.ts'
import { num } from '../../datos/modelo.ts'
import { lecturasDia, parametrosDe, pistaDe, serie } from '../../datos/parametros.ts'
import { lecturas } from '../../datos/sistemas.ts'
import { Leyenda, Traza, type Linea } from '../../graficas/Traza'
import { useFinas } from '../../graficas/useZoom'
import { DIA, esDia, type Fina, type Ventana } from '../../graficas/ventana.ts'
import { Rango } from '../../graficas/Varias'
import { BotonGrande } from '../../graficas/Zoom'
import { Icono } from '../../iconos'
import { Cifra } from '../../ui/base'
import { Capa } from '../../ui/Navegacion'
import { Datos, Medidas, type Medida } from './Inspector'
import { plazos } from './plazos.ts'

const parte = (v: (number | null)[], f: (a: number, b: number) => number) => v.map((q) => (q === null ? null : f(q, 0)))
/** La potencia en dos: lo que da, hacia arriba, y lo que guarda, hacia abajo. */
const mitad = (l: { v: Linea['v']; detalle?: Fina }, f: (a: number, b: number) => number) => ({ v: parte(l.v, f), detalle: l.detalle && { ...l.detalle, v: parte(l.detalle.v, f), min: l.detalle.min && parte(l.detalle.min, f), max: l.detalle.max && parte(l.detalle.max, f) } })

/** La batería por dentro, para quien la revisa: cuánto tiene, cómo le fue hoy y si trabaja dentro de sus límites. */
export function Bateria({ x, abrirAnalisis }: { x: Item; abrirAnalisis: (ids: string[]) => void }) {
  const { sistema: s, dia, h, estado, m, ahora, mirada } = usar(), { b } = useResumen(), L = lecturas(s, dia, h, estado), B = bateriaDe(s, L, m.soc, dia, ahora), kw = m.bateria, quieta = kw !== null && Math.abs(kw) <= 0.05
  // Lo que no se leyó a esa hora no ocupa sitio.
  const M: Medida[] = [
    ...(L.bateriaV !== null ? [{ n: 'Tensión', v: L.bateriaV, dec: 1, u: 'V', r: B.tension ?? rangoV(L.bateriaV), rd: B.tension ? 1 : 0 }] : []),
    ...(L.bateriaA !== null && !(quieta && !B.corriente) ? [{ n: 'Corriente', v: L.bateriaA, dec: 0, u: 'A', r: B.corriente }] : []),
    ...(L.bateriaTemp !== null ? [{ n: 'Temperatura', v: L.bateriaTemp, dec: 0, u: '°C', r: rangoTemp(s, 'bateria.temperatura') }] : []),
  ], celdas = L.celdaMax !== null && L.celdaMin !== null, /** Los plazos son de ahora: mirando otra hora no se dicen. */ P = mirada === null ? plazos(B) : [], D: [string, string][] = [], G = B.siempre, dos = (hoy: number | null, total: number | null) => [hoy === null ? '' : `${num(hoy)} kWh hoy`, total === null ? '' : `${num(total, total > 99 ? 0 : 1)} en total`].filter(Boolean).join(', ')
  if (B.salud !== null) D.push(['Salud', `${num(B.salud, 0)} %`])
  if (B.ciclos) D.push(['Ciclos', `${B.ciclos.cuenta ? '≈ ' : ''}${num(B.ciclos.v, B.ciclos.cuenta && B.ciclos.v < 10 ? 1 : 0)}${B.ciclos.de ? ` de ${num(B.ciclos.de, 0)}` : ''}`])
  for (const [t, v] of [['Cargado', dos(b.solBateria, G.guardado)], ['Descargado', dos(b.bateriaSale, G.dado)]] as const) if (v) D.push([t, v])
  if (B.admite.carga !== null) D.push(['Admite de carga', `${num(B.admite.carga, 0)} A`])
  if (B.admite.descarga !== null) D.push(['Admite de descarga', `${num(B.admite.descarga, 0)} A`])
  if (B.calorCeldas) D.push(['Calor de las celdas', `${num(B.calorCeldas[0], 0)} a ${num(B.calorCeldas[1], 0)} °C`])
  return <>
    <div className="bloque"><div className="celda bt-f">
      <div className="fila entre"><span className="cifra-l"><Cifra v={m.soc} dec={0} u="%" /></span>{B.guardada !== null && <span className="bt-k"><b>≈ {num(B.guardada)} <span className="u">kWh</span></b><small className="tinta2">almacenados, de {num(B.cabe)}</small></span>}</div>
      {m.soc !== null && <Rango v={m.soc} a={0} b={100} bueno={s.planta.reserva === undefined ? undefined : [s.planta.reserva, 100]} u="%" />}
      {(kw !== null || P.length > 0) && <div className="bt-p">{kw !== null && <span><b>{quieta ? (usoDe(s) === 'respaldo' ? 'De respaldo' : 'En reposo') : `${num(Math.abs(kw))} kW`}</b>{!quieta && <small className="tinta2">{kw < 0 ? 'cargando' : 'entregando'}</small>}</span>}{P.map(([v, t]) => <span key={t}><b>{v}</b><small className="tinta2">{t}</small></span>)}</div>}
    </div></div>
    <div className="bloque">{s.tipo !== 'aislado' && <ParaQue />}<Reserva /></div>
    <DiaBateria x={x} abrirAnalisis={abrirAnalisis} />
    {M.length > 0 && <Medidas m={M} />}
    {celdas && <div className="bloque"><div className="celda pru"><h3 className="etiqueta tinta2">Celdas, de la más baja a la más alta</h3><Celdas a={L.celdaMin} b={L.celdaMax} /></div></div>}
    {D.length > 0 && <Datos d={D} />}
  </>
}
const PCT = [10, 15, 20, 30, 50]
/** Lo que se guarda para un apagón: la anotan la oficina y el técnico. Mientras nadie la anote, lo que dura es una suposición. */
function Reserva() {
  const { sistema: s, ancha } = usarQuieto(), r = reservaDe(s), ya = r && !r.supuesta, [abierta, abrir] = useState(false), cerrar = () => abrir(false)
  return <><div className="celda bt-r"><span className="crece"><small className="etiqueta tinta2">Reserva para cortes de red</small><b className="cifra-s">{!r ? '—' : `${ya ? '' : '≈ '}${num(r.pct, 0)} %`}</b></span><button type="button" className={`bt chico ${ya ? 'tono' : 'en-sol'}`} onClick={() => abrir(true)}>{ya ? 'Cambiar' : 'Anotar'}</button></div>
    {createPortal(<Capa abierta={abierta} cerrar={cerrar} lado={ancha ? 'der' : 'abajo'} nombre="Reserva para cortes de red" clase="red-c"><EditorReserva key={`${abierta}`} ya={ya ? r.pct : null} cerrar={cerrar} /></Capa>, document.body)}</>
}
const USOS: [Uso, string, string][] = [['respaldo', 'Para cortes de red', 'Se mantiene llena hasta un corte'], ['diario', 'Cada día', 'Almacena energía solar para la noche']]
/** Para qué se usa: lo anotan la oficina y el técnico, y con eso el inicio del cliente sabe si estar quieta es lo normal. */
function ParaQue() {
  const { sistema: s, ancha, avisar } = usarQuieto(), ya = usoDe(s), [abierta, abrir] = useState(false), pon = (u: Uso | null) => { const d = anotaUso(s, u, avisar); avisar(u ? 'Uso anotado' : 'Uso quitado', d); abrir(false) }
  return <><div className="celda bt-r"><span className="crece"><small className="etiqueta tinta2">Para qué se usa</small><b className="cifra-s">{USOS.find(([u]) => u === ya)?.[1] ?? '—'}</b></span><button type="button" className={`bt chico ${ya ? 'tono' : 'en-sol'}`} aria-label={`${ya ? 'Cambiar' : 'Anotar'} para qué se usa la batería`} onClick={() => abrir(true)}>{ya ? 'Cambiar' : 'Anotar'}</button></div>
    {createPortal(<Capa abierta={abierta} cerrar={() => abrir(false)} lado={ancha ? 'der' : 'abajo'} nombre="Para qué se usa la batería" clase="red-c"><div className="vi-hoja"><h2 className="titular">Para qué se usa</h2><div className="bloque bt-u">{USOS.map(([u, t, d]) => <button type="button" key={u} className="celda" aria-pressed={u === ya} onClick={() => (u === ya ? abrir(false) : pon(u))}><b className="subtitulo">{t}</b><small className="tinta2">{d}</small></button>)}</div>{ya && <div className="vi-hb"><button type="button" className="bt tono" onClick={() => pon(null)}>Quitar</button></div>}</div></Capa>, document.body)}</>
}
function EditorReserva({ ya, cerrar }: { ya: number | null; cerrar: () => void }) {
  const { sistema: s, avisar } = usarQuieto(), [v, poner] = useState(ya === null ? '' : String(ya)), n = /^\d{1,2}$/.test(v) && +v <= 95 ? +v : null
  const pon = (pct: number | null) => { const d = anotaReserva(s, pct, avisar); avisar(pct === null ? 'Reserva quitada' : `Reserva anotada, ${pct} %`, d); cerrar() }
  return <form className="vi-hoja" onSubmit={(e: FormEvent) => { e.preventDefault(); if (n !== null && n !== ya) pon(n) }}><h2 className="titular">Reserva para cortes de red</h2><p className="etiqueta tinta2">Hasta dónde baja la batería sin red</p>
    <div className="bt-r-o" role="group" aria-label="Las más comunes">{PCT.map((p) => <button type="button" key={p} aria-pressed={n === p} onClick={() => poner(String(p))}><b>{p}</b> %</button>)}</div>
    <label className="bt-r-n"><span>Otra</span><i><input inputMode="numeric" autoComplete="off" value={v} onChange={(e) => poner(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="—" aria-label="Porcentaje de reserva" />%</i></label>
    {v !== '' && n === null && <p className="etiqueta" role="alert" style={{ color: 'var(--falla)' }}>De 0 a 95</p>}
    <div className="vi-hb">{ya !== null && <button type="button" className="bt tono" onClick={() => pon(null)}>Quitar</button>}<button type="submit" className="bt en-sol crece" disabled={n === null || n === ya}>Guardar</button></div></form>
}
/** El día de la batería: la carga y, debajo, la potencia hacia los dos lados. Se acercan juntas. */
function DiaBateria({ x, abrirAnalisis }: { x: Item; abrirAnalisis: (ids: string[]) => void }) {
  const { sistema: s, dia, ahora, estado, fin, m, mirada } = usar(), [v, acerca] = useState<Ventana>(DIA)
  const S = useMemo(() => { const P = parametrosDe(s, estado), l = lecturasDia(s, dia, estado, `hoy${ahora}`), de = (id: string) => serie(P.find((p) => p.id === id)!, l, dia); return { soc: de('soc'), bat: de('bat') } }, [s, dia, estado, ahora]), F = useFinas(x.id, S, v, fin)
  if (![...S.soc, ...S.bat].some((q) => q !== null)) return null
  const carga: Linea[] = [{ id: 'soc', nombre: 'Carga', v: S.soc, detalle: F.soc, color: 'var(--bateria)', relleno: true }], q = { v: S.bat, detalle: F.bat }, potencia: Linea[] = [{ id: 'da', nombre: 'Descarga', color: 'var(--bateria)', relleno: true, ...mitad(q, Math.max) }, { id: 'guarda', nombre: 'Carga', color: 'var(--bien)', relleno: true, ...mitad(q, Math.min) }], t = pistaDe(s, 'kW')
  // En la leyenda, lo que guarda es una cantidad: el signo ya lo dice el lado de la línea. Sin mirar otra hora dice la lectura de ahora, la misma cifra que arriba.
  const ya = mirada === null && esDia(v), p = ya ? { v: S.bat.map(() => m.bateria), detalle: undefined } : q, dice = potencia.map((l) => ({ ...l, ...mitad(p, l.id === 'da' ? Math.max : (a) => Math.max(-a, 0)) }))
  const lc = <Leyenda L={ya ? carga.map((l) => ({ ...l, detalle: undefined, v: S.soc.map(() => m.soc) })) : carga} u="%" vista={v} />, lp = <Leyenda L={dice} u={t.u} dec={t.dec} vista={v} />
  const dibuja = (alto: number, con = true) => <>{con && lc}<Traza L={carga} {...pistaDe(s, '%')} nombre="Carga de la batería" alto={Math.round(alto * 0.46)} vista={v} acercar={acerca} sinEje />{con && lp}<Traza L={potencia} {...t} nombre="Potencia de la batería" sinTramo alto={Math.round(alto * 0.54)} vista={v} acercar={acerca} /></>
  return <div className="bloque"><div className="celda pru">{dibuja(230)}<button type="button" className="enlace" onClick={() => abrirAnalisis(['soc', 'bat'])}>Llevar al análisis<Icono n="abajo" t={16} /></button><span className="pru-b pru-pie"><BotonGrande titulo="Batería" lectura={<>{lc}{lp}</>}>{(alto) => dibuja(alto, false)}</BotonGrande></span></div></div>
}
/** Las dos celdas que da la batería, más alta y más baja, en su ventana. */
function Celdas({ a, b }: { a: number | null; b: number | null }) {
  const lo = Math.min(3.1, (a ?? 9) - 0.05), hi = Math.max(3.6, (b ?? 0) + 0.05), p = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`, mv = a === null || b === null ? null : (b - a) * 1000
  return <div className="celdas"><span className="celdas-p"><i style={{ left: p(3.2), right: `calc(100% - ${p(3.5)})` }} />{a !== null && b !== null && <b style={{ left: p(a), width: `max(8px, calc(${p(b)} - ${p(a)}))` }} />}</span><div className="fila entre"><span>{num(a, 3)} V</span><b className="cifra-s">{num(mv, 0)}<span className="u">mV</span></b><span>{num(b, 3)} V</span></div></div>
}
