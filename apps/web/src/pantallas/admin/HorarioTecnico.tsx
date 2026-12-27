/** En la ficha de un técnico: de dónde sale y qué horas trabaja. */
import { segunFalla } from '../../datos/app.ts'
import { useState, type FormEvent } from 'react'
import { usar } from '../../contexto'
import { DIAS, guardaHorario, horarioDe, type Horario, type Turno } from '../../datos/horario.ts'
import { reloj as deReloj } from '../../datos/modelo.ts'
import { Icono } from '../../iconos'
import { Carga } from '../../ui/base'
import { Ubicacion } from '../alta/comun'

const reloj = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** 24:00 no cabe en un campo de hora: se enseña como 23:59 y se manda como estaba. */
const minutos = (t: string) => { const [h, m] = t.split(':').map(Number); return t === '23:59' ? 1440 : h! * 60 + m! }
const enCampo = (m: number) => reloj(Math.min(1439, m))
/** De lunes a domingo, aunque la lista empiece en domingo. */
const ORDEN = [1, 2, 3, 4, 5, 6, 0]
const horas = (t: Turno) => (t ? `${deReloj(t.desde / 60, false)} a ${deReloj(t.hasta / 60, false)}` : 'Libre')
/** «Lunes a viernes 8 am a 5 pm, sábado …»: los días seguidos iguales van juntos. */
function resumen(S: Turno[]) {
  const G: { a: number; b: number; t: string }[] = []
  for (const d of ORDEN) { const t = horas(S[d]!), u = G.at(-1); if (u?.t === t) u.b = d; else G.push({ a: d, b: d, t }) }
  return G.filter((g) => g.t !== 'Libre').map((g) => ({ dias: g.a === g.b ? DIAS[g.a]! : `${DIAS[g.a]!} a ${DIAS[g.b]!.toLowerCase()}`, t: g.t }))
}

export function HorarioTecnico({ id }: { id: string }) {
  const { v, falta } = horarioDe(id), [edita, editar] = useState(false)
  if (falta === 'nada') return null
  return <div className="celda ho"><div className="cabeza"><h2>Salida y horas</h2>{v && !edita && <button type="button" className="bt chico tono" onClick={() => editar(true)}>Cambiar</button>}</div>
    {!v ? <p className="vacia">{falta === 'cargando' ? <Carga t={28} /> : falta === 'sinred' ? segunFalla('Hace falta señal') : 'No se pudo cargar'}</p> : edita ? <Editar id={id} v={v} fin={() => editar(false)} /> : <dl className="ho-r"><div><dt>Sale de</dt><dd>{v.base ? <a href={`https://www.google.com/maps?q=${v.base.lat},${v.base.lon}`} target="_blank" rel="noreferrer">{v.base.lat.toFixed(5)}, {v.base.lon.toFixed(5)}</a> : '—'}</dd></div>{resumen(v.semana ?? v.empresa).map((g) => <div key={g.dias}><dt>{g.dias}</dt><dd>{g.t}</dd></div>)}{!v.semana && <div><dt className="tinta2">Horario de la empresa</dt></div>}</dl>}</div>
}

function Editar({ id, v, fin }: { id: string; v: Horario; fin: () => void }) {
  const { avisar } = usar(), [suya, ponBase] = useState<Horario['base'] | undefined>(), [elegido, ponPropio] = useState<boolean>(), [dias, poner] = useState<Record<number, Turno>>({}), [va, ir] = useState(false), [mal, fallar] = useState<string | null>(null)
  // Lo que no se tocó sigue a lo que llegue del servidor: si otro lo cambió mientras tanto, no se le pisa.
  const base = suya === undefined ? v.base : suya, propio = elegido ?? !!v.semana, S = (v.semana ?? v.empresa).map((t, i) => (i in dias ? dias[i]! : t))
  const dia = (d: number, t: Turno) => { fallar(null); poner((a) => ({ ...a, [d]: t })) }
  const alReves = propio && S.some((t) => t && !(t.desde < t.hasta))
  const cambiaBase = JSON.stringify(base) !== JSON.stringify(v.base), cambiaSemana = JSON.stringify(propio ? S : null) !== JSON.stringify(v.semana)
  const manda = async (e: FormEvent) => { e.preventDefault(); if (va || alReves) return; if (!cambiaBase && !cambiaSemana) return fin(); ir(true); fallar(null); const r = await guardaHorario(id, { ...(cambiaBase && { base }), ...(cambiaSemana && { semana: propio ? S : null }) }); ir(false); if (r) return fallar(r); avisar('Guardado'); fin() }
  return <form className="ho-f" onSubmit={(e) => void manda(e)}>
    <Ubicacion lat={base?.lat ?? null} lon={base?.lon ?? null} poner={(q) => ponBase({ lat: q.lat, lon: q.lon })} />
    {base && <button type="button" className="bt chico tono doc-q" onClick={() => ponBase(null)}><Icono n="cerrar" t={18} />Quitar la salida</button>}
    <div className="ad-chips" role="radiogroup" aria-label="Horario"><button type="button" role="radio" aria-checked={!propio} aria-pressed={!propio} onClick={() => ponPropio(false)}>El de la empresa</button><button type="button" role="radio" aria-checked={propio} aria-pressed={propio} onClick={() => ponPropio(true)}>Propio</button></div>
    {propio && <ul className="ho-s">{ORDEN.map((d) => { const t = S[d]; return <li key={d}><button type="button" role="switch" aria-checked={!!t} aria-label={`Trabaja el ${DIAS[d]!.toLowerCase()}`} className="ho-d" onClick={() => dia(d, t ? null : v.empresa[d] ?? { desde: 480, hasta: 1020 })}>{DIAS[d]!.slice(0, 3)}</button>{t ? <><input type="time" aria-label={`${DIAS[d]} desde`} value={enCampo(t.desde)} onChange={(e) => e.target.value && dia(d, { ...t, desde: minutos(e.target.value) })} /><span aria-hidden>a</span><input type="time" aria-label={`${DIAS[d]} hasta`} value={enCampo(t.hasta)} aria-invalid={!(t.desde < t.hasta)} onChange={(e) => e.target.value && dia(d, { ...t, hasta: minutos(e.target.value) })} /></> : <span className="tinta2">Libre</span>}</li> })}</ul>}
    {alReves && <p className="etiqueta mal-t" role="alert">Empieza antes de acabar</p>}
    {mal && <p className="etiqueta mal-t" role="alert">{mal}</p>}
    <div className="fila ho-b"><button type="button" className="bt chico tono" onClick={fin}>Cancelar</button><button type="submit" className="bt chico en-sol crece" disabled={va || alReves}>{va ? 'Guardando' : 'Guardar'}</button></div></form>
}
