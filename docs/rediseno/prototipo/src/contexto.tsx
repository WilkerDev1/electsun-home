import { createContext, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { enCapa } from './ui/atras'
import { flushSync } from 'react-dom'
import { autonomia, climaDe, hoyDe, llena, momentoDe, SISTEMAS, type Estado, type Momento, type Sistema } from './datos/sistemas.ts'
import { balance, ETA, fraccionDia, sol, type Dia } from './datos/modelo.ts'
import { quieto, regreso, useMedia } from './movimiento'

export type Papel = 'cliente' | 'tecnico' | 'admin'
export type Foco = 'paneles' | 'inversor' | 'bateria' | 'medidor' | 'casa' | 'red' | null
/** Pantalla abierta. `de`: sistema de la flota; `eq`: equipo. Vive en la dirección, así que «atrás» funciona y se puede enlazar. */
export interface Ver { id: string; de?: string; eq?: string }
export type Panel = { tipo: 'equipo'; id: string } | { tipo: 'sistema'; id: string } | null
interface Contexto {
  papel: Papel; ponerPapel: (p: Papel) => void
  sistema: Sistema; ponerSistema: (id: string) => void
  ahora: number; ponerAhora: (h: number) => void
  estado: Estado; ponerEstado: (e: Estado) => void
  /** Hora que se está mirando con el dedo o el ratón; nula = ahora. */
  mirada: number | null; mirar: (h: number | null) => void
  h: number; dia: Dia; m: Momento; tema: 'dia' | 'noche'; d: number
  foco: Foco; enfocar: (f: Foco) => void
  panel: Panel; abrir: (p: Panel) => void
  ver: Ver; ir: (v: Ver, cambia?: boolean) => void; verSistema: (id: string, de?: Element | null) => void
  /** Tocar un sistema en cualquier lista. En escritorio lo enseña al lado y, si ya estaba al lado, abre su ficha; en móvil la abre. */
  tocarSistema: (id: string, en?: Element | null) => void
  menu: boolean; ponerMenu: (v: boolean) => void
  buscador: boolean; ponerBuscador: (v: boolean) => void
  /** El aviso de abajo. Con `deshacer`, lleva su botón y dura más. */
  aviso: { t: string; deshacer?: () => void } | null; avisar: (t: string | null, deshacer?: () => void) => void
  /** Barra al lado y tablas: escritorio y, para la oficina, también la tableta. */
  ancha: boolean
  /** La oficina en una tableta de pie: la lista entera a lo ancho y el detalle encima, por la derecha. */
  pie: boolean
}
const C = createContext<Contexto>(null!)
export const usar = () => use(C)
const q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search)
export const HORAS = { dia: 11.6, atardecer: 17.65, noche: 20.9 }
export const demo = q.get('demo') !== '0'
/** Lo que una pantalla quiere encontrar igual al volver: orden de la lista, filtro, desplazamiento. Vive lo que vive la pestaña. */
const recuerdos = new Map<string, unknown>()
export function useRecuerdo<T>(k: string, inicial: T) { const [v, poner] = useState<T>(() => (recuerdos.has(k) ? (recuerdos.get(k) as T) : inicial)); return [v, (x: T) => { recuerdos.set(k, x); poner(x) }] as const }
export const recordar = (k: string, v: unknown) => recuerdos.set(k, v)
export const recordado = <T,>(k: string, d: T) => (recuerdos.has(k) ? (recuerdos.get(k) as T) : d)
/** Cambia de pantalla llevando la casa de donde está a donde va. En nativo: la transición de elemento compartido de Reanimated. */
export function transita(hacer: () => void, de?: Element | null, a?: () => Element | null, luego?: () => void) {
  const doc = document as Document & { startViewTransition?: (f: () => Promise<void>) => { finished: Promise<void> } }
  if (quieto() || !doc.startViewTransition || document.hidden) { flushSync(hacer); return luego?.() }
  const n = de as HTMLElement | null | undefined; if (n) n.style.viewTransitionName = 'sis-escena'
  let z: HTMLElement | null = null; const t = doc.startViewTransition(async () => { flushSync(hacer); luego?.(); if (n) n.style.viewTransitionName = ''; z = (a?.() as HTMLElement | null) ?? null; if (z) z.style.viewTransitionName = 'sis-escena'
    // La casa grande llega dibujada: se la espera un momento, nunca más de 300 ms.
    if (n) for (let i = 0; i < 12 && !document.querySelector('.pano-e canvas[data-lista=true]'); i++) await new Promise((r) => setTimeout(r, 25)) })
  t.finished.finally(() => { if (z) z.style.viewTransitionName = '' }).catch(() => {})
}
/** Vuelve a la altura guardada. Si la página aún está creciendo y no alcanza, insiste un momento, salvo que ya se haya movido. */
const vuelveA = (y: number, veces = 6) => { scrollTo(0, y); const q = scrollY; if (Math.abs(q - y) > 1 && veces) setTimeout(() => Math.abs(scrollY - q) < 2 && vuelveA(y, veces - 1), 60) }
const verDe = (p: URLSearchParams): Ver => ({ id: p.get('ver') ?? 'inicio', de: p.get('de') ?? undefined, eq: p.get('eq') ?? undefined })
const horaInicial = () => { const v = q.get('hora'); return v ? (HORAS[v as keyof typeof HORAS] ?? +v) : HORAS.dia }

export function Proveedor({ children, ancha: grande }: { children: ReactNode; ancha: boolean }) {
  const [papel, ponerPapel] = useState<Papel>((q.get('papel') as Papel) ?? 'cliente'), [sid, ponerSistema] = useState(q.get('sistema') ?? 'villa')
  const [ahora, ponerAhora] = useState(horaInicial), [estado, ponerEstado] = useState<Estado>((q.get('estado') as Estado) ?? 'normal')
  const [mirada, mirar] = useState<number | null>(null), [foco, enfocar] = useState<Foco>(null), [panel, abrir] = useState<Panel>(null)
  const [menu, ponerMenu] = useState(false), [buscador, ponerBuscador] = useState(false), [aviso, ponerAviso] = useState<Contexto['aviso']>(null), avisar = (t: string | null, deshacer?: () => void) => ponerAviso(t ? { t, deshacer } : null), [latido, latir] = useState(0)
  const [ver, ponerVer] = useState<Ver>(() => verDe(q)), media = useMedia('(min-width: 720px)'), acostada = useMedia('(min-width: 960px)')
  // La oficina trabaja con tablas: en tableta lleva la barra de iconos, no el menú del teléfono. La ficha de un sistema se queda como la del técnico.
  const oficina = papel === 'admin' && media && ver.id !== 'sistema', ancha = grande || oficina, pie = oficina && !acostada
  useEffect(() => { history.scrollRestoration = 'manual'; const f = (e: PopStateEvent) => { regreso.ya = true; const v = verDe(new URLSearchParams(location.search)), antes = verAhora.current, vuelve = antes.id === 'sistema' && v.id !== 'sistema' ? antes.de : undefined
    transita(() => { verAhora.current = v; ponerVer(v); abrir(vuelve && ancha ? { tipo: 'sistema', id: vuelve } : null); mirar(null) }, null, vuelve ? () => [...document.querySelectorAll(`[data-escena="${vuelve}"]`)].find((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight }) ?? null : undefined, () => vuelveA((e.state as { y?: number } | null)?.y ?? 0)) }; addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [ancha])
  const verAhora = useRef(ver); verAhora.current = ver
  const ir = (v: Ver, cambia?: boolean) => { regreso.ya = false; const p = new URLSearchParams(location.search); for (const [k, x] of [['ver', v.id === 'inicio' ? undefined : v.id], ['de', v.de], ['eq', v.eq]] as const) x ? p.set(k, x) : p.delete(k); if (cambia) history.replaceState(history.state, '', `?${p}`); else if (enCapa()) history.replaceState(null, '', `?${p}`); else { history.replaceState({ y: scrollY }, ''); history.pushState(null, '', `?${p}`) } ponerVer(v); abrir(null); mirar(null); enfocar(null); if (!cambia) scrollTo(0, 0) }
  /** La ficha de un sistema de la flota. `de` es la miniatura que se convierte en la cabecera. */
  const verSistema = (id: string, de?: Element | null) => transita(() => ir({ id: 'sistema', de: id }), de)
  const mini = (n?: Element | null) => (n?.matches('[data-mini]') ? n : n?.querySelector('[data-mini], [data-escena]')) ?? null
  const tocarSistema = (id: string, en?: Element | null) => (!ancha || !document.querySelector('.t-lado') || (panel?.tipo === 'sistema' && panel.id === id) ? verSistema(id, mini(en) ?? (ancha ? document.querySelector('.fsis-e') : null)) : abrir({ tipo: 'sistema', id }))
  useEffect(() => { if (quieto() || q.get('fijo')) return; const x = setInterval(() => { if (!document.hidden) latir((n) => n + 1) }, 3200); return () => clearInterval(x) }, [])
  useEffect(() => { if (!aviso) return; const x = setTimeout(() => ponerAviso(null), aviso.deshacer ? 7000 : 3200); return () => clearTimeout(x) }, [aviso])
  const sistema = (SISTEMAS.find((s) => s.id === sid) ?? SISTEMAS[0]!), est: Estado = sistema.tipo === 'aislado' && estado === 'sinluz' ? 'normal' : estado
  const dia = useMemo(() => hoyDe(sistema, est, ahora), [sistema, est, ahora]), h = mirada ?? ahora
  const m = useMemo(() => {
    const m = momentoDe(dia, h, ahora, est)
    // Pequeña respiración del dato en vivo; lo que varía el sol lo absorbe la batería o la calle, así el balance cuadra.
    if (mirada === null && m.pv && m.pv > 0.3) { const x = m.pv * 0.018 * Math.sin(latido * 1.9); m.pv += x; if (m.bateria !== null && m.bateria < -0.2) m.bateria -= x; else if (m.calle !== null && !m.sinLuz && sistema.tipo !== 'aislado') m.calle -= x * ETA }
    return m
  }, [dia, h, ahora, est, latido, mirada, sistema])
  const tema = sol(h).altura < -0.6 ? 'noche' : 'dia'
  useEffect(() => { document.documentElement.dataset.tema = tema }, [tema])
  return <C value={{ papel, ponerPapel, sistema, ponerSistema, ahora, ponerAhora, estado: est, ponerEstado, mirada, mirar, h, dia, m, tema, d: fraccionDia(h), foco, enfocar, panel, abrir, ver, ir, verSistema, tocarSistema, menu, ponerMenu, buscador, ponerBuscador, aviso, avisar, ancha, pie }}>{children}</C>
}
/** Lo que varias piezas necesitan del día, calculado una vez. */
export function useResumen() {
  const { sistema: s, dia, ahora, h, m, estado } = usar()
  return useMemo(() => { const corte = estado === 'sindatos' ? ahora - 0.95 : ahora, i = Math.round(corte * 6), b = balance(dia, i), resta = dia.esperado.slice(i).reduce((a, x) => a + x, 0) / 6; return { b, previsto: b.sol + resta, esperado: (dia.esperado.slice(0, i).reduce((a, x) => a + x, 0)) / 6, esperadoDia: dia.esperado.reduce((a, x) => a + x, 0) / 6, /* Con el inversor parado nadie saca la energía de la batería: no hay respaldo que prometer. */ autonomia: m.soc === null || (s.averia === 'inversor' && estado === 'falla') ? null : autonomia(s, dia, h), llena: (m.bateria ?? 0) < -0.05 ? llena(dia, ahora) : null, clima: climaDe(s, h), corte } }, [s, dia, ahora, h, m.bateria, estado]) // eslint-disable-line
}

/** Pone otro sistema en el contexto para las piezas de dentro (la ficha de un sistema de la flota, o la suma de todos). */
export function ConSistema({ sistema, dia, estado, foco: conFoco, ahora: suya, children }: { sistema: Sistema; dia: Dia; estado: Estado; foco?: boolean; /** Un día que ya pasó acaba a medianoche, no a la hora que es. */ ahora?: number; children: ReactNode }) {
  const c = usar(), [foco, enfocar] = useState<Foco>(null), ahora = suya ?? c.ahora, h = c.mirada ?? ahora, m = useMemo(() => momentoDe(dia, h, ahora, estado), [dia, h, ahora, estado])
  useEffect(() => enfocar(null), [sistema.id])
  return <C value={{ ...c, sistema, dia, estado, m, ahora, h, ...(conFoco ? { foco, enfocar } : {}) }}>{children}</C>
}
