import { useMemo, useState } from 'react'
import { usar } from '../../contexto'
import { duracion, num } from '../../datos/modelo.ts'
import { faltaCalle, vistaCalle, type CorteV, type Falta, type PeriodoC, type SueltoV, type VistaCalle } from '../../datos/secciones.ts'
import { nombreDe } from '../../datos/periodos.ts'
import { nuevoPeriodo, rotulos } from '../../graficas/Columnas'
import { Cortes } from '../../graficas/Cortes'
import type { Serie } from '../../graficas/Dia'
import { DiasSeguidos, useDiasSeguidos } from '../../graficas/DiasCliente'
import { Doble } from '../../graficas/Doble'
import { Traza } from '../../graficas/Traza'
import { Rango } from '../../graficas/Varias'
import { BotonGrande } from '../../graficas/Zoom'
import type { NombreIcono } from '../../iconos'
import { Cifra, Grupo, Insignia, Llena, ModoGrafica } from '../../ui/base'
import { useForma } from '../../ui/forma.ts'
import { Hueco, Grande, Lee, Seccion } from './comun'

const PERIODOS = [['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año']] as const, dura = (h: number | null) => (h === null ? '—' : h >= 48 ? `${num(h, 0)} h` : duracion(Math.round(h * 60) / 60))
const COLOR = { si: ['vena', 'Los cubrió la batería'], no: ['lleno', 'Sin energía'], nada: ['claro', 'No se sabe'] } as const

const CALLE: Serie[] = ['calle']
/** Cómo está la calle ahora. Suelto de ella no es un corte: hay luz, y la casa va por su cuenta. */
function Ahora({ d }: { d: VistaCalle }) {
  const a = d.ahora, X: Record<VistaCalle['ahora']['estado'], [string, NombreIcono, string, string | null]> = {
    conluz: ['bien', 'poste', 'Con red eléctrica', null], sinluz: ['mal', 'sinluz', 'Sin red eléctrica', a.desde && `${a.desde}, lleva ${a.dura}`], suelto: ['sol', 'suelto', 'Hay red, pero el inversor no está conectado', a.desde && `${a.desde}, lleva ${a.dura}`], sindato: ['cal', 'sindatos', 'Sin lectura', null],
  }, [tono, n, t, s] = X[a.estado]
  return <div className="bloque sc-luz"><div className={`celda ${tono} sc-luz-t`}><Insignia n={n} de="gema" a="galleta6" t={52} /><div className="crece"><h2 className="titular">{t}</h2>{s && <span className="etiqueta tinta2">{s}</span>}</div></div>
    <div className="dos"><div className="celda sc-rango"><span className="etiqueta tinta2">Tensión</span><span className="cifra-m"><Cifra v={a.v} dec={0} u={a.v === null ? undefined : 'V'} /></span><Rango v={a.v} a={d.tension.a} b={d.tension.b} bueno={d.tension.bueno ?? undefined} visto={d.tension.min !== null ? [d.tension.min, d.tension.max!] : undefined} u="V" /></div>
      <div className="celda sc-rango"><span className="etiqueta tinta2">Frecuencia</span><span className="cifra-m"><Cifra v={a.hz} dec={2} u={a.hz === null ? undefined : 'Hz'} /></span><Rango v={a.hz} a={d.hz.a} b={d.hz.b} bueno={d.hz.bueno ?? undefined} visto={d.hz.min !== null ? [d.hz.min, d.hz.max!] : undefined} dec={1} u="Hz" /></div></div></div>
}
function CuandoSeFue({ d, sel, elegir, ancha }: { d: VistaCalle; sel: string | null; elegir: (id: string | null) => void; ancha: boolean }) {
  const c = d.cortes.find((q) => q.id === sel), z = d.sueltos.find((q) => q.id === sel), m = d.columnas.find((q) => q.id === sel), q = d.cubrio, anio = d.periodo === 'anio'
  const lee = <div className="sc-lees">{c ? <><b className="sc-lee-t">{c.cuando}</b><Lee t={c.abierto ? 'lleva' : 'duró'} texto={c.dura} />{c.cubrio && <Lee c={c.cubrio === 'si' ? 'var(--bateria)' : 'var(--fallaViva)'} forma={c.cubrio === 'si' ? 'vena' : 'lleno'} t={c.cubrio === 'si' ? 'La batería lo cubrió' : 'La casa se quedó sin energía'} texto="" />}</> : z ? <><b className="sc-lee-t">{z.cuando}</b><Lee c="var(--sol)" forma="trama" t="Con red, desconectado" texto={z.dura} /></> : m ? <><b className="sc-lee-t">{m.largo}</b><Lee c="var(--fallaViva)" t="cortes" v={m.cortes} /><Lee c="var(--fallaViva)" t="sin red" texto={m.min === null ? '—' : dura(m.min / 60)} /></> : <>
    {q && !anio ? (['si', 'no', 'nada'] as const).map((k) => { const n = k === 'nada' ? q.noSeSabe : q[k]; return n > 0 && <Lee key={k} c="var(--fallaViva)" forma={COLOR[k][0] as 'vena'} t={COLOR[k][1]} v={n} /> }) : <Lee c="var(--fallaViva)" t="Cortes" v={d.cuantos} />}{!anio && d.sueltos.length > 0 && <Lee c="var(--sol)" forma="trama" t="Con red, desconectado" v={d.sueltos.length} />}</>}</div>
  const pinta = (h: number) => <Cortes d={d.columnas} cortes={anio ? [] : d.cortes} sueltos={anio ? [] : d.sueltos} porHora={d.porHora} rejilla={d.rejilla} alto={h} sel={sel} elegir={elegir} />
  return <div className="celda sc-pral"><div className="fila sc-pral-h"><h2 className="crece sc-h2">{d.titulo}</h2>{d.leido !== null && d.leido < 98.5 && <span className="etiqueta tinta2 sc-fuente">Leído el <b>{num(d.leido, 0)} %</b></span>}<BotonGrande titulo="Cortes de red" lectura={lee}>{pinta}</BotonGrande></div>{lee}{ancha ? <Llena min={250}>{pinta}</Llena> : pinta(340)}</div>
}
/** La tensión o la frecuencia de hoy, con su banda buena. Se acerca con los mismos gestos que las demás. */
function Medida({ d, ancha }: { d: VistaCalle; ancha: boolean }) {
  const [que, poner] = useState<'v' | 'hz'>('v'), q = que === 'v' ? d.tension : d.hz, u = que === 'v' ? 'V' : 'Hz', dec = que === 'v' ? 0 : 2, n = que === 'v' ? 'Tensión' : 'Frecuencia', hay = q.v.some((x) => x !== null), b = q.bueno, V = q.v.filter((x): x is number => x !== null), p = que === 'v' ? 10 : 0.5, a = [Math.floor(Math.min(que === 'v' ? b?.[0] ?? Infinity : 59, ...V) / p) * p, Math.ceil(Math.max(que === 'v' ? b?.[1] ?? -Infinity : 61, ...V) / p) * p]
  const pinta = (h: number) => <Traza L={[{ id: que, nombre: n, v: q.v, color: 'var(--calle)' }]} u={u} dec={dec} alto={h} desde={a[0]} hasta={a[1]} banda={b ?? undefined} nombre={`${n} de hoy`} />
  return <div className="celda sc-med"><div className="cabeza"><Grupo bajo nombre="Medida" v={que} poner={poner} de={[['v', 'Tensión'], ['hz', 'Frecuencia']]} /><span className="crece" />{hay && <BotonGrande titulo={`${n} de hoy`}>{pinta}</BotonGrande>}</div><div className="sc-lees"><Lee t="Mín" v={q.min} dec={dec} u={u} /><Lee t="Máx" v={q.max} dec={dec} u={u} /></div>{hay ? (ancha ? <Llena min={140}>{pinta}</Llena> : pinta(200)) : <p className="sc-nada tinta2">—</p>}</div>
}
function Compra({ d, ancha }: { d: VistaCalle; ancha: boolean }) {
  const { sistema } = usar(), [forma] = useForma(), n = d.compra.length, dias = d.periodo !== 'anio', seguidos = dias && forma === 'lineas', tramo = useMemo(() => nuevoPeriodo(Math.max(1, n)), [d.periodo, n]), S = useDiasSeguidos(sistema.id, d.columnas[0]?.k ?? 0, n, tramo, CALLE, seguidos, CALLE) // eslint-disable-line react/exhaustive-deps
  const [sel, elegir] = useState<number | null>(null), q = sel === null || seguidos ? null : d.compra[sel], T = d.compra.map((x) => ({ id: x.id, t: x.t, largo: x.largo, pv: x.a, casa: x.de, origen: null, esperado: null })), kw = (v: number | null | undefined) => ((v ?? 0) >= 100 ? 0 : 1), pinta = (h: number) => seguidos ? <DiasSeguidos S={S} alto={h} /> : <Doble d={T} alto={h} sel={sel} elegir={elegir} tramo={tramo} rotulo={rotulos(n, (i) => nombreDe(dias ? 'dia' : 'mes', d.columnas[i]!.k))} calle bateria={false} nombre="Exportado e importado" tinte={{ arriba: 'var(--calle)' }} />, a = q ? q.a : d.vendido, de = q ? q.de : d.comprado
  return <div className="celda sc-med"><div className="cabeza"><h2>Intercambio con la red</h2>{q && !dias && <span className="etiqueta">{q.largo}</span>}{dias && <ModoGrafica bajo />}</div><div className="sc-lees"><Lee c="var(--calle)" t="Exportado" v={a} dec={kw(a)} u="kWh" /><Lee c="var(--calle)" forma="trama" t="Importado" v={de} dec={kw(de)} u="kWh" /></div>{ancha ? <Llena min={150}>{pinta}</Llena> : pinta(240)}</div>
}
type Elige = { sel: string | null; elegir: (id: string | null) => void; ancha: boolean }
/** Del más nuevo al más viejo; la barra es lo que duró cada uno. */
function Ratos({ L, clase, sel, elegir, ancha }: Elige & { L: (CorteV | SueltoV)[]; clase: (c: CorteV | SueltoV) => string }) {
  const [todos, ver] = useState(false), top = Math.max(0.5, ...L.filter((c) => !('varias' in c && c.varias)).map((c) => c.hasta - c.desde)), V = todos ? L : L.slice(0, 12)
  return <><ul>{V.map((c) => <li key={c.id}><button type="button" aria-pressed={sel === c.id} onClick={() => elegir(sel === c.id ? null : c.id)}><span className="corta">{ancha ? c.cuando : c.cuando.replace(/^([^\s,]{3})\S* (?=\d+,)/, '$1 ')}</span><i className={clase(c)}>{!('varias' in c && c.varias) && <em style={{ width: `${Math.max(4, ((c.hasta - c.desde) / top) * 100)}%` }} />}</i><b>{c.abierto && 'lleva '}{c.dura}</b></button></li>)}</ul>{!todos && L.length > 12 && <button type="button" className="bt chico tono" onClick={() => ver(true)}>Ver los {L.length}</button>}</>
}
/** Los cortes y, aparte, los ratos en que había luz y el inversor no estaba conectado a ella. */
/** Los ratos por su cuenta van primero: son pocos, y debajo de los cortes no se verían. */
function Lista({ d, ...e }: Elige & { d: VistaCalle }) {
  return <div className="celda sc-lista">{d.sueltos.length > 0 && <><div className="cabeza"><h2>Con red, inversor desconectado</h2></div><Ratos L={d.sueltos} clase={() => 'suelto'} {...e} /></>}{d.cortes.length > 0 && <><div className="cabeza"><h2>Cada corte</h2></div><Ratos L={d.cortes} clase={(c) => ('cubrio' in c ? c.cubrio : null) ?? 'nose'} {...e} /></>}</div>
}
export interface CalleP { d: VistaCalle | null; falta: Falta; periodo: PeriodoC; ponerPeriodo: (p: PeriodoC) => void; ancha: boolean; sinCalle: string | null; volver: () => void }
export function CalleVista({ d, falta, periodo, ponerPeriodo, ancha, sinCalle, volver }: CalleP) {
  const [sel, elegir] = useState<string | null>(null)
  if (sinCalle) return <Seccion titulo="Red eléctrica"><div className="bloque"><div className="celda sc-hueco" style={{ minHeight: 360 }}><Insignia n="poste" de="gema" a="galleta6" t={56} fondo="var(--calleCaja)" tinta="var(--sobreCalle)" /><b className="subtitulo">{sinCalle} no está conectada a la red eléctrica</b><button type="button" className="bt chico tono" onClick={volver}>Volver al inicio</button></div></div></Seccion>
  const ratos = d ? d.cortes.length + d.sueltos.length : 0, pone = (p: PeriodoC) => { elegir(null); ponerPeriodo(p) }
  return <Seccion titulo="Red eléctrica" clase="sc-calle" barra={<Grupo bajo={ancha} nombre="Periodo" v={periodo} poner={pone} de={PERIODOS} />}>
    {!d ? <Hueco f={falta ?? 'cargando'} alto={420} /> : <>{!ancha && <Ahora d={d} />}
      <div className="bloque sc-a"><div className={d.cuantos === 0 ? 'dos' : d.cubrio ? 'sc-cuatro' : 'tres'}><Grande t="Sin red" texto={dura(d.horas)} /><Grande t="Cortes" v={d.cuantos} dec={0} />{d.cuantos !== 0 && <Grande t="El más largo" texto={dura(d.largo)} />}{d.cuantos !== 0 && d.cubrio && <Grande t="Los cubrió la batería" texto={d.cuantos ? undefined : '—'} v={d.cubrio.si} dec={0} pie={d.cuantos ? <span className="sc-fr">de <b>{d.cuantos}</b></span> : null} />}</div>
        <CuandoSeFue d={d} sel={sel} elegir={elegir} ancha={ancha} /></div>
      <div className="sc-b sc-pila">{ancha && <Ahora d={d} />}<div className="bloque llena"><Medida d={d} ancha={ancha} /></div></div>
      <div className={`bloque sc-c ${ratos < 4 ? 'pocos' : ''}`}>{periodo !== 'anio' && ratos > 0 && <Lista d={d} ancha={ancha} sel={sel} elegir={elegir} />}<Compra key={periodo} d={d} ancha={ancha} /></div></>}
  </Seccion>
}
export function Calle() {
  const { ancha, sistema: s, dia, ahora, estado, ver, ir } = usar(), periodo = (PERIODOS.some(([p]) => p === ver.de) ? ver.de : 'mes') as PeriodoC, sin = s.tipo === 'aislado', falta = sin ? null : faltaCalle(s, estado, periodo), d = useMemo(() => (sin ? null : vistaCalle(s, dia, ahora, estado, periodo)), [s, dia, ahora, estado, periodo, sin, falta]) // eslint-disable-line react/exhaustive-deps
  return <CalleVista d={d} falta={falta} periodo={periodo} ancha={ancha} sinCalle={sin ? s.nombre : null} volver={() => ir({ id: 'inicio' })} ponerPeriodo={(p) => ir({ id: 'calle', de: p === 'mes' ? undefined : p }, true)} />
}
