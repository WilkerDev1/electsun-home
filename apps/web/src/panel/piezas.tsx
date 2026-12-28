/** Lo que una pantalla sabe pintar de cada tarjeta, y sus piezas comunes: el dibujo, la muestra encogida y lo que espera a verse. */
import type { ConfigGrafica } from '@electsun/vistas'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { NombreIcono } from '../iconos'
import type { Tarjeta } from './usePanel'

interface PiezaC {
  ve: (q: { id: string; config?: ConfigGrafica | undefined }) => ReactNode
  /** Lo que dice recogida, sin pedir nada nuevo. */ dato?: () => ReactNode
  /** Cuánto ocupa en la computadora, de doce. */ w?: number
  /** Lo que suele medir, mientras no se ha pintado. */ alto?: number
  /** Lleva su nombre encima, en grande. */ titulo?: boolean
  /** Hoy no tiene nada que contar, y por qué. Al personalizar se ve igual. */ sin?: string | false | null | undefined
  /** Al personalizar, solo su nombre: pesa demasiado para pintarla en pequeño. */ sinMuestra?: boolean
}
export type Piezas = Record<string, PiezaC>
const ICONOS: Record<string, NombreIcono> = {
  casa: 'casa', ahora: 'pulso', bateria: 'bateria', batdatos: 'grafica', balance: 'equipos', energia: 'grafica', dia: 'grafica', mes: 'calendario', generacion: 'sol', calor: 'reloj', independencia: 'escudo', propia: 'escudo', calle: 'poste', hoy: 'rayo', mejor: 'sol',
  historico: 'calendario', records: 'sol', comparar: 'comparar', huella: 'hoja', cortes: 'sinluz', picos: 'reloj', autonomia: 'bateria', grafica: 'curva',
  ahorro: 'billete', retorno: 'hoja', co2: 'hoja', equipos: 'equipos', salud: 'corazon', link: 'link', pendiente: 'campana', visita: 'visita', contrato: 'documento', papeles: 'factura', clima: 'nube', semana: 'sol', horas: 'termometro',
  analisis: 'grafica', strings: 'panel', vatios: 'puntos', llegada: 'pulso', diagrama: 'plano', diagnostico: 'alerta', historial: 'reloj', cliente: 'personas', cotizaciones: 'factura', hallazgos: 'alerta', documentos: 'documento', senal: 'link', registros: 'escanear',
  agenda: 'calendario', ruta: 'ruta', carga: 'llave', atajos: 'mas', mapa: 'mapa', tabla: 'casa', ficha: 'pulso', necesitan: 'alerta', flota: 'grafica', piezas: 'puntos', links: 'link', vence: 'escudo', actividad: 'pulso', saludflota: 'corazon',
  equipo: 'personas', dinero: 'billete', solicitudes: 'ayuda', cotizado: 'factura', cobros: 'billete', contratos: 'documento', rinde: 'grafica', hitos: 'hoja', cargaeq: 'reloj',
}
export const iconoDe = (tipo: string): NombreIcono => ICONOS[tipo] ?? 'grafica'

/** Una del tablero de la computadora, en una página: a lo ancho que haya y con el alto que pide su talla. */
export function delTablero(T: readonly Tarjeta[], w: Record<string, number> = {}): Piezas {
  return Object.fromEntries(T.map((q) => { const h = Math.round(q.tallas[0]!.h * 68 - 12); return [q.id, { alto: h, w: w[q.id] ?? (q.tallas[0]!.w > 12 ? 12 : q.tallas[0]!.w > 8 ? 6 : 4), ve: ({ config }) => <Medida h={h}>{(m) => q.pinta({ w: m, h, t: 0, ...(config && { config }) })}</Medida> } satisfies PiezaC] }))
}
function Medida({ h, children }: { h: number; children: (w: number) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [w, poner] = useState(0)
  useLayoutEffect(() => { const n = ref.current!, o = new ResizeObserver(() => poner(Math.round(n.clientWidth))); poner(Math.round(n.clientWidth)); o.observe(n); return () => o.disconnect() }, [])
  return <div ref={ref} className="tj cr-tj" style={{ height: h }}><div className="tj-c" style={{ width: '100%', height: h }}>{w > 0 && children(w)}</div></div>
}

/** Cuánto midió cada una la última vez: al volver, la página no salta mientras se pintan. */
const medidas = new Map<string, number>()
export const midio = (clave: string, alto = 280) => medidas.get(clave) ?? alto
/**
 * Lo que aún no se ve ni se pinta ni pide sus datos; una vez pintada, se queda. `ya`: se pinta aunque no se vea (las primeras, y las
 * que van antes de la sección a la que se salta: si se pintaran al llegar, la moverían).
 */
export function Perezosa({ clave, alto = 280, ya, children }: { clave: string; alto?: number; ya?: boolean; children: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [ve, ver] = useState(!!ya), pinta = ve || !!ya
  useEffect(() => { if (pinta) { if (!ve) ver(true); return } const o = new IntersectionObserver((avisos) => { if (avisos.at(-1)!.isIntersecting) ver(true) }, { rootMargin: '320px 0px' }); o.observe(ref.current!); return () => o.disconnect() }, [pinta]) // eslint-disable-line
  useEffect(() => { if (!pinta) return; const n = ref.current!, o = new ResizeObserver(() => { if (n.offsetHeight > 20) medidas.set(clave, n.offsetHeight) }); o.observe(n); return () => o.disconnect() }, [pinta, clave])
  return <div ref={ref} className="cr-p" data-pinta={pinta} style={pinta ? undefined : { minHeight: medidas.get(clave) ?? alto }}>{pinta && children()}</div>
}
/**
 * La tarjeta de verdad, con los datos de ahora, encogida hasta caber a lo ancho, y centrada si le sobra. Con `h`, en un marco de ese alto: si es más corta se
 * centra, y si es más larga se corta. Sin `h`, entera y sin esperar a verse.
 */
export function Muestra({ W, h, children }: { /** Lo que mide de verdad. */ W: number; h?: number; children: () => ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null), dentro = useRef<HTMLSpanElement>(null), [ve, ver] = useState(h === undefined), [{ k, alto, x }, medir] = useState({ k: 0, alto: 0, x: 0 }), real = alto * k
  useLayoutEffect(() => { const n = ref.current!, d = dentro.current!, mide = () => { const k = Math.min(1, n.clientWidth / W), alto = d.offsetHeight, x = Math.max(0, (n.clientWidth - W * k) / 2); medir((a) => (a.k === k && a.alto === alto && a.x === x ? a : { k, alto, x })) }, o = new ResizeObserver(mide); mide(); o.observe(n); o.observe(d); return () => o.disconnect() }, [W])
  useEffect(() => { const o = new IntersectionObserver((avisos) => { if (avisos.at(-1)!.isIntersecting) { ver(true); o.disconnect() } }, { rootMargin: '160px 0px' }); o.observe(ref.current!); return () => o.disconnect() }, [])
  return <span ref={ref} className="cr-v" data-corta={!!h && real > h + 1} style={{ height: h ?? (real || 200) }} aria-hidden><span ref={dentro} inert style={{ width: W, transform: `translate(${x}px, ${h ? Math.max(0, (h - real) / 2) : 0}px) scale(${k})` }}>{ve && k > 0 && children()}</span></span>
}
