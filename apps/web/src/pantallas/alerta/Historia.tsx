/** El Historial: lo mismo en lista o en una línea de tiempo, con los mismos filtros y por el mismo momento. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { recordado, recordar, usarQuieto, useRecuerdo } from '../../contexto'
import { ahoraL, CARRILES, diasDe, haceDias, inicioHace, reintentarTramo, type Carril, type Gravedad } from '../../datos/alerta.ts'
import { NOMBRE_TONO } from '../../graficas/tono.ts'
import { Icono } from '../../iconos'
import { useAncho } from '../../movimiento'
import { useAtras } from '../../ui/atras.ts'
import { BotonIcono, Carga, Grupo } from '../../ui/base'
import { Despliega } from '../../ui/Despliega'
import { Elige } from '../../ui/Elige'
import { mirando } from '../../ui/mirar.ts'
import { ICONO_CARRIL } from './abre.ts'
import { Calendario } from './Calendario'
import { cuentaDe, filasDe, hayFiltro, pasa, SIN_FILTRO, type Filtro } from './historia.ts'
import { Linea, type Elegida, type MandoLinea } from './Linea'
import { Lista, TROZO } from './Lista'
import { Tarjeta, type Propio } from './Tarjeta'
import type { Tramo } from './tira.ts'

const VISTA = 'electsun.historia', ORDEN = Object.keys(CARRILES) as Carril[], G = ['critica', 'aviso', 'info'] as const satisfies readonly Gravedad[], D = 864e5
type Vista = 'lista' | 'linea'
const vistaDe = (): Vista => { try { return localStorage.getItem(VISTA) === 'linea' ? 'linea' : 'lista' } catch { return 'lista' } }
export function Historia({ sistema, papeles = false, pide, propio }: { sistema: string; /** También las cotizaciones y lo que vence. */ papeles?: boolean; /** Lo que se quiere ver desde otra parte. */ pide?: Elegida | null; propio?: Propio }) {
  usarQuieto(); const DI = diasDe(sistema, papeles), [vista, ponVista] = useState(vistaDe), [f, ponF] = useRecuerdo<Filtro>(`historia-f-${sistema}`, SIN_FILTRO), [tope, saltar] = useRecuerdo(`historia-k-${sistema}`, 0), [v, ponV] = useRecuerdo<Tramo | null>(`historia-v-${sistema}`, null), [elegida, elegir] = useRecuerdo<Elegida | null>(`historia-e-${sistema}`, null)
  const [ref, { w }] = useAncho<HTMLDivElement>(innerWidth > 1000 ? 900 : 360), ancha = w > 720, [cal, abrirCal] = useState(false), fecha = useRef<HTMLButtonElement>(null), mando = useRef<MandoLinea | null>(null), busca = useRef<string | null>(null), va = useRef(v), [abre, ampliar] = useState(true), [salto, otro] = useState(0), dias = DI && typeof DI === 'object' ? DI : null
  useAtras(!!elegida && !ancha, () => elegir(null))
  /** Con otros filtros la elegida puede no estar: se suelta. */
  const filtrar = (x: Filtro) => { ponF(x); elegir(null) }
  const Q = useMemo(() => cuentaDe(dias?.dias ?? [], f), [dias, f]), S = useMemo(() => (dias?.dias ?? []).filter((d) => pasa(f, d.c, d.g)), [dias, f]), hay = useMemo(() => new Set(dias?.dias.map((d) => d.c)), [dias])
  /** Empieza de nuevo por ese día. */
  const salta = (k: number) => { recordar(`historia-n-${sistema}`, TROZO); recordar(`historia-solas-${sistema}`, 0); saltar(k); otro((n) => n + 1) }
  /** La lista, con esa a la vista. Si queda más atrás de lo que se enseña, empieza por su día. */
  const enLista = (e: Elegida) => { const k = haceDias(e.ms, sistema); busca.current = e.id; if (k !== 0 && (tope > k || S.filter((d) => d.k >= tope && d.k <= k).reduce((n, d) => n + d.n, 0) > recordado(`historia-n-${sistema}`, TROZO))) salta(k) }
  // Lo que se pide desde otra parte se busca en la lista, sin filtros que lo tapen.
  useEffect(() => { if (!pide) return; ponVista('lista'); filtrar(SIN_FILTRO); elegir(pide); enLista(pide) }, [pide?.id]) // eslint-disable-line
  const cambia = (x: Vista) => {
    ponVista(x); if (!mirando) try { localStorage.setItem(VISTA, x) } catch { /* sin almacén */ }
    // Al pasar de una a otra se sigue en el mismo momento.
    if (x === 'linea') { const t = va.current ? va.current[1] - va.current[0] : 30 * D, ms = elegida?.ms ?? (tope ? inicioHace(tope, sistema) + D / 2 : null); if (ms !== null && !(va.current && ms > va.current[0] && ms < va.current[1])) va.current = [ms - t / 2, ms + t / 2] } else if (elegida) enLista(elegida); else if (va.current) { const k = va.current[1] >= ahoraL() - (va.current[1] - va.current[0]) * 0.2 ? 0 : haceDias(va.current[1], sistema); if (k !== tope) salta(k) }
  }
  const aFecha = (k: number) => { abrirCal(false); elegir(null); if (vista === 'linea') mando.current?.a(inicioHace(k, sistema) + D / 2); else salta(k) }, en = vista === 'lista' ? tope : va.current ? Math.max(0, haceDias(Math.min(ahoraL(), (va.current[0] + va.current[1]) / 2), sistema)) : 0
  return <div ref={ref} className="bloque hh" data-ancha={ancha || undefined}><div className="celda hh-h"><Grupo bajo nombre="Cómo se ve" v={vista} poner={cambia} de={[['lista', 'Lista'], ['linea', 'Línea de tiempo']]} />
      <button ref={fecha} type="button" className="ic chico claro" aria-label="Ir a una fecha" title="Ir a una fecha" aria-expanded={cal} disabled={!dias?.primero} onClick={() => abrirCal(!cal)}><Icono n="calendario" t={20} /></button>
      <div className="ca-fil" role="group" aria-label="Filtrar"><Elige varios que="Qué es" v={f.que} poner={(q) => filtrar({ ...f, que: q as Carril[] })} de={ORDEN.filter((c) => c !== 'papeles' || papeles).filter((c) => hay.has(c) || f.que.includes(c) || (c !== 'papeles' && c !== 'strings')).map((c) => ({ v: c, t: CARRILES[c], n: Q.que[c] ?? 0, dibujo: <Icono n={ICONO_CARRIL[c]} t={20} /> }))} /><Elige varios que="Gravedad" v={f.g} poner={(g) => filtrar({ ...f, g: g as Gravedad[] })} de={G.map((g) => ({ v: g, t: NOMBRE_TONO[g], n: Q.g[g] ?? 0, dibujo: <i className={`ht-p alt-g ${g}`} /> }))} /></div></div>
    {!DI ? <div className="celda hh-0"><Carga t={40} /></div> : typeof DI === 'string' ? <div className="celda hh-0" role="alert"><Icono n="sindatos" t={28} />{DI}<button type="button" className="bt chico tono" onClick={() => reintentarTramo(sistema)}>Reintentar</button></div>
      : !DI.dias.length ? <div className="celda hh-0"><Icono n="hecho" t={28} />No ha pasado nada todavía</div> : !S.length ? <div className="celda hh-0"><Icono n="buscar" t={28} />Nada con ese filtro{hayFiltro(f) && <button type="button" className="bt chico tono" onClick={() => filtrar(SIN_FILTRO)}>Quitar los filtros</button>}</div>
        : vista === 'lista' ? <Lista key={salto} sistema={sistema} papeles={papeles} f={f} dias={DI} tope={tope} saltar={saltar} elegida={elegida} elegir={(e) => elegir(e && { id: e.id, ms: e.desde })} busca={busca} propio={propio} ancha={ancha} />
          : <Linea sistema={sistema} papeles={papeles} f={f} dias={DI} elegida={elegida} elegir={(e) => { ampliar(true); elegir(e && { id: e.id, ms: e.desde }) }} guarda={{ v: va.current, pon: (x) => { va.current = x; ponV(x) } }} mando={mando}>{(e) => <Tarjeta key={e.id} sistema={sistema} q={filasDe([e])[0]!} on={abre} toca={() => ampliar(!abre)} propio={propio} />}</Linea>}
    <Despliega abierta={cal} cerrar={() => abrirCal(false)} ancla={fecha} nombre="Ir a una fecha">{dias?.primero && <Calendario sistema={sistema} dias={S} primero={dias.primero} en={en} ir={aFecha} />}</Despliega></div>
}
