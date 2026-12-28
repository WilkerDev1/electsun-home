/** El día de una alerta, acercado a cuando pasó, con todas las gráficas juntas. De una a la siguiente sin salir; volver lleva a donde se estaba. */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { usar } from '../../contexto'
import { claveMomento, eventosDe, haceDias, horaEnFila, momentoDeClave, type EventoL } from '../../datos/alerta.ts'
import { itemPor, sistemaDe } from '../../datos/flota.ts'
import { parametrosDe, pistaDe } from '../../datos/parametros.ts'
import { nombreDe } from '../../datos/periodos.ts'
import { SISTEMAS } from '../../datos/sistemas.ts'
import { TOPE_LINEAS } from '../../graficas/muchos.ts'
import { useJuntas, useSeguidas } from '../../graficas/Seguida'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { nuevoTramo } from '../../graficas/useZoom'
import { sujeta, type Ventana } from '../../graficas/ventana.ts'
import { Icono } from '../../iconos'
import { BotonIcono, Carga, Grupo } from '../../ui/base'
import { Escritorio } from '../../ui/Escritorio'
import { Seccion } from '../cliente/comun'
import { PistaDias, VISTAS } from '../sistema/Analisis'
import { abreAlerta } from './abre.ts'

/** Qué se enseña primero según de qué vaya. */
const DE_CARRIL: Record<EventoL['carril'], string> = { red: 'red', inversor: 'energia', bateria: 'bateria', strings: 'strings', conexion: 'energia', visitas: 'energia', cambios: 'energia' }
const DIAS = 31, MINUTO = 60_000

function Marco({ titulo, children }: { titulo: string; children: ReactNode }) {
  const { ancha, papel, ir, ponerMenu } = usar(), volver = () => (history.length > 1 ? history.back() : ir({ id: 'inicio' }))
  if (ancha) return papel === 'cliente' ? <Seccion titulo={titulo} clase="alt-m">{children}</Seccion> : <Escritorio titulo={titulo}><div className="alt-m">{children}</div></Escritorio>
  return <div className="adm-m"><header className="adm-mb"><BotonIcono n="izquierda" nombre="Volver" onClick={volver} /><h1 className="titular corta">{titulo}</h1><BotonIcono n="menu" nombre="Menú" onClick={() => ponerMenu(true)} /></header><main className="adm-mc alt-m">{children}</main></div>
}
export function Momento() {
  const { ver, papel } = usar(), id = ver.de ?? '', x = itemPor(id), s = papel === 'cliente' ? SISTEMAS.find((q) => q.id === id) : x && sistemaDe(x), m = momentoDeClave(ver.eq, id)
  if (!s) return <Marco titulo="Alerta"><div className="bloque"><div className="celda ca-nada"><Carga /></div></div></Marco>
  if (!m) return <Marco titulo={s.nombre}><div className="bloque"><div className="celda ca-nada"><Icono n="reloj" t={32} /><b className="subtitulo">Esa dirección no dice ningún momento</b></div></div></Marco>
  return <Marco titulo={s.nombre}><Dentro key={id} s={s} m={m} /></Marco>
}
type M = NonNullable<ReturnType<typeof momentoDeClave>>
function Dentro({ s, m }: { s: NonNullable<ReturnType<typeof sistemaDe>>; m: M }) {
  const c = usar(), base = Math.floor(m.hace / 30) * 30, k1 = Math.max(0, base - 30), R = eventosDe(s.id, base + 60, base + 61 - k1), L = R && typeof R === 'object' ? R.L : []
  const este = L.find((e) => Math.abs(e.desde - m.ms) < MINUTO && e.g) ?? L.find((e) => Math.abs(e.desde - m.ms) < MINUTO), antes = L.filter((e) => e.desde < m.ms - 1 && e !== este).at(-1), luego = L.find((e) => e.desde >= m.ms + MINUTO && e !== este)
  // Los días que tocó, el primero delante. Uno larguísimo se corta: se ve cómo empezó.
  const n = !este ? 1 : Math.min(DIAS, m.hace - haceDias(este.hasta, s.id) + 1), corte = c.ahora, fin = m.hace - n + 1 <= 0 ? (n - 1) * 24 + corte : n * 24, a = este ? Math.max(0, horaEnFila(este.desde, m.hace, s.id)) : m.h, b = este ? Math.min(fin, horaEnFila(este.hasta, m.hace, s.id)) : m.h
  const clave = `${m.ms}|${n}|${este?.id ?? ''}`, tramo = useMemo(() => { const aire = Math.max(1 / 6, (b - a) * 0.35); return nuevoTramo(sujeta([a - aire, b + aire] as Ventana, 0.34, n * 24)) }, [clave]) // eslint-disable-line
  const [mirada, leer] = useState<number | null>(a), [res, resaltar] = useState<string | null>(null), [suya, elegirVista] = useState<string | null>(null)
  useEffect(() => leer(a), [clave]) // eslint-disable-line
  const P = useMemo(() => parametrosDe(s, 'normal'), [s]), V = [...(s.tipo === 'aislado' ? [] : [['red', 'Red y consumo', ['vca', 'casa', 'hz']] as [string, string, string[]]]), ...VISTAS(s, P.filter((p) => /^a\d/.test(p.id)).length).filter((q) => q[0] !== 'calle' && !(c.papel === 'cliente' && /^(strings|calor)$/.test(q[0])))], cual = suya ?? (este ? DE_CARRIL[este.carril] : 'energia'), [, , quiere] = V.find((q) => q[0] === cual) ?? V.find((q) => q[0] === 'energia') ?? V[0]!
  const pick = P.filter((p) => quiere.includes(p.id)), ids = pick.map((p) => p.id), pistas = [...new Set(pick.map((p) => p.pista))], SD = useSeguidas(s.id, ids, m.hace, n, tramo, corte, true, ids.length > TOPE_LINEAS), J = useJuntas(SD)
  const marcas = useMemo(() => L.filter((e) => e.g).map((e) => ({ id: e.id, t: e.t, alerta: e.alerta, a: horaEnFila(e.desde, m.hace, s.id), b: horaEnFila(e.hasta, m.hace, s.id), g: e.g!, on: e === este })).filter((q) => q.b >= 0 && q.a <= n * 24), [R, clave]) // eslint-disable-line
  const ve = (e: EventoL) => c.ir({ id: 'momento', de: s.id, eq: claveMomento(e.desde, s.id) }, true)
  return <><div className="bloque"><div className={`celda alt-mh alt-g ${este?.g ?? 'info'}`}><BotonIcono n="izquierda" nombre={antes ? `La anterior: ${antes.t}, ${antes.cuando}` : 'No hay anterior'} claro disabled={!antes} onClick={() => antes && ve(antes)} />
      <button type="button" className="alt-mt" disabled={!este?.alerta} onClick={() => este?.alerta && abreAlerta(s.id, este.alerta)}><b>{este ? este.t : R === null ? '…' : 'Sin nada anotado'}</b><small className="tinta2">{este ? [este.cuando, este.lapso].filter(Boolean).join(', ') : `${nombreDe('dia', m.hace).largo}`}</small>{este?.g && <span className="alt-p">{NOMBRE_TONO[este.g]}</span>}</button>
      <BotonIcono n="derecha" nombre={luego ? `La siguiente: ${luego.t}, ${luego.cuando}` : 'No hay siguiente'} claro disabled={!luego} onClick={() => luego && ve(luego)} /></div>
    <div className="celda anal-h"><div className="desliza"><Grupo bajo nombre="Qué mirar" v={cual} poner={elegirVista} de={V.map(([k, t]) => [k, t] as const)} /></div></div></div>
    <div className="bloque anal-g">{pistas.map((k) => { const Q = pick.filter((p) => p.pista === k), t = pistaDe(s, k, Q.map((p) => p.id)); return <PistaDias key={k} sistema={s.id} k={k} Q={Q} t={t} S={SD} J={J} n={n} k0={m.hace} tramo={tramo} fin={fin} mirada={mirada} mirar={leer} res={res} resaltar={resaltar} sucesos={marcas} minimo={0.25} fijo min={c.ancha ? (pistas.length > 2 ? 190 : 260) : 190} /> })}
      {!pistas.length && <div className="celda b-nada"><Icono n="grafica" t={30} />Este sistema no mide eso</div>}</div>
    {typeof R === 'string' && <p className="etiqueta tinta2">{R}</p>}</>
}
