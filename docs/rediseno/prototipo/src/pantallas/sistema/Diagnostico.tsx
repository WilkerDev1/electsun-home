import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { aireDe, casoDe, diasDe, historialDe, puestaDe, revisionesDe, fechaHace, sucesosDe, vecinosDe, type Caso } from '../../datos/ficha.ts'
import type { Item } from '../../datos/flota.ts'
import { en, horaDe, N, num } from '../../datos/modelo.ts'
import { lecturas } from '../../datos/sistemas.ts'
import { Traza, type Linea } from '../../graficas/Traza'
import { useFinas } from '../../graficas/useZoom'
import { DIA, type Ventana } from '../../graficas/ventana.ts'
import { BotonGrande } from '../../graficas/Zoom'
import { Barras } from '../../graficas/Varias'
import { Icono, type NombreIcono } from '../../iconos'
import { Insignia } from '../../ui/base'
import { Lleva } from '../tecnico'
import { Cifras, FilaRevision } from './piezas'

const CARA: Record<Caso['prueba'], NombreIcono> = { strings: 'panel', apagon: 'sinluz', mudo: 'sindatos', calor: 'termometro', dias: 'sol', puesta: 'link' }
/** Lo que lo prueba, dibujado con las lecturas de hoy. */
function Prueba({ x, c, alto = 148 }: { x: Item; c: Caso; alto?: number }) {
  const { sistema: s, dia, ahora, estado } = usar(), [el, elegir] = useState<number | null>(null), suc = useMemo(() => sucesosDe(x, ahora), [x, ahora]), [v, acerca] = useState<Ventana>(DIA)
  const L0 = useMemo<Linea[]>(() => {
    const T = (f: (l: ReturnType<typeof lecturas>, h: number) => number | null) => Array.from({ length: N }, (_, i) => f(lecturas(s, dia, horaDe(i), estado), horaDe(i)))
    if (c.prueba === 'strings') return lecturas(s, dia, 12, estado).strings.map((q, i) => ({ id: `s${i}`, nombre: q.nombre, v: T((l) => l.strings[i]!.a), color: q.caido ? 'var(--fallaViva)' : 'var(--calle)', fina: !q.caido })).sort((a, b) => +b.fina - +a.fina)
    if (c.prueba === 'calor') return [{ id: 'aire', nombre: 'Aire', v: T((_, h) => aireDe(s, h)), color: 'var(--calle)', fina: true }, { id: 'bat', nombre: 'Batería', v: T((l) => l.bateriaTemp), color: 'var(--solTrazo)', relleno: true }]
    if (c.prueba === 'apagon') { const i0 = Math.round(ahora * 6); return [{ id: 'soc', nombre: 'Batería', v: dia.soc, color: 'var(--bateria)', relleno: true }, { id: 'va', nombre: 'Si sigue sin luz', v: dia.soc.map((v, i) => (i < i0 ? null : v)), color: 'var(--bateriaTrazo)', prevista: true }] }
    return [{ id: 'pv', nombre: 'Paneles', v: dia.pv, color: 'var(--solTrazo)', relleno: true }, { id: 'casa', nombre: 'Casa', v: dia.casa, color: 'var(--casa)' }]
  }, [s, dia, ahora, estado, c.prueba])
  // El detalle, de lo que se lee; lo que se estima (el aire, lo que vendrá) no lo tiene.
  const suyo = (id: string) => (c.prueba === 'strings' ? id.replace('s', 'a') : id === 'bat' ? 'tbat' : /^(soc|pv|casa)$/.test(id) ? id : ''), finas = useFinas(x.id, useMemo(() => Object.fromEntries(L0.flatMap((q) => (suyo(q.id) ? [[suyo(q.id), q.v]] : []))), [L0]), v, estado === 'sindatos' ? ahora - 0.95 : ahora), L = L0.map((q) => ({ ...q, detalle: finas[suyo(q.id)] })) // eslint-disable-line
  if (c.prueba === 'dias') { const D = diasDe(x, ahora).slice(-14), i = el ?? D.length - 1; return <div className="celda pru"><div className="fila entre"><h3 className="etiqueta tinta2">{D[i]!.t}</h3><span className="cifra-s">{num(D[i]!.v, 0)}<span className="u">de ≈ {num(D[i]!.e, 0)} kWh</span></span></div><Barras d={D.map((q) => ({ t: q.t, v: q.v, e: q.e }))} alto={alto} elegida={el} elegir={elegir} cada={4} /></div> }
  const Q = { strings: ['Corriente por string', 'A', 0], calor: ['Temperatura', '°C', 0], apagon: ['Batería', '%', 0], mudo: ['Lo último que llegó', 'kW', 1], puesta: ['', 'kW', 1] }[c.prueba as 'strings'] as [string, string, number]
  const leyenda = <span className="etiqueta">{c.prueba === 'strings' ? <span className="ley-2"><i style={{ background: 'var(--fallaViva)' }} />{L.find((q) => !q.fina)?.nombre}<i style={{ background: 'var(--calle)' }} />Los demás</span> : c.prueba === 'calor' ? <span className="ley-2"><i style={{ background: 'var(--solTrazo)' }} />Batería<i style={{ background: 'var(--calle)' }} />Aire</span> : null}</span>, traza = (h: number) => <Traza L={L} u={Q[1]} dec={Q[2]} alto={h} nombre={Q[0]} vista={v} acercar={acerca} sucesos={suc} limite={c.prueba === 'calor' ? [{ v: 45, t: 'Límite, 45 °C' }] : undefined} desde={c.prueba === 'calor' ? 15 : undefined} hasta={c.prueba === 'apagon' ? 100 : c.prueba === 'calor' ? 55 : undefined} />
  return <div className="celda pru"><div className="fila entre"><h3 className="etiqueta tinta2">{Q[0]}</h3><span className="pru-b">{leyenda}<BotonGrande titulo={Q[0]} lectura={leyenda}>{traza}</BotonGrande></span></div>{traza(alto)}</div>
}
/** El panel que manda en la ficha: el problema con su prueba y sus pasos, y debajo las comprobaciones que hace el sistema solo. */
export function Diagnostico({ x, sel, elegir, paso, pisar, agendar, verHistoria, ancha }: { x: Item; sel: string | null; elegir: (id: string) => void; paso: number | null; pisar: (n: number | null) => void; agendar?: () => void; verHistoria: () => void; ancha?: boolean }) {
  const { ahora } = usar(), c = useMemo(() => casoDe(x, ahora), [x, ahora]), R = useMemo(() => revisionesDe(x, ahora), [x, ahora]), bien = R.filter((r) => r.nota === 'bien').length, ult = historialDe(x).find((q) => q.que === 'aviso')
  const lista = <div className="bloque" data-t="revision"><div className="celda rev-c"><div className="cabeza"><h3>Revisión automática</h3><span className="puntos" aria-label={`${bien} de ${R.length} bien`}>{R.map((r) => <i key={r.id} className={r.nota} />)}</span></div>{R.map((r) => <FilaRevision key={r.id} r={r} on={sel === r.eq} elegir={elegir} />)}</div></div>
  if (!c) return <div className={`diag ${ancha ? 'ancha' : ''}`}><div className="bloque"><div className="celda bien diag-b"><Insignia n="hecho" de="soleada" a="flor" t={64} fondo="var(--bien)" tinta="var(--celda)" icono={34} /><div className="crece"><h2 className="titular">Todo bien</h2><p className="etiqueta tinta2">{ult ? `Último aviso, ${fechaHace(ult.hace, false)}` : 'Sin avisos'}</p></div></div></div>{lista}</div>
  if (c.prueba === 'puesta') { const P = puestaDe(x, ahora); return <div className={`diag ${ancha ? 'ancha' : ''}`}><div className="bloque"><div className="celda bat diag-t"><div className="fila" style={{ gap: 12 }}><Insignia n="link" de="galleta6" a="flor" t={48} fondo="var(--bateria)" tinta="#04203B" /><div className="crece"><h2 className="titular">Puesta en marcha</h2><p className="etiqueta tinta2">Lee desde las {c.desde}</p></div><b className="cifra-m">{P.filter((q) => q.on).length}<span className="u">de {P.length}</span></b></div></div>
    <ul className="celda puesta">{P.map((q) => <li key={q.t} className={q.on ? 'on' : ''}><i>{q.on ? <Icono n="hecho" t={16} /> : q.f !== undefined ? <em style={{ ['--v' as string]: q.f }} /> : null}</i><span className="crece">{q.t}</span><b>{q.v}</b></li>)}</ul></div>{lista}</div> }
  return <div className={`diag ${ancha ? 'ancha' : ''}`}>
    <div className="bloque" data-t="caso"><div className={`celda ${c.tono} diag-t`}><div className="fila" style={{ gap: 12, alignItems: 'flex-start' }}><Insignia n={CARA[c.prueba]} de={c.tono === 'mal' ? 'estallido' : 'pentagono'} a="galleta9" t={48} fondo={c.tono === 'mal' ? 'var(--fallaViva)' : c.tono === 'sol' ? 'var(--sol)' : undefined} tinta={c.tono === 'cal' ? undefined : '#1A0300'} /><div className="crece"><h2 className="titular">{c.titulo}</h2><p className="etiqueta tinta2">{/\d (am|pm)/.test(c.desde) ? 'Desde las' : 'Desde el'} {c.desde}, {/días/.test(c.hace) ? c.hace : `hace ${c.hace}`}</p></div></div>{c.datos.length > 0 && <Cifras d={c.datos.map((q) => ({ ...q, v: q.v.replace('-', '−') }))} />}</div>
      <Prueba x={x} c={c} alto={ancha ? 190 : 148} />
      {c.prueba === 'apagon' && <div className="celda vecinos">{vecinosDe(x).map((v) => <span key={v.x.id} className="fila entre"><span className="fila corta"><i className={v.luz ? 'on' : ''} />{v.x.nombre}</span><span className="tinta2">{v.luz ? 'con luz' : 'sin luz'}, ≈ {v.km} km</span></span>)}</div>}
      {c.antes && <button type="button" className="celda antes" onClick={verHistoria}><Icono n="reloj" t={20} /><span className="crece">{c.antes}</span><Icono n="derecha" t={18} /></button>}</div>
    {c.pasos.length > 0 && <div className="bloque" data-t="pasos"><div className="celda pasos-c"><div className="cabeza"><h3>Qué revisar</h3></div><ol>{c.pasos.map((p) => <li key={p.n} className={`es-${p.tipo}`}><button type="button" className="paso" aria-pressed={paso === p.n} onClick={() => pisar(paso === p.n ? null : p.n)}><i>{p.tipo === 'corta' ? <Icono n="corte" t={21} /> : p.rot}</i><span className="crece">{p.que}</span><b className={p.peligro ? 'pel' : ''}>{p.peligro && <Icono n="peligro" t={19} />}{p.espera}</b></button></li>)}</ol></div>
      <div className="celda"><Lleva p={{ item: x, lleva: c.lleva } as unknown as Parameters<typeof Lleva>[0]['p']} />{agendar && <button type="button" className="bt chico en-sol" style={{ marginTop: 12 }} onClick={agendar}><Icono n="visita" t={18} />Agendar con esto</button>}</div></div>}
    {lista}</div>
}
