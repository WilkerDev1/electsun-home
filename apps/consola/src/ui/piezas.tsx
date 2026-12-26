import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type PropsWithChildren, type ReactNode } from 'react'
import { quietud } from '../base/animado'
import type { Cifra as C } from '../palabras'
import { Signo, type NombreSigno } from './Signo'

/** Una cifra que rueda hasta su valor: se nota qué cambió sin que nada parpadee. */
export function Cifra({ c, clase = '' }: { c: C; clase?: string }) {
  return (
    <span className={`cifra ${clase}`}><span className="solo-voz">{c.unidad === '%' ? `${c.valor}%` : `${c.valor} ${c.unidad}`}</span>
      <span aria-hidden className="ruedas">{[...c.valor].map((x, i) => (/\d/.test(x) ? <span key={c.valor.length - i} className="d"><i>{x}</i><span style={{ translate: `0 ${-Number(x)}lh` }}>{'0123456789'.split('').map((n) => <em key={n}>{n}</em>)}</span></span> : <span key={`${c.valor.length - i}s`}>{x}</span>))}</span>
      {c.unidad ? <span aria-hidden className="u">{c.unidad}</span> : null}
    </span>
  )
}

export function Boton({ n, children, etiqueta, clase = '', alTocar, ...x }: PropsWithChildren<{ n?: NombreSigno; etiqueta?: string; clase?: string; alTocar: () => void; 'aria-expanded'?: boolean; 'aria-pressed'?: boolean; disabled?: boolean; 'data-tono'?: string }>) {
  return <button type="button" className={`${children === undefined ? 'ic' : 'bt'} ${clase}`} aria-label={etiqueta} title={children === undefined ? etiqueta : undefined} onClick={alTocar} {...x}>{n ? <Signo n={n} t={children === undefined ? 22 : 20} /> : null}{children}</button>
}

/** Lo inventado por el emulador lleva este sello, siempre a la vista; lo leído de un equipo de verdad, el otro. */
export const Simulada = ({ dicho = 'Simulada' }: { dicho?: string }) => <em className="sello simulada">{dicho}</em>
export const DeVerdad = () => <em className="sello de-verdad"><Signo n="mirar" t={13} />Real</em>

/** Una de varias. */
export function Grupo<T extends string | number>({ nombre, opciones, valor, alElegir, clase = '' }: { nombre: string; opciones: readonly { valor: T; texto: ReactNode; voz?: string }[]; valor: T | null; alElegir: (v: T) => void; clase?: string }) {
  return (
    <div className={`grupo ${clase}`} role="radiogroup" aria-label={nombre} onKeyDown={(e) => {
      const paso = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
      if (!paso) return
      e.preventDefault(); e.stopPropagation()
      const i = (Math.max(0, opciones.findIndex((o) => o.valor === valor)) + paso + opciones.length) % opciones.length
      alElegir(opciones[i]!.valor); (e.currentTarget.children[i] as HTMLElement).focus()
    }}>
      {opciones.map((o, i) => <button key={o.valor} type="button" role="radio" aria-checked={o.valor === valor} aria-label={o.voz} tabIndex={o.valor === valor || (i === 0 && !opciones.some((x) => x.valor === valor)) ? 0 : -1} onClick={() => alElegir(o.valor)}>{o.texto}</button>)}
    </div>
  )
}

/** Una losa que se enciende y se apaga con un toque. */
export const Losa = ({ n, nombre, si, dato, tono, alCambiar }: { n: NombreSigno; nombre: string; si: boolean; dato?: ReactNode; tono?: 'mal' | 'sol'; alCambiar: (si: boolean) => void }) => (
  <button type="button" role="switch" aria-checked={si} aria-label={nombre} className="losa" data-tono={tono} onClick={() => alCambiar(!si)}><Signo n={n} t={24} /><span>{nombre}</span>{dato ? <small>{dato}</small> : null}</button>
)

/** Una barra gorda para el dedo. Manda mientras se arrastra, sin atropellarse, y al soltar deja que la planta diga lo suyo. */
export function Barra({ nombre, valor, min = 0, max = 100, paso = 1, voz, antes, despues, alCambiar, clase = '' }: { nombre: string; valor: number; min?: number; max?: number; paso?: number; voz?: string; antes?: ReactNode; despues?: ReactNode; alCambiar: (n: number) => void; clase?: string }) {
  const [mio, poner] = useState<number | null>(null), t = useRef<ReturnType<typeof setTimeout>>(undefined), envio = useRef(0), v = mio ?? valor
  useEffect(() => () => clearTimeout(t.current), [])
  const cambiar = (n: number) => {
    poner(n)
    clearTimeout(t.current)
    if (performance.now() - envio.current > 110) { envio.current = performance.now(); alCambiar(n) }
    t.current = setTimeout(() => { alCambiar(n); t.current = setTimeout(() => poner(null), 900) }, 120)
  }
  return (
    <label className={`barra ${clase}`} style={{ '--v': (v - min) / (max - min) } as CSSProperties}>
      <span className="relleno" aria-hidden /><span className="antes" aria-hidden>{antes}</span><span className="despues" aria-hidden>{despues}</span>
      <input type="range" min={min} max={max} step={paso} value={v} aria-label={nombre} aria-valuetext={voz} onChange={(e) => cambiar(Number(e.target.value))} />
    </label>
  )
}

/** Un dato con su nombre, en línea. */
export const Dato = ({ nombre, children }: { nombre: string; children: ReactNode }) => <div className="dato"><dt>{nombre}</dt><dd>{children}</dd></div>

type Paso = { nombre: string; w: number; texto: string }
/** De lo que podría ser a lo que es: cada escalón, lo que se quedó por el camino. */
export function Cascada({ de, pasos, a }: { de: Paso; pasos: readonly Paso[]; a: Paso }) {
  const tope = Math.max(de.w, 1)
  let queda = de.w
  const fila = (n: string, texto: string, desde: number, ancho: number, clase: string) => (
    <div className="escalon" key={n} data-clase={clase}><span>{n}</span><b>{texto}</b><i aria-hidden style={{ left: `${(desde / tope) * 100}%`, width: `${Math.max(0.6, (ancho / tope) * 100)}%` }} /></div>
  )
  return (
    <div className="cascada">
      {fila(de.nombre, de.texto, 0, de.w, 'todo')}
      {pasos.map((p) => { const antes = queda; queda -= p.w; return fila(p.nombre, p.texto, Math.max(0, Math.min(antes, queda)), Math.abs(p.w), 'pierde') })}
      {fila(a.nombre, a.texto, 0, a.w, 'queda')}
    </div>
  )
}

/** Cuánto mide algo, siempre al día. */
export function useCaja<T extends HTMLElement>() {
  const ref = useRef<T>(null), [caja, poner] = useState({ ancho: 0, alto: 0 })
  useLayoutEffect(() => {
    const e = ref.current
    if (!e) return
    const f = () => poner((a) => (a.ancho === e.clientWidth && a.alto === e.clientHeight ? a : { ancho: e.clientWidth, alto: e.clientHeight })), o = new ResizeObserver(f)
    f(); o.observe(e)
    return () => o.disconnect()
  }, [])
  return [ref, caja] as const
}

/**
 * Una hoja. En el teléfono sube desde abajo y se baja con el dedo; en pantalla ancha es un panel al lado. La ficha de un equipo no
 * bloquea lo demás, para ver cómo responde la planta; las que llenan la pantalla (`entera`) sí.
 */
export function Hoja({ titulo, voz, clase = '', entera = false, cabecera, alCerrar, children }: PropsWithChildren<{ titulo: ReactNode; voz?: string; clase?: string; entera?: boolean; cabecera?: ReactNode; alCerrar: () => void }>) {
  const caja = useRef<HTMLDialogElement>(null), asa = useRef<{ y: number; t: number } | null>(null), id = useId(), cierra = useRef(alCerrar)
  cierra.current = alCerrar
  useEffect(() => {
    const e = caja.current!, antes = document.activeElement as HTMLElement | null
    if (entera) e.showModal(); else e.show()
    e.focus({ preventScroll: true })
    return () => { e.close(); if (antes?.isConnected) antes.focus({ preventScroll: true }) }
  }, [entera])
  const mover = (y: number, suave = false) => { const e = caja.current!; e.style.transition = suave ? 'translate var(--espacioRapido)' : 'none'; e.style.translate = `0 ${Math.max(0, y)}px` }
  const irse = () => { if (quietud() || !matchMedia('(max-width: 719px)').matches) return cierra.current(); const e = caja.current!; mover(e.offsetHeight + 40, true); setTimeout(() => cierra.current(), 180) }
  const arrastre = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { if ((e.target as Element).closest('button, input, [role=radio]')) return; asa.current = { y: e.clientY, t: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId) },
    onPointerMove: (e: PointerEvent) => { if (asa.current) mover(e.clientY - asa.current.y) },
    onPointerUp: (e: PointerEvent) => { const a = asa.current; asa.current = null; if (!a) return; const dy = e.clientY - a.y; if (dy > 110 || (dy > 24 && dy / (e.timeStamp - a.t) > 0.6)) irse(); else mover(0, true) },
    onPointerCancel: () => { asa.current = null; mover(0, true) },
  }
  return (
    <dialog ref={caja} className={`hoja ${clase}`} data-entera={entera || undefined} tabIndex={-1} aria-label={voz} aria-labelledby={voz ? undefined : id} onCancel={(e) => { e.preventDefault(); irse() }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); irse() } }}>
      <header {...arrastre}><i className="tirador" aria-hidden /><h2 id={id}>{titulo}</h2>{cabecera}<Boton n="cerrar" etiqueta="Cerrar" clase="claro" alTocar={irse} /></header>
      {children}
    </dialog>
  )
}
