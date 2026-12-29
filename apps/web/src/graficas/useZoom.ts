import { animate } from 'motion/react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as PE } from 'react'
import { fuenteFina } from '../datos/finas.ts'
import { quieto } from '../movimiento'
import { pasos } from '../nativo/tacto.ts'
import { puestaDe } from './puesta.ts'
import { acerca, corre, DIA, esDia, MINIMO, pasoFino, pellizca, sujeta, todo, trozo, type Fina, type Ventana } from './ventana.ts'

/** De un tramo a otro, seguido. Con el movimiento reducido, de una vez. */
export function anima(a: Ventana, z: Ventana, pon: (v: Ventana) => void) { if (quieto()) { pon(z); return { stop: () => {} } } return animate(0, 1, { duration: 0.32, ease: [0.2, 0, 0, 1], onUpdate: (k) => pon([a[0] + (z[0] - a[0]) * k, a[1] + (z[1] - a[1]) * k]) }) }

/** El tramo que comparten varias gráficas. Vive fuera de React: mover los dedos redibuja las gráficas y nada más. */
export interface Tramo { v: Ventana; pon: (v: Ventana) => void; oye: (f: () => void) => () => void }
export function nuevoTramo(v: Ventana = DIA): Tramo { const O = new Set<() => void>(), t: Tramo = { v, pon: (z) => { t.v = z; O.forEach((f) => f()) }, oye: (f) => { O.add(f); return () => { O.delete(f) } } }; return t }
export const useTramo = (t: Tramo) => [useSyncExternalStore(t.oye, () => t.v, () => t.v), t.pon] as const

interface Zoom { v: Ventana; pon: (v: Ventana) => void; /** Margen izquierdo y ancho de lo dibujado, en px. */ izq: number; W: number; /** Leer una hora; nula, dejar de leer. */ mirar: (h: number | null) => void; mirada: number | null; /** La hora donde está la raya. Acercada, se coge con el dedo. */ cursor?: number; /** Última hora con algo que leer. */ tope: number; ahora: number; /** Cuántas horas se ven, como poco. Depende de lo que haya guardado. */ minimo?: number
  /** Cuánto mide lo entero, en horas. */ total?: number
  /** Si elegir no es lo mismo que mirar: el ratón mira con pasar y elige con un clic; el dedo, siempre elige. */ elegir?: (h: number | null) => void
  /** De quién es la raya, si `mirar` se hace en cada pintada. */ raya?: object
  /** Cuánto avanza una flecha, si va a saltos: de barra en barra. */ salto?: number }
/** A cuántos píxeles de la raya se coge. Es un dedo, no una punta. */
const DEDO = 28
/** A cuántos píxeles de ahora se vuelve a ahora al soltar la raya. */
const YA = 14
/** En Android el lápiz manda los mismos toques que el dedo, y se trata igual. */
const comoDedo = (e: { pointerType: string }) => e.pointerType === 'touch' || (e.pointerType === 'pen' && /Android/.test(navigator.userAgent))
/**
 * Los gestos de cualquier gráfica del día. Con el dedo: uno lee el valor, y la raya se queda donde se suelta; llevarla hasta ahora la suelta. Dos acercan donde están. Acercada, la raya se coge y se lleva (al llegar al borde, la gráfica la sigue), en lo demás uno la corre de lado y el doble toque vuelve al día entero.
 * Hacia arriba y hacia abajo siempre se desplaza la página. Con ratón: pasar mira, un clic la deja puesta; recuadro, Ctrl + rueda o pellizco del panel, rueda de lado. Con teclado: + y −, flechas, 0.
 */
export function useZoom<E extends Element>({ v, pon, izq, W, mirar, mirada, cursor, tope, ahora, minimo = MINIMO, total: T = 24, elegir, salto, raya: suya = mirar }: Zoom) {
  const ENTERO = todo(T), nodo = useRef<E | null>(null), [n, poner] = useState<E | null>(null), ref = useCallback((q: E | null) => { nodo.current = q; poner(q) }, []), [marco, enmarca] = useState<[number, number] | null>(null), q = useRef({ v, pon, izq, W, mirar, elegir, cursor, tope, minimo, T, salto, ahora, toca: false, cuadro: 0, puesta: puestaDe(suya), sig: null as Ventana | null, va: null as { stop: () => void } | null }); Object.assign(q.current, { v: q.current.sig ?? v, pon, izq, W, mirar, elegir, cursor, tope, minimo, T, salto, ahora, puesta: puestaDe(suya) })
  const s = q.current, u = (x: number) => (x - nodo.current!.getBoundingClientRect().left - s.izq) / s.W, hora = (x: number) => s.v[0] + Math.min(1, Math.max(0, u(x))) * (s.v[1] - s.v[0]), en = (x: number) => Math.min(s.tope, Math.max(0.05, hora(x))), posa = (h: number | null) => { s.puesta.h = h; (s.elegir ?? s.mirar)(h) }, lee = (x: number) => posa(en(x)), entera = () => esDia(s.v, s.T)
  /** Una vez por fotograma, por muchos toques que lleguen. */
  const da = (z: Ventana) => { s.v = s.sig = z; if (!s.cuadro) s.cuadro = requestAnimationFrame(() => { s.cuadro = 0; const y = s.sig; s.sig = null; if (y) s.pon(y) }) }
  const lleva = (z: Ventana) => { s.va?.stop(); s.va = anima(s.v, z, da) }
  /** Doble toque: si está acercada, vuelve; si no, se acerca ahí. */
  const doble = (h: number) => { if (!entera()) lleva(todo(s.T)); else lleva(sujeta([h - s.T / 16, h + s.T / 16], s.minimo, s.T)) }
  /** Se acercó más de lo que hay guardado antes de saberlo: vuelve a donde todavía se lee algo. */
  const holgada = () => { if (s.v[1] - s.v[0] < s.minimo - 0.001) lleva(sujeta(s.v, s.minimo, s.T)) }
  useEffect(() => { if (!s.toca) holgada() }, [minimo]) // eslint-disable-line
  // Desde fuera se volvió a ahora.
  useEffect(() => { if (mirada === null) s.puesta.h = null }, [mirada]) // eslint-disable-line
  useEffect(() => {
    if (!n) return
    let uno: { x: number; y: number; t: number; v: Ventana; quieto: boolean; modo: '' | 'lee' | 'corre' | 'no'; pasos: [number, number][]; /** Se cogió la raya: a cuánto quedó del dedo, para que no salte. */ coge: number | null } | null = null, dos: [number, number] | null = null, antes = { t: 0, x: 0 }, espera = 0, borde = 0, sigue = 0
    const par = (e: TouchEvent) => [e.touches[0]!.clientX, e.touches[1]!.clientX] as [number, number]
    /** De barra en barra, se nota en la mano. Una línea seguida no tiene escalones: ahí no. */ const nota = pasos()
    const raya = (x: number) => { if (entera() || s.cursor === undefined || s.cursor < s.v[0] - 0.001 || s.cursor > s.v[1] + 0.001) return null; const d = ((s.cursor - s.v[0]) / (s.v[1] - s.v[0]) - u(x)) * s.W; return Math.abs(d) <= DEDO ? d : null }
    /** Con la raya en el borde, la gráfica corre sola mientras quede algo que leer. */
    const empuja = () => { sigue = 0; if (!uno || uno.modo !== 'lee' || !borde || entera()) return; const z = corre(s.v, borde * (s.v[1] - s.v[0]) * 0.014, s.T); if (z[0] !== s.v[0] && !(borde > 0 && hora(uno.x) >= s.tope)) { da(z); lee(uno.x) } sigue = requestAnimationFrame(empuja) }
    const lleva1 = (x: number) => { const m = uno!; m.x = x + (m.coge ?? 0); lee(m.x); if (s.salto) nota.por(Math.floor(en(m.x) / s.salto)); const q = u(m.x); borde = q < 0.05 ? -1 : q > 0.95 ? 1 : 0; if (borde && !sigue) sigue = requestAnimationFrame(empuja) }
    const baja = (e: Event) => { const t = e as TouchEvent; s.toca = true; s.va?.stop(); clearTimeout(espera)
      if (t.touches.length === 2) { if (t.cancelable) t.preventDefault(); uno = null; const [a, b] = par(t); dos = [hora(a), hora(b)]; return }
      if (t.touches.length !== 1) return; const d = t.touches[0]!; dos = null; uno = { x: d.clientX, y: d.clientY, t: t.timeStamp, v: s.v, quieto: true, modo: '', pasos: [], coge: raya(d.clientX) }; borde = 0
      if (uno.coge === null) espera = window.setTimeout(() => { if (uno && !uno.modo) { uno.modo = 'lee'; lee(uno.x) } }, 260) }
    const anda = (e: Event) => { const t = e as TouchEvent
      if (dos && t.touches.length === 2) { if (t.cancelable) t.preventDefault(); const [a, b] = par(t); da(pellizca(dos, [u(a), u(b)], s.minimo, s.T)); return }
      if (!uno || t.touches.length !== 1) return; const d = t.touches[0]!, dx = d.clientX - uno.x, dy = d.clientY - uno.y
      if (Math.abs(dx) + Math.abs(dy) >= 5) uno.quieto = false
      if (!uno.modo) { if (uno.quieto) return; clearTimeout(espera); uno.modo = Math.abs(dy) > Math.abs(dx) ? 'no' : entera() || uno.coge !== null ? 'lee' : 'corre'; }
      if (uno.modo === 'no') return; if (t.cancelable) t.preventDefault()
      if (uno.modo === 'lee') lleva1(d.clientX); else { uno.pasos.push([t.timeStamp, d.clientX]); if (uno.pasos.length > 5) uno.pasos.shift(); da(corre(uno.v, (-dx / s.W) * (uno.v[1] - uno.v[0]), s.T)) } }
    /** Soltada en ahora, vuelve a ir con la hora. De barra en barra no hay ahora: la última se elige como las demás. */
    const suelta1 = (x: number) => { if (!s.salto && Math.abs(en(x) - s.ahora) * (s.W / (s.v[1] - s.v[0])) < YA) posa(null) }
    const sube = (e: Event) => { const t = e as TouchEvent; clearTimeout(espera); nota.fin(); if (t.touches.length) { uno = null; return } s.toca = false; const m = uno; uno = null; if (dos) { dos = null; if (s.v[1] - s.v[0] > s.T * 0.9375) lleva(todo(s.T)); else holgada(); return } if (!m) return
      // Un toque es corto y no se mueve, aunque la pantalla haya ido lenta y el de «mantener» ya haya saltado.
      if (m.quieto && t.timeStamp - m.t < 250) { const h = hora(m.x); if (t.timeStamp - antes.t < 340 && Math.abs(m.x - antes.x) < 36) { antes.t = 0; doble(h) } else { antes = { t: t.timeStamp, x: m.x }; lee(m.x); suelta1(m.x) } return }
      if (m.modo === 'lee') suelta1(m.x)
      if (m.modo === 'corre' && m.pasos.length > 1 && !quieto()) { const [a, b] = [m.pasos[0]!, m.pasos.at(-1)!], w = ((b[1] - a[1]) / Math.max(1, b[0] - a[0])) * 1000; if (Math.abs(w) > 160 && t.timeStamp - b[0] < 60) lleva(corre(s.v, (-(w * 0.18) / s.W) * (s.v[1] - s.v[0]), s.T)) } }
    const rueda = (e: Event) => { const w = e as WheelEvent; if (w.ctrlKey) { w.preventDefault(); s.va?.stop(); da(acerca(s.v, Math.exp(-Math.max(-40, Math.min(40, w.deltaY)) * 0.012), hora(w.clientX), s.minimo, s.T)) } else if (!entera() && Math.abs(w.deltaX) > Math.abs(w.deltaY)) { w.preventDefault(); s.va?.stop(); da(corre(s.v, (w.deltaX / s.W) * (s.v[1] - s.v[0]), s.T)) } }
    n.addEventListener('touchstart', baja, { passive: false }); n.addEventListener('touchmove', anda, { passive: false }); n.addEventListener('touchend', sube, { passive: false }); n.addEventListener('touchcancel', sube); n.addEventListener('wheel', rueda, { passive: false })
    return () => { clearTimeout(espera); cancelAnimationFrame(sigue); n.removeEventListener('touchstart', baja); n.removeEventListener('touchmove', anda); n.removeEventListener('touchend', sube); n.removeEventListener('touchcancel', sube); n.removeEventListener('wheel', rueda) }
  }, [n]) // eslint-disable-line
  useEffect(() => () => { s.va?.stop(); cancelAnimationFrame(s.cuadro); s.cuadro = 0 }, []) // eslint-disable-line
  // Con ratón o lápiz. El dedo va aparte, arriba: así la página sigue desplazándose.
  const suelta = (x: number) => { if (!marco) return; const a = Math.min(...marco), b = Math.max(...marco); enmarca(null); if (b - a > (s.v[1] - s.v[0]) * 0.04) lleva(sujeta([a, b], s.minimo, s.T)); else posa(en(x)) }
  const raton = {
    onPointerDown: (e: PE) => { if (comoDedo(e) || e.button) return; s.va?.stop(); s.mirar(en(e.clientX)); const h = hora(e.clientX); enmarca([h, h]); e.currentTarget.setPointerCapture(e.pointerId) },
    onPointerMove: (e: PE) => { if (comoDedo(e)) return; s.mirar(en(e.clientX)); if (marco) enmarca([marco[0], hora(e.clientX)]) },
    onPointerUp: (e: PE) => { if (!comoDedo(e)) suelta(e.clientX) }, onPointerCancel: () => enmarca(null), onPointerLeave: (e: PE) => { if (!comoDedo(e) && !marco) s.mirar(s.elegir && s.elegir !== s.mirar ? null : s.puesta.h) },
    onDoubleClick: (e: { clientX: number }) => { if (matchMedia('(pointer: fine)').matches) doble(hora(e.clientX)) },
  }
  /** Lee con las flechas y acerca con + y −, sobre la hora que se está leyendo. Si la lectura se sale, la ventana la sigue. */
  const tecla = (e: KeyboardEvent) => {
    const t = s.v[1] - s.v[0], h = Math.min(s.tope, mirada ?? Math.min(ahora, s.v[1])), f = e.key === '+' || e.key === '=' ? 1.6 : e.key === '-' ? 1 / 1.6 : 0, p = { ArrowLeft: -1, ArrowRight: 1, PageDown: -12, PageUp: 12 }[e.key]
    if (f && !e.ctrlKey && !e.metaKey) { e.preventDefault(); lleva(acerca(s.v, f, Math.min(s.v[1], Math.max(s.v[0], h)), s.minimo, s.T)); return }
    if (e.key === '0' || e.key === 'Home') { e.preventDefault(); lleva(ENTERO); return }
    if (p) { e.preventDefault(); const z = Math.min(s.tope, Math.max(0.05, salto ? (mirada === null ? h : h + Math.sign(p) * salto * (Math.abs(p) > 1 ? 7 : 1)) : h + (p * t) / 72)), aire = salto ? salto / 2 : t * 0.1; posa(z); if (z - (salto ? aire : 0) < s.v[0] || z + (salto ? aire : 0) > s.v[1]) da(corre(s.v, z < (s.v[0] + s.v[1]) / 2 ? z - s.v[0] - aire : z - s.v[1] + aire, s.T)); return }
    if (e.key === 'Escape' && (mirada !== null || !entera())) { e.stopPropagation(); if (mirada !== null) posa(null); else lleva(ENTERO) }
  }
  return { ref, marco, raton, tecla, lleva }
}

interface Hecho { de: string; f: Record<string, Fina> }
const NADA: Record<string, Fina> = {}
/**
 * El detalle de lo que se ve. Espera a que el dedo pare, pide solo lo que no tiene y suelta lo que ya no hace falta; mientras, se sigue con lo que había: el detalle de antes o la línea del día.
 * `otroDia`: el número del día, si la curva no es la de hoy.
 */
export function useFinas(sistema: string, dia: Record<string, (number | null)[]>, v: Ventana, ahora: number, activo = true, otroDia?: number): Record<string, Fina> {
  const [r, poner] = useState<Hecho>({ de: '', f: NADA }), ids = Object.keys(dia).sort().join(), paso = activo ? pasoFino(v) : null, [a, b] = trozo(v), de = `${sistema}|${otroDia ?? ''}|${ids}`
  // Lo que llega hasta ahora mismo se renueva; lo de antes ya no cambia.
  const k = paso === null || !ids || (otroDia === undefined && a >= ahora) ? '' : `${de}|${a}|${b}|${paso}${otroDia === undefined && b > ahora ? `|${ahora.toFixed(2)}` : ''}`, hechos = useRef(new Map<string, Hecho>())
  useEffect(() => {
    if (!k) { if (paso === null) poner({ de: '', f: NADA }); return } const ya = hechos.current.get(k); if (ya) { poner(ya); return }
    const corta = new AbortController(), t = setTimeout(() => { fuenteFina.pide({ sistema, ids: ids.split(','), desde: a, hasta: b, paso: paso!, dia, ahora, otroDia, senal: corta.signal }).then((f) => { const h = { de, f }; if (hechos.current.size > 24) hechos.current.clear(); hechos.current.set(k, h); if (!corta.signal.aborted) poner(h) }, () => { /* sin detalle: queda la línea del día */ }) }, 140)
    return () => { clearTimeout(t); corta.abort() }
  }, [k]) // eslint-disable-line
  return r.de === de ? r.f : NADA
}
