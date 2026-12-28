import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useReducedMotion } from '../base/animado'
import { useCaja } from '../ui/piezas'
import { dormido, type Cinta, type Intercambio } from './cinta'
import { GRUPOS } from './grupos'
import { falloDe, temaDe, tramoDe } from './palabras'

const VENTANA = 20_000, ALTO = 72
/** Lo que se eleva un latido: de unos pocos milisegundos a medio segundo, en escala de raíz para que lo rápido también se vea. */
const alza = (ms: number) => Math.min(1, 0.16 + Math.sqrt(ms / 520) * 0.84)
const tinta = (() => { const v = new Map<string, string>(); let era = ''; return (k: string) => { const f = document.documentElement.dataset.noche ?? 'dia'; if (f !== era) { v.clear(); era = f } let x = v.get(k); if (!x) v.set(k, x = getComputedStyle(document.documentElement).getPropertyValue(k.replace(/var\((.*)\)/, '$1'))); return x } })()

/**
 * El pulso del cable. Cada pregunta es un latido: su altura es lo que tardó la respuesta, su color de qué habla, y el que falla cae
 * por debajo de la línea. Deslizar el dedo congela y va hacia atrás; las flechas van de uno en uno.
 */
export function Pulso({ cinta, elegido, quieta, alElegir }: { cinta: Cinta; elegido: number | null; /** Congelada: el tiempo no corre. */ quieta: boolean; alElegir: (n: number) => void }) {
  const [ref, caja] = useCaja<HTMLDivElement>(), lona = useRef<HTMLCanvasElement>(null), parado = useReducedMotion(), asa = useRef<{ x: number; t: number } | null>(null)
  const i = cinta.lista.find((x) => x.n === elegido), fin = useRef(0), estado = useRef({ cinta, elegido, quieta }), pintar = useRef(() => {})
  estado.current = { cinta, elegido, quieta }
  pintar.current = () => {
    const c = lona.current, g = c?.getContext('2d'), W = caja.ancho
    if (!c || !g || !W) return
    const { cinta: { lista }, elegido, quieta } = estado.current, k = Math.min(2, devicePixelRatio || 1), base = ALTO * 0.72, u = lista[0]
    if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = ALTO * k }
    // El reloj es el de quien habla: el del teléfono puede ir adelantado.
    if (!quieta) fin.current = Math.max((u?.t ?? 0) + 250, fin.current && u ? Math.min(fin.current + 16.7, u.t + 2600) : 0)
    else { const e = lista.find((x) => x.n === elegido); if (e) { if (e.t < fin.current - VENTANA * 0.94) fin.current = e.t + VENTANA * 0.94; if (e.t > fin.current - VENTANA * 0.04) fin.current = e.t + VENTANA * 0.04 } }
    const X = (t: number) => W - ((fin.current - t) / VENTANA) * W
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, ALTO); g.lineJoin = 'round'; g.lineCap = 'round'
    g.strokeStyle = tinta('--rejilla'); g.lineWidth = 1
    for (let s = Math.ceil((fin.current - VENTANA) / 5000) * 5000; s < fin.current; s += 5000) { const x = Math.round(X(s)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ALTO); g.stroke() }
    const vistos = lista.filter((x) => X(x.t) > -30 && X(x.t) < W + 30).reverse()
    g.strokeStyle = tinta('--celda4'); g.lineWidth = 2; g.beginPath(); g.moveTo(0, base); g.lineTo(W, base); g.stroke()
    for (const x of vistos) {
      const px = X(x.t), este = x.n === elegido, quieto = dormido(x), h = x.ms === null ? 0 : alza(x.ms) * (base - 6), w = Math.max(4, Math.min(11, W / 60))
      if (este) { g.fillStyle = tinta('--celda3'); g.beginPath(); g.roundRect(px - w - 5, 2, (w + 5) * 2, ALTO - 4, 8); g.fill() }
      if (quieto) { g.fillStyle = tinta('--celda4'); g.beginPath(); g.arc(px, base, 2.5, 0, 7); g.fill(); continue }
      if (!x.cerrado) { g.fillStyle = tinta('--tinta2'); g.beginPath(); g.arc(px, base, 3, 0, 7); g.fill(); continue }
      g.strokeStyle = tinta(x.fallo ? '--fallaViva' : GRUPOS[x.grupos[0] ?? 'inversor'].color); g.lineWidth = este ? 3.4 : 2.4
      g.beginPath(); g.moveTo(px - w, base); g.lineTo(px - w * 0.55, base + 3)
      if (x.fallo) { g.lineTo(px, ALTO - 5); g.lineTo(px + w * 0.55, base - 3) } else { g.lineTo(px, base - h); g.lineTo(px + w * 0.5, base + 7) }
      g.lineTo(px + w, base); g.stroke()
    }
  }
  useEffect(() => {
    if (quieta || parado) { const t = requestAnimationFrame(() => pintar.current()); return () => cancelAnimationFrame(t) }
    let p = 0, n = 0
    const cuadro = () => { if (++n % 2) pintar.current(); p = requestAnimationFrame(cuadro) }
    p = requestAnimationFrame(cuadro)
    return () => cancelAnimationFrame(p)
  }, [quieta, parado, caja.ancho, ...(quieta || parado ? [cinta, elegido] : [])]) // eslint-disable-line react/exhaustive-deps

  const cerca = (t: number) => { let m: Intercambio | undefined; for (const x of cinta.lista) if (x.cerrado && (!m || Math.abs(x.t - t) < Math.abs(m.t - t))) m = x; return m }
  const en = (e: PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); return fin.current - ((r.right - e.clientX) / r.width) * VENTANA }
  const baja = (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture(e.pointerId); const x = cerca(en(e)); asa.current = { x: e.clientX, t: x?.t ?? en(e) }; if (x) alElegir(x.n) }
  // Un cuarto de la tira es una ventana entera de tiempo hacia atrás: con un gesto se llega a lo de hace un minuto.
  const mueve = (e: PointerEvent<HTMLDivElement>) => { const a = asa.current; if (!a) return; const x = cerca(a.t + ((e.clientX - a.x) / (caja.ancho || 1)) * VENTANA * (e.pointerType === 'mouse' ? 1 : 1.6)); if (x && x.n !== elegido) alElegir(x.n) }
  const tecla = (e: KeyboardEvent) => {
    const paso = ({ ArrowLeft: 1, ArrowRight: -1, PageUp: 10, PageDown: -10 } as Record<string, number>)[e.key], l = cinta.lista.filter((x) => x.cerrado)
    if (!paso || !l.length) return
    e.preventDefault()
    const k = elegido === null ? -1 : l.findIndex((x) => x.n === elegido)
    alElegir(l[Math.min(l.length - 1, Math.max(0, k + paso))]!.n)
  }
  const dicho = i ?? cinta.lista.find((x) => x.cerrado)
  return (
    <div ref={ref} className="lona" role="slider" tabIndex={0} aria-label="El pulso del cable" aria-valuemin={0} aria-valuemax={cinta.lista.length} aria-valuenow={i ? cinta.lista.length - cinta.lista.indexOf(i) : cinta.lista.length} aria-valuetext={dicho ? `${temaDe(dicho)}, ${tramoDe(dicho)}, ${dicho.fallo ? falloDe(dicho) : `${dicho.ms} milisegundos`}` : 'Sin respuesta'} style={{ height: ALTO }}
      onPointerDown={baja} onPointerMove={mueve} onPointerUp={() => { asa.current = null }} onPointerCancel={() => { asa.current = null }} onKeyDown={tecla}><canvas ref={lona} style={{ width: '100%', height: ALTO }} /></div>
  )
}
