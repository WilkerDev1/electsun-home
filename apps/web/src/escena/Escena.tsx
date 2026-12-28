import { useEffect, useRef, useState } from 'react'
import type { EscenaId, Tipo } from '../datos/modelo.ts'
import { fraccionDia, sol } from '../datos/modelo.ts'
import { esperaDibujo, SinDibujo } from './otraVez'
import { paqueteDe, respaldo, revelar, rutaPaquete, type Luz, type Paquete } from './revelador'

export function usePaquete(id: EscenaId) { const [p, poner] = useState<Paquete | null>(null); useEffect(() => { let v = true, suelta = () => {}; const pide = () => { paqueteDe(id).then((x) => v && poner(x), () => { if (v) suelta = esperaDibujo(rutaPaquete(id), pide) }) }; pide(); return () => { v = false; suelta() } }, [id]); return p?.id === id ? p : null }
/** Un lienzo con el edificio a la hora pedida. Mientras llega la luz exacta no hay hueco: se funde al estar lista. */
export function Luces({ className = '', alFallar, ...l }: Luz & { className?: string; alFallar?: (falla: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), turno = useRef(0), [lista, poner] = useState<0 | 1 | 2>(0), [falla, fallar] = useState(false), [nada, sinNada] = useState(false), [vez, otra] = useState(0), suelta = useRef(() => {}), nace = useRef(performance.now())
  const clave = `${l.escena}|${l.tipo}|${l.d.toFixed(3)}|${(l.nubes ?? 0).toFixed(2)}|${(l.luces ?? 1).toFixed(2)}|${(l.gris ?? 0).toFixed(2)}|${l.detalle}|${l.ancho}`
  /** Cuándo cambió la hora por última vez: dos cambios seguidos es que la están arrastrando. */
  const cambio = useRef(0)
  useEffect(() => { const t = ++turno.current, ya = performance.now(), deprisa = ya - cambio.current < 200; cambio.current = ya
    // También la deprisa la enseña y avisa si falla: al abrir, el tamaño cambia enseguida y puede ser la primera que llega.
    const saca = (q: Luz) => void revelar(ref.current!, q, () => t === turno.current).then((ok) => ok && poner((v) => v || (performance.now() - nace.current < 320 ? 2 : 1))).catch((e: unknown) => {
      fallar(true); if (l.detalle) alFallar?.(true)
      // Sin WebGL se queda la imagen de respaldo. Si lo que faltó fue un archivo, en cuanto llegue se prueba otra vez.
      if (e instanceof SinDibujo && t === turno.current) { suelta.current(); suelta.current = esperaDibujo(e.url, () => { fallar(false); sinNada(false); alFallar?.(false); otra((n) => n + 1) }) }
    })
    if (!deprisa) return saca(l)
    saca({ ...l, deprisa }); const x = setTimeout(() => ref.current && saca(l), 220); return () => clearTimeout(x) }, [clave, vez]) // eslint-disable-line
  useEffect(() => () => { turno.current++; suelta.current() }, [])
  if (nada) return null
  if (falla && !l.detalle) return <img onError={() => { sinNada(true); alFallar?.(true) }} src={respaldo(l.escena, l.d < -0.02 || l.d > 1.03)} alt="" className={className} style={{ width: '100%', height: '100%' }} />
  return <canvas ref={ref} data-lista={lista > 0} className={className} style={{ width: '100%', height: '100%', display: 'block', opacity: lista ? 1 : 0, transition: lista === 2 ? 'none' : 'opacity 420ms ease-out' }} />
}
/** Vista previa pequeña de un sistema, viva: su hora, sus nubes y, si se fue la luz sin batería, a oscuras. */
export function Vista({ escena, tipo, hora, nubes = 0.1, luces = 1, gris = 0, ancho = 480, className = '', zoom = 1.18, espejo, hacia, cerca: deCerca }: { espejo?: boolean; hacia?: [number, number]; cerca?: boolean; escena: EscenaId; tipo: Tipo; hora: number; nubes?: number; luces?: number; gris?: number; ancho?: number; className?: string; zoom?: number }) {
  const pq = usePaquete(escena), ref = useRef<HTMLDivElement>(null), [cerca, poner] = useState(false), [sin, falta] = useState(false)
  useEffect(() => { const o = new IntersectionObserver((avisos) => { if (avisos.at(-1)!.isIntersecting) { poner(true); o.disconnect() } }, { rootMargin: '300px' }); o.observe(ref.current!); return () => o.disconnect() }, [])
  const c = pq?.caja ?? [0.15, 0.3, 0.9, 0.85], cx = (c[0]! + c[2]!) / 2 + (hacia?.[0] ?? 0) * 0.26, cy = (c[1]! + c[3]!) / 2 + (hacia?.[1] ?? 0) * 0.16
  if (deCerca && pq) return <div ref={ref} className={`vista ${className}`} style={{ background: esNoche(hora) ? '#1B2230' : '#CFC8BC' }}><div style={{ position: 'absolute', left: `${-22 + (hacia?.[0] ?? 0) * 26}%`, width: '144%', top: '50%', aspectRatio: `${pq.detalle.ancho}/${pq.detalle.alto}`, translate: `0 ${-50 + (hacia?.[1] ?? 0) * 16}%`, scale: espejo ? '-1 1' : undefined }}>{cerca && <Luces escena={escena} tipo={tipo} d={fraccionDia(hora)} nubes={nubes} luces={luces} gris={gris} detalle ancho={ancho} />}</div></div>
  return <div ref={ref} className={`vista ${className}`} data-cielo={temaDe(hora)} data-sin={sin || undefined}><div style={{ position: 'absolute', left: `${50 - cx * 100 * zoom}%`, width: `${100 * zoom}%`, top: '52%', aspectRatio: '1500/1250', translate: `0 ${-cy * 100}%`, scale: espejo ? '-1 1' : undefined, transformOrigin: `${cx * 100}% 50%` }}>{cerca && <Luces alFallar={falta} escena={escena} tipo={tipo} d={fraccionDia(hora)} nubes={nubes} luces={luces} gris={gris} ancho={ancho} />}</div></div>
}
export const esNoche = (h: number) => sol(h).altura < -0.6
/** El `data-tema` de una escena: sus letras, botones y cifras van con la hora que enseña, sea cual sea el de la app. */
export const temaDe = (h: number) => (esNoche(h) ? 'noche' : 'dia')
