import { useEffect, useMemo, useState } from 'react'
import { usarQuieto } from '../../contexto'
import { diasMarcados } from '../../datos/alerta.ts'
import { historialDe, type HistorialE, type QueHistorial, type Sumas } from '../../datos/historial.ts'
import { num } from '../../datos/modelo.ts'
import { MarcasDias, nuevoPeriodo, rotulos, type Rotulo } from '../../graficas/Columnas'
import { EntraSale, type Cual } from '../../graficas/EntraSale'
import { LadoALado } from '../../graficas/LadoALado'
import { aprox, recordesDe } from '../../graficas/records.ts'
import { anima } from '../../graficas/useZoom'
import { BARRA, corre } from '../../graficas/ventana.ts'
import { Icono, type NombreIcono } from '../../iconos'
import { useMedia } from '../../movimiento'
import { BotonIcono, Carga, Cifra, Grupo } from '../../ui/base'
import { bajarFilas } from '../../ui/csv'
import { useColumna } from '../../ui/forma.ts'
import { diasFaltan } from '../../ui/van.ts'

const QUE: [Cual, string, [keyof Sumas, string, NombreIcono | null][]][] = [
  ['sol', 'Paneles', [['sol', 'producido', 'entra']]], ['casa', 'Consumo', [['casa', 'consumido', 'sale']]],
  ['bateria', 'Batería', [['descarga', 'dio', 'entra'], ['carga', 'cargó', 'sale']]], ['red', 'Red', [['comprado', 'comprado', 'entra'], ['vendido', 'vendido', 'sale']]],
]
const ANTES = { semana: 'Los 7 días anteriores', mes: 'Mes anterior', anio: 'Año anterior' }, LUEGO = { semana: 'Los 7 días siguientes', mes: 'Mes siguiente', anio: 'Año siguiente' }
const FALTA = { cargando: ['reloj', 'Cargando'], sinred: ['sindatos', 'Sin conexión'], fallo: ['sindatos', 'No se pudo cargar'], nada: ['sindatos', 'Sin lecturas todavía'] } as const
const dec = (v: number | null) => (v !== null && Math.abs(v) >= 1000 ? 0 : 1)
/** Desde cien mil kWh, en MWh: la cifra entera ya no cabe ni se lee. */
const enE = (v: number | null) => (v !== null && Math.abs(v) >= 100_000 ? { v: v / 1000, dec: 1, u: 'MWh' } : { v, dec: dec(v), u: 'kWh' })

/** La energía por meses, por años y desde siempre: qué entró, adónde fue, y los récords. Lo que evitó va en «Tu huella». */
export function HistorialEnergia({ nombre, de = 'mes', suelta }: { nombre: string; /** Por dónde empieza. */ de?: QueHistorial; /** Una tarjeta entre otras: con su nombre y sin los récords, que tienen la suya. */ suelta?: boolean }) {
  const { sistema: s } = usarQuieto(), [que, ponQue] = useState<QueHistorial>(de), [paso, ponPaso] = useState(0), [sel, elegir] = useState<number | null>(null), [sobre, mirar] = useState<number | null>(null), [ve, ver] = useState<Cual[]>(['sol', 'casa', 'bateria', 'red']), ancha = useMedia('(min-width: 900px)')
  const h = historialDe(s, que, paso), E: HistorialE | null = typeof h === 'string' ? null : h, d = E?.d ?? [], n = d.length, [modo, ponModo] = useColumna(), lado = modo === 'lado', tramo = useMemo(() => nuevoPeriodo(Math.max(1, n)), [que, paso, n, modo]) // eslint-disable-line react/exhaustive-deps
  const va = (q: QueHistorial, p: number) => { ponQue(q); ponPaso(p); elegir(null); mirar(null) }, hay = QUE.filter(([c]) => (c === 'bateria' ? s.planta.bateriaKwh > 0 : c === 'red' ? s.tipo !== 'aislado' : true)), puestas = ve.filter((c) => hay.some(([q]) => q === c))
  // La última no se quita: una gráfica sin nada no dice nada.
  const alterna = (c: Cual) => ver(ve.includes(c) ? (puestas.length > 1 ? ve.filter((q) => q !== c) : ve) : [...ve, c])
  const i = sobre ?? sel, x = i === null ? null : d[i] ?? null, T = x ?? E?.total ?? null, R = E && !suelta ? recordesDe(d, puestas) : [], nombra = (j: number): Rotulo => ({ corto: d[j]!.corto, medio: d[j]!.medio }), rotulo = que === 'semana' ? rotulos(n, nombra) : nombra, alto = suelta ? (ancha ? 300 : 230) : ancha ? 380 : 300
  const M = que !== 'total' && E && s.id ? diasMarcados(s.id, d.map((q) => q.id)) : null
  const Barras = lado ? LadoALado : EntraSale
  // Un récord que no se está viendo: la gráfica va a buscarlo.
  useEffect(() => { if (sel === null) return; const [a, b] = tramo.v, c = (sel + 0.5) * BARRA; if (c < a || c > b) anima(tramo.v, corre(tramo.v, c - (a + b) / 2, n * BARRA), tramo.pon) }, [sel]) // eslint-disable-line
  const baja = () => bajarFilas(`energia-${nombre.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${E!.titulo.toLowerCase().replace(/ /g, '-')}.csv`, [['periodo', 'producido_kwh', 'consumido_kwh', 'comprado_kwh', 'vendido_kwh', 'de_la_bateria_kwh', 'a_la_bateria_kwh', 'aproximado'], ...d.filter((q) => !q.futuro).map((q) => [q.largo, ...[q.sol, q.casa, q.comprado, q.vendido, q.descarga, q.carga].map((v) => (v === null ? '' : v.toFixed(2))), ([['sol', 'paneles'], ['casa', 'consumo'], ['carga', 'batería']] as const).filter(([k]) => aprox(q, k)).map(([, t]) => t).join(' y ')])])
  return <div className="hi" data-suelta={suelta}><div className="bloque hi-a">
    <div className="celda hi-h">{suelta && <h2>Histórico</h2>}<Grupo bajo nombre="Periodo" v={que} poner={(q) => va(q, 0)} de={[['semana', 'Semana'], ['mes', 'Mes'], ['anio', 'Año'], ['total', 'Total']]} />
      <div className="hi-n">{que !== 'total' && <BotonIcono n="izquierda" nombre={ANTES[que]} chico claro disabled={!E?.antes} onClick={() => va(que, paso + 1)} />}<b aria-live="polite">{E?.titulo ?? '…'}</b>{que !== 'total' && <BotonIcono n="derecha" nombre={LUEGO[que]} chico claro disabled={!paso} onClick={() => va(que, paso - 1)} />}</div>
      <Grupo bajo nombre="Las barras" v={modo} poner={ponModo} de={[['pila', 'Una sobre otra', 'pila'], ['lado', 'Lado a lado', 'lado']]} /></div>
    <div className="hi-q" data-modo={modo}>{hay.map(([c, t, L]) => <button type="button" key={c} role="checkbox" aria-checked={puestas.includes(c)} className="celda" data-que={c} onClick={() => alterna(c)}><span className="hi-t"><i />{t}</span>
      {L.map(([k, dice, n]) => { const v = T ? (T[k] as number | null) : null; return <span key={k} className="hi-v">{L.length > 1 && (lado ? <i className={n === 'sale' ? 'rayas' : ''} /> : n && <Icono n={n} t={16} />)}<b className="cifra-s">{T && aprox(T, k) && '≈'}<Cifra {...enE(v)} /></b>{L.length > 1 && <small className="tinta2">{dice}</small>}</span> })}</button>)}</div>
    <div className="celda hi-g"><div className="fila entre hi-s">{x ? <><b className="subtitulo">{x.largo}</b><span className="fila">{x.futuro ? <span className="etiqueta tinta2">Aún no llega</span> : x.sol === null && x.casa === null ? <span className="etiqueta tinta2">Sin lecturas</span> : x.faltan > 0 && <span className="etiqueta tinta2">{diasFaltan(x.faltan)}</span>}{sel !== null && x.abre && sel === i && <button type="button" className="bt chico tono" onClick={() => va(x.abre!.que, x.abre!.paso)}>{x.abre.que === 'mes' ? 'Ver el mes' : 'Ver el año'}</button>}{sel !== null && <BotonIcono n="cerrar" nombre="Ver el periodo entero" chico claro onClick={() => elegir(null)} />}</span></> : <>{lado ? <span className="etiqueta tinta2">{que === 'mes' || que === 'semana' ? 'Por día' : que === 'total' && /^\d+$/.test(d[0]?.corto ?? '') ? 'Por año' : 'Por mes'}</span> : <span className="etiqueta tinta2 hi-l"><Icono n="entra" t={16} />Entra<Icono n="sale" t={16} />Sale</span>}<span className="fila">{!!E?.total.faltan && <span className="etiqueta tinta2">{diasFaltan(E.total.faltan)}</span>}<BotonIcono n="descargar" nombre="Descargar en una hoja de cálculo" chico claro disabled={!E} onClick={baja} /></span></>}</div>
      {E ? <MarcasDias value={M && ((j) => M[j])}><Barras d={d} ve={puestas} alto={alto} sel={sel} elegir={elegir} sobre={sobre} mirar={mirar} tramo={tramo} rotulo={rotulo} nombre={`Energía, ${E.titulo}`} /></MarcasDias> : <div className="hi-0" style={{ height: alto }}>{h === 'cargando' ? <Carga t={48} /> : <><Icono n={FALTA[h as 'nada'][0]} t={30} /><span>{FALTA[h as 'nada'][1]}</span></>}</div>}</div>
    {R.length > 0 && <div className="hi-r" role="group" aria-label="Récords">{R.map((q) => <button type="button" key={q.t} className="celda" aria-pressed={sel === q.i} data-que={q.c} onClick={() => elegir(sel === q.i ? null : q.i)}><small className="tinta2">{q.t}</small><b className="cifra-s">{q.ca && '≈'}{num(enE(q.v).v, enE(q.v).dec)}<span className="u">{enE(q.v).u}</span></b><small>{d[q.i]!.medio}</small></button>)}</div>}
    {!suelta && E?.contador && <div className="celda hi-c"><span className="etiqueta tinta2">Contador del inversor, desde que se encendió</span><span>{([['sol', 'producidos'], ['comprado', 'comprados'], ['vendido', 'vendidos']] as const).flatMap(([k, t]) => (E.contador![k] === null ? [] : [<span key={k}><b>{num(E.contador![k], 0)}</b> kWh {t}</span>]))}</span></div>}
  </div></div>
}
