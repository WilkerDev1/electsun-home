import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Marco } from '@/pantallas/plano'
import type { Astros } from '@/cielo/tipos'
import { horaDe } from '@/formato'
import { useAnimatedReaction, type SharedValue } from '../base/animado'
import { useReloj } from '../base/reloj'
import type { Cifra } from '../palabras'

const DIA = 1440
/** Un sol de rayos redondos, como los del rediseño. */
const RAYOS = (() => { let d = ''; for (let i = 0; i <= 160; i++) { const a = (i / 160) * 2 * Math.PI, r = 45 + 3.4 * Math.cos(a * 12); d += `${i ? 'L' : 'M'}${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}` } return `${d}Z` })()

/** El astro, detrás de la casa: el sol dice lo que dan los paneles y la luna lo que queda en la batería. */
export function Astro({ astros, tamano: t, sol, luna, tapa }: { astros: SharedValue<Astros>; tamano: number; sol: Cifra | null; luna: Cifra | null; /** Lo más alto que hay pintado delante entre dos puntos. */ tapa?: (desde: number, hasta: number) => number }) {
  const s = useRef<HTMLDivElement>(null), l = useRef<HTMLDivElement>(null)
  useAnimatedReaction(() => astros.value, (a) => {
    for (const [e, y, o] of [[s.current, a.ySol, a.sol], [l.current, a.yLuna, a.luna]] as const) if (e) { e.style.transform = `translate(${a.x - t / 2}px,${y - t / 2}px)`; e.style.opacity = String(o) }
    // Rueda según avanza; quieto no gasta nada.
    if (s.current) (s.current.firstElementChild as SVGElement).style.rotate = `${((a.x / t) * 60).toFixed(1)}deg`
    // Si una palma tapa la cifra, sale por delante.
    const y = a.sol > 0.5 ? a.ySol : a.luna > 0.5 ? a.yLuna : -Infinity
    s.current?.parentElement?.toggleAttribute('data-tapado', !!tapa && y + t * 0.2 > tapa(a.x - t * 0.24, a.x + t * 0.24))
  }, [astros, t, tapa])
  return (
    <>
      <div ref={s} className="astro-sol" style={{ width: t, height: t }} aria-hidden><svg viewBox="0 0 100 100"><path d={RAYOS} fill="var(--astro)" /></svg>{sol ? <><b>{sol.valor}</b><i>{sol.unidad}</i></> : null}</div>
      <div ref={l} className="astro-luna" style={{ width: t, height: t }} aria-hidden>{luna ? <><b>{luna.valor}</b><i>{luna.unidad}</i></> : null}</div>
    </>
  )
}

/** La cifra del sol o de la luna, por delante de la casa, para cuando una palma se la tapa. */
export function CifraDelante({ astros, tamano: t, sol, luna }: { astros: SharedValue<Astros>; tamano: number; sol: Cifra | null; luna: Cifra | null }) {
  const e = useRef<HTMLSpanElement>(null)
  useAnimatedReaction(() => astros.value, (a) => { if (!e.current) return; const noche = a.luna > a.sol; e.current.style.transform = `translate(${a.x}px,${noche ? a.yLuna : a.ySol}px)`; e.current.toggleAttribute('data-luna', noche) }, [astros, t])
  return <span ref={e} className="delante" aria-hidden>{sol ? <b>{sol.valor} {sol.unidad}</b> : null}{luna ? <b className="de-luna">{luna.valor}{luna.unidad}</b> : null}</span>
}

/**
 * El sol se agarra desde cualquier parte del cielo. A diferencia de la app, aquí mueve la hora de la planta: va también hacia delante
 * y se queda donde se suelta. Teclado: flechas 15 min, Re Pág y Av Pág 1 h, Inicio y Fin.
 */
export function Mando({ marco: m, astros, alto, voz, pista, tamano, alTocarCasa }: { marco: Marco; astros: SharedValue<Astros>; alto: number; voz: string; pista?: boolean; tamano: number; /** Un toque sin arrastrar, debajo del cielo. */ alTocarCasa: () => void }) {
  const { vista, minuto, explorar, soltar, explorando } = useReloj()
  const astro = useRef<HTMLDivElement>(null), asa = useRef<{ x: number; m: number; mueve: boolean } | null>(null), teclas = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [foco, ponerFoco] = useState(false), k = tamano + 26
  useAnimatedReaction(() => { const a = astros.value; return { x: a.x, y: a.luna > a.sol ? a.yLuna : a.ySol } }, ({ x, y }) => { if (astro.current) astro.current.style.transform = `translate(${x - k / 2}px,${y - k / 2}px)` }, [astros, k])

  const baja = (ev: PointerEvent) => { if (ev.button === 0) asa.current = { x: ev.clientX, m: vista.value, mueve: false } }
  const mueve = (ev: PointerEvent<HTMLDivElement>) => {
    const a = asa.current
    if (!a) return
    const dx = ev.clientX - a.x
    if (!a.mueve) { if (Math.abs(dx) < 4) return; a.mueve = true; ev.currentTarget.setPointerCapture(ev.pointerId) }
    explorar(a.m + (dx / m.ancho) * DIA)
  }
  const sube = (ev: PointerEvent) => {
    const a = asa.current
    asa.current = null
    if (!a) return
    if (a.mueve) soltar()
    else if (ev.type === 'pointerup' && ev.clientY - ev.currentTarget.getBoundingClientRect().top > m.base) alTocarCasa()
  }
  const tecla = (ev: KeyboardEvent) => {
    const d = ({ ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15, PageDown: -60, PageUp: 60 } as Record<string, number>)[ev.key]
    const a = d !== undefined ? vista.value + d : ev.key === 'Home' ? 1 : ev.key === 'End' ? 1438 : null
    if (a === null) return
    ev.preventDefault()
    explorar(a)
    clearTimeout(teclas.current)
    teclas.current = setTimeout(soltar, 260)
  }
  const donde = minuto / DIA, lado = donde > 0.8 ? 'fin' : donde < 0.2 ? 'inicio' : 'medio'
  return (
    <div className="mando" data-agarrado={explorando || undefined} style={{ left: m.x, width: m.ancho, height: alto }} onPointerDown={baja} onPointerMove={mueve} onPointerUp={sube} onPointerCancel={sube}>
      <div style={{ position: 'absolute', left: -m.x, top: 0 }}>
        <div ref={astro} className="asa" style={{ width: k, height: k }} data-si={explorando || foco || undefined}>
          <div role="slider" tabIndex={0} aria-label="Hora de la planta" aria-valuemin={0} aria-valuemax={1439} aria-valuenow={minuto} aria-valuetext={voz} onKeyDown={tecla} onFocus={() => ponerFoco(true)} onBlur={() => ponerFoco(false)} />
          {explorando ? <span className="rotulo" data-lado={lado} aria-hidden>{horaDe(minuto)}</span> : pista ? <span className="flechas" aria-hidden /> : null}
        </div>
      </div>
    </div>
  )
}
