/** Personalizar una página: las tarjetas encogidas, todas del mismo alto. Se llevan del asa, manteniéndolas pulsadas o con las flechas, y las demás se apartan. */
import { tarjetaDe, type ConfigGrafica } from '@electsun/vistas'
import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Puntero, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { usarQuieto } from '../contexto'
import { Icono } from '../iconos'
import { quieto, useAncho } from '../movimiento'
import { tacto } from '../nativo/tacto.ts'
import { BotonIcono } from '../ui/base'
import { AjustaGrafica } from './Ajusta'
import { OpcionesCarta } from './DeOficina'
import { sitioDe } from './filas.ts'
import { GaleriaHoja } from './GaleriaHoja'
import { useLlevar } from './llevar.ts'
import { iconoDe, Muestra, type Piezas } from './piezas'
import { usePulsada } from './pulsada.ts'
import type { Carta, Editor } from './useEditor'

export interface Cogida { id: string; pid: number; x: number; y: number }
const JUNTA = 8, ALTO = { fila: 112, ancha: 196 }, /** En el teléfono, la tarjeta entera en pequeño, a la izquierda. */ MINI = { h: 96 }
/** Lo que tapan la barra de arriba y la de abajo. */
const TAPA = { arriba: 124, abajo: 104 }
/** Solo se vuelve a dibujar si cambia lo suyo: al llevar otra, no. */
const Viva = memo(function Viva({ ve, id, config, W, h }: { ve: Piezas[string]['ve']; id: string; config: ConfigGrafica | undefined; W: number; h: number }) { return <Muestra W={W} h={h}>{() => ve({ id, config })}</Muestra> })

export function Mesa({ E, piezas: deAhora, cogida, ancha, donde }: { E: Editor; piezas: Piezas; /** La que venía ya en el dedo. */ cogida: RefObject<Cogida | null>; ancha: boolean; donde?: string | undefined }) {
  const { avisar } = usarQuieto(), [ref, { w }] = useAncho<HTMLDivElement>(ancha ? 1100 : 360), cols = w >= 980 ? 3 : w >= 640 ? 2 : 1, H = (cols === 1 ? ALTO.fila : ALTO.ancha) + JUNTA, A = (w + JUNTA) / cols, C = E.cartas, base = C.findIndex((q) => !tarjetaDe(q.id)?.imprescindible), suelo = base < 0 ? C.length : base
  const [elegida, elegir] = useState<string | null>(null), [recien, marcar] = useState<string | null>(null), [dicho, decir] = useState(''), [ajusta, ajustar] = useState<string | null>(null), [opina, opinar] = useState<string | null>(null)
  const { lleva, cae, agarra } = useLlevar(ref, { ids: C.map((q) => q.id), W: A, H, cols, suelo, toca: (id) => elegir((q) => (q === id ? null : id)), mueve: (id, i) => { E.mueve(id, i); decir(`${E.nombre(id)}, puesto ${i + 1} de ${C.length}`) } })
  // Mientras una va en el dedo, lo que llega en vivo espera: redibujar las demás le quitaría cuadros.
  const quietas = useRef(deAhora); if (!lleva) quietas.current = deAhora; const piezas = quietas.current
  const O = lleva && C.some((q) => q.id === lleva.id) ? (() => { const r = C.filter((q) => q.id !== lleva.id); r.splice(lleva.i, 0, C.find((q) => q.id === lleva.id)!); return r })() : C, puesto = new Map(O.map((q, i) => [q.id, i]))
  const [listo, sueltas] = useState(false); useEffect(() => { const t = setTimeout(() => sueltas(true), 60); return () => clearTimeout(t) }, []) // al encogerse, cada una aparece en su sitio; solo después se mueven con suavidad
  // La que venía en el dedo sigue bajo él: al encogerse las demás, la página se corre lo que haga falta.
  useEffect(() => { const c = cogida.current, n = c && ref.current?.querySelector(`[data-ficha="${c.id}"]`); cogida.current = null; if (!c || !n) return; scrollBy(0, n.getBoundingClientRect().top + 24 - c.y); if (C.findIndex((q) => q.id === c.id) >= suelo) agarra(c.id, c.pid, c.x, c.y, true) }, []) // eslint-disable-line -- solo al entrar
  usePulsada(ref, true, (id, e) => { if (C.findIndex((q) => q.id === id) < suelo) return document.documentElement.classList.remove('tirando'); tacto('largo'); agarra(id, e.pointerId, e.clientX, e.clientY, true) }, { marca: 'data-ficha', salvo: 'button', ms: 280 })
  useEffect(() => { if (lleva) elegir(null) }, [!!lleva]) // eslint-disable-line -- al coger una
  useEffect(() => { if (!recien) return; const t = setTimeout(() => marcar(null), 1600); return () => clearTimeout(t) }, [recien])

  /** Que el puesto `i` quede entre las dos barras. Por cuentas: la ficha aún va de camino. */
  const alaVista = (i: number) => { const n = ref.current; if (!n) return; const y = n.getBoundingClientRect().top + sitioDe(i, A, H, cols).y, sobra = y - TAPA.arriba, falta = y + H - (innerHeight - (ancha ? 24 : TAPA.abajo)), k = sobra < 0 ? sobra : falta > 0 ? Math.min(falta, sobra) : 0; if (k) scrollBy({ top: k, behavior: quieto() ? 'auto' : 'smooth' }) }
  const enfoca = (id: string) => requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-ficha="${id}"] .cr-asa`)?.focus({ preventScroll: true }))
  const pasa = (id: string, i: number) => { const n = Math.max(suelo, Math.min(C.length - 1, i)), a = C.findIndex((q) => q.id === id); if (n === a) return decir('Ya está en el borde'); E.mueve(id, n); tacto('paso'); decir(`${E.nombre(id)}, puesto ${n + 1} de ${C.length}`); alaVista(n) }
  const quita = (q: Carta) => { const i = C.indexOf(q), sig = C[i + 1] ?? C[i - 1], foco = document.activeElement?.closest(`[data-ficha="${q.id}"]`); E.quitar(q.id); if (elegida === q.id) elegir(null); decir(`${E.nombre(q.id)}, quitada`); if (sig && foco) enfoca(sig.id) }
  const tecla = (q: Carta, e: KeyboardEvent) => {
    const i = C.indexOf(q), d = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (d) { e.preventDefault(); pasa(q.id, cols === 1 ? i + Math.sign(d) : i + d); return enfoca(q.id) }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pasa(q.id, e.key === 'Home' ? suelo : C.length - 1); return enfoca(q.id) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && q.quitable) { e.preventDefault(); quita(q) }
  }
  const anade = (tipo: string, config?: ConfigGrafica) => {
    // Entra donde se está mirando, no al final de la página, y se marca un momento para que se vea cuál es.
    const r = ref.current!.getBoundingClientRect(), i = Math.min(C.length, Math.max(suelo, Math.round((innerHeight * 0.4 - r.top) / H) * cols)), id = E.anadir(tipo, i, 0, config); E.abreGaleria(false); decir(`${E.nombre(id)}, añadida`); tacto('confirma'); marcar(id); alaVista(i); enfoca(id)
  }
  const nada = !C.some((q) => q.quitable), E1 = C.find((q) => q.id === elegida)
  /** Subir y bajar sin arrastrar. En el teléfono, en la barra de abajo: ahí no se van de debajo del dedo al moverse la ficha. */
  const mando = (q: Carta) => { const t = E.nombre(q.id), i = puesto.get(q.id)!; return <><BotonIcono n="arriba" nombre={`Subir ${t}`} disabled={i <= suelo} onClick={() => pasa(q.id, i - 1)} /><BotonIcono n="abajo" nombre={`Bajar ${t}`} disabled={i === C.length - 1} onClick={() => pasa(q.id, i + 1)} /></> }
  return <>
    <p className="cr-que">{donde && <span>{donde}</span>}{E.rechazo && <b role="alert">{E.rechazo}</b>}</p>
    <p id="cr-ayuda" className="oculto">Flechas para moverla, suprimir para quitarla, control Z para deshacer.</p><span className="oculto" role="status">{dicho}</span>
    <div ref={ref} className="cr-m" data-listo={listo} data-cols={cols} style={{ height: Math.ceil(C.length / cols) * H }}>{C.map((q, de) => { const p = piezas[q.tarjeta], mia = lleva?.id === q.id, /** La que se lleva guarda su sitio: lo que se separa de él lo pone el dedo. */ z = sitioDe(mia ? de : puesto.get(q.id)!, A, H, cols), quieta = !!tarjetaDe(q.id)?.imprescindible, t = E.nombre(q.id), graf = q.config, mudo = !p || q.recogida || p.sinMuestra || !!p.sin, dice = p?.sin || (q.recogida ? p?.dato?.() ?? 'Recogida' : null)
      const asa = quieta ? <span className="cr-asa fijo"><Icono n="candado" t={20} /></span> : <button type="button" className="cr-asa" aria-roledescription="tarjeta que se mueve" aria-describedby="cr-ayuda" aria-pressed={elegida === q.id} aria-label={`Mover ${t}, ${puesto.get(q.id)! + 1} de ${C.length}`} onPointerDown={(e: Puntero) => { if (e.button || !e.isPrimary) return; agarra(q.id, e.pointerId, e.clientX, e.clientY, false) }} onClick={(e) => { if (e.detail === 0) elegir(elegida === q.id ? null : q.id) }} onKeyDown={(e) => tecla(q, e)}><Icono n="asa" t={22} /></button>
      const nombre = <span className="cr-tn"><b>{t}</b>{(!q.quitable || (E.oficina && q.fija)) && <small>{!quieta && <Icono n="candado" t={13} />}{quieta ? 'Siempre a la vista' : E.oficina ? 'Fija' : 'La dejó puesta Electsun'}</small>}{q.nueva && <em className="cr-n">Nueva</em>}</span>
      const botones = ancha && elegida === q.id && !quieta ? <>{mando(q)}<BotonIcono n="hecho" nombre="Dejarla aquí" onClick={() => elegir(null)} /></>
            : <>{graf && <BotonIcono n="ajustes" nombre={`Cambiar ${t}`} chico claro onClick={() => ajustar(q.id)} />}{!quieta && <>{E.oficina ? <BotonIcono n="puntos" nombre={`Opciones de ${t}`} chico claro onClick={() => opinar(q.id)} /> : <BotonIcono n={q.recogida ? 'ampliar' : 'menos'} nombre={q.recogida ? `Abrir ${t}` : `Recoger ${t}`} chico claro onClick={() => { E.recoger(q.id, !q.recogida); decir(`${t}, ${q.recogida ? 'abierta' : 'recogida'}`) }} />}{q.quitable && <BotonIcono n="cerrar" nombre={`Quitar ${t}`} chico claro onClick={() => quita(q)} />}</>}</>
      return <article key={q.id} data-ficha={q.id} data-puesto={puesto.get(q.id)} className="cr-t" data-lleva={mia} data-cae={cae === q.id} data-recogida={q.recogida} data-elegida={elegida === q.id} data-recien={recien === q.id} aria-label={t} style={{ width: A - JUNTA, height: H - JUNTA, translate: `${z.x}px ${z.y}px` }}>
        {cols === 1 ? <>{asa}{mudo ? <span className="cr-i" aria-hidden><Icono n={iconoDe(q.tarjeta)} t={30} /></span> : <Viva ve={p.ve} id={q.id} config={q.config} W={w} h={MINI.h} />}<div className="cr-l">{nombre}{dice && <span className="cr-tr">{dice}</span>}<span>{botones}</span></div></>
          : <><header>{asa}{nombre}{botones}</header>{mudo ? <span className="cr-tr">{dice}</span> : <Viva ve={p.ve} id={q.id} config={q.config} W={Math.max(380, (w * (p.w ?? 12)) / 12)} h={H - JUNTA - 56} />}</>}</article> })}</div>
    {nada && <p className="cr-que">Añade una tarjeta para empezar</p>}
    {!ancha && createPortal(E1 ? <div className="cr-barra" data-mueve role="toolbar" aria-label={`Mover ${E.nombre(E1.id)}`}><b className="corta">{E.nombre(E1.id)}</b>{mando(E1)}<BotonIcono n="hecho" nombre="Dejarla aquí" className="en-sol" onClick={() => elegir(null)} /></div>
      : <div className="cr-barra" role="toolbar" aria-label="Personalizar"><BotonIcono n="deshacer" nombre="Deshacer" disabled={!E.puedeAtras} onClick={E.deshacer} /><button type="button" className="bt chico tono" disabled={E.deFabrica} onClick={() => { E.original(); avisar('Como venía', E.deshacer) }}>Original</button><button type="button" className="bt chico tono" disabled={!E.libres.length} onClick={() => E.abreGaleria(true)}><Icono n="mas" t={18} />Añadir</button><button type="button" className="bt chico en-sol" onClick={() => E.editar(false)}>{E.oficina ? 'Ver' : 'Listo'}</button></div>, document.body)}
    {E.oficina && <OpcionesCarta E={E} id={opina} cerrar={() => opinar(null)} ancha={ancha} />}
    {createPortal(<GaleriaHoja E={E} piezas={piezas} ancha={ancha} pagina={w} anadir={anade} />, document.body)}
    {createPortal(<AjustaGrafica config={C.find((q) => q.id === ajusta)?.config ?? null} cerrar={(c) => { if (c && ajusta) E.configurar(ajusta, c); ajustar(null) }} ancha={ancha} pinta={(c) => piezas['grafica']?.ve({ id: 'grafica:muestra', config: c })} />, document.body)}
  </>
}
