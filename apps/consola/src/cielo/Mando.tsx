import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useAnimatedReaction, type SharedValue } from 'react-native-reanimated'
import type { Marco } from '@/pantallas/plano'
import type { Astros } from '@/cielo/tipos'
import { horaDe } from '@/formato'
import { useReloj } from '@/reloj/Reloj'
import { Texto } from '@/ui/base'

const DIA = 1440
const PUNTOS = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 2 * Math.PI; return [40 + 27 * Math.cos(a), 40 + 27 * Math.sin(a)] as const })

/**
 * El sol se agarra desde cualquier parte del cielo. A diferencia de la app, aquí mueve la hora de la planta:
 * va también hacia delante y se queda donde se suelta.
 * Teclado: flechas 15 min, Re Pág y Av Pág 1 h, Inicio y Fin.
 */
export function Mando({ marco: m, astros, alto, voz, pista, alTocarCasa }: { marco: Marco; astros: SharedValue<Astros>; alto: number; voz: string; pista?: boolean; /** Un toque sin arrastrar, debajo del cielo. */ alTocarCasa: () => void }) {
  const { vista, minuto, explorar, soltar, explorando } = useReloj()
  const astro = useRef<HTMLDivElement>(null), asa = useRef<{ x: number; y: number; m: number; mueve: boolean } | null>(null), teclas = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [foco, ponerFoco] = useState(false)
  useAnimatedReaction(() => { const a = astros.value; return { x: a.x, y: a.luna > a.sol ? a.yLuna : a.ySol } }, ({ x, y }) => { if (astro.current) astro.current.style.transform = `translate(${x - 40}px,${y - 40}px)` }, [astros])

  const baja = (ev: PointerEvent) => { if (ev.button === 0) asa.current = { x: ev.clientX, y: ev.clientY, m: vista.value, mueve: false } }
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
    else if (ev.type === 'pointerup' && ev.clientY + (ev.currentTarget as HTMLElement).ownerDocument.defaultView!.scrollY > m.base) alTocarCasa()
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
  const donde = minuto / DIA, lado = donde > 0.82 ? 'fin' : donde < 0.18 ? 'inicio' : 'medio'
  return (
    <div className="mando" data-agarrado={explorando || undefined} style={{ left: m.x, width: m.ancho, height: alto }} onPointerDown={baja} onPointerMove={mueve} onPointerUp={sube} onPointerCancel={sube}>
      <div style={{ position: 'absolute', left: -m.x, top: 0 }}>
        <div ref={astro} className="astro">
          <div role="slider" tabIndex={0} aria-label="Hora de la planta" aria-valuemin={0} aria-valuemax={1439} aria-valuenow={minuto} aria-valuetext={voz} onKeyDown={tecla} onFocus={() => ponerFoco(true)} onBlur={() => ponerFoco(false)} />
          <svg className="corona" data-si={explorando || foco || undefined} width={80} height={80} aria-hidden>{PUNTOS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.7} fill="var(--luz)" />)}</svg>
          {explorando ? <div className="rotulo" data-lado={lado} aria-hidden><Texto tipo="cifraChica" tabular numberOfLines={1}>{horaDe(minuto)}</Texto></div>
            : pista ? <div className="rotulo suelto" data-lado={lado} aria-hidden><Texto tipo="nota" color="tinta2">Arrástralo</Texto></div> : null}
        </div>
      </div>
    </div>
  )
}
