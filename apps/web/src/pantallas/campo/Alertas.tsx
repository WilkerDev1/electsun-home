/** Lo que está mal ahora, lo más grave arriba, y lo que ya pasó. Un apagón que toca a un sector entero es una sola línea. */
import { useMemo, useState } from 'react'
import { ConSistema, usar } from '../../contexto'
import { alertasAhora, alertasPasadas, antesDe, diaDeSuceso, GRAVEDAD, PESO, QUE, tecnicosDeFlota, zonas, type Alerta, type Gravedad, type Que, type Suceso } from '../../datos/alertas.ts'
import { casoDe, type Caso } from '../../datos/ficha.ts'
import { diaFlota, estadoDe, sistemaDe } from '../../datos/flota.ts'
import { Hace } from '../../graficas/comun'
import { Traza } from '../../graficas/Traza'
import { Icono } from '../../iconos'
import { BotonIcono, Carga } from '../../ui/base'
import { Fichas, TablaA, type ColA } from '../admin/comun'
import { Marco, useSel } from '../admin/Pantallas'
import { Prueba } from '../sistema/Diagnostico'
import { abreAlerta } from '../alerta/abre.ts'
import { Ficha } from '../alerta/Ficha'
import { Acciones, Busca, casa, Elige, Espera, ListaSistemas, Marca, Nombre, useReposo, type Tono } from './comun'

const TONO: Record<Gravedad, Tono> = { critica: 'mal', aviso: 'sol', info: 'cal' }
const Cara = ({ a, t, viva }: { a: Alerta; t?: number; viva?: boolean }) => <Marca viva={viva} n={QUE[a.que].n} tono={a.hasta === null ? TONO[a.gravedad] : 'cal'} de={a.gravedad === 'critica' && a.hasta === null ? 'estallido' : a.gravedad === 'aviso' ? 'pentagono' : 'galleta6'} t={t} />
const cuantos = (a: Alerta) => new Set(a.S.map((s) => s.sistema)).size, donde = (a: Alerta) => (cuantos(a) > 1 ? `${cuantos(a)} sistemas, ${a.donde}` : a.donde)
/** El rato solo, para una columna. */
const corto = (lapso: string) => lapso.replace(/^(lleva|duró) /, '').replace('menos de 1 min', '< 1 min')
type Pestana = 'ahora' | 'paso'
type Filas = { L: Alerta[]; mas: boolean } | string | null

export function Alertas() {
  const { ancha, papel, ver, ir } = usar(), [p, cambiar] = useState<Pestana>('ahora'), [g, ponG] = useState(''), [que, ponQue] = useState(''), [zona, ponZona] = useState(''), [tec, ponTec] = useState(''), [q, escribir] = useState(''), [tandas, mas] = useState(1), Q = useReposo(q.trim())
  const A = alertasAhora(), V = useMemo(() => (A ?? []).filter((a) => (!g || a.gravedad === g) && (!que || a.que === que || (que === 'averiado' && a.S.some((s) => s.marcado !== undefined))) && a.S.some((s) => (!zona || s.provincia === zona) && (!tec || s.tecnico?.id === tec) && casa(q, s.nombre, s.sector, s.provincia, s.x?.cliente, a.titulo))), [A, g, que, zona, tec, q])
  const P: Filas = p === 'ahora' ? (A ? { L: V, mas: false } : null) : alertasPasadas({ ...(g && { gravedad: g as Gravedad }), ...(que && { que: que as Que }), ...(zona && { provincia: zona }), ...(tec && { tecnico: tec }), q: Q }, tandas), L = P && typeof P === 'object' ? P.L : []
  const [id, elegir, cerrar] = useSel(L[0]?.id ?? null), a = L.find((x) => x.S.some((s) => s.id === id)) ?? A?.find((x) => x.S.some((s) => s.id === id)) ?? (ancha && ver.de ? L[0] : undefined), orden = useMemo(() => new Map(L.map((x, i) => [x.id, i])), [L]) // eslint-disable-line react/exhaustive-deps
  const cols: ColA<Alerta>[] = [
    { id: 'que', t: 'Alerta', val: (x) => orden.get(x.id) ?? 0, csv: (x) => x.titulo, pinta: (x) => <Nombre marca={<Cara a={x} />} t={x.titulo} sub={donde(x)} /> },
    { id: 'zona', t: 'Zona', w: 150, cede: 700, val: (x) => x.S[0]!.provincia, pinta: (x) => <span className="tinta2 corta">{x.S[0]!.provincia}</span> },
    ...(papel === 'admin' ? [{ id: 'tec', t: 'Técnico', w: 130, cede: 860, val: (x) => x.S[0]!.tecnico?.nombre ?? '', pinta: (x) => <span className="tinta2 corta">{[...new Set(x.S.map((s) => s.tecnico?.nombre ?? '—'))].slice(0, 2).join(', ')}</span> } satisfies ColA<Alerta>] : []),
    { id: 'desde', t: 'Desde', w: 138, cede: 520, val: (x) => x.desde ?? 0, csv: (x) => x.cuando, pinta: (x) => <span className="tinta2">{x.cuando}</span> },
    { id: 'lapso', t: p === 'ahora' ? 'Lleva' : 'Duró', w: 96, der: true, val: (x) => (x.desde === null ? -1 : (x.hasta ?? 9e15) - x.desde), csv: (x) => x.lapso, pinta: (x) => <b className="n">{corto(x.lapso) || '—'}</b> },
  ]
  const limpia = (f: (v: string) => void) => (v: string) => { f(v); mas(1); if (!ancha || ver.de) cerrar() }
  const fichas = <Fichas nombre="Cuándo" v={p} poner={(v) => { cambiar(v); mas(1); cerrar() }} de={[['ahora', 'Ahora', A?.length], ['paso', 'Ya pasó']]} />
  const filtros = <div className="ca-fil" role="group" aria-label="Filtrar"><Elige que="Gravedad" v={g} poner={limpia(ponG)} de={(Object.keys(GRAVEDAD) as Gravedad[]).sort((x, y) => PESO[x] - PESO[y]).map((v) => ({ v, t: GRAVEDAD[v], dibujo: <i className={`ht-p alt-g ${v}`} /> }))} /><Elige que="Qué es" v={que} poner={limpia(ponQue)} de={(Object.keys(QUE) as Que[]).filter((k) => p === 'ahora' || k !== 'averiado').map((v) => ({ v, t: QUE[v].t, dibujo: <Icono n={QUE[v].n} t={20} /> }))} /><Elige que="Zona" v={zona} poner={limpia(ponZona)} de={zonas().map((v) => ({ v, t: v }))} />{papel === 'admin' && <Elige que="Técnico" v={tec} poner={limpia(ponTec)} de={tecnicosDeFlota().map((t) => ({ v: t.id, t: t.nombre }))} />}</div>
  const hay = !!(g || que || zona || tec || q), lista = typeof P === 'string' ? <Espera mal={P} /> : <div className="bloque ad-crece"><TablaA key={p} L={L} cols={cols} orden={['que', 1]} sel={ancha ? a?.id ?? null : null} elegir={elegir} nombre="Alertas" archivo="alertas" sabe={!!P} vacio={hay ? 'Nada con ese filtro' : p === 'ahora' ? 'Todo en orden' : 'Aún no ha pasado nada'} fin={P?.mas ? () => mas(tandas + 1) : undefined}
    cabeza={<>{ancha && fichas}<Busca v={q} poner={(v) => { escribir(v); mas(1) }} que="Sistema o problema" />{filtros}</>} fila={(x) => ({ vista: <Cara a={x} t={46} />, nombre: cuantos(x) > 1 ? x.donde : x.S[0]!.nombre, sub: cuantos(x) > 1 ? `${x.titulo}, ${cuantos(x)} sistemas` : x.titulo, der: <b className="n">{corto(x.lapso) || '—'}</b>, bajo: <span className="tinta2">{x.cuando.replace(/^Hoy, /, '')}</span> })} /></div>
  return <Marco titulo="Alertas" nombre="Alerta" clase="ca av" cerrar={cerrar} barra={<div className="fila avs-al">{!ancha && fichas}<BotonIcono n="ajustes" nombre="Qué me avisa" chico={!ancha} onClick={() => ir({ id: 'misavisos' })} /></div>} lista={lista} detalle={a ? <Detalle key={a.id} a={a} /> : null} />
}

/** La de un solo sistema es la misma ficha que en todas partes. Lo que no es una alerta del servidor (marcado a mano, o que no se lee) sigue con lo suyo. */
function Detalle({ a }: { a: Alerta }) {
  const s = cuantos(a) === 1 && !/^[ms]-/.test(a.S[0]!.id) ? a.S[0]! : null; if (!s) return <Suelta a={a} />
  return <div className="ca-d alt-dentro"><div className="bloque"><div className="celda ca-t"><p className="ca-de"><b>{s.nombre}</b><span className="tinta2">{[s.sector, s.provincia, s.x?.cliente].filter(Boolean).join(', ')}</span></p>{s.marcado !== undefined && <p>{['Marcado como averiado', s.marcado].filter(Boolean).join(': ')}</p>}</div></div><Ficha dentro sistema={s.sistema} id={s.id} elegir={(id) => abreAlerta(s.sistema, id)} /></div>
}
function Suelta({ a }: { a: Alerta }) {
  const uno = cuantos(a) === 1 ? a.S[0]! : null, tono = a.hasta === null ? TONO[a.gravedad] : 'cal'
  return <div className="bloque ca-d"><div className={`celda ca-t ${a.hasta === null && a.gravedad !== 'info' ? tono : ''}`}><div className="fila"><Cara a={a} t={48} viva /><div className="crece"><h2 className="titular">{a.titulo}</h2><p className="etiqueta tinta2">{[a.cuando === '—' ? null : a.cuando, a.lapso].filter(Boolean).join(', ') || 'No se sabe desde cuándo'}</p></div></div>
      <p className="ca-de"><b>{uno ? uno.nombre : donde(a)}</b><span className="tinta2">{(uno ? [uno.sector, uno.provincia, uno.x?.cliente] : [a.S[0]!.provincia]).filter(Boolean).join(', ')}</span></p>{uno?.detalle && <p>{uno.detalle}</p>}{uno?.codigo && <p className="ca-cod">{uno.codigo}</p>}{uno?.marcado !== undefined && <p>{['Marcado como averiado', uno.marcado].filter(Boolean).join(': ')}</p>}</div>
    {uno ? <><LaPrueba s={uno} />{uno.que !== 'averiado' && <Antes s={uno} />}</> : <div className="celda ca-lis"><ListaSistemas nombre="Sistemas afectados" L={a.S.map((s) => ({ id: s.id, x: s.x, nombre: s.nombre, sub: s.sector, der: <><b className="n">{corto(s.lapso)}</b><span className="tinta2">{s.cuando.split(', ').at(-1)}</span></> }))} /></div>}
    {uno?.x && <Acciones x={uno.x} visita={a.hasta === null} />}</div>
}
const CLAVE: Partial<Record<Que, Caso['clave']>> = { apagon: 'sin_red', sin_conexion: 'sin_comunicacion' }
/** La gráfica que lo prueba: la misma de su ficha si es de ahora; si no, ese día con el rato marcado. Sin lecturas de ese día, nada. */
function LaPrueba({ s }: { s: Suceso }) {
  const { ahora } = usar(), x = s.x; if (!x) return null
  const c = s.hasta === null ? casoDe(x, ahora) : null, d = diaDeSuceso(s), del = c && (c.clave ?? '') === (CLAVE[s.que] ?? s.que) && !['sinlink', 'puesta'].includes(c.prueba) ? c : null; if (!d && !del) return null
  const y = sistemaDe(x), dia = d?.dia
  if (del) return <ConHoy s={s}><Prueba x={x} c={del} alto={150} /></ConHoy>
  const bat = s.que === 'apagon' && dia!.soc.some((v) => v !== null)
  return <Hace value={d!.hace}><ConSistema sistema={y} dia={dia!} estado="normal" ahora={d!.fin}><div className="celda pru"><div className="fila entre"><h3 className="etiqueta tinta2">{bat ? 'Batería' : 'Potencia'}, {d!.t.toLowerCase()}</h3>{!bat && <span className="etiqueta"><span className="ley-2"><i style={{ background: 'var(--solTrazo)' }} />Paneles<i style={{ background: 'var(--casa)' }} />Consumo</span></span>}</div>
    <Traza L={bat ? [{ id: 'soc', nombre: 'Batería', v: dia!.soc, color: 'var(--bateria)', relleno: true }] : [{ id: 'pv', nombre: 'Paneles', v: dia!.pv, color: 'var(--solTrazo)', relleno: true }, { id: 'casa', nombre: 'Consumo', v: dia!.casa, color: 'var(--casa)' }]} u={bat ? '%' : 'kW'} dec={bat ? 0 : 1} hasta={bat ? 100 : undefined} alto={150} nombre={s.titulo} fin={d!.fin} sucesos={[{ h: d!.desde, hasta: d!.hasta, n: s.que === 'sin_conexion' ? 'sindatos' : 'alerta', t: s.titulo, g: s.gravedad }]} /></div></ConSistema></Hace>
}
function ConHoy({ s, children }: { s: Suceso; children: React.ReactNode }) { const { ahora } = usar(), x = s.x!; return <ConSistema sistema={sistemaDe(x)} dia={diaFlota(x, ahora)} estado={estadoDe(x)}>{children}</ConSistema> }
/** Si ya le había pasado, cuándo y cuánto duró. */
function Antes({ s }: { s: Suceso }) {
  const A = antesDe(s); if (!A) return <div className="celda ca-ant"><Carga t={32} /></div>
  return <div className="celda ca-ant"><div className="cabeza"><h3>Antes</h3>{A.total > 0 && <span className="etiqueta tinta2">{A.total === 1 ? 'una vez' : `${A.total} veces`}</span>}</div>{A.L.length ? <ul>{A.L.map((q) => <li key={q.id}><Icono n="reloj" t={16} /><span className="crece">{q.cuando}</span><span className="tinta2">{q.lapso.replace(/^duró /, '')}</span></li>)}</ul> : <p className="etiqueta tinta2">Es la primera vez</p>}</div>
}
