/** El mapa a toda la pantalla. Con señal, con calles; sin ella, o sin el archivo, la silueta con los mismos gestos. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { recordar, usar } from '../contexto'
import { callesDe } from '../datos/calles.ts'
import { comoLlegar, FLOTA } from '../datos/flota.ts'
import type { Dejado, PropsGrande } from '../graficas/abreMapa'
import type { Calles as TipoCalles } from '../graficas/calles/Calles'
import type { Vista } from '../graficas/grupos.ts'
import { Mapa, type Manejo } from '../graficas/Mapa'
import { Icono } from '../iconos'
import { useAncho } from '../movimiento'
import { useBarra } from '../nativo/barras.ts'
import { BotonIcono, Grupo } from '../ui/base'
import { useTrabajos } from '../datos/trabajos.ts'
import { Hoja, useAtrapa } from '../ui/Hoja'
import { useAtras } from '../ui/atras.ts'
import { BotonCapas, ListaCapas } from './CapasMapa'
import { capasDe, encimaDe, guardaGusto, gustoDe } from './capasMapa.ts'
import { FILTROS, TarjetaSistema, usePuntos } from './tecnico'
import './mapa-grande.css'

type Filtro = (typeof FILTROS)[number][0]
/** En escritorio ocupa lo que deja la barra de la izquierda. */
function useHueco() {
  const [x, poner] = useState(0)
  useLayoutEffect(() => { const n = document.querySelector('.e-cuerpo'); if (!n) return; const f = () => poner(Math.max(0, n.getBoundingClientRect().left)), o = new ResizeObserver(f); f(); o.observe(n); return () => o.disconnect() }, [])
  return x
}
export function MapaGrande({ de, clave, cerrar: cierra }: PropsGrande) {
  const cerrar = () => { recordar(clave, null); cierra() }
  const { ahora, tema, ancha, panel, abrir, papel } = usar(), ref = useRef<HTMLDivElement>(null), hueco = useHueco(), [f, filtrar] = useState<Filtro>((de.filtro as Filtro) ?? 'todos'), [sel, ponSel] = useState<string | null>(de.sel ?? null), [juntos, ponJuntos] = useState<string[] | null>(de.juntos ?? null), [cerca, acercado] = useState(false)
  const todos = usePuntos(), P = useMemo(() => todos.filter(({ x }) => f === 'todos' || (f === 'mal' ? x.estado !== 'bien' : x.estado === f)), [todos, f])
  // ── Las capas ──
  const [g, ponG] = useState(() => gustoDe(papel)), [capas, abreCapas] = useState(false), lado = useRef<HTMLElement>(null), poner = (q: typeof g) => { ponG(q); guardaGusto(papel, q) }; useTrabajos()
  const hay = capasDe(papel, ahora, todos.length), visibles = useMemo(() => new Set(P.map((q) => q.x.id)), [P]), nuevo = encimaDe(hay, g), huella = JSON.stringify(nuevo), encima = useMemo(() => nuevo, [huella]) // eslint-disable-line -- llegan lecturas cada poco: si dice lo mismo, es la misma
  // Escape quita primero la lista: en el teléfono es una hoja, que ya lo hace ella.
  useAtrapa(true, ref, () => { if (!capas) cerrar(); else if (ancha) abreCapas(false) }); useAtras(capas && ancha, () => abreCapas(false), { nodo: lado, que: 'izq' }); useBarra('tema', 2)

  // ── Las calles llegan después: mientras, y si no llegan, la silueta ──
  const silueta = useRef<Manejo>(null), calles = useRef<Manejo>(null), [C, ponC] = useState<{ C: typeof TipoCalles; url: string; desde: Vista } | null>(null), [fase, ponFase] = useState<'silueta' | 'cambia' | 'calles'>('silueta'), espera = useRef(0), mapa = () => (fase === 'silueta' ? silueta.current : calles.current)
  useEffect(() => {
    let fuera = false, hecho = false
    const trae = async () => { if (hecho) return; hecho = true; const url = await callesDe(), M = url ? await import('../graficas/calles/Calles').catch(() => null) : null; if (fuera) return; if (M && url) ponC({ C: M.Calles, url, desde: silueta.current!.vista() }); else hecho = false }
    void trae(); const otra = () => void trae(); addEventListener('online', otra)
    return () => { fuera = true; clearTimeout(espera.current); removeEventListener('online', otra) }
  }, []) // eslint-disable-line
  /** Se cambia cuando los dedos están quietos, y en el mismo sitio. */
  const listo = () => { clearTimeout(espera.current); if (silueta.current?.ocupado()) { espera.current = window.setTimeout(listo, 120); return } if (silueta.current) calles.current?.pon(silueta.current.vista()); ponFase('cambia'); espera.current = window.setTimeout(() => { ponFase('calles'); if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true }) }, 320) }
  const falla = () => { clearTimeout(espera.current); ponC(null); ponFase('silueta') }

  // Lo elegido aquí es lo elegido en la pantalla de detrás: al cerrar, su ficha está al lado.
  const elegir = (id: string) => { ponJuntos(null); ponSel(id); if (ancha) abrir({ tipo: 'sistema', id }) }, suelta = () => { ponSel(null); ponJuntos(null) }
  const L = (sel ? [sel] : juntos ?? []).map((id) => FLOTA.find((x) => x.id === id)).filter((x) => !!x), [ficha, { h: alto }] = useAncho<HTMLDivElement>(0)
  useEffect(() => { if (ancha && juntos && panel?.tipo === 'sistema' && juntos.includes(panel.id)) elegir(panel.id) }, [panel]) // eslint-disable-line
  const ultimo = useRef<() => void>(() => {}); ultimo.current = () => { const v = mapa()?.vista(); if (v) recordar(clave, { vista: v, sel, juntos, filtro: f } satisfies Dejado) }
  // Al irse a una ficha: con el mapa todavía puesto se apunta por dónde iba.
  useLayoutEffect(() => { const n = ref.current!, g = () => ultimo.current(); n.addEventListener('click', g, true); return () => n.removeEventListener('click', g, true) }, [])

  const margen = (ancha ? [76, L.length ? 392 : 72, 56, 28] : [76, 24, 48, 24]) as [number, number, number, number], comun: ComponentProps<ComponentType<Parameters<typeof Mapa>[0]>> = { puntos: P, sel, elegir, encima, margen, tapado: !ancha && L.length ? alto : 0, alCercar: acercado, alJuntos: (q) => { ponSel(null); ponJuntos(q) }, alVacio: suelta, provincia: null, ponerProvincia: () => {} }
  const lista = <ListaCapas C={hay} {...{ g, poner, P, visibles }} />
  return <>{createPortal(<div ref={ref} className="mg" role="dialog" aria-modal="true" aria-label="Mapa" tabIndex={-1} style={hueco ? { left: hueco } : undefined} data-ancha={ancha || undefined}>
    {fase !== 'calles' && <Mapa {...comun} grande rotulos desde={de.vista} manejo={silueta} />}
    {C && <div className="mg-c" data-ve={fase !== 'silueta'} inert={fase === 'silueta'}><C.C {...comun} url={C.url} desde={C.desde} tema={tema} manejo={calles} alListo={listo} alFallar={falla} /></div>}
    <div className="mg-a"><Grupo bajo nombre="Filtrar" v={f} poner={(q) => { filtrar(q); suelta() }} de={FILTROS} /><BotonIcono n="cerrar" nombre="Cerrar el mapa" className="mg-x" onClick={cerrar} /></div>
    <div className="mg-z">{cerca && <BotonIcono n="encajar" nombre="Ver todo el país" className="mg-x" onClick={() => mapa()?.todo()} />}<span className="mg-pm"><BotonIcono n="mas" nombre="Acercar" className="mg-x" onClick={() => mapa()?.acerca(2)} /><BotonIcono n="menos" nombre="Alejar" className="mg-x" onClick={() => mapa()?.acerca(0.5)} /></span></div>
    <div className="mg-k"><BotonCapas C={hay} g={g} abierto={capas} onClick={() => abreCapas(!capas)} />{ancha && capas && <section ref={lado} className="mg-kl" aria-label="Capas">{lista}</section>}</div>
    {fase !== 'silueta' && <a className="mg-o" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>}
    {L.length > 0 && <section ref={ficha} className="mg-f" aria-label={sel ? L[0]!.nombre : 'En el mismo sitio'}><div className="mg-ft">{!sel && <b className="subtitulo">{L.length} en el mismo sitio</b>}<BotonIcono n="cerrar" nombre="Quitar la ficha" chico claro onClick={suelta} /></div><div className="bloque mg-fl">{L.map((x) => <TarjetaSistema key={x.id} x={x} />)}</div><a className="bt tono" href={comoLlegar(L[0]!)} target="_blank" rel="noreferrer"><Icono n="ruta" t={20} />Cómo llegar</a></section>}
  </div>, document.body)}
    {/* En el teléfono, una hoja que deja ver el mapa: sin velo, para que cada interruptor se vea al momento. */}
    {!ancha && createPortal(<div className="mg-h"><Hoja abierta={capas} cerrar={() => abreCapas(false)} nombre="Capas">{lista}</Hoja></div>, document.body)}</>
}
